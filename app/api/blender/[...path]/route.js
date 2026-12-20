// Proxy from the browser's /jobs API to the remote Blender Engine (memora-engine-v1) over Tailscale.
// The engine is synchronous (POST /process -> ZIP{result.glb, report.json}) and needs a secret key,
// so jobs run here, server-side, and results are cached on local disk in .blender-jobs/.
import {NextResponse} from 'next/server';
import {randomUUID} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
import fs from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ENGINE = (process.env.BLENDER_ENGINE_URL || 'http://100.78.222.34:8100').replace(/\/+$/, '');
const KEY = () => (process.env.BLENDER_ENGINE_KEY || '').trim();
const JOBS = path.join(process.cwd(), '.blender-jobs');
const OPS = new Set(['demo', 'inspect', 'separate_loose', 'separate_material', 'delete_objects', 'repair', 'boolean_cut']);
const MAX_BYTES = 30 * 1024 * 1024; // engine limit
const TIMEOUT_MS = 300_000; // engine timeout is 240 s

const g = globalThis;
g.__memoraBlenderChain ??= Promise.resolve(); // the engine runs one operation at a time

const fail = (detail, status = 400) => NextResponse.json({detail}, {status});
const now = () => new Date().toISOString();
const dir = id => {
  if (!/^[a-f0-9]{32}$/.test(id || '')) throw Object.assign(new Error('Unknown job'), {status: 404});
  return path.join(JOBS, id);
};
async function readJob(id) {
  try { return JSON.parse(await fs.readFile(path.join(dir(id), 'job.json'), 'utf8')); }
  catch (e) { if (e.status) throw e; throw Object.assign(new Error('Unknown job'), {status: 404}); }
}
async function update(id, changes) {
  const file = path.join(dir(id), 'job.json');
  const job = {...JSON.parse(await fs.readFile(file, 'utf8')), ...changes};
  await fs.writeFile(file + '.tmp', JSON.stringify(job, null, 2));
  await fs.rename(file + '.tmp', file);
  return job;
}

function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Engine returned an invalid ZIP');
  const files = {};
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = buf.readUInt16LE(eocd + 10); n > 0; n--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Corrupt ZIP directory');
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), comment = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    files[name] = method === 0 ? data : method === 8 ? inflateRawSync(data) : null;
    p += 46 + nameLen + extra + comment;
  }
  return files;
}

async function engineError(res) {
  const text = await res.text().catch(() => '');
  let j = {}; try { j = JSON.parse(text); } catch {}
  const msg = j.error || text.slice(0, 300) || 'HTTP ' + res.status;
  if (res.status === 401) return 'Engine từ chối key (401). Kiểm tra BLENDER_ENGINE_KEY trong .env.local khớp với key trên server.';
  return msg + (j.detail ? '\n' + String(j.detail).slice(-6000) : '');
}

