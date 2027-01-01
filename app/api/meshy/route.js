import { NextResponse } from 'next/server';
import {createHash} from 'node:crypto';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const base='https://api.meshy.ai/openapi/v2';
const models=new Set(['meshy-6-lite','meshy-6','meshy-7.1','meshy-7.5','meshy-t2','meshy-t2.5','meshy-t3-preview']);
const images=new Set(['nano-banana','nano-banana-2-lite','nano-banana-2','nano-banana-2-1','nano-banana-pro','gpt-image-2']);
const terminal=new Set(['SUCCEEDED','FAILED','CANCELED','CANCELLED','EXPIRED']);
const guards=globalThis.__memoraMeshyGuards ||= new Map();
const hash=s=>createHash('sha256').update(s).digest('hex');
function keyFor(req){return (req.headers.get('x-meshy-key')||process.env.MESHY_API_KEY||'').trim();}
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
function error(e){return NextResponse.json({error:e.message||'Unknown error'},{status:e.status||502});}
function validId(id){return typeof id==='string'&&/^[a-zA-Z0-9_-]{8,100}$/.test(id);}
async function upstream(req,path,body){
 const key=keyFor(req);if(!key)fail('Chưa có Meshy API key.',401);
 const res=await fetch(base+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',signal:AbortSignal.timeout(90000)});
 const raw=await res.text();let d;try{d=JSON.parse(raw);}catch{d={message:raw.slice(0,500)};}
 if(!res.ok)fail(d.error?.message||d.message||(typeof d.error==='string'?d.error:null)||'Meshy HTTP '+res.status,res.status);
 return d;
}
function getTask(req,id){if(!validId(id))fail('Task ID không hợp lệ.');return upstream(req,'/tasks/'+encodeURIComponent(id));}
function getGuard(req){const k=hash(keyFor(req));if(!guards.has(k))guards.set(k,{busy:false,last:0,active:null,cache:new Map()});return guards.get(k);}
async function create(req,path,body,identity=body,nonce=''){
 if(!keyFor(req))fail('Chưa có Meshy API key.',401);
 const g=getGuard(req), fingerprint=hash(path+JSON.stringify(identity)+nonce);
 if(g.busy)fail('Một yêu cầu đang được gửi. Không bấm lại.',409);
 g.busy=true;
 try{
  const saved=g.cache.get(fingerprint);
  if(saved&&Date.now()-saved.time<3600000){
   try{const old=await getTask(req,saved.id);if(!['FAILED','CANCELED','CANCELLED','EXPIRED'].includes(old.status)){return {...old,reused:true};}}catch(e){if(e.status!==404)throw e;}
   g.cache.delete(fingerprint);
  }
  if(g.active){const task=await getTask(req,g.active);if(!terminal.has(task.status))fail('Đang có task chạy: '+g.active,409);g.active=null;}
  if(Date.now()-g.last<10000)fail('Chờ 10 giây giữa hai lượt tạo.',429);
  g.last=Date.now();
  const result=await upstream(req,path,body);
  const id=result.id||result.result;
  if(typeof id==='string'){g.active=id;g.cache.set(fingerprint,{id,time:Date.now()});if(g.cache.size>100)g.cache.delete(g.cache.keys().next().value);}
  return result;
 }finally{g.busy=false;}
}
function promptFor(b){const p=typeof b.prompt==='string'?b.prompt.trim():'';if(!p||p.length>800)fail('Prompt phải có 1–800 ký tự.');return p;}
function imageFor(b){if(validId(b.inputTaskId))return {input_task_id:b.inputTaskId};if(typeof b.image==='string'&&/^data:image\/(png|jpeg|webp);base64,/.test(b.image)&&b.image.length<=28000000)return {image_url:b.image};fail('Cần chọn ảnh PNG, JPG, WebP (≤20 MB) hoặc task ảnh thành công.');}
const multiModels=new Set(['meshy-6-lite','meshy-6','meshy-7.1','meshy-7.5']);
function validImageData(s){return typeof s==='string'&&s.length<=28000000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(s);}
async function resolveImage(req,ref){
 if(!ref||typeof ref!=='object')fail('Thiếu ảnh tham chiếu.');
 if(validImageData(ref.data))return ref.data;
 if(!validId(ref.taskId)||!Number.isInteger(ref.index)||ref.index<0||ref.index>3)fail('Ảnh tham chiếu không hợp lệ.');
 const t=await getTask(req,ref.taskId);
 if(t.status!=='SUCCEEDED'||!['text-to-image','image-to-image'].includes(t.type))fail('Task ảnh chưa hoàn thành hoặc không hợp lệ.');
 const u=(t.output?.image_urls||t.image_urls||[])[ref.index];
 if(typeof u!=='string'||!u.startsWith('https://'))fail('Không tìm thấy ảnh trong task. Có thể ảnh đã hết hạn.');
 return u;
}
function nonceFor(b){if(b.requestId===undefined)return '';if(typeof b.requestId!=='string'||! /^[a-zA-Z0-9-]{8,80}$/.test(b.requestId))fail('Request ID không hợp lệ.');return b.requestId;}
export async function GET(req){
 try{
  const q=new URL(req.url).searchParams, action=q.get('action');
  if(action==='config')return NextResponse.json({configured:!!process.env.MESHY_API_KEY});
  if(action==='balance')return NextResponse.json(await upstream(req,'/balance'));
  const id=q.get('id'),t=await getTask(req,id);
  if(action==='task')return NextResponse.json(t);
  if(action==='asset'||action==='image'){
   const index=Math.max(0,Math.min(9,Number(q.get('index'))||0));
   const url=action==='asset'?(t.output?.model_urls?.glb||t.model_urls?.glb):(t.output?.image_urls||t.image_urls||[])[index];
   if(t.status!=='SUCCEEDED'||!url)fail('Asset chưa sẵn sàng.',409);
   const u=new URL(url);if(u.protocol!=='https:')fail('Asset URL không hợp lệ.');
   const res=await fetch(u,{cache:'no-store',signal:AbortSignal.timeout(120000)});if(!res.ok)fail('Không tải được asset: '+res.status,502);
   return new Response(res.body,{headers:{'Content-Type':action==='asset'?'model/gltf-binary':(res.headers.get('content-type')||'image/png'),'Content-Disposition':action==='asset'?'attachment; filename="memora-'+id+'.glb"':'inline','Cache-Control':'no-store'}});
  }fail('Action không hợp lệ.');
 }catch(e){return error(e);}
}
export async function POST(req){
 try{
  const b=await req.json();
  const nonce=nonceFor(b);
  if(b.kind==='concept'){
   if(!images.has(b.model))fail('Model ảnh không hỗ trợ.');
   // With the "Hình trên nhẫn" pictures of the shape chat as references (1 to 3).
   if(b.references!==undefined){
    if(!Array.isArray(b.references)||b.references.length<1||b.references.length>3)fail('Gửi từ 1 đến 3 ảnh tham chiếu.');
    const urls=await Promise.all(b.references.map(r=>resolveImage(req,r)));
    return NextResponse.json(await create(req,'/image-to-image',{ai_model:b.model,prompt:promptFor(b),background:'transparent',aspect_ratio:'1:1',reference_image_urls:urls},{kind:'concept',model:b.model,prompt:promptFor(b),references:hash(urls.join('|'))},nonce));
   }
   return NextResponse.json(await create(req,'/text-to-image',{ai_model:b.model,prompt:promptFor(b),background:'transparent',aspect_ratio:'1:1'},undefined,nonce));
  }
  if(['reimage','views','angle'].includes(b.kind)){
   if(!images.has(b.model))fail('Model ảnh không hỗ trợ.');
   const ref=b.reference;
   const body={ai_model:b.model,prompt:promptFor(b),background:'transparent',reference_image_urls:[await resolveImage(req,ref)]};
   if(b.kind==='views')body.generate_multi_view=true;else body.aspect_ratio='1:1';
   return NextResponse.json(await create(req,'/image-to-image',body,{kind:b.kind,model:b.model,prompt:body.prompt,reference:ref},nonce));
  }
  if(b.kind==='multi'){
   if(!multiModels.has(b.model))fail('Multi-Image cần model Standard: Meshy 6 Lite, 6, 7.1 hoặc 7.5.');
   if(!Array.isArray(b.references)||b.references.length<2||b.references.length>4)fail('Chọn từ 2 đến 4 ảnh, mặt trước ở đầu.');
   if(new Set(b.references.map(r=>JSON.stringify(r))).size!==b.references.length)fail('Không gửi ảnh trùng.');
   const body={ai_model:b.model,image_urls:await Promise.all(b.references.map(r=>resolveImage(req,r))),should_texture:b.texture===true,target_formats:['glb'],should_remesh:b.remesh!==false};
   if(body.should_remesh)Object.assign(body,{topology:'triangle',target_polycount:Math.min(300000,Math.max(100,Math.round(Number(b.polycount)||30000)))});
   if(body.should_texture)Object.assign(body,{texture_model:'meshy-7',texture_resolution:'2k',enable_pbr:b.pbr===true});
   return NextResponse.json(await create(req,'/multi-image-to-3d',body,{kind:b.kind,model:b.model,references:b.references,texture:body.should_texture,pbr:body.enable_pbr,remesh:body.should_remesh,polycount:body.target_polycount},nonce));
  }
  if(b.kind==='split'){
   const t=await getTask(req,b.inputTaskId);
   if(t.status!=='SUCCEEDED'||!['image-to-3d','multi-image-to-3d','text-to-3d'].includes(t.type)||String(t.input?.ai_model||'').startsWith('meshy-t'))fail('Auto Split chỉ hỗ trợ model Standard đã thành công.');
   const body={input_task_id:b.inputTaskId,mode:'by_parts',prompt:promptFor(b),target_formats:['glb'],layout:'assembled',keep_texture:true,connectors:false};
   return NextResponse.json(await create(req,'/print/split',body));
  }
  if(!models.has(b.model)||!['text','image'].includes(b.kind))fail('Model hoặc loại task không hợp lệ.');
  const body={ai_model:b.model,should_texture:b.texture===true,target_formats:['glb']};
  if(body.should_texture)Object.assign(body,{texture_model:'meshy-7',texture_resolution:'2k',enable_pbr:b.pbr===true});
  if(b.model.startsWith('meshy-t')){
   const max=b.model==='meshy-t2'?15000:30000;
   body.target_polycount=Math.min(max,Math.max(100,Math.round(Number(b.polycount)||10000)));
   if(b.model==='meshy-t3-preview')body.topology='triangle';
  }
  if(b.kind==='text')body.prompt=promptFor(b);else if(b.reference)body.image_url=await resolveImage(req,b.reference);else Object.assign(body,imageFor(b));
  return NextResponse.json(await create(req,b.kind==='text'?'/text-to-3d':'/image-to-3d',body,b.reference?{kind:b.kind,model:b.model,reference:b.reference,texture:body.should_texture,pbr:body.enable_pbr,polycount:body.target_polycount,topology:body.topology}:body,nonce));
 }catch(e){return error(e);}
}