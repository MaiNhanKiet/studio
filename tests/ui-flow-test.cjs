// Toàn luồng: yêu cầu -> nhiều lần tạo ảnh (lưu) -> góc nhìn bỏ đá -> GLB -> kiểm tra lưới bằng engine thật -> gắn đá tự hút -> xuất file.
// Meshy được giả lập, không tốn credit. Chạy khi app ở cổng 3100: node tests/ui-flow-test.cjs
const {chromium}=require('playwright-core'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=process.env.STUDIO_URL||'http://127.0.0.1:3100',dir=path.join(__dirname,'.ui-qa');fs.mkdirSync(dir,{recursive:true});
const exe=['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find(fs.existsSync);
const glb=fs.readFileSync(path.join(__dirname,'fixtures','meshy-ring.glb'));
(async()=>{
 const browser=await chromium.launch({executablePath:exe,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});page.setDefaultTimeout(20000);
 const errors=[],posts=[],tasks={},reads={};page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 const draw=n=>page.evaluate(n=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.strokeStyle=['#c1a16a','#8fa5ad','#b98b80'][n%3];x.lineWidth=24;x.beginPath();x.ellipse(128,128,60+n*8,88,.4,0,7);x.stroke();return c.toDataURL('image/png').split(',')[1];},n);
 const imgs=[];for(let i=0;i<3;i++)imgs.push(Buffer.from(await draw(i),'base64'));
 const reply=(id,status)=>{const k=tasks[id].kind,is3d=k==='multi';return {id,type:is3d?'multi-image-to-3d':k==='concept'?'text-to-image':'image-to-image',status,progress:status==='SUCCEEDED'?100:40,input:{ai_model:tasks[id].model,generate_multi_view:k==='views'},output:status==='SUCCEEDED'?(is3d?{model_urls:{glb:'https://x/y.glb'}}:{image_urls:Array.from({length:k==='views'?3:1},(_,i)=>'https://x/'+i)}):null,consumed_credits:0};};
 await page.route('**/api/meshy**',async r=>{const q=r.request(),u=new URL(q.url()),a=u.searchParams.get('action'),id=u.searchParams.get('id');
  if(q.method()==='POST'){const b=q.postDataJSON(),t='qa-flow-task-'+(posts.length+1);posts.push(b);tasks[t]=b;return r.fulfill({json:reply(t,'PENDING')});}
  if(a==='task'&&tasks[id]){reads[id]=(reads[id]||0)+1;return r.fulfill({json:reply(id,'SUCCEEDED')});}
  if(a==='image'&&tasks[id])return r.fulfill({body:imgs[(posts.indexOf(tasks[id])+Number(u.searchParams.get('index')))%3],contentType:'image/png'});
  if(a==='asset'&&tasks[id])return r.fulfill({body:glb,contentType:'model/gltf-binary'});
  if(a==='config')return r.fulfill({json:{configured:true}});if(a==='balance')return r.fulfill({json:{balance:1000}});return r.abort();});
 const began=Date.now(),mark=n=>console.log(String(Math.round((Date.now()-began)/1000)).padStart(3)+'s',n);
 const btn=(name,exact=true)=>page.getByRole('button',{name,exact}),shot=async n=>{await page.evaluate(()=>scrollTo(0,0));await page.waitForTimeout(250);await page.screenshot({path:path.join(dir,n),fullPage:true});};
 const still=async n=>{await page.waitForTimeout(200);await page.screenshot({path:path.join(dir,n)});}; // không cuộn trang
 const note=page.locator('.studio-stage [role=status]').last();
 try{
  // Bước concept chỉ còn chat: LightRAG giả trả READY, mô tả hình dáng đi vào prompt.
  await page.route('**/api/ring-design',r=>r.request().method()==='GET'?r.fulfill({json:{lightrag:'UP',secretLoaded:true}}):r.fulfill({json:{statusCode:200,message:'OK',data:{status:'READY',restrictedTopics:[],multiMaterial:false,notice:null,questions:[],reply:'Đủ thông tin',spec:{},missingFields:[],summary:'Nhẫn hai dải xoắn mềm mại, tối giản.',meshyPrompt:'x',shapePrompt:'A ring of two intertwined soft bands, minimal',flags:{promptInjection:false},language:'vi',latencyMs:1,model:'fake'}}}));
  await page.goto(base,{waitUntil:'domcontentloaded'});await page.getByText('Meshy sẵn sàng',{exact:true}).waitFor();
  await page.evaluate(()=>sessionStorage.clear());
  // 1. Mô tả từ chat đi vào prompt; chất liệu, đá, kích thước không còn ở bước này
  assert.equal(await btn('Tạo ảnh concept').isDisabled(),true,'chưa có mô tả thì chưa tạo được');
  for(const gone of ['Bạc 925','1 viên chính'])assert.equal(await btn(gone).count(),0,'còn nút '+gone);
  await page.getByLabel('Tin nhắn mô tả hình dáng').fill('nhẫn hai dải xoắn');await btn('Gửi').click();await btn('Dùng mô tả này cho ảnh concept').click();
  await btn('Xem prompt gửi AI').click();const prompt=await page.getByTestId('final-prompt').textContent();
  for(const x of ['intertwined soft bands','925 sterling silver','Bare metal only','band width 4 mm','inner diameter 18 mm'])assert.ok(prompt.includes(x),'prompt thiếu '+x);assert.ok(prompt.length<=800);
  // 2. Tạo nhiều lần với cùng yêu cầu, mỗi lần là task mới
  for(let n=1;n<=2;n++){await btn('Tạo ảnh concept').click();await btn('Xác nhận').click();await page.getByText(n+' ảnh đã lưu',{exact:true}).waitFor();await btn('Chọn lần tạo '+n).waitFor();}
  assert.equal(posts[0].prompt,prompt);assert.notEqual(posts[0].requestId,posts[1].requestId);await shot('20-brief-attempts.png');
  mark('xong tạo ảnh');
  // 3. Tải lại trang vẫn còn ảnh và yêu cầu
  await page.reload({waitUntil:'domcontentloaded'});await page.getByText('2 ảnh đã lưu',{exact:true}).waitFor();await page.getByText('Đã dùng mô tả từ chat.',{exact:false}).waitFor();assert.ok(await page.getByAltText('Concept nhẫn đã chọn').evaluate(i=>i.decode().then(()=>i.naturalWidth===256)));
  mark('xong lưu/khôi phục');
  // 4. Góc nhìn bỏ đá; ảnh gốc có đá bị loại khỏi bộ dựng 3D
  await btn('Chọn lần tạo 1').click();await btn('Tạo nhiều góc nhìn').click();
  // Concept không còn đá theo mặc định: tự bật "bỏ đá" để vẫn thử nhánh này.
  const strip=page.getByRole('switch',{name:'Bỏ đá khỏi các góc'});if(!await strip.isChecked())await strip.click();assert.ok(await strip.isChecked());assert.ok(await page.getByRole('checkbox',{name:'Chọn ảnh 1',exact:true}).isDisabled());
  await btn(/^Tạo bộ góc ·/,false).click();await btn('Xác nhận').click();await btn('Tiếp tục dựng từ 3 ảnh').waitFor();
  assert.match(posts[2].prompt,/REMOVE every gemstone/);assert.ok(posts[2].prompt.endsWith('no props.'),'prompt góc nhìn bị cắt');assert.equal(posts[2].reference.taskId,'qa-flow-task-1');await shot('21-stripped-views.png');
  await page.reload({waitUntil:'domcontentloaded'});await page.getByText('2 ảnh đã lưu',{exact:true}).waitFor();await btn('Chọn lần tạo 1').click();await btn('Tạo nhiều góc nhìn').click();await btn('Tiếp tục dựng từ 3 ảnh').click();
  mark('xong góc nhìn');
  // 5. Dựng GLB
  await btn('Tạo mô hình GLB').click();await btn('Xác nhận').click();await page.getByRole('heading',{name:'3D Workspace'}).waitFor();await page.getByText('1 mesh ·',{exact:false}).waitFor();
  assert.deepEqual(posts[3].references,[0,1,2].map(index=>({taskId:'qa-flow-task-3',index})));
  mark('xong GLB');
  // 6. Engine Blender thật qua Tailscale
  await btn('Kiểm tra lưới').click();await page.getByText(/Lưới kín, không lỗi · 30\.000 tam giác/).waitFor({timeout:60000});
  await page.getByRole('tab',{name:'Mesh',exact:true}).click();const table=await page.getByTestId('measured').innerText();assert.match(table,/Lòng\s+18\.00 mm/);assert.match(table,/4 mm/);
  mark('xong engine thật');
  // 7. Gắn đá
  await btn('Gắn đá').click();await btn('Ruby').click();assert.equal(await btn('Ruby').getAttribute('aria-pressed'),'true');
  await page.locator('.studio-viewport').evaluate(e=>scrollTo(0,e.getBoundingClientRect().top+scrollY-90));await page.waitForTimeout(700);const box=await page.locator('.studio-viewport canvas').boundingBox(),good=[];let bad=null;
  const t0=Date.now();let moves=0;for(let y=.12;y<.5;y+=.055)for(let x=.36;x<.67;x+=.045){moves++;const p=[box.x+box.width*x,box.y+box.height*y];await page.mouse.move(...p);await page.waitForTimeout(22);const t=await note.innerText();if(/Bấm để gắn đá/.test(t))good.push({p,t});if(!bad&&/Lưu ý:/.test(t))bad={p,t};}
  console.log('rê chuột',moves,'điểm,',Math.round((Date.now()-t0)/moves),'ms/điểm');assert.ok(good.length>5,'không tìm thấy điểm gắn được: '+good.length);const top=good.find(g=>/Đỉnh nhẫn/.test(g.t))||good[0];
  await page.mouse.move(...top.p);await page.waitForTimeout(80);await still('22-ghost-ok.png');if(bad){await page.mouse.move(...bad.p);await page.waitForTimeout(80);await still('23-ghost-bad.png');}
  await page.mouse.move(...top.p);await page.mouse.down();await page.mouse.up();await page.getByText(/Đã gắn Ruby/).waitFor();await page.getByText('1/40 viên',{exact:false}).waitFor();
  // bấm lại đúng chỗ = chọn viên đó, đổi loại đá áp dụng ngay
  await still('24a-one-stone.png');const canvas=page.locator('.studio-viewport canvas');
  const findStone=async c=>{for(let r=0;r<=70;r+=7)for(let a=0;a<(r?10:1);a++){const p=[c[0]+Math.cos(a*.628)*r,c[1]+Math.sin(a*.628)*r];await page.mouse.move(...p);await page.waitForTimeout(35);if(await canvas.evaluate(e=>e.style.cursor)==='grab')return p;}throw Error('không tìm thấy viên đá');};
  const stone=await findStone(top.p);await page.mouse.down();await page.mouse.up();await page.getByText('Sửa GEM_SLOT_01').waitFor();await btn('Sapphire').click();await page.getByText('Đã cập nhật GEM_SLOT_01.').waitFor();
  // kéo sang chỗ hợp lệ khác
  const far=good.map(g=>({...g,d:Math.hypot(g.p[0]-top.p[0],g.p[1]-top.p[1])})).filter(g=>g.d>60).sort((a,b)=>a.d-b.d)[0];
  if(far){await page.mouse.move(...stone);await page.mouse.down();await page.mouse.move((stone[0]+far.p[0])/2,(stone[1]+far.p[1])/2,{steps:4});await page.mouse.move(...far.p,{steps:4});await page.waitForTimeout(120);await page.mouse.up();await page.getByText(/Đã di chuyển GEM_SLOT_01/).waitFor();}
  await btn('Gắn viên mới').click();let placed2=false;for(const g of good){await page.mouse.move(...g.p);await page.waitForTimeout(50);if(/Bấm để gắn đá/.test(await note.innerText())&&await canvas.evaluate(e=>e.style.cursor)==='copy'){await page.mouse.down();await page.mouse.up();placed2=true;break;}}assert.ok(placed2,'không còn chỗ cho viên thứ hai');await page.getByText('2/40 viên',{exact:false}).waitFor();await page.mouse.move(box.x+5,box.y+5);await still('24-stones.png');
  // khắc chữ và soundwave SVG ở mặt trong, tự căn giữa bản nhẫn
  const why={},pill=page.locator('.studio-control').getByText(/lớp$/),engrave=async(first=0)=>{const n=await pill.innerText();for(let y=.45;y<.9;y+=.04)for(let x=.36+first;x<.66;x+=.03){await page.mouse.click(box.x+box.width*x,box.y+box.height*y);for(let i=0;i<8;i++){await page.waitForTimeout(80);if(await pill.innerText()!==n){console.log('  khắc xong, từ chối trước đó:',JSON.stringify(why));return;}}const t=(await note.innerText()).slice(0,60);why[t]=(why[t]||0)+1;}throw Error('không khắc được: '+await note.innerText());};
  assert.equal(await pill.innerText(),'3 lớp');await btn('Khắc dấu').click();await page.getByRole('slider',{name:'Chiều rộng dấu khắc'}).fill('4');await page.evaluate(()=>scrollTo(0,0));await page.locator('.studio-viewport').evaluate(e=>scrollTo(0,e.getBoundingClientRect().top+scrollY-90));await page.waitForTimeout(500);Object.assign(box,await canvas.boundingBox());await engrave();
  await page.getByRole('combobox',{name:'Dạng dấu khắc'}).selectOption('SOUNDWAVE');await page.locator('input[type=file][accept^="image/svg"]').setInputFiles({name:'wave.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="80"><rect width="400" height="80" fill="white"/>'+Array.from({length:20},(_,i)=>`<rect x="${i*20+6}" y="${10+i%5*5}" width="8" height="${60-i%5*10}" fill="black"/>`).join('')+'</svg>')});await page.getByText('Đổi ảnh dấu khắc').waitFor();await engrave(.12);await still('26-engraving.png');
  mark('xong gắn/kéo đá/khắc');
  // 8. Xuất file
  const save=async name=>{const w=page.waitForEvent('download');await btn(name).click();return fs.readFileSync(await (await w).path());};
  const out=await save('Xuất GLB'),j=JSON.parse(out.subarray(20,20+out.readUInt32LE(12)).toString('utf8')),names=j.nodes.map(n=>n.name);
  for(const n of ['RING_ROOT','RING_BODY','GEM_SLOT_01','GEM_SETTING_01','GEMSTONE_01','GEM_SLOT_02','ENGRAVING_TEXT_01','ENGRAVING_SOUNDWAVE_02'])assert.ok(names.includes(n),'GLB thiếu '+n+': '+names);
  const slot=j.nodes.find(n=>n.name==='GEM_SLOT_01');assert.deepEqual(slot.children.map(i=>j.nodes[i].name),['GEM_SETTING_01','GEMSTONE_01']);
  await page.getByRole('tab',{name:'Scene',exact:true}).click();const meta=JSON.parse(await save('Metadata')),g1=meta.placements.find(p=>p.slot==='GEM_SLOT_01');
  assert.equal(meta.schema,'memora.ring.v2');assert.equal(meta.placements.length,4,'không khắc chồng');assert.equal(g1.stoneId,'SAPPHIRE');const wave=meta.placements.find(p=>p.type==='SOUNDWAVE');assert.equal(wave.widthMm,4);assert.equal(wave.heightMm,.8,'giữ tỷ lệ SVG');const R=Math.hypot(...g1.surfaceMm);assert.ok(R>9&&R<16,'bán kính bề mặt '+R);assert.equal(meta.requested.widthMm,4);
  const bin=out.subarray(28+out.readUInt32LE(12)),parent=j.nodes.find(n=>n.name==='RING_MODEL'),ks=(parent.scale||[1])[0]*1000,ts=(parent.translation||[0,0,0]).map(v=>v*1000);
  for(const n of j.nodes.filter(n=>/^ENGRAVING/.test(n.name))){const a=j.accessors[j.meshes[n.mesh].primitives[0].attributes.POSITION],v=j.bufferViews[a.bufferView],o=(v.byteOffset||0)+(a.byteOffset||0),st=v.byteStride||12;let far=0;for(let i=0;i<a.count;i++){const p=[0,4,8].map((c,k)=>bin.readFloatLE(o+i*st+c)*ks+ts[k]);far=Math.max(far,Math.hypot(p[0],p[1]));}const at=Math.hypot(...meta.placements.find(p=>p.node===n.name).surfaceMm.slice(0,2));console.log(' ',n.name,'điểm khắc r='+at.toFixed(2),'xa nhất r='+far.toFixed(2));assert.ok(far<at+.6,n.name+' tràn khỏi mặt trong');}
  // vị trí trong GLB (mét) phải trùng JSON (mm)
  const holder=j.nodes.find(n=>(n.children||[]).some(i=>j.nodes[i].name==='GEM_SLOT_01')),k=holder.scale?holder.scale[0]:1,t=holder.translation||[0,0,0];slot.translation.forEach((v,i)=>assert.ok(Math.abs((v*k+t[i])*1000-g1.positionMm[i])<.01,'lệch toạ độ GLB/JSON'));
  mark('xong xuất file');
  // 9. GLB còn sau khi tải lại
  // tải lại: mở lại đúng bước 4, đúng model, đủ đá và dấu khắc với số liệu y hệt
  await page.reload({waitUntil:'domcontentloaded'});await page.getByText('Đã khôi phục 4 viên đá và dấu khắc.').waitFor();await page.getByRole('tab',{name:'Scene',exact:true}).click();const again=JSON.parse(await save('Metadata'));assert.deepEqual(again.placements,meta.placements);assert.equal(again.material,meta.material);assert.equal(again.innerDiameterMm,meta.innerDiameterMm);
  await page.getByRole('tab',{name:/01\. Concept/}).click();await page.getByText('2 ảnh đã lưu',{exact:true}).waitFor();await page.getByRole('tab',{name:/03\. Dựng GLB/}).click();await page.getByText('GLB đã lưu (1)').waitFor();await btn('Mở').click();await page.getByText('1 mesh ·',{exact:false}).waitFor();
  await page.setViewportSize({width:390,height:844});for(const t of [/01\. Concept/,/02\. Góc nhìn/,/03\. Dựng GLB/,/04\. Cá nhân hóa/]){await page.getByRole('tab',{name:t}).click();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'mobile tràn ngang '+t);}
  await page.getByRole('tab',{name:/01\. Concept/}).click();await shot('25-brief-mobile.png');
  assert.equal(posts.length,4);assert.deepEqual(errors,[]);console.log('UI FLOW PASS · điểm gắn được:',good.length,'· hút:',[...new Set(good.map(g=>(g.t.match(/Tự hút: ([^.]+)/)||[])[1]).filter(Boolean))].join(', '),'· cảnh báo:',bad?.t||'-');
 }catch(e){console.error('UI FLOW FAIL',e.message,'| note:',await note.innerText().catch(()=>''),'| errors:',errors);await page.screenshot({path:path.join(dir,'flow-failure.png'),fullPage:true}).catch(()=>{});process.exitCode=1;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