async function runJob(id) {
  const job = await readJob(id);
  try {
    await update(id, {status: 'RUNNING', started_at: now()});
    const input = job.operation === 'demo' ? Buffer.alloc(0) : await fs.readFile(path.join(dir(id), 'input.glb'));
    let res;
    for (let attempt = 0; ; attempt++) {
      res = await fetch(ENGINE + '/process', {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS), body: input,
        headers: {
          'X-Blender-Engine-Key': KEY(), 'X-Blender-Operation': job.operation,
          // engine requires ASCII header: escape non-ASCII (e.g. Vietnamese mesh names)
          'X-Blender-Params': JSON.stringify(job.params || {}).replace(/[\u0080-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')),
          'Content-Type': 'model/gltf-binary',
        },
      });
      if (res.status !== 429 || attempt >= 20) break;
      await new Promise(r => setTimeout(r, 5000)); // engine busy (another client)
    }
    if (!res.ok) throw new Error(await engineError(res));
    const files = unzip(Buffer.from(await res.arrayBuffer()));
    if (!files['result.glb'] || !files['report.json']) throw new Error('Engine ZIP missing result.glb/report.json');
    await fs.writeFile(path.join(dir(id), 'result.glb'), files['result.glb']);
    await update(id, {status: 'SUCCEEDED', report: JSON.parse(files['report.json'].toString('utf8')),
      completed_at: now(), output_size: files['result.glb'].length});
  } catch (e) {
    const error = e.name === 'TimeoutError' ? 'Blender Engine quá thời gian (>' + TIMEOUT_MS / 1000 + 's)'
      : e.cause?.code ? 'Không kết nối được Blender Engine ' + ENGINE + ' (' + e.cause.code + '). Kiểm tra Tailscale.' : String(e.message || e);
    await update(id, {status: 'FAILED', error: error.slice(-6500), completed_at: now()}).catch(() => {});
  }
}

async function health() {
  try {
    const r = await fetch(ENGINE + '/health', {cache: 'no-store', signal: AbortSignal.timeout(8000)});
    const j = await r.json();
    return NextResponse.json({...j, engine_url: ENGINE, key_configured: !!KEY(),
      blender_available: j.status === 'ok' && !!KEY()}, {status: r.ok ? 200 : 503});
  } catch (e) {
    return fail('Không kết nối được Blender Engine ' + ENGINE + ' qua Tailscale: ' + (e.cause?.code || e.message), 503);
  }
}

export async function GET(req, {params}) {
  const parts = (await params).path || [];
  try {
    if (parts.length === 1 && parts[0] === 'health') return await health();
    if (parts[0] === 'jobs' && parts.length === 2) return NextResponse.json(await readJob(parts[1]));
    if (parts[0] === 'jobs' && parts.length === 3 && parts[2] === 'file') {
      const job = await readJob(parts[1]);
      if (job.status !== 'SUCCEEDED') return fail('Output not ready', 409);
      const data = await fs.readFile(path.join(dir(job.id), 'result.glb'));
      return new NextResponse(data, {headers: {'Content-Type': 'model/gltf-binary', 'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="memora-blender-${job.id.slice(0, 8)}.glb"`}});
    }
    return fail('Not found', 404);
  } catch (e) { return fail(e.message, e.status || 500); }
}

export async function POST(req, {params}) {
  const parts = (await params).path || [];
  if (parts.join('/') !== 'jobs') return fail('Not found', 404);
  if (req.headers.get('x-memora-local') !== '1') return fail('Local client header required', 403);
  if (!KEY()) return fail('Chưa cấu hình BLENDER_ENGINE_KEY trong .env.local', 503);
  let form;
  try { form = await req.formData(); } catch { return fail('Expected multipart form'); }
  const operation = String(form.get('operation') || ''), sourceJob = String(form.get('source_job') || '');
  const rawParams = String(form.get('params') || '{}'), file = form.get('file');
  if (!OPS.has(operation)) return fail('Unknown operation');
  let options;
  try { options = JSON.parse(rawParams); if (!options || typeof options !== 'object' || Array.isArray(options) || rawParams.length > 16000) throw 0; }
  catch { return fail('Invalid params JSON'); }
  const hasFile = file && typeof file === 'object' && file.size > 0;
  if (operation === 'demo' && (hasFile || sourceJob)) return fail('Demo does not accept input');
  if (operation !== 'demo' && hasFile === !!sourceJob) return fail('Choose one GLB file or source_job');

  const id = randomUUID().replace(/-/g, '');
  const folder = path.join(JOBS, id);
  try {
    await fs.mkdir(folder, {recursive: true});
    if (hasFile) {
      if (!String(file.name || '').toLowerCase().endsWith('.glb')) throw Object.assign(new Error('Only .glb is accepted'), {status: 400});
      if (file.size > MAX_BYTES) throw Object.assign(new Error('GLB vượt giới hạn 30 MB của engine'), {status: 413});
      const buf = Buffer.from(await file.arrayBuffer());
      if (buf.length < 20 || buf.toString('latin1', 0, 4) !== 'glTF') throw Object.assign(new Error('Invalid GLB header'), {status: 400});
      await fs.writeFile(path.join(folder, 'input.glb'), buf);
    } else if (sourceJob) {
      const src = await readJob(sourceJob);
      if (src.status !== 'SUCCEEDED') throw Object.assign(new Error('Source job is not ready'), {status: 409});
      await fs.copyFile(path.join(dir(sourceJob), 'result.glb'), path.join(folder, 'input.glb'));
    }
    const job = {id, operation, status: 'QUEUED', source_job: sourceJob || null, params: options, created_at: now(), engine: ENGINE};
    await fs.writeFile(path.join(folder, 'job.json'), JSON.stringify(job, null, 2));
    g.__memoraBlenderChain = g.__memoraBlenderChain.then(() => runJob(id));
    return NextResponse.json(job, {status: 202});
  } catch (e) {
    await fs.rm(folder, {recursive: true, force: true});
    return fail(e.message, e.status || 500);
  }
}
