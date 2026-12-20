const {chromium}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base='http://127.0.0.1:3100',dir=path.join(__dirname,'.ui-qa');
fs.mkdirSync(dir,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function job(operation,source){const fd=new FormData();fd.append('operation',operation);fd.append('params','{}');if(source)fd.append('source_job',source);
 const r=await fetch(base+'/api/blender/jobs',{method:'POST',headers:{'X-Memora-Local':'1'},body:fd});let j=await r.json();assert.equal(r.status,202,JSON.stringify(j));
 for(let i=0;i<75;i++){await sleep(1000);const q=await fetch(base+'/api/blender/jobs/'+j.id);j=await q.json();if(j.status==='SUCCEEDED')return j;if(j.status==='FAILED')throw Error(j.error||'Blender failed');}throw Error('Blender timeout');}
function glbJson(data){assert.equal(data.toString('ascii',0,4),'glTF');return JSON.parse(data.subarray(20,20+data.readUInt32LE(12)).toString('utf8').trim());}
const exe=['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'].find(fs.existsSync);
(async()=>{
 const demo=process.env.REUSE_QA==='1'?await (await fetch(base+'/api/blender/jobs/5b00ba65517548c28d87cebff38a9122')).json():await job('demo');assert.equal(demo.report.after.mesh_count,1);const split=process.env.REUSE_QA==='1'?await (await fetch(base+'/api/blender/jobs/669b0584bf354aa990c92d824808aef9')).json():await job('separate_loose',demo.id);assert.equal(split.report.after.mesh_count,2);
 const glb=Buffer.from(await (await fetch(base+'/api/blender/jobs/'+split.id+'/file')).arrayBuffer());glbJson(glb);
 console.log('LIVE BLENDER DEMO + SEPARATE PASS',demo.id,split.id,split.report.after.parts.map(p=>p.name).join(', '));
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK3sAAAAASUVORK5CYII=','base64');
 const browser=await chromium.launch({executablePath:exe,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1,acceptDownloads:true});
 page.setDefaultTimeout(20000);
 let posts=0,forwarded=0;const counts={},kinds={},errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/meshy**',async route=>{
  const req=route.request(),u=new URL(req.url()),action=u.searchParams.get('action'),id=u.searchParams.get('id');
  if(req.method()==='POST'){posts++;const b=req.postDataJSON();const t='mock-task-'+posts;kinds[t]=b.kind;await sleep(800);return route.fulfill({json:{id:t,status:'PENDING'}});}
  if(action==='task'&&kinds[id]){counts[id]=(counts[id]||0)+1;const image=kinds[id]==='concept';return route.fulfill({json:{id,type:image?'text-to-image':'image-to-3d',status:counts[id]<2?'RUNNING':'SUCCEEDED',progress:counts[id]<2?42:100,input:{ai_model:image?'nano-banana-2-lite':'meshy-t2'},consumed_credits:0}});}
  if(action==='image'&&kinds[id]){await sleep(1000);return route.fulfill({body:png,contentType:'image/png'});}
  if(action==='asset'&&kinds[id]){await sleep(1000);return route.fulfill({body:glb,contentType:'model/gltf-binary'});}
  if(action==='config'||action==='balance')return route.continue();
  forwarded++;return route.abort();
 });
 try{
  await page.goto(base,{waitUntil:'domcontentloaded',timeout:45000});
  await page.getByText('Meshy sẵn sàng',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Tạo ảnh concept',exact:true}).click();
  await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
  const generation=page.locator('.studio-canvas').getByRole('status',{name:'Đang tạo ảnh concept'});
  await generation.waitFor();await generation.getByText('42%',{exact:true}).waitFor();
  await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(dir,'08-image-progress.png'),fullPage:true});
  await page.getByAltText('Concept nhẫn đã chọn',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Dựng từ 1 ảnh'}).click();
  await page.getByRole('button',{name:'Tạo mô hình GLB',exact:true}).click();
  await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
  const modelGen=page.locator('.studio-canvas').getByRole('status',{name:'Đang tạo mô hình GLB'});
  await modelGen.waitFor();await modelGen.getByText('42%',{exact:true}).waitFor();await page.screenshot({path:path.join(dir,'09-glb-progress.png'),fullPage:true});
  await page.getByRole('heading',{name:'3D Workspace'}).waitFor();await page.getByText('2 mesh ·',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Mặt nhẫn',exact:true}).click();
  await page.getByRole('combobox',{name:'Chế độ vật liệu'}).selectOption('gold');
  await page.getByRole('combobox',{name:'Preset ánh sáng'}).selectOption('jewelry');
  await page.getByRole('tab',{name:'Sáng',exact:true}).click();
  await page.getByRole('button',{name:'Tối',exact:true}).click();
  await page.getByRole('slider',{name:'Exposure'}).fill('0.85');
  await page.getByRole('button',{name:'Lưới tham chiếu',exact:true}).click();
  await page.evaluate(()=>window.scrollTo(0,0));await sleep(500);await page.screenshot({path:path.join(dir,'10-lighting.png'),fullPage:true});
  await page.getByRole('tab',{name:'Scene',exact:true}).click();
  const meshButtons=page.locator('[role=tabpanel] button[aria-label^="Chọn "]');await meshButtons.first().waitFor();assert.equal(await meshButtons.count(),2);
  const name=(await meshButtons.first().getAttribute('aria-label')).slice(5);const other=(await meshButtons.nth(1).getAttribute('aria-label')).slice(5);
  await meshButtons.first().click();assert.equal(await meshButtons.first().getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'Ẩn '+name,exact:true}).click();await page.getByRole('button',{name:'Hiện '+name,exact:true}).waitFor();
  await page.getByRole('button',{name:'Solo '+other,exact:true}).click();await page.getByRole('button',{name:'Thoát solo '+other,exact:true}).waitFor();
  await page.evaluate(()=>window.scrollTo(0,0));await sleep(500);await page.screenshot({path:path.join(dir,'11-scene-solo.png'),fullPage:true});
  // Export must ignore preview shading and hidden/solo flags.
  await page.getByRole('tab',{name:'Sửa',exact:true}).click();await page.getByRole('button',{name:'Vàng',exact:true}).click();
  await page.getByRole('combobox',{name:'Chế độ vật liệu'}).selectOption('wire');
  const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Xuất GLB',exact:true}).click();const download=await downloading;
  const exported=glbJson(fs.readFileSync(await download.path()));assert.equal(exported.nodes.filter(n=>n.mesh!==undefined).length,2,'all source meshes must export despite solo');assert.ok(exported.materials.some(m=>m.pbrMetallicRoughness?.metallicFactor===1||m.pbrMetallicRoughness?.metallicFactor===undefined));
  await page.goto(base+'/blender?job='+split.id,{waitUntil:'domcontentloaded',timeout:45000});
  await page.getByText('Engine online',{exact:true}).waitFor();const first=split.report.after.parts[0].name,second=split.report.after.parts[1].name;
  await page.getByRole('button',{name:'Ẩn '+first,exact:true}).waitFor();
  await page.getByRole('button',{name:'Ẩn '+first,exact:true}).click();
  await page.getByRole('button',{name:'Hiện '+first,exact:true}).waitFor();
  await page.getByRole('button',{name:'Solo '+second,exact:true}).click();
  await page.getByRole('button',{name:'Chọn '+second,exact:true}).click();
  await page.getByText('1 đã chọn',{exact:true}).waitFor();
  await page.getByRole('combobox',{name:'Chế độ vật liệu'}).selectOption('silver');await page.getByRole('button',{name:'Hiện tất cả',exact:true}).click();
  await page.evaluate(()=>window.scrollTo(0,0));await sleep(400);await page.screenshot({path:path.join(dir,'12-blender-outliner.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.getByText('Meshy sẵn sàng',{exact:true}).waitFor();await page.getByRole('button',{name:'Thử demo',exact:true}).click();await page.getByRole('heading',{name:'3D Workspace'}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'mobile overflow');await page.getByRole('tab',{name:'Scene',exact:true}).click();await page.getByText('Scene Outliner',{exact:true}).waitFor();await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(dir,'13-mobile-viewport.png'),fullPage:true});
  assert.equal(posts,2);assert.equal(forwarded,0);assert.deepEqual(errors,[]);
  console.log('VIEWPORT QA PASS: mocked AI progress and assets, actual 2-mesh Blender GLB, material/light/grid, scene select/hide/solo, export all meshes, Blender mapped layers, mobile, no real Meshy POST, no page errors');
 }catch(e){console.error('QA FAIL',e.message,'PAGE ERRORS',errors);await page.screenshot({path:path.join(dir,'viewport-failure.png'),fullPage:true}).catch(()=>{});process.exitCode=1;}finally{await browser.close();}
})().catch(e=>{console.error('QA FAILED',e.message);process.exitCode=1;});