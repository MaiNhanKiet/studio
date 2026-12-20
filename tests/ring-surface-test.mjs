// Chạy: node tests/ring-surface-test.mjs — không cần server, không gọi Meshy.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {RingSurface,evaluateStone,snapStone,placeStone,followCursor,evaluateFree,findRecess,fillRecess,undoFill,facetGeometry,settingGeometry} from '../components/ring-surface.js';
const near=(a,b,tol,msg)=>assert.ok(Math.abs(a-b)<=tol,`${msg}: ${a.toFixed(3)} ≠ ${b} ±${tol}`);
// Nhẫn ống: tiết diện chữ nhật, lỗ dọc trục z.
function tube(inner,wall,width,shift=0){const s=[[inner,-width/2],[inner+wall,-width/2],[inner+wall,width/2],[inner,width/2],[inner,-width/2]].map(([x,y])=>new THREE.Vector2(x,y));const g=new THREE.LatheGeometry(s,180);g.rotateX(Math.PI/2);g.translate(shift,0,0);return new THREE.Mesh(g);}
function loadGlb(file,only){
 const b=fs.readFileSync(file),n=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+n)),bin=b.subarray(28+n),out=[];
 const acc=i=>{const a=j.accessors[i],v=j.bufferViews[a.bufferView],size={5121:1,5123:2,5125:4,5126:4}[a.componentType],w={SCALAR:1,VEC3:3}[a.type],st=v.byteStride||size*w,o=(v.byteOffset||0)+(a.byteOffset||0),r=[];for(let k=0;k<a.count;k++)for(let c=0;c<w;c++){const p=o+k*st+c*size;r.push(a.componentType===5126?bin.readFloatLE(p):size===4?bin.readUInt32LE(p):size===2?bin.readUInt16LE(p):bin[p]);}return r;};
 const walk=(i,parent)=>{const d=j.nodes[i],m=new THREE.Matrix4();if(d.matrix)m.fromArray(d.matrix);else m.compose(new THREE.Vector3(...(d.translation||[0,0,0])),new THREE.Quaternion(...(d.rotation||[0,0,0,1])),new THREE.Vector3(...(d.scale||[1,1,1])));m.premultiply(parent);
  if(d.mesh!==undefined&&(!only||only.test(d.name)))for(const p of j.meshes[d.mesh].primitives){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(acc(p.attributes.POSITION),3));g.setIndex(acc(p.indices));g.applyMatrix4(m);out.push(new THREE.Mesh(g));}
  for(const c of d.children||[])walk(c,m);};
 for(const i of j.scenes[j.scene||0].nodes)walk(i,new THREE.Matrix4());return out;
}
const spec=(size,setting='PRONG_4',cut='round')=>({stone:'MOI',cut,size,setting});
{ // 1. Đo kích thước
 const s=new RingSurface([tube(9,1.8,4,.7)]);assert.ok(s.ok);assert.equal(s.axis,'z');near(s.center.x,.7,.02,'tâm lỗ');
 const mm=s.mmPerUnit(18),m=s.measure(mm);near(m.innerMm,18,.001,'lòng');near(m.widthMm,4,.05,'bản');near(m.thicknessMm,1.8,.05,'dày');
 // 2. Hợp lệ, sát mép, quá lớn
 const ok=evaluateStone(s,mm,spec(2),0,0);assert.ok(ok.ok,ok.reason);near(ok.normal.y,1,.001,'pháp tuyến');near(ok.point.y,10.8,.02,'bề mặt');near(ok.position.y,10.8+.8,.02,'tâm vành đá');
 assert.equal(evaluateStone(s,mm,spec(2),0,1.7).ok,false);assert.equal(evaluateStone(s,mm,spec(5,'FLUSH'),0,0).ok,false);assert.match(evaluateStone(s,mm,spec(2,'FLUSH'),0,0).reason,/dày 1\.8 mm/);
 // 3. Va chạm và giới hạn số đá
 const first={id:'a',...ok,spec:spec(2)};assert.match(evaluateStone(s,mm,spec(2),.1,0,[first]).reason,/Quá gần/);assert.ok(evaluateStone(s,mm,spec(2),.1,0,[first],[],'a').ok,'tự di chuyển viên của mình');
 // 4. Tự hút
 let q=snapStone(s,mm,spec(2),.05,.3);assert.equal(q.theta,0);assert.equal(q.label,'Đỉnh nhẫn');near(q.axial,0,.01,'giữa bản');
 const b={...evaluateStone(s,mm,spec(2),.6,0),id:'b',spec:spec(2)};q=snapStone(s,mm,spec(2),-.55,0,[b]);assert.equal(q.label,'Đối xứng');near(q.theta,-.6,1e-6,'đối xứng');
 const c={...evaluateStone(s,mm,spec(2),-.6,0),id:'c',spec:spec(2)};q=snapStone(s,mm,spec(2),1.75,0,[b,c]);assert.equal(q.label,'Cách đều');near(q.theta,1.8,1e-6,'cách đều');
 q=snapStone(s,mm,spec(2),.22,0,[first]);assert.equal(q.label,'Sát viên bên cạnh');assert.ok(evaluateStone(s,mm,spec(2),q.theta,q.axial,[first]).ok,'điểm sát bên phải gắn được');
 q=snapStone(s,mm,spec(2),1.2,0);assert.equal(q.theta,1.2);assert.equal(q.label,'Giữa bản nhẫn');
 // điểm hút bị chặn (dấu khắc ở đỉnh) thì lùi về đúng chỗ đang trỏ
 {const M=new THREE.Matrix4().makeBasis(ok.tangent,new THREE.Vector3(0,0,1),ok.normal).setPosition(ok.point).invert(),marks=[{inverse:M,w:.2,h:.2}],e=placeStone(s,mm,spec(1),.1,0,{marks});assert.ok(e.ok,e.reason);near(e.theta,.1,1e-9,'lùi về con trỏ');const t=placeStone(s,mm,spec(2),.05,0,{marks});assert.equal(t.ok,false);assert.equal(placeStone(s,mm,spec(2),.05,.3).label,'Đỉnh nhẫn');}
 // 5. Vùng khắc
 const M=new THREE.Matrix4().makeBasis(ok.tangent,new THREE.Vector3(0,0,1),ok.normal).setPosition(ok.point);assert.match(evaluateStone(s,mm,spec(2),0,0,[],[{inverse:M.invert(),w:4,h:1}]).reason,/dấu khắc/);
}
for(const axis of ['x','y','z']){const m=tube(9,2,4);if(axis==='x')m.geometry.rotateY(Math.PI/2);if(axis==='y')m.geometry.rotateX(Math.PI/2);const s=new RingSurface([m]);assert.equal(s.axis,axis,'trục '+axis);assert.ok(evaluateStone(s,1,spec(2),0,0).ok);}
for(const cut of ['round','oval','square']){const g=facetGeometry(cut,1),p=g.attributes.position,n=g.attributes.normal;let out=0;for(let i=0;i<p.count;i++)if(new THREE.Vector3().fromBufferAttribute(p,i).add(new THREE.Vector3(0,.2,0)).dot(new THREE.Vector3().fromBufferAttribute(n,i))>0)out++;assert.ok(out/p.count>.98,'mặt đá '+cut+' phải hướng ra ngoài '+out/p.count);for(const t of ['PRONG_4','FLUSH'])assert.ok(settingGeometry(spec(2,t,cut),1,.8,.1).attributes.position.count>100);}
const band='../../memora-3d/BAND_001_FREE_ZONE/BAND_001_FREE_ZONE.glb';
if(fs.existsSync(band)){const s=new RingSurface(loadGlb(band,/^RING_BODY/)),m=s.measure(s.mmPerUnit(18));console.log('BAND_001 (thật: bản 7, dày 2.5):',m);near(m.widthMm,7,.1,'BAND_001 bản');near(m.thicknessMm,2.5,.05,'BAND_001 dày');near(s.radius*2000,18,.05,'BAND_001 lòng');}
for(const t of ['SIGNET_001_FP','SIGNET_003_FP','BAR_001_SW','BYPASS_001_SW']){const f=`../../memora-3d/${t}/${t}.glb`;if(!fs.existsSync(f))continue;const s=new RingSurface(loadGlb(f,/^RING_|^ENGRAVE/));console.log(t,s.ok?`trục ${s.axis}, lòng đo ${(s.radius*2000).toFixed(2)} mm (nếu GLB theo mét)`:'KHÔNG NHẬN RA LỖ');}
const job=fs.existsSync('.blender-jobs')&&fs.readdirSync('.blender-jobs').map(d=>`.blender-jobs/${d}/input.glb`).find(f=>f.includes('ddd5')&&fs.existsSync(f));
if(job){const meshes=loadGlb(job);let t=performance.now();const s=new RingSurface(meshes);const build=performance.now()-t;assert.ok(s.ok);const mm=s.mmPerUnit(18);t=performance.now();let good=0,why={};for(let i=0;i<72;i++){const th=i/72*Math.PI*2-Math.PI,e=placeStone(s,mm,spec(1.5),th,s.mid(th));e.ok?good++:why[e.reason]=(why[e.reason]||0)+1;}console.log('Meshy thật:',{axis:s.axis,build_ms:Math.round(build),check_ms:+((performance.now()-t)/72).toFixed(1)},s.measure(mm),'gắn được',good+'/72',why);}
{ // Lấp lõm + gắn đá mắt trên nhẫn cá heo do Meshy tạo
 const [m]=loadGlb('tests/fixtures/dolphin-ring.glb'),g=m.geometry;g.computeVertexNormals();const raw=g.attributes.position.array.slice();let s=new RingSurface([m]);const mm=s.mmPerUnit(18),R=s.radius;
 const open=()=>{const e=new Map(),p=g.attributes.position,k=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*1e6)).join(),x=g.index;for(let i=0;i<x.count;i+=3){const v=[0,1,2].map(j=>x.getX(i+j));for(let j=0;j<3;j++){const q=[v[j],v[(j+1)%3]].sort((a,b)=>a-b).join();e.set(q,(e.get(q)||0)+1);}}return e.size;};const edges=open();
 assert.equal(findRecess(s,mm,Math.PI,0),null,'thân dưới phẳng thì không lấp');const r=findRecess(s,mm,0,1/mm);near(r.depthMm,1.94,.1,'độ sâu');const chin=s.point(.96,0,'INNER').rho,f=fillRecess(s,mm,r);assert.ok(f.moved>1000);{const P=g.attributes.position.array;let deep=0;for(let i=0;i<P.length;i+=3)if(Math.hypot(P[i]-raw[i],P[i+1]-raw[i+1],P[i+2]-raw[i+2])*mm>1e-3)deep=Math.max(deep,Math.hypot(P[i]-raw[i],P[i+1]-raw[i+1],P[i+2]-raw[i+2])*mm);assert.ok(deep<2.1,'dời quá xa '+deep);}s=new RingSurface([m]);near(s.radius,R,1e-4,'lòng nhẫn giữ nguyên');near(s.point(.96,0,'INNER').rho,chin,.02/mm,'cằm giữ nguyên');assert.equal(open(),edges,'lưới giữ nguyên cấu trúc');
 let spike=0;for(let d=-54;d<53;d+=1){const v=[];for(let a=-.3;a<=.31;a+=.1){const y=s.point(d*Math.PI/180,a/mm,'INNER');if(y)v.push(y.rho*mm);}spike=Math.max(spike,Math.max(...v)-Math.min(...v));}assert.ok(spike<.12,'gai '+spike);assert.equal(findRecess(s,mm,0,0),null,'lấp hết');
 undoFill(f.undo);assert.deepEqual(g.attributes.position.array,raw,'hoàn tác');s=new RingSurface([m]);
 const o=s.center.clone().add(new THREE.Vector3(-6.85/mm,10.12/mm,0)),eye=s.mirror(o.clone().addScaledVector(s.a,-2.4/mm),s.a.clone().negate(),2/mm);assert.ok(eye);const sp=spec(1,'FLUSH'),e=evaluateFree(s,mm,sp,eye.point,eye.normal);assert.ok(e.ok,e.reason);const t=s.mirror(e.point,e.hitNormal,1/mm),e2=evaluateFree(s,mm,sp,t.point,t.normal,{placed:[{id:'a',point:e.point,spec:sp}]});assert.ok(e2.ok,e2.reason);near(e.axial*mm,-e2.axial*mm,.1,'hai mắt đối xứng');
 // Gắn tự do: mọi điểm trên bề mặt đều đặt được, đá nằm đúng chỗ trỏ (hút tối đa 0,8 mm)
 let n=0,warned=0,far=0,off=0;const P=s.tri;for(let t=0;t<s.count;t+=37){const c=new THREE.Vector3(s.mid3[t*3],s.mid3[t*3+1],s.mid3[t*3+2]);for(const snap of [false,true]){const q=followCursor(s,mm,spec(1.5),c,s.normal(t),{snap});n++;assert.ok(q.ok,q.reason);assert.ok(Number.isFinite(q.position.x)&&Number.isFinite(q.embed));if(q.warn.length)warned++;const d=q.point.distanceTo(c)*mm;snap?far=Math.max(far,d):off=Math.max(off,d);}}
 assert.equal(off,0);assert.ok(far<=.8+1e-6);console.log('gắn tự do:',n+'/'+n,'· có cảnh báo',warned,'· hút xa nhất',far.toFixed(2),'mm');
}
console.log('RING SURFACE PASS');
