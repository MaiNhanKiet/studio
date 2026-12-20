const {chromium}=require('playwright-core');
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const base='http://127.0.0.1:3100',dir=path.join(__dirname,'.ui-qa');fs.mkdirSync(dir,{recursive:true});
const exe=['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'].find(fs.existsSync);
const glb=fs.readFileSync('.blender-jobs/669b0584bf354aa990c92d824808aef9/result.glb');
(async()=>{
 const browser=await chromium.launch({executablePath:exe,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(20000);
 const errors=[],posts=[],tasks={},reads={},indexes=[];page.on('pageerror',e=>errors.push(e.message));
 const img=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=320;c.height=320;const x=c.getContext('2d');x.fillStyle='#eef1f0';x.fillRect(0,0,320,320);x.strokeStyle='#c1a16a';x.lineWidth=28;x.beginPath();x.ellipse(160,160,90,110,.5,0,Math.PI*2);x.stroke();return c.toDataURL('image/png').split(',')[1];}),'base64');
 const mockTask=(id,status,progress)=>({id,type:tasks[id].kind==='multi'?'multi-image-to-3d':tasks[id].kind==='image'?'image-to-3d':'image-to-image',status,progress,input:{ai_model:tasks[id].model,generate_multi_view:tasks[id].kind==='views'},output:status==='SUCCEEDED'?(['multi','image'].includes(tasks[id].kind)?{model_urls:{glb:'https://assets.example/test.glb'}}:{image_urls:Array.from({length:tasks[id].kind==='views'?3:1},(_,i)=>'https://assets.example/'+i+'.png')}):null,consumed_credits:0});
 await page.route('**/api/meshy**',async r=>{
  const req=r.request(),u=new URL(req.url()),action=u.searchParams.get('action'),id=u.searchParams.get('id');
  if(req.method()==='POST'){const b=req.postDataJSON(),t='qa-multi-task-'+(posts.length+1);posts.push(b);tasks[t]=b;return r.fulfill({json:mockTask(t,'PENDING',0)});}
  if(action==='task'&&tasks[id]){reads[id]=(reads[id]||0)+1;return r.fulfill({json:mockTask(id,reads[id]===1?'IN_PROGRESS':'SUCCEEDED',reads[id]===1?45:100)});}
  if(action==='image'&&tasks[id]){indexes.push([id,Number(u.searchParams.get('index'))]);return r.fulfill({body:img,contentType:'image/png'});}
  if(action==='asset'&&tasks[id])return r.fulfill({body:glb,contentType:'model/gltf-binary'});
  if(action==='config')return r.fulfill({json:{configured:true}});
  if(action==='balance')return r.fulfill({json:{balance:1000}});
  return r.abort();
 });
 try{
  await page.goto(base,{waitUntil:'domcontentloaded',timeout:45000});
  await page.getByText('Meshy sẵn sàng',{exact:true}).waitFor();
  await page.locator('input[type=file][accept="image/png,image/jpeg,image/webp"]').first().setInputFiles({name:'reference.png',mimeType:'image/png',buffer:img});
  await page.getByAltText('Concept nhẫn đã chọn').waitFor();
  await page.getByRole('button',{name:'Tạo lại từ ảnh đã chọn',exact:true}).click();
  await page.getByRole('button',{name:/Tạo lại ảnh ·/}).click();await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
  await page.getByRole('status',{name:'Đang tạo ảnh concept'}).waitFor();
  await page.getByText('Concept đã sẵn sàng. Tạo thêm góc nhìn hoặc dựng từ một ảnh.',{exact:true}).waitFor();
  assert.equal(posts[0].kind,'reimage');assert.ok(posts[0].reference.data.startsWith('data:image/png;base64,'));assert.ok(posts[0].requestId);
  await page.getByRole('button',{name:'Tạo nhiều góc nhìn',exact:true}).click();
  await page.getByRole('heading',{name:'Tạo nhiều góc nhìn',exact:true}).waitFor();
  await page.getByRole('button',{name:/^Tạo bộ góc ·/}).click();await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
  const status=page.getByRole('status',{name:'Đang tạo góc nhìn'});await status.getByText('45%',{exact:true}).waitFor();await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(dir,'14-multiview-progress.png'),fullPage:true});
  await page.getByText('Đã tải 3 góc nhìn. Kiểm tra thiết kế và chọn ảnh để dựng 3D.',{exact:true}).waitFor();
  assert.equal(posts[1].kind,'views');assert.equal(posts[1].reference.taskId,'qa-multi-task-1');assert.deepEqual(indexes.filter(x=>x[0]==='qa-multi-task-2').map(x=>x[1]),[0,1,2]);
  await page.getByRole('button',{name:'Đặt mặt trước',exact:true}).nth(1).click();await page.getByRole('checkbox',{name:'Chọn ảnh 2',exact:true}).check();await page.getByRole('checkbox',{name:'Chọn ảnh 4',exact:true}).check();
  await page.getByRole('combobox',{name:'Góc nhìn ảnh 2',exact:true}).selectOption('left');
  await page.getByRole('combobox',{name:'Góc nhìn ảnh 4',exact:true}).selectOption('back');
  await page.getByRole('button',{name:'Tạo lại ảnh 2',exact:true}).click();await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
  await page.getByText('Đã tải 1 góc nhìn. Kiểm tra thiết kế và chọn ảnh để dựng 3D.',{exact:true}).waitFor();
  assert.equal(posts[2].kind,'angle');assert.ok(posts[2].requestId);assert.match(posts[2].prompt,/left side elevation/);
  await page.getByRole('checkbox',{name:'Chọn ảnh 5',exact:true}).check();assert.ok(await page.getByRole('checkbox',{name:'Chọn ảnh 1',exact:true}).isDisabled());
  await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(dir,'15-multiview-gallery.png'),fullPage:true});
  await page.getByRole('button',{name:'Tiếp tục dựng từ 4 ảnh',exact:true}).click();
  await page.getByRole('heading',{name:'Chuyển ảnh thành GLB',exact:true}).waitFor();
  assert.equal(await page.getByRole('combobox',{name:/Model 3D/}).inputValue(),'meshy-7.5');assert.equal(await page.getByRole('combobox',{name:/Model 3D/}).locator('option').count(),4);
  await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(dir,'16-multiview-model.png'),fullPage:true});
  await page.getByRole('button',{name:'Tạo mô hình GLB',exact:true}).click();await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
  await page.getByRole('heading',{name:'3D Workspace',exact:true}).waitFor();await page.getByText('2 mesh ·',{exact:false}).waitFor();
  assert.equal(posts.length,4);assert.equal(posts[3].kind,'multi');assert.deepEqual(posts[3].references,[{taskId:'qa-multi-task-2',index:1},{taskId:'qa-multi-task-2',index:0},{taskId:'qa-multi-task-2',index:2},{taskId:'qa-multi-task-3',index:0}]);assert.deepEqual(errors,[]);
  await page.setViewportSize({width:390,height:844});await page.getByRole('tab',{name:/02\. Góc nhìn/}).click();await page.getByRole('heading',{name:'Multi-view gallery',exact:true}).waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'mobile overflow');await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(dir,'17-multiview-mobile.png'),fullPage:true});
  console.log('MULTIVIEW UI PASS: reference upload, regenerate concept, progress, three separate generated views, regenerate individual view, max 4 selection, front-first ordered payload, 3D editor, mobile, zero real Meshy POST, no page errors');
 }catch(e){console.error('UI FAIL',e.message,'PAGE ERRORS',errors);await page.screenshot({path:path.join(dir,'multiview-failure.png'),fullPage:true}).catch(()=>{});process.exitCode=1;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});