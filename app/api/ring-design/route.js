// Proxy from the shape chat (Concept step) to LightRAG POST /v1/ring-design/analyze.
// The shared secret stays on this Next.js server and is never sent to the browser. It comes from
// LIGHTRAG_SHARED_SECRET, or else from the LightRAG .env file (LIGHTRAG_ENV_PATH, default
// ../../memora-python-services/services/lightrag/.env, relative to this project).
import {NextResponse} from 'next/server';
import fs from 'node:fs';
import path from 'node:path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BASE = (process.env.LIGHTRAG_URL || 'http://127.0.0.1:8020').replace(/\/+$/, '');
// A picture (at most 10 MB of base64) goes with every message while the chat has one.
const MAX_BODY = 11 * 1024 * 1024;
// The service cuts off at 10 s, 20 s with a picture, and may ask Claude twice.
const TIMEOUT_MS = 45_000;

function secret() {
  const fromEnv = (process.env.LIGHTRAG_SHARED_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  const file = path.resolve(
    process.cwd(),
    process.env.LIGHTRAG_ENV_PATH || '../../memora-python-services/services/lightrag/.env',
  );
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*LIGHTRAG_SHARED_SECRET\s*=\s*(.*)\s*$/);
      if (m) return m[1].replace(/^(['"])(.*)\1$/, '$2').trim();
    }
  } catch {
    // no file: reported as secretLoaded=false by GET
  }
  return '';
}

const fail = (message, status) => NextResponse.json({statusCode: status, code: 'STUDIO_PROXY', message}, {status});

export async function GET() {
  try {
    const res = await fetch(BASE + '/health', {cache: 'no-store', signal: AbortSignal.timeout(5000)});
    return NextResponse.json({lightrag: res.ok ? 'UP' : 'HTTP ' + res.status, secretLoaded: !!secret()});
  } catch {
    return NextResponse.json({lightrag: 'OFFLINE', secretLoaded: !!secret()});
  }
}

export async function POST(req) {
  const key = secret();
  if (!key) return fail('Chưa có LIGHTRAG_SHARED_SECRET (env hoặc file .env của LightRAG).', 500);
  const body = await req.text();
  if (body.length > MAX_BODY) return fail('Yêu cầu quá lớn.', 413);
  try {
    const res = await fetch(BASE + '/v1/ring-design/analyze', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Memora-Lightrag-Secret': key},
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const raw = await res.text();
    let data;
    try { data = JSON.parse(raw); } catch { data = {statusCode: res.status, message: raw.slice(0, 300)}; }
    return NextResponse.json(data, {status: res.status});
  } catch (e) {
    return fail('Không kết nối được LightRAG tại ' + BASE + ' (' + (e.name || 'error') + ').', 502);
  }
}
