const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const original=fs.readFileSync('app/api/meshy/route.js','utf8');
 const code=original.replace("import { NextResponse } from 'next/server';","const NextResponse={json:(d,o={})=>Response.json(d,o)};");
 const route=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const calls=[],tasks={},now=Date.now;let clock=now();Date.now=()=>clock;
 const task='reference-task-01';tasks[task]={id:task,status:'SUCCEEDED',type:'image-to-image',output:{image_urls:['https://assets.example/front.png','https://assets.example/side.png','https://assets.example/back.png']}};
 const realFetch=global.fetch;
 global.fetch=async(url,opts={})=>{
  const u=new URL(url),path=u.pathname.replace('/openapi/v2','');
  if(opts.method==='POST'){const body=JSON.parse(opts.body),id='created-task-'+(calls.length+1);calls.push({path,body});tasks[id]={id,status:'SUCCEEDED',type:path==='/image-to-image'?'image-to-image':'multi-image-to-3d',output:{image_urls:['https://assets.example/result.png']}};return Response.json({id,status:'PENDING'},{status:202});}
  if(path.startsWith('/tasks/'))return Response.json(tasks[path.split('/').pop()]||{message:'not found'},{status:tasks[path.split('/').pop()]?200:404});
  throw Error('Unexpected mock URL '+path);
 };
 const ref=i=>({taskId:task,index:i});
 async function send(body){clock+=11000;const r=await route.POST(new Request('http://localhost/api/meshy',{method:'POST',headers:{'Content-Type':'application/json','x-meshy-key':'mock-only-not-real'},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()};}
 try{
  const view={kind:'views',model:'nano-banana-2-lite',prompt:'Same ring, different views',reference:ref(1)};
  let res=await send(view);assert.equal(res.status,200,JSON.stringify(res.body));assert.equal(calls[0].path,'/image-to-image');assert.equal(calls[0].body.generate_multi_view,true);assert.ok(!('aspect_ratio'in calls[0].body));assert.deepEqual(calls[0].body.reference_image_urls,['https://assets.example/side.png']);
  res=await send(view);assert.equal(res.body.reused,true);assert.equal(calls.length,1);
  res=await send({...view,requestId:'fresh-variant-01'});assert.equal(res.status,200);assert.equal(calls.length,2);
  res=await send({kind:'angle',model:'nano-banana-2-lite',prompt:'Top view',reference:ref(0)});assert.equal(res.status,200);assert.equal(calls[2].body.aspect_ratio,'1:1');assert.ok(!calls[2].body.generate_multi_view);
  const multi={kind:'multi',model:'meshy-7.5',references:[ref(2),ref(0),ref(1)],texture:true,pbr:true,remesh:true,polycount:30000};
  res=await send(multi);assert.equal(res.status,200,JSON.stringify(res.body));assert.equal(calls[3].path,'/multi-image-to-3d');assert.deepEqual(calls[3].body.image_urls,['https://assets.example/back.png','https://assets.example/front.png','https://assets.example/side.png']);assert.equal(calls[3].body.target_polycount,30000);assert.equal(calls[3].body.texture_model,'meshy-7');assert.equal(calls[3].body.enable_pbr,true);assert.deepEqual(calls[3].body.target_formats,['glb']);
  for(const body of [{...multi,model:'meshy-t2'},{...multi,references:[ref(0)]},{...multi,references:[ref(0),ref(0)]},{...multi,references:[ref(0),ref(1),ref(2),ref(3),ref(4)]},{...multi,references:[ref(0),ref(9)]}])assert.equal((await send(body)).status,400);
  assert.equal(calls.length,4);
  res=await send({kind:'image',model:'meshy-t2',reference:ref(2),texture:false,polycount:10000});assert.equal(res.status,200);assert.equal(calls[4].body.image_url,'https://assets.example/back.png');assert.equal(calls[4].body.target_polycount,10000);
  console.log('API MULTIVIEW PASS: real route logic with mocked upstream, exact indexed refs, 2-4 limit, dedup/fresh, front order, model restriction, legacy single path, zero paid calls');
 }finally{global.fetch=realFetch;Date.now=now;}
})().catch(e=>{console.error(e);process.exitCode=1;});
