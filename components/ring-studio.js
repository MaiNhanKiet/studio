'use client';
import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {DecalGeometry} from 'three/addons/geometries/DecalGeometry.js';
import {Box, Gem, Type, RotateCcw, Download, Trash2, MousePointer2, ScanLine, Layers, Upload, SlidersHorizontal, CircleHelp, RotateCw} from 'lucide-react';
import {Button,Pill,Field,Disclosure,Tabs} from './studio-ui';
import {Sun,Eye,Focus} from 'lucide-react';
import {VIEW_DEFAULTS,createViewRig,applyViewRig,previewMaterial,cameraView,disposeRig} from './viewport-utils';
import {ViewToolbar,LightingPanel,SceneRow} from './viewport-ui';
import {Toggle} from './studio-ui';
import {PaintBucket,Ruler,Undo2} from 'lucide-react';
import {STONES,stoneOf,CUTS,SIZE,SETTINGS,MAX_STONES} from './stone-catalog';
import {cleanBrief} from './ring-brief';
import {RingSurface,axisVector,evaluateStone,followCursor,evaluateFree,findRecess,fillRecess,undoFill,facetGeometry,settingGeometry,stoneRadius} from './ring-surface';

const metals={silver:'#dce5e9',gold:'#e5b85f',rose:'#d7a19a',platinum:'#c7d3dc'};
const roles=['BODY','SETTING','GEM','OTHER'];
function download(data,name,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function dispose(o){o.traverse(x=>{x.geometry?.dispose();if(x.material)(Array.isArray(x.material)?x.material:[x.material]).forEach(m=>m.dispose());});}
function labelMaterial(tone){return new THREE.MeshStandardMaterial({color:metals[tone]||metals.silver,metalness:1,roughness:.22});}
function meshStats(m){const g=m.geometry;return {id:m.userData.memoraId,name:m.name,vertices:g.attributes.position?.count||0,faces:Math.floor((g.index?.count||g.attributes.position?.count||0)/3),role:m.userData.role};}
function makeDemo(){const m=new THREE.Mesh(new THREE.TorusGeometry(1,.19,40,160),labelMaterial('silver'));m.name='Ring_Body';return m;}
function getSurface(hit,axis,center){
 const n=hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
 const a=axisVector(axis),radial=hit.point.clone().sub(center);radial.addScaledVector(a,-radial.dot(a));if(radial.lengthSq()<1e-8)return {n,surface:'UNKNOWN'};
 const dot=n.dot(radial.normalize());return {n,surface:dot<-.35?'INNER':dot>.35?'OUTER':'SIDE'};
}
const pad=n=>String(n).padStart(2,'0');
const toMm=(v,k)=>v.toArray().map(x=>Math.round(x*k*1000)/1000);
// Cụm GEM_SLOT: gốc = tâm vành đá, +Y hướng ra ngoài; con: GEM_SETTING (chấu) và GEMSTONE (đá).
function buildSlot(id,spec,pose,mm,metal){
 const r=stoneRadius(spec,mm),n=id.slice(4),g=new THREE.Group();g.name='GEM_SLOT_'+n;
 const setting=new THREE.Mesh(settingGeometry(spec,r,pose.lift,pose.embed),labelMaterial(metal));setting.name='GEM_SETTING_'+n;
 const stone=new THREE.Mesh(facetGeometry(spec.cut,r),new THREE.MeshPhysicalMaterial({color:stoneOf(spec.stone).color,roughness:.06,metalness:.05,clearcoat:1,flatShading:true,side:THREE.DoubleSide}));stone.name='GEMSTONE_'+n;
 g.add(setting,stone);g.position.copy(pose.position);g.quaternion.copy(pose.quaternion);return g;
}
// Chữ khắc chìm (xem trước độ lõm): mép trên đổ bóng, mép dưới bắt sáng, lòng chữ tối trong suốt một phần nên hợp mọi màu kim loại.
function textTexture(text){
 const c=document.createElement('canvas');c.width=1024;c.height=256;const ctx=c.getContext('2d');ctx.clearRect(0,0,1024,256);ctx.font='bold 100px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillStyle='rgba(255,250,235,.75)';ctx.fillText(text,515,132,970);
 ctx.fillStyle='rgba(0,0,0,.85)';ctx.fillText(text,509,124,970);
 ctx.fillStyle='rgba(38,30,22,.78)';ctx.fillText(text,512,128,970);
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
async function imageTexture(src){
 const im=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(new Error('Không đọc được ảnh dấu khắc.'));i.src=src;});
 const iw=im.width||512,ih=im.height||512,s=1024/Math.max(iw,ih),W=Math.max(1,Math.round(iw*s)),H=Math.max(1,Math.round(ih*s)),c=document.createElement('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d');ctx.drawImage(im,0,0,W,H);
 const d=ctx.getImageData(0,0,W,H);for(let i=0;i<d.data.length;i+=4){const lum=(d.data[i]+d.data[i+1]+d.data[i+2])/3;d.data[i]=d.data[i+1]=d.data[i+2]=30;d.data[i+3]=Math.round(d.data[i+3]*(1-lum/255));}ctx.putImageData(d,0,0);
 const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.userData={aspect:H/W};return tex;
}
function clearPreview(s){for(const m of s.body.children){if(s.original.has(m))m.material=s.original.get(m);}for(const m of s.previewMats)m.dispose();s.previewMats.clear();}
function sceneId(x){return x.userData.memoraId||x.userData.placement?.id;}
function sceneRoot(o,s){let x=o;while(x&&x.parent!==s.body&&x.parent!==s.additions)x=x.parent;return x||null;}
export default function RingStudio({url,sourceId,brief,onOpenBlender,blenderBusy,onGeometry,design,onDesign}){
 const pending=useRef(null),loaded=useRef(false),history=useRef({past:[],now:null,key:'',at:0,silent:false}),undoKey=useRef(null);const [undoCount,setUndoCount]=useState(0);
 const [pair,setPair]=useState(false),[fills,setFills]=useState(0);const undoRef=useRef([]);
 const [panel,setPanel]=useState('custom'),[view,setView]=useState({...VIEW_DEFAULTS}),[hidden,setHidden]=useState({}),[solo,setSolo]=useState('');
 const host=useRef(null),sref=useRef(null),live=useRef({}),generation=useRef(0);
 const [meshes,setMeshes]=useState([]),[placements,setPlacements]=useState([]),[selected,setSelected]=useState(''),[tool,setTool]=useState('orbit'),[metal,setMetal]=useState('silver'),[spec,setSpec]=useState({stone:'MOI',cut:'round',size:2,setting:'PRONG_4'}),[snap,setSnap]=useState(true),[serial,setSerial]=useState(0),[measured,setMeasured]=useState(null),[topDeg,setTopDeg]=useState(0),[text,setText]=useState('MEMORA 2004'),[engraveKind,setEngraveKind]=useState('TEXT'),[art,setArt]=useState(''),[engraveWidth,setEngraveWidth]=useState(5),[engraveZone,setEngraveZone]=useState('INNER'),[axis,setAxis]=useState('z'),[axisLock,setAxisLock]=useState(''),[inner,setInner]=useState(18),[spin,setSpin]=useState(false),[notice,setNotice]=useState(''),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[hand,setHand]=useState('RIGHT'),[finger,setFinger]=useState('INDEX');
 live.current={tool,metal,spec,snap,pair,onGeometry,onDesign,axisLock,topDeg,text,engraveKind,art,engraveWidth,engraveZone,axis,inner,hand,finger,view,selected};
 const shown=id=>solo?solo===id:!hidden[id];
 function toggleVisibility(id){const current=shown(id);setSolo('');setHidden(old=>({...old,[id]:current}));}
 function soloLayer(id){setSolo(old=>old===id?'':id);setSelected(id);}
 function selectLayer(id){setSelected(id);setTool('inspect');}
 function showAll(){setHidden({});setSolo('');}
 function chooseMetal(id){setMetal(id);setView(v=>({...v,mode:'design'}));}
 function refresh(){const s=sref.current;if(!s)return;setMeshes(s.body.children.map(meshStats));setPlacements(s.additions.children.map(x=>x.userData.placement));}
 const scaleMm=()=>{const s=sref.current;return s?.surface?.ok?s.surface.mmPerUnit(Math.max(10,Math.min(30,Number(live.current.inner)||18))):1;};
 const stonesOf=s=>s.additions.children.filter(x=>x.userData.pose).map(x=>({id:x.userData.placement.id,spec:x.userData.spec,...x.userData.pose}));
 const marksOf=s=>s.additions.children.filter(x=>x.userData.mark&&x.userData.mark.surface!=='INNER').map(x=>x.userData.mark);
 const nextId=(s,kind)=>kind+'_'+pad(Math.max(0,...s.additions.children.map(x=>x.userData.placement.id).filter(x=>x.startsWith(kind+'_')).map(x=>Number(x.split('_')[1])))+1);
 const settingMetal=()=>metals[live.current.metal]?live.current.metal:'silver';
 const warnText=e=>e.warn?.length?'Lưu ý: '+e.warn.join(', ')+'.':'';
 function stoneAt(s,hit,specNow,selfId=null){return followCursor(s.surface,scaleMm(),specNow,hit.point,getSurface(hit,live.current.axis,s.center).n,{placed:stonesOf(s),marks:marksOf(s),selfId,snap:live.current.snap});}
 // Viên đối xứng ở bên kia bản nhẫn (null nếu không có chỗ tương ứng).
 function mirrored(s,specNow,e,ignore){
  const mm=scaleMm();if(Math.abs(e.axial)<stoneRadius(specNow,mm)*1.1)return null;const m=s.surface.mirror(e.point,e.hitNormal||e.normal,1/mm);if(!m)return null;
  const q=evaluateFree(s.surface,mm,specNow,m.point,m.normal,{placed:[...stonesOf(s).filter(x=>x.id!==ignore),{id:'_',point:e.point,spec:specNow}],marks:marksOf(s)});return q.ok?q:null;
 }
 function reSpec(s,x,next,ignore){const d=x.userData.pose,id=x.userData.placement.id,o={placed:stonesOf(s).filter(y=>y.id!==ignore),marks:marksOf(s),selfId:id};if(!d.free){const e=evaluateStone(s.surface,scaleMm(),next,d.theta,d.axial,o.placed,o.marks,id);if(e.ok)return e;}return evaluateFree(s.surface,scaleMm(),next,d.point,d.hitNormal||d.normal,o);}
 function writeStone(s,id,specNow,pose,pairId){
  const old=s.additions.children.find(x=>x.userData.placement?.id===id),g=buildSlot(id,specNow,pose,scaleMm(),settingMetal()),mm=scaleMm(),rel=pose.position.clone().sub(s.surface.center),surf=pose.point.clone().sub(s.surface.center);
  g.userData.spec={...specNow};g.userData.pose=pose;
  g.userData.placement={id,type:'GEMSTONE',slot:g.name,stoneId:specNow.stone,stoneName:stoneOf(specNow.stone).name,cut:specNow.cut,diameterMm:specNow.size,setting:specNow.setting,positionMm:toMm(rel,mm),surfaceMm:toMm(surf,mm),normal:toMm(pose.normal,1),tangent:toMm(pose.tangent,1),angleDeg:Math.round(THREE.MathUtils.radToDeg(pose.theta)*10)/10,axialMm:Math.round(pose.axial*mm*100)/100,wallMm:Math.round(pose.wallMm*100)/100,placement:pose.free?'FREE':'BAND',warnings:pose.warn||[],pairedWith:pairId??old?.userData.placement.pairedWith,anchor:{surface:pose.free?'FREE':'OUTER'}};
  if(old){const at=s.additions.children.indexOf(old);s.additions.remove(old);dispose(old);s.additions.add(g);s.additions.children.splice(s.additions.children.indexOf(g),1);s.additions.children.splice(at,0,g);}else s.additions.add(g);
 }
 // Dựng dấu khắc từ dữ liệu đã lưu hoặc vừa tạo. data: {placement,art,surface,point,basis,w,h,depth,mesh}
 function addMark(s,map,data){
  const basis=new THREE.Matrix4().fromArray(data.basis),point=new THREE.Vector3().fromArray(data.point),mesh=s.body.children.find(x=>x.userData.memoraId===data.mesh)||s.body.children[0],geo=new DecalGeometry(mesh,point,new THREE.Euler().setFromRotationMatrix(basis),new THREE.Vector3(data.w,data.h,data.depth));
  if(!geo.attributes.position?.count){geo.dispose();map.dispose();return false;}
  const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map,transparent:true,alphaTest:.025,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-5}));m.name='ENGRAVING_'+data.placement.type+'_'+data.placement.id.slice(10);
  m.userData.mark={inverse:basis.clone().setPosition(point).invert(),w:data.w,h:data.h,surface:data.surface,point};m.userData.placement={...data.placement,node:m.name};m.userData.saved=data;s.additions.add(m);return true;
 }
 // ----- Tự lưu / khôi phục thiết kế -----
 const VEC=['point','hitNormal','normal','tangent','position'];
 function snapshot(s){const l=live.current;return {v:1,metal:l.metal,inner:Number(l.inner)||18,axisLock:l.axisLock,topDeg:l.topDeg,roles:Object.fromEntries(s.body.children.map(m=>[m.userData.memoraId,m.userData.role])),items:s.additions.children.map(x=>{
  if(!x.userData.pose)return {kind:'mark',data:x.userData.saved};const pose={...x.userData.pose,quaternion:x.userData.pose.quaternion.toArray()};for(const k of VEC)if(pose[k])pose[k]=pose[k].toArray();
  return {kind:'gem',id:x.userData.placement.id,spec:x.userData.spec,pair:x.userData.placement.pairedWith||null,pose};})};}
 async function restore(s,d,message){
  const mine=generation.current;let failed=0;
  for(const it of d.items||[])try{
   if(it.kind==='gem'){const pose={...it.pose,quaternion:new THREE.Quaternion().fromArray(it.pose.quaternion)};for(const k of VEC)if(pose[k])pose[k]=new THREE.Vector3().fromArray(pose[k]);writeStone(s,it.id,it.spec,pose,it.pair||undefined);}
   else{const map=it.data.placement.type==='TEXT'?textTexture(it.data.placement.content):await imageTexture(it.data.art);if(generation.current!==mine||sref.current!==s){map.dispose();return;}if(!addMark(s,map,it.data))failed++;}
  }catch{failed++;}
  if(generation.current!==mine||sref.current!==s)return;loaded.current=true;refresh();const n=s.additions.children.length;if(message)setNotice(message+(failed?' '+failed+' mục không khôi phục được.':''));else if(n||failed)setNotice('Đã khôi phục '+n+' viên đá và dấu khắc.'+(failed?' '+failed+' mục không khôi phục được.':''));
 }
 // ----- Hoàn tác đá và dấu khắc -----
 function track(snap){
  const h=history.current,key=snap.items.map(x=>x.kind==='gem'?[x.id,x.spec.stone,x.spec.cut,x.spec.size,x.spec.setting,x.pose.point].join():x.data.placement.id+x.data.point).join('|');
  if(h.now&&key!==h.key&&!h.silent){
   // kéo thanh cỡ đá liên tục chỉ tính là một bước
   const ids=x=>x.items.map(y=>y.id||y.data.placement.id).join(),resize=ids(h.now)===ids(snap)&&h.now.items.every((y,i)=>y.kind==='mark'||String(y.pose.point)===String(snap.items[i].pose.point)),join=resize&&h.resize&&Date.now()-h.at<900;
   if(!join){h.past.push(h.now);if(h.past.length>50)h.past.shift();}h.resize=resize;h.at=Date.now();
  }
  h.silent=false;h.now=snap;h.key=key;setUndoCount(h.past.length);
 }
 async function undoDesign(){
  const s=sref.current,h=history.current;if(!s||!loaded.current||!h.past.length)return;const d=h.past.pop();
  generation.current++;loaded.current=false;h.silent=true;h.resize=false;dropGhost(s);dispose(s.additions);s.additions.clear();setSelected('');setSolo('');live.current.inner=d.inner;setInner(d.inner);setAxisLock(d.axisLock);setTopDeg(d.topDeg);
  await restore(s,d,'Đã hoàn tác.'+(h.past.length?' Còn '+h.past.length+' bước.':''));
 }
 undoKey.current=undoDesign;
 useEffect(()=>{const f=e=>{if(!(e.ctrlKey||e.metaKey)||e.shiftKey||e.key.toLowerCase()!=='z'||/^(TEXTAREA|SELECT)$/.test(e.target.tagName)||e.target.tagName==='INPUT'&&e.target.type!=='range'||!host.current?.offsetParent)return;e.preventDefault();undoKey.current();};window.addEventListener('keydown',f);return()=>window.removeEventListener('keydown',f);},[]);
 function dropGhost(s){if(s?.ghost){s.scene.remove(s.ghost);dispose(s.ghost);s.ghost=null;s.ghostKey='';}}
 // Bản xem trước dấu khắc: decal mờ chiếu đúng như lúc đặt (đỏ nếu không đặt được). Ảnh dấu dùng chung, không dispose ở đây.
 function dropMarkGhost(s){if(s?.markGhost){s.scene.remove(s.markGhost);s.markGhost.geometry.dispose();s.markGhost.material.dispose();s.markGhost=null;s.markGhostKey='';}}
 function showMarkGhost(s,map,p){
  // p.geo (decal dựng thử trong markPlan) được bản xem trước giữ luôn; không dùng thì giải phóng.
  const key=[...p.at.point.toArray().map(x=>x.toFixed(5)),p.w.toFixed(5),p.h.toFixed(5),p.ok,map.uuid].join();if(s.markGhost&&s.markGhostKey===key){p.geo?.dispose();return;}
  dropMarkGhost(s);const mesh=p.at.mesh?.isMesh?p.at.mesh:s.body.children[0];
  const geo=p.geo||new DecalGeometry(mesh,p.at.point,new THREE.Euler().setFromRotationMatrix(p.basis),new THREE.Vector3(p.w,p.h,p.depth));if(!geo.attributes.position?.count){geo.dispose();return;}
  const g=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map,color:p.ok?0xffffff:0xff3b3b,transparent:true,opacity:p.ok?.8:.65,alphaTest:.025,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-6}));
  g.name='engraving_preview';g.renderOrder=2;s.markGhost=g;s.markGhostKey=key;s.scene.add(g);
 }
 function showGhost(s,specNow,e){
  if(!e?.position){dropGhost(s);return;}
  const key=[specNow.cut,specNow.size,specNow.setting,e.ok,!!e.warn?.length,scaleMm().toFixed(5)].join();
  if(s.ghostKey!==key){dropGhost(s);const g=buildSlot('gem_ghost',specNow,{...e,embed:0},scaleMm(),'silver');g.traverse(x=>{if(x.isMesh){x.material.dispose();x.material=new THREE.MeshBasicMaterial({color:!e.ok?0xdc2626:e.warn?.length?0xe08a00:0x12a150,transparent:true,opacity:.62,depthWrite:false});}});s.ghost=g;s.ghostKey=key;s.scene.add(g);}
  s.ghost.position.copy(e.position);s.ghost.quaternion.copy(e.quaternion);
 }
 // Đổi loại/cỡ/chấu: áp dụng ngay cho viên đang chọn nếu vị trí còn hợp lệ.
 function changeSpec(patch){
  const s=sref.current,next={...spec,...patch},x=s?.additions.children.find(x=>x.userData.pose&&x.userData.placement.id===selected);
  if(x&&s.surface?.ok){
   const mate=s.additions.children.find(y=>y.userData.placement?.id===x.userData.placement.pairedWith),list=mate?[x,mate]:[x],done=list.map(y=>reSpec(s,y,next,list.length>1?list.find(z=>z!==y).userData.placement.id:null)),bad=done.find(e=>!e.ok);
   if(bad){setNotice('Không đổi được viên đang chọn: '+bad.reason);return;}list.forEach((y,k)=>writeStone(s,y.userData.placement.id,next,done[k]));setNotice('Đã cập nhật '+list.map(y=>y.name).join(' và ')+'.');refresh();
  }
  setSpec(next);
 }
 useEffect(()=>{
  const el=host.current;if(!el)return;let renderer;try{renderer=new THREE.WebGLRenderer({antialias:true});}catch(e){setNotice('WebGL không khả dụng.');return;}
  const scene=new THREE.Scene();scene.background=new THREE.Color('#e8eceb');
  const camera=new THREE.PerspectiveCamera(38,1,.01,100);camera.position.set(3.2,2.5,4.1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.25;el.appendChild(renderer.domElement);
  const pm=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment(),env=pm.fromScene(room,.04);scene.environment=env.texture;room.dispose();pm.dispose();
  const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=.35;controls.zoomToCursor=true;controls.maxDistance=12;
  const root=new THREE.Group(),body=new THREE.Group(),additions=new THREE.Group();root.name='Ring_Root';body.name='Ring_Parts';additions.name='Personalization';root.add(body,additions);scene.add(root);
  const rig=createViewRig(scene);const s={scene,camera,renderer,controls,root,body,additions,center:new THREE.Vector3(),original:new Map(),previewMats:new Set(),rig,helper:null};sref.current=s;applyViewRig(s,live.current.view);
  const ro=new ResizeObserver(()=>{const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();});ro.observe(el);
  let raf;function frame(){raf=requestAnimationFrame(frame);controls.update();renderer.render(scene,camera);}frame();
  let down=null,drag=null,frameId=0,last=null;const canvas=renderer.domElement;
  const rayAt=e=>{const rect=canvas.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);return ray;};
  const bodyHit=e=>rayAt(e).intersectObjects(body.children.filter(x=>x.visible),false)[0];
  const stoneOver=(ray,hit)=>{const gems=additions.children.filter(x=>x.visible&&x.userData.pose);if(!gems.length)return null;const x=ray.intersectObjects(gems,true)[0];return x&&(!hit||x.distance<=hit.distance+.01)?sceneRoot(x.object,s):null;};
  const stoneHit=e=>{const ray=rayAt(e);return stoneOver(ray,ray.intersectObjects(body.children.filter(x=>x.visible),false)[0]);};
  // Vị trí, khung và kiểm tra va chạm của một dấu khắc tại điểm trỏ. Dùng chung cho bản xem trước và lúc đặt thật,
  // nên bản xem trước luôn khớp với kết quả. aspect = cao/rộng của ảnh dấu.
  // opt.w: chiều rộng cố định (khi kéo một dấu đã khắc); opt.self: dấu đang kéo, bỏ qua khi kiểm tra trùng.
  // Trục dọc (theo bề rộng bản) luôn bị giới hạn trong vùng an toàn ±(35% bản − nửa chiều cao dấu) quanh giữa bản, nên dấu
  // không bao giờ lệch ra mép. "Tự hút": về giữa bản khi gần giữa, thẳng cột và sát trên/dưới một dòng có sẵn khi gần nó.
  const markPlan=(hit,v,aspect,opt={})=>{
   const {surface,n}=getSurface(hit,v.axis,s.center),scale=scaleMm();
   if(v.engraveZone!==surface)return {ok:false,reason:'Vùng được chọn là '+surface+'. Hãy chọn đúng mặt hoặc chỉnh trục lỗ nhẫn.'};
   const w=opt.w||Math.max(1,Math.min(12,Number(v.engraveWidth)||5))/scale,h=w*aspect;
   let at={point:hit.point,normal:n,mesh:hit.object,wall:0},label='',noRoom=false;const q=s.surface.polar(hit.point);
   // Khung chiếu (basis), độ sâu và decal dựng thử tại một điểm; spill = có đỉnh lệch khỏi mặt khắc quá 0,4 mm (tràn mép).
   let fit=null;const frameAt=a=>{
    const N=a.normal,up=axisVector(v.axis);if(Math.abs(up.dot(N))>.96)up.set(0,1,0);if(Math.abs(up.dot(N))>.96)up.set(1,0,0);
    const right=up.clone().cross(N).normalize(),y=N.clone().cross(right).normalize(),basis=new THREE.Matrix4().makeBasis(right,y,N),inverse=basis.clone().setPosition(a.point).invert();
    const rho=s.surface.polar(a.point).rho,bend=w*w/(4*Math.max(rho,.1))+.03,depth=Math.max(.035,a.wall?Math.min(bend,a.wall*1.4):bend);
    const mesh=a.mesh?.isMesh?a.mesh:body.children[0],geo=new DecalGeometry(mesh,a.point,new THREE.Euler().setFromRotationMatrix(basis),new THREE.Vector3(w,h,depth)),pos=geo.attributes.position;
    let spill=!pos?.count;if(!spill&&surface!=='SIDE'){const lim=.4/scale,pt=new THREE.Vector3();for(let i=0;i<pos.count;i++){const d=s.surface.polar(pt.fromBufferAttribute(pos,i)).rho-rho;if(surface==='INNER'?d>lim:d<-lim){spill=true;break;}}}
    return {at:a,N,right,basis,inverse,depth,geo,spill};
   };
   if(surface!=='SIDE'){
    const top=Math.abs(q.theta)*q.rho*scale<2,under=(Math.PI-Math.abs(q.theta))*q.rho*scale<2;const snap=v.snap&&!opt.keep;let theta=snap?(top?0:under?Math.PI:q.theta):q.theta,axial=q.axial;
    if(snap){
     const gap=.25/scale,lines=s.additions.children.filter(x=>x!==opt.self&&x.userData.mark?.surface===surface).map(x=>({...s.surface.polar(x.userData.mark.point),h:x.userData.mark.h}));
     let best=null;for(const o of lines){if(Math.abs(Math.atan2(Math.sin(q.theta-o.theta),Math.cos(q.theta-o.theta)))*q.rho>w*.6)continue;for(const [side,name] of [[1,'trên'],[-1,'dưới']]){const ax=o.axial+side*((o.h+h)/2+gap),d=Math.abs(q.axial-ax);if(d*scale<1.2&&(!best||d<best.d))best={d,theta:o.theta,axial:ax,name};}}
     if(best){theta=best.theta;axial=best.axial;label=' · Thẳng hàng, sát dòng có sẵn';}
     else{const m=s.surface.mid(theta);if(Math.abs(q.axial-m)*scale<.6&&s.surface.point(theta,m,surface)){axial=m;label=top&&surface==='OUTER'?' · Đỉnh nhẫn':' · Giữa bản nhẫn';}}
    }
    const mid=s.surface.mid(theta),wide=s.surface.width(theta),room=Math.max(0,wide*.5-h/2);
    if(h>wide)return {ok:false,reason:'Chữ cao '+(h*scale).toFixed(1)+' mm, lớn hơn bề rộng bản nhẫn '+(wide*scale).toFixed(1)+' mm ở đây.'};
    const clamped=mid+Math.max(-room,Math.min(room,axial-mid));if(Math.abs(clamped-axial)>1e-6&&label.includes('Thẳng hàng')){noRoom=true;label=' · Chạm mép an toàn';}axial=clamped;
    // Dựng thử decal; nếu tràn sang mép bo/vát thì lùi dần về giữa bản tới vị trí xa nhất còn nằm gọn trên mặt khắc.
    for(const t of [1,.85,.7,.55,.4,.25,.1,0]){const ax=mid+(axial-mid)*t,r=s.surface.point(theta,ax,surface);if(!r)continue;const f=frameAt(r);if(!f.spill){fit=f;if(t<1&&!noRoom)label=' · Giữ trong mép an toàn';q.theta=theta;q.axial=ax;break;}f.geo.dispose();}
    if(!fit)return {ok:false,reason:'Chỗ này không có mặt phẳng đủ rộng cho dấu khắc (mép bo hoặc vát). Giảm chiều rộng chữ hoặc chọn chỗ khác.'};
   }else{fit=frameAt(at);if(fit.spill){fit.geo.dispose();return {ok:false,reason:'Không chiếu được dấu khắc tại vị trí này.'};}}
   const {N,right,basis,inverse,depth,geo}=fit;at=fit.at;
   const plan={ok:true,surface,scale,w,h,depth,at,N,right,basis,q,label,geo};
   if(s.additions.children.some(x=>{const o=x.userData.mark;if(!o||x===opt.self||o.surface!==surface)return false;const p=o.point.clone().applyMatrix4(inverse);return Math.abs(p.x)<(w+o.w)/2&&Math.abs(p.y)<(h+o.h)/2&&Math.abs(p.z)<1.5/scale;}))return {...plan,ok:false,reason:noRoom?'Bản nhẫn ở đây không đủ rộng để thêm một dòng (giữ cách mép an toàn). Giảm chiều rộng chữ hoặc chọn chỗ bản rộng hơn.':'Dấu khắc đè lên dấu khắc khác. Dời lên/xuống, chọn vị trí khác hoặc giảm kích thước.'};
   if(surface!=='INNER'&&stonesOf(s).some(x=>{const p=x.point.clone().applyMatrix4(inverse),r=stoneRadius(x.spec,scale)*1.1;return Math.abs(p.x)<w/2+r&&Math.abs(p.y)<h/2+r&&Math.abs(p.z)<1.2/scale;}))return {...plan,ok:false,reason:'Dấu khắc đè lên đá đã gắn. Chọn vị trí khác hoặc giảm kích thước.'};
   return plan;
  };
  // Ảnh dấu dùng cho bản xem trước, giữ lại tới khi đổi chữ hoặc ảnh (ảnh tải bất đồng bộ: lần đầu chưa có).
  const markReady=v=>v.engraveKind==='TEXT'?!!v.text.trim():!!v.art;
  const previewMap=v=>{
   const key=v.engraveKind==='TEXT'?'T:'+v.text.trim().slice(0,36):'A:'+v.art;
   if(s.markMap?.key===key)return s.markMap.map;
   s.markMap?.map?.dispose();s.markMap={key,map:null};
   if(v.engraveKind==='TEXT')s.markMap.map=textTexture(v.text.trim().slice(0,36));
   else imageTexture(v.art).then(m=>{if(s.markMap?.key===key){s.markMap.map=m;s.rehover?.();}else m.dispose();}).catch(()=>{});
   return s.markMap.map;
  };
  // Xem trước tại một điểm trên nhẫn. Điểm cuối cùng được ghim (s.markHit): rời chuột sang bảng bên phải để đổi chữ
  // hoặc chiều rộng thì bản xem trước vẫn ở đó và vẽ lại ngay với giá trị mới.
  const previewMark=hit=>{
   const v=live.current;
   if(!markReady(v)){dropMarkGhost(s);setNotice('Nhập chữ hoặc tải ảnh dấu khắc trước.');return;}
   const map=previewMap(v);if(!map){dropMarkGhost(s);return;}
   const p=markPlan(hit,v,map.userData?.aspect||.25);
   if(!p.basis){dropMarkGhost(s);canvas.style.cursor='not-allowed';setNotice(p.reason);return;}
   showMarkGhost(s,map,p);canvas.style.cursor=p.ok?'copy':'not-allowed';
   setNotice(p.ok?'Xem trước dấu khắc '+(p.w*p.scale).toFixed(1)+' × '+(p.h*p.scale).toFixed(1)+' mm'+p.label+'. Bấm để khắc.':p.reason);
  };
  // Dấu khắc đã đặt dưới con trỏ (nằm trước thân nhẫn), để kéo dời.
  const markOver=e=>{const ray=rayAt(e),marks=additions.children.filter(x=>x.visible&&x.userData.mark);if(!marks.length)return null;const x=ray.intersectObjects(marks,false)[0],b=ray.intersectObjects(body.children.filter(y=>y.visible),false)[0];return x&&(!b||x.distance<=b.distance+.01)?x.object:null;};
  let markDrag=null;
  const dragMarkTo=e=>{
   const d=markDrag,m=d.node.userData.mark,hit=bodyHit(e);if(!hit||hit.object.userData.role!=='BODY'){d.plan=null;dropMarkGhost(s);setNotice('Thả lên bề mặt nhẫn để dời dòng chữ.');return;}
   const p=markPlan(hit,{...live.current,engraveZone:m.surface},m.h/m.w,{w:m.w,self:d.node});d.plan=p;
   if(!p.basis){dropMarkGhost(s);setNotice(p.reason);return;}
   showMarkGhost(s,d.node.material.map,p);setNotice(p.ok?'Thả để dời '+d.node.name+p.label+'.':p.reason);
  };
  // Shift + kéo lên/xuống trên một dòng chữ: đổi cỡ tại chỗ. Không giới hạn theo mm (chỉ là GLB xem thử); dừng ở cỡ lớn
  // nhất còn nằm gọn trên bản nhẫn và không đè dòng khác (cùng kiểm tra với lúc đặt).
  let markResize=null;
  const anchorHit=node=>{const m=node.userData.mark,N=new THREE.Vector3().setFromMatrixColumn(m.inverse.clone().invert(),2).normalize(),ray=new THREE.Raycaster(m.point.clone().addScaledVector(N,.3/scaleMm()),N.clone().negate());return ray.intersectObjects(body.children.filter(x=>x.visible),false)[0]||null;};
  const resizeMarkTo=e=>{
   const r=markResize,m=r.node.userData.mark,scale=scaleMm(),w=Math.max(.3/scale,Math.min(40/scale,r.w0*Math.exp((r.y-e.clientY)*.012)));
   const p=markPlan(r.hit,{...live.current,engraveZone:m.surface},m.h/m.w,{w,self:r.node,keep:true});
   if(!p.ok){p.geo?.dispose();setNotice('Giữ cỡ '+(r.w*scale).toFixed(1)+' mm: '+p.reason);return;}
   r.w=w;r.plan=p;showMarkGhost(s,r.node.material.map,p);setNotice('Cỡ chữ '+(p.w*scale).toFixed(1)+' × '+(p.h*scale).toFixed(1)+' mm. Thả chuột để giữ.');
  };
  // Dời dấu khắc: chiếu lại decal ở vị trí mới, cập nhật dữ liệu lưu và metadata (cùng định dạng với lúc đặt).
  function moveMark(node,p){
   const mesh=p.at.mesh?.isMesh?p.at.mesh:body.children[0],geo=new DecalGeometry(mesh,p.at.point,new THREE.Euler().setFromRotationMatrix(p.basis),new THREE.Vector3(p.w,p.h,p.depth));if(!geo.attributes.position?.count){geo.dispose();return false;}
   node.geometry.dispose();node.geometry=geo;const point=p.at.point.clone(),{node:_n,...old}=node.userData.placement;
   const placement={...old,widthMm:Math.round(p.w*p.scale*100)/100,heightMm:Math.round(p.h*p.scale*100)/100,surfaceMm:toMm(point.clone().sub(s.surface.center),p.scale),normal:toMm(p.N,1),tangent:toMm(p.right,1),angleDeg:Math.round(THREE.MathUtils.radToDeg(p.q.theta)*10)/10};
   node.userData.mark={...node.userData.mark,inverse:p.basis.clone().setPosition(point).invert(),point,w:p.w,h:p.h};node.userData.placement={...placement,node:node.name};
   node.userData.saved={...node.userData.saved,placement,point:point.toArray(),basis:p.basis.toArray(),w:p.w,h:p.h,depth:p.depth,mesh:mesh.userData.memoraId||node.userData.saved.mesh};return true;
  }
  const hoverMark=e=>{
   const over=markOver(e);if(over){dropMarkGhost(s);canvas.style.cursor=e.shiftKey?'ns-resize':'grab';setNotice('Kéo để dời '+over.name+', giữ Shift rồi kéo lên/xuống để phóng to/thu nhỏ. Dòng chữ luôn nằm trong bản nhẫn; trùng dòng khác sẽ báo đỏ.');return;}
   const hit=bodyHit(e);
   if(!hit||hit.object.userData.role!=='BODY'){s.markHit=null;dropMarkGhost(s);canvas.style.cursor='';setNotice('Rê chuột lên bề mặt nhẫn để xem trước dấu khắc.');return;}
   s.markHit=hit;previewMark(hit);
  };
  const hover=e=>{
   if(live.current.tool==='engrave'&&s.surface?.ok){hoverMark(e);return;}
   if(live.current.tool!=='gem'||!s.surface?.ok)return;
   const ray=rayAt(e),hit=ray.intersectObjects(body.children.filter(x=>x.visible),false)[0];if(!drag&&stoneOver(ray,hit)){dropGhost(s);canvas.style.cursor=e.shiftKey?'ns-resize':'grab';return;}
   if(!hit||hit.object.userData.role!=='BODY'){if(!drag)dropGhost(s);if(drag)drag.next=null;canvas.style.cursor='';return;}
   const sp=drag?drag.spec:live.current.spec,r=stoneAt(s,hit,sp,drag?.id);showGhost(s,sp,r);canvas.style.cursor=r.ok?'copy':'not-allowed';
   if(drag)drag.next=r;setNotice(r.ok?(r.label?'Tự hút: '+r.label+'. ':'')+(drag?'Thả để đặt.':'Bấm để gắn đá.')+(r.warn?.length?' '+warnText(r):''):r.reason);
  };
  // Shift + kéo lên/xuống trên một viên đá: đổi cỡ trực tiếp (~50 px = 1 mm, nấc 0,1 mm). Mỗi nấc qua cùng kiểm tra
  // với thanh trượt (reSpec); viên đối xứng đổi theo; cỡ không vừa thì giữ cỡ hợp lệ gần nhất.
  let resize=null;
  const resizeTo=e=>{
   const r=resize,size=Math.round(Math.max(SIZE.min,Math.min(SIZE.max,r.start+(r.y-e.clientY)*.02))*10)/10;if(size===r.size)return;
   const node=id=>additions.children.find(x=>x.userData.placement?.id===id),x=node(r.id),mate=r.mate&&node(r.mate);if(!x)return;
   const list=mate?[x,mate]:[x],next={...r.spec,size},done=list.map(y=>reSpec(s,y,next,list.length>1?list.find(z=>z!==y).userData.placement.id:null)),bad=done.find(d=>!d.ok);
   if(bad){setNotice('Giữ '+r.size+' mm, không đổi lên '+size+' mm được: '+bad.reason);return;}
   list.forEach((y,k)=>writeStone(s,y.userData.placement.id,next,done[k]));r.size=size;r.spec=next;
   setNotice('Cỡ đá '+size+' mm'+(mate?' (cả hai viên đối xứng)':'')+'. Thả chuột để giữ.');
  };
  const onMove=e=>{last=e;if(resize){if(!frameId)frameId=requestAnimationFrame(()=>{frameId=0;if(resize&&last)resizeTo(last);});return;}if(markDrag){if(!frameId)frameId=requestAnimationFrame(()=>{frameId=0;if(markDrag&&last)dragMarkTo(last);});return;}if(markResize){if(!frameId)frameId=requestAnimationFrame(()=>{frameId=0;if(markResize&&last)resizeMarkTo(last);});return;}if(down&&!drag&&Math.hypot(e.clientX-down[0],e.clientY-down[1])>5){dropGhost(s);dropMarkGhost(s);return;}if(down&&!drag)return;if(!frameId)frameId=requestAnimationFrame(()=>{frameId=0;if(last)hover(last);});};
  s.rehover=()=>{if(drag||resize||markDrag||markResize)return;if(live.current.tool==='engrave'&&s.markHit&&s.surface?.ok)previewMark(s.markHit);else if(last)hover(last);};
  const onLeave=()=>{last=null;if(!drag)dropGhost(s);if(live.current.tool!=='engrave'){s.markHit=null;dropMarkGhost(s);}};
  const onDown=e=>{down=[e.clientX,e.clientY];
   if(live.current.tool==='engrave'&&s.surface?.ok){const m=markOver(e);if(m&&e.shiftKey){const h=anchorHit(m);if(!h){setNotice('Không đổi cỡ được dòng này.');return;}markResize={node:m,w0:m.userData.mark.w,w:m.userData.mark.w,y:e.clientY,hit:h,plan:null};m.visible=false;controls.enabled=false;dropMarkGhost(s);s.markHit=null;setSelected(m.userData.placement.id);canvas.style.cursor='ns-resize';return;}if(m){markDrag={node:m,plan:null};m.visible=false;controls.enabled=false;dropMarkGhost(s);s.markHit=null;setSelected(m.userData.placement.id);canvas.style.cursor='grabbing';}return;}
   if(live.current.tool!=='gem')return;const x=stoneHit(e);if(!x)return;
   if(e.shiftKey){resize={id:x.userData.placement.id,mate:x.userData.placement.pairedWith,spec:{...x.userData.spec},start:x.userData.spec.size,size:x.userData.spec.size,from:x.userData.spec.size,y:e.clientY,name:x.name};controls.enabled=false;dropGhost(s);setSelected(resize.id);setSpec({...x.userData.spec});canvas.style.cursor='ns-resize';return;}
   drag={id:x.userData.placement.id,spec:x.userData.spec,node:x,next:null,mate:x.userData.placement.pairedWith};controls.enabled=false;setSelected(drag.id);setSpec({...x.userData.spec});};
  const endResize=()=>{const r=resize;resize=null;controls.enabled=true;if(!r)return;if(r.size!==r.from){setSpec({...r.spec});refresh();setNotice('Đã đổi cỡ '+r.name+' từ '+r.from+' thành '+r.size+' mm. Bấm Hoàn tác hoặc Ctrl+Z để trả lại.');}else setNotice('Giữ Shift và kéo lên để tăng, kéo xuống để giảm cỡ đá.');};
  const endDrag=()=>{if(!drag)return null;const d=drag;drag=null;controls.enabled=true;dropGhost(s);return d;};
  const endMarkResize=()=>{const r=markResize;markResize=null;if(!r)return null;r.node.visible=true;controls.enabled=true;dropMarkGhost(s);canvas.style.cursor='';return r;};
  const endMarkDrag=()=>{const d=markDrag;markDrag=null;if(!d)return null;d.node.visible=true;controls.enabled=true;dropMarkGhost(s);canvas.style.cursor='';return d;};
  const onCancel=()=>{endDrag();endResize();endMarkDrag();endMarkResize();down=null;};
  const onUp=async e=>{
   if(resize){down=null;endResize();return;}
   const moved=!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5;down=null;
   if(markResize){const r=endMarkResize(),from=(r.w0*scaleMm()).toFixed(1);if(r.plan?.ok&&moveMark(r.node,r.plan)){setNotice('Đã đổi cỡ '+r.node.name+' từ '+from+' thành '+(r.plan.w*r.plan.scale).toFixed(1)+' mm. Bấm Hoàn tác hoặc Ctrl+Z để trả lại.');refresh();}else setNotice('Giữ Shift rồi kéo lên để phóng to, kéo xuống để thu nhỏ dòng chữ.');return;}
   if(markDrag){const d=endMarkDrag();if(!moved){setNotice('Đang chọn '+d.node.name+'. Kéo để dời lên/xuống hoặc dọc bản nhẫn.');return;}
    if(d.plan?.ok&&moveMark(d.node,d.plan)){setNotice('Đã dời '+d.node.name+d.plan.label+'. Bấm Hoàn tác hoặc Ctrl+Z để trả lại.');refresh();}else setNotice('Giữ nguyên vị trí cũ. '+(d.plan?.reason||'Thả lên bề mặt nhẫn.'));return;}
   const d=endDrag();if(d){if(!moved){setNotice('Đang chọn '+d.node.name+'. Kéo để di chuyển, Shift + kéo lên/xuống để đổi cỡ, hoặc đổi loại và cỡ ở bảng bên phải.');return;}if(d.next?.ok){writeStone(s,d.id,d.spec,d.next);if(d.mate&&additions.children.some(x=>x.userData.placement?.id===d.mate)){const q=mirrored(s,d.spec,d.next,d.mate);if(q)writeStone(s,d.mate,d.spec,q);}setNotice('Đã di chuyển '+d.node.name+(d.next.label?' · '+d.next.label:'')+'.');refresh();}else setNotice('Giữ nguyên vị trí cũ. '+(d.next?.reason||'Thả đá lên bề mặt nhẫn.'));return;}
   if(moved)return;
   const v=live.current;if(v.tool==='orbit')return;
   if(v.tool==='inspect'){const objects=[...body.children,...additions.children].filter(x=>x.visible);const hit=rayAt(e).intersectObjects(objects,true)[0];const picked=hit&&sceneRoot(hit.object,s);setSelected(picked?sceneId(picked):'');return;}
   const hit=bodyHit(e);if(!hit){setNotice('Bấm trực tiếp lên bề mặt nhẫn đang hiển thị.');return;}
   if(hit.object.userData.role!=='BODY'){setNotice('Chỉ được đặt lên mesh đã phân loại BODY.');return;}
   if(!s.surface?.ok){setNotice('Chưa nhận ra lỗ nhẫn. Mở tab Mesh và chọn trục lỗ nhẫn.');return;}
   if(v.tool==='fill'){
    if(additions.children.some(x=>x.userData.placement?.anchor.surface==='INNER')){setNotice('Xóa dấu khắc mặt trong trước khi lấp lõm.');return;}
    const outside=getSurface(hit,v.axis,s.center).surface==='OUTER',q=s.surface.polar(hit.point),mm=scaleMm(),r=outside?null:findRecess(s.surface,mm,q.theta,q.axial);if(!r){setNotice(outside?'Đây là mặt ngoài. Xoay để thấy lòng nhẫn rồi bấm vào chỗ lõm.':'Không thấy vùng lõm kín ở đây. Bấm vào giữa chỗ lõm ở lòng nhẫn.');return;}
    const f=fillRecess(s.surface,mm,r);if(!f.moved){setNotice('Vùng này đã phẳng.');return;}undoRef.current.push(f.undo);setFills(undoRef.current.length);setSerial(x=>x+1);setNotice('Đã lấp vùng lõm sâu '+r.depthMm.toFixed(1)+' mm, phẳng với hai gờ bên cạnh.');saveGeometry('lap-lom');return;
   }
   const {surface}=getSurface(hit,v.axis,s.center),scale=scaleMm();
   if(v.tool==='gem'){
    const r=stoneAt(s,hit,v.spec);if(!r.ok){showGhost(s,v.spec,r);setNotice(r.reason);return;}
    const id=nextId(s,'gem');writeStone(s,id,v.spec,r);const q=v.pair?mirrored(s,v.spec,r,null):null;if(q){const two=nextId(s,'gem');writeStone(s,two,v.spec,q,id);writeStone(s,id,v.spec,r,two);}
    dropGhost(s);setSelected('');setNotice('Đã gắn '+(q?'đôi ':'')+stoneOf(v.spec.stone).name+' '+v.spec.size+' mm'+(q?', đối xứng hai bên':r.label?' · '+r.label:'')+'.'+(v.pair&&!q?' Không có chỗ đối xứng ở bên kia.':'')+' '+warnText(r));
   }else if(v.tool==='engrave'){
    if(v.engraveZone!==surface){setNotice('Vùng được chọn là '+surface+'. Hãy chọn đúng mặt hoặc chỉnh trục lỗ nhẫn.');return;}
    if(v.engraveKind==='TEXT'&&!v.text.trim()||v.engraveKind!=='TEXT'&&!v.art){setNotice('Nhập chữ hoặc tải ảnh dấu khắc trước.');return;}
    const serial=generation.current;let map;
    try{map=v.engraveKind==='TEXT'?textTexture(v.text.trim().slice(0,36)):await imageTexture(v.art);}catch(err){setNotice(err.message);return;}
    if(generation.current!==serial){map.dispose();return;}
    const p=markPlan(hit,v,map.userData?.aspect||.25);p.geo?.dispose();if(!p.ok){map.dispose();setNotice(p.reason);return;}
    const {w,h,depth,at,N,right,basis,q,label}=p;s.markHit=null;dropMarkGhost(s);
    const id=nextId(s,'engraving'),placement={id,type:v.engraveKind,content:v.engraveKind==='TEXT'?v.text.trim():undefined,widthMm:Math.round(w*scale*100)/100,heightMm:Math.round(h*scale*100)/100,...(v.engraveKind==='FINGERPRINT'?{hand:v.hand,finger:v.finger}:{}),surfaceMm:toMm(at.point.clone().sub(s.surface.center),scale),normal:toMm(N,1),tangent:toMm(right,1),angleDeg:Math.round(THREE.MathUtils.radToDeg(q.theta)*10)/10,anchor:{surface}};
    if(!addMark(s,map,{placement,art:v.engraveKind==='TEXT'?'':v.art,surface,point:at.point.toArray(),basis:basis.toArray(),w,h,depth,mesh:at.mesh.userData.memoraId})){setNotice('Không chiếu được dấu khắc tại vị trí này.');return;}
    setNotice('Đã chiếu dấu khắc lên bề mặt'+label+'.');
   }
   refresh();
  };
  const events=[['pointerdown',onDown],['pointerup',onUp],['pointermove',onMove],['pointerleave',onLeave],['pointercancel',onCancel]];for(const [n,f] of events)canvas.addEventListener(n,f);
  return()=>{generation.current++;cancelAnimationFrame(raf);ro.disconnect();cancelAnimationFrame(frameId);resize=null;for(const [n,f] of events)canvas.removeEventListener(n,f);dropGhost(s);dropMarkGhost(s);s.markMap?.map?.dispose();s.markMap=null;s.rehover=null;controls.dispose();clearPreview(s);if(s.helper){s.helper.geometry.dispose();s.helper.material.dispose();}disposeRig(s.rig);dispose(root);env.dispose();renderer.dispose();canvas.remove();sref.current=null;};
 },[]);
 // Bản xem trước dấu khắc đổi ngay khi đổi chữ, ảnh, chiều rộng, mặt hoặc chế độ hút; bỏ khi rời công cụ khắc.
 useEffect(()=>{sref.current?.rehover?.();},[text,art,engraveKind,engraveWidth,engraveZone,snap,axis]);
 useEffect(()=>{const s=sref.current;if(tool!=='engrave'&&s){s.markHit=null;dropMarkGhost(s);}},[tool]);
 useEffect(()=>{
  const s=sref.current;if(!s)return;let cancelled=false;loaded.current=false;pending.current=null;history.current={past:[],now:null,key:'',at:0,silent:false};setUndoCount(0);generation.current++;setLoading(!!url);setNotice('');setSelected('');setHidden({});setSolo('');clearPreview(s);dispose(s.body);s.body.clear();dispose(s.additions);s.additions.clear();s.original.clear();dropGhost(s);s.surface=null;setMeasured(null);setAxisLock('');setTopDeg(0);setTool('orbit');undoRef.current=[];setFills(0);refresh();
  const attach=obj=>{
   if(cancelled){dispose(obj);return;}
   obj.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(obj),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());const max=Math.max(size.x,size.y,size.z);
   if(!Number.isFinite(max)||max<=1e-7){setLoading(false);setNotice('Model không có hình học hợp lệ.');return;}
   const scale=2.4/max,parts=[];
   obj.traverse(m=>{if(!m.isMesh||!m.geometry?.attributes.position)return;const geometry=m.geometry.clone().applyMatrix4(m.matrixWorld).translate(-center.x,-center.y,-center.z).scale(scale,scale,scale);if(!geometry.attributes.normal)geometry.computeVertexNormals();const material=Array.isArray(m.material)?m.material.map(x=>x.clone()):m.material.clone();const x=new THREE.Mesh(geometry,material);x.name=m.name||'Mesh_'+(parts.length+1);x.userData={memoraId:'part_'+(parts.length+1),role:'OTHER',originalName:x.name};geometry.computeBoundingBox();const q=geometry.boundingBox.getSize(new THREE.Vector3());parts.push({x,score:q.x*q.y+q.y*q.z+q.z*q.x});});
   if(!parts.length){setLoading(false);setNotice('Không tìm thấy mesh.');return;}
   const largest=[...parts].sort((a,b)=>b.score-a.score)[0].x;
   for(const {x} of parts){x.userData.role=x===largest?'BODY':'OTHER';s.original.set(x,x.material);s.body.add(x);}
   s.center.copy(largest.geometry.boundingBox.getCenter(new THREE.Vector3()));
   const dims=largest.geometry.boundingBox.getSize(new THREE.Vector3());const inferred=['x','y','z'].sort((a,b)=>dims[a]-dims[b])[0];setAxis(inferred);
   if(brief){setInner(cleanBrief(brief).innerMm);setSpec({stone:brief.stone,cut:brief.cut,size:cleanBrief(brief).stoneMm,setting:'PRONG_4'});}
   setMetal(brief?.metal&&metals[brief.metal]?brief.metal:url?'original':'silver');pending.current=design||{items:[]};
   if(design){setMetal(design.metal);setInner(design.inner);setAxisLock(design.axisLock||'');setTopDeg(design.topDeg||0);for(const {x} of parts)if(design.roles?.[x.userData.memoraId])x.userData.role=design.roles[x.userData.memoraId];}
   setView(v=>({...v,mode:'design'}));cameraView(s,inferred,'angle',true);setLoading(false);refresh();setSerial(v=>v+1);setNotice(url?'Đã mở model. Hệ thống tự đo lòng nhẫn để quy đổi mm.':'Demo phôi nhẫn miễn phí.');
  };
  if(url)new GLTFLoader().load(url,g=>attach(g.scene),undefined,e=>{if(!cancelled){setLoading(false);setNotice('Không đọc được GLB: '+(e.message||'invalid asset'));}});else attach(makeDemo());
  return()=>{cancelled=true;};
 },[url]);
 useEffect(()=>{const s=sref.current;if(!s)return;clearPreview(s);for(const m of s.body.children){let mat=previewMaterial(view);if(!mat&&view.mode==='design'&&metals[metal]&&['BODY','SETTING'].includes(m.userData.role))mat=labelMaterial(metal);if(mat){s.previewMats.add(mat);m.material=mat;}}for(const g of s.additions.children)if(g.userData.pose)g.children[0].material.color.set(metals[metal]||metals.silver);},[metal,meshes,view.mode,view.roughness,view.metalness]);
 useEffect(()=>{const s=sref.current;if(s)applyViewRig(s,view);},[view]);
 useEffect(()=>{
  const s=sref.current;if(!s||!serial)return;const bodies=s.body.children.filter(x=>x.userData.role==='BODY');s.surface=bodies.length?new RingSurface(bodies,{axis:axisLock||undefined,topDeg}):null;
  if(s.surface?.ok){setAxis(s.surface.axis);s.center.copy(s.surface.center);}else if(bodies.length)setNotice('Không nhận ra lỗ nhẫn. Kiểm tra phân loại BODY hoặc chọn trục ở tab Mesh.');
  if(pending.current){const d=pending.current;pending.current=null;if(s.surface?.ok)restore(s,d);else loaded.current=!(d.items?.length);}
 },[serial,axisLock,topDeg]);
 useEffect(()=>{const s=sref.current;if(s&&loaded.current&&!loading){const d=snapshot(s);track(d);live.current.onDesign?.(d);}},[placements,meshes,metal,inner,axisLock,topDeg]);
 useEffect(()=>{const s=sref.current;setMeasured(s?.surface?.ok?s.surface.measure(scaleMm()):null);},[serial,axisLock,topDeg,inner]);
 useEffect(()=>{if(tool!=='gem'){dropGhost(sref.current);if(sref.current)sref.current.renderer.domElement.style.cursor='';}},[tool]);
 useEffect(()=>{const s=sref.current;if(s)s.controls.autoRotate=spin;},[spin]);
 useEffect(()=>{const s=sref.current;if(!s)return;for(const x of [...s.body.children,...s.additions.children])x.visible=shown(sceneId(x));if(s.helper){s.scene.remove(s.helper);s.helper.geometry.dispose();s.helper.material.dispose();s.helper=null;}const m=[...s.body.children,...s.additions.children].find(x=>sceneId(x)===selected&&x.visible);if(m){s.helper=new THREE.BoxHelper(m,0x15977b);s.scene.add(s.helper);}},[selected,meshes,placements,hidden,solo]);
 function setRole(id,role){const s=sref.current,m=s?.body.children.find(x=>x.userData.memoraId===id);if(!m)return;if(placements.length){setNotice('Xóa các điểm tùy chỉnh trước khi đổi phân loại.');return;}m.userData.role=role;setSerial(v=>v+1);refresh();}
 function remove(id){const s=sref.current,x=s?.additions.children.find(x=>x.userData.placement?.id===id);if(x){const name=x.name;s.additions.remove(x);dispose(x);if(selected===id)setSelected('');if(solo===id)setSolo('');refresh();setNotice('Đã xóa '+name+'. Bấm Hoàn tác hoặc Ctrl+Z để lấy lại.');}}
 function clear(){const s=sref.current;if(s){const n=s.additions.children.length;generation.current++;loaded.current=true;dispose(s.additions);s.additions.clear();setSelected('');setSolo('');refresh();setNotice('Đã xóa '+n+' viên đá và dấu khắc. Bấm Hoàn tác hoặc Ctrl+Z để lấy lại.');}}
 function metadata(){const s=sref.current;return {schema:'memora.ring.v2',sourceTaskId:sourceId||null,units:'mm',coordinateSystem:'same axes as the exported GLB (GLB in metres); origin = centre of the finger hole',holeAxis:axis,innerDiameterMm:Number(inner),material:metal,requested:brief?cleanBrief(brief):null,measured,parts:meshes,placements,approval:'PREVIEW_ONLY_TECHNICAL_REVIEW_REQUIRED'};}
 // Gửi bản lưới đã sửa cho Studio: lưu vào "GLB đã lưu" và dùng cho Kiểm tra lưới / Blender Lab.
 async function saveGeometry(tag){const s=sref.current;const send=live.current.onGeometry;if(!s||!send)return;try{const g=new THREE.Group(),k=1/1000*scaleMm();g.name='RING_ROOT';g.scale.setScalar(k);for(const m of s.body.children){const c=m.clone();c.material=s.original.get(m)||m.material;c.name=m.userData.originalName||m.name;c.visible=true;c.userData={};g.add(c);}const data=await new GLTFExporter().parseAsync(g,{binary:true,onlyVisible:true,trs:true});send(new Blob([data],{type:'model/gltf-binary'}),tag);}catch(e){setNotice('Đã sửa trên màn hình nhưng chưa lưu được GLB: '+e.message);}}
 function undoLast(){const u=undoRef.current.pop();if(!u)return;undoFill(u);setFills(undoRef.current.length);setSerial(x=>x+1);setNotice('Đã hoàn tác lấp lõm.');saveGeometry(undoRef.current.length?'lap-lom':null);}
 async function exportGlb(){
  const s=sref.current;if(!s||!meshes.length)return;setSaving(true);const made=[],root=new THREE.Group();
  try{
   const k=scaleMm()/1000,holder=new THREE.Group(),count={};root.name='RING_ROOT';holder.name='RING_MODEL';holder.scale.setScalar(k);holder.position.copy(s.center).multiplyScalar(-k);root.add(holder);root.userData.memora=metadata();
   for(const src of s.body.children){const m=src.clone(),role=src.userData.role,base={BODY:'RING_BODY',SETTING:'SOURCE_SETTING',GEM:'SOURCE_GEMSTONE'}[role]||'SOURCE_PART',i=count[base]=(count[base]||0)+1;m.name=i===1?base:base+'_'+pad(i);m.visible=true;m.material=s.original.get(src)||src.material;if(metals[metal]&&['BODY','SETTING'].includes(role)){m.material=labelMaterial(metal);made.push(m.material);}holder.add(m);}
   for(const src of s.additions.children){const c=src.clone(true);c.traverse(x=>{x.visible=true;x.userData=x===c?{placement:src.userData.placement}:{};});holder.add(c);}
   const result=await new GLTFExporter().parseAsync(root,{binary:true,onlyVisible:true,trs:true});download(result,'memora-custom.glb','model/gltf-binary');setNotice('Đã xuất GLB theo kích thước thật (lòng '+inner+' mm).');
  }catch(e){setNotice('Lỗi xuất GLB: '+e.message);}finally{made.forEach(m=>m.dispose());setSaving(false);}
 }
 const onArt=f=>{if(!f)return;if(!['image/png','image/jpeg','image/webp','image/svg+xml'].includes(f.type)||f.size>8*1024*1024){setNotice('Ảnh dấu khắc cần SVG/PNG/JPG/WebP ≤ 8 MB.');return;}const r=new FileReader();r.onload=()=>setArt(r.result);r.readAsDataURL(f);};
 const totalFaces=meshes.reduce((a,b)=>a+b.faces,0),bodyCount=meshes.filter(m=>m.role==='BODY').length;

 const pickedStone=placements.find(p=>p.id===selected&&p.type==='GEMSTONE'),stoneCount=placements.filter(p=>p.type==='GEMSTONE').length,want=brief?cleanBrief(brief):null;
 const tools=[['orbit','Xoay mô hình',MousePointer2],['inspect','Chọn mesh',Layers],['gem','Gắn đá',Gem],['engrave','Khắc dấu',Type],['fill','Lấp lõm',PaintBucket]];
 const instructions={orbit:'Kéo để xoay, cuộn để zoom. Chọn công cụ để bắt đầu.',inspect:'Bấm lên từng mesh hoặc chọn trong danh sách bên phải.',gem:'Trỏ vào bất kỳ bề mặt nào rồi bấm để gắn. Xanh: tốt, cam: gắn được nhưng cần kỹ thuật xem lại, đỏ: chồng lên đá khác.',fill:'Xoay để thấy lòng nhẫn, rồi bấm vào giữa chỗ lõm ở mặt trong.',engrave:'Chọn dạng dấu và mặt cần khắc, sau đó bấm lên bề mặt phù hợp.'};
 return <div className="studio-editor-grid">
 <section className="studio-stage space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">3D Workspace</h2><p className="su-help">Đổi vật liệu xem thử, ánh sáng và chọn từng lớp hình học.</p></div><Button variant="primary" disabled={saving||loading||!meshes.length} onClick={exportGlb}><Download size={16}/>{saving?'Đang xuất…':'Xuất GLB'}</Button></div>
 <ViewToolbar view={view} setView={setView} onCamera={m=>cameraView(sref.current,axis,m)}/>
 <div className="studio-viewport"><div ref={host} className="h-full w-full touch-none"/><div className="absolute left-3 top-3 flex flex-wrap gap-1.5"><span className="rounded-lg bg-white/95 px-2.5 py-1.5 text-xs font-semibold shadow-sm">{url?'GLB':'Demo'}</span><span className="rounded-lg bg-white/95 px-2.5 py-1.5 text-xs font-semibold shadow-sm">{meshes.length} mesh · {totalFaces.toLocaleString('vi-VN')} faces</span>{solo&&<span className="rounded-lg bg-teal px-2.5 py-1.5 text-xs font-semibold text-white">Solo</span>}</div>
 <div className="absolute bottom-3 left-3"><Button size="sm" disabled={!undoCount} onClick={undoDesign} aria-label="Hoàn tác" title="Hoàn tác đá và dấu khắc (Ctrl+Z)"><Undo2 size={15}/>Hoàn tác{undoCount?' ('+undoCount+')':''}</Button></div><div className="absolute bottom-3 right-3 flex gap-2"><Button size="sm" onClick={()=>sref.current?.controls.reset()} aria-label="Đặt lại camera"><RotateCcw size={15}/>Reset</Button><Button size="sm" onClick={()=>setSpin(v=>!v)}><RotateCw size={15}/>{spin?'Dừng xoay':'Tự xoay'}</Button></div>{loading&&<div className="absolute inset-0 grid place-items-center bg-white/70"><div className="generation-skeleton absolute inset-0 opacity-60"/><div className="relative rounded-xl bg-white px-4 py-3 text-sm font-medium">Đang tải GLB…</div></div>}</div>
 <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{tools.map(([id,n,Icon])=><button key={id} type="button" className="studio-tool justify-center py-3" aria-pressed={tool===id} onClick={()=>{setTool(id);if(id==='inspect')setPanel('scene');if(id==='gem'||id==='engrave'||id==='fill')setPanel('custom');setNotice('');}}><Icon size={17}/>{n}</button>)}</div>
 <div className="flex gap-2 rounded-xl bg-stone-50 p-3 text-sm text-stone-600" role="status"><CircleHelp size={17} className="mt-0.5 shrink-0 text-teal"/><span>{notice||instructions[tool]}</span></div>
 </section>
 <aside className="studio-control !p-4 md:!p-5"><div className="flex items-center justify-between"><div><h2 className="font-bold">Cấu hình thiết kế</h2><p className="su-help">Chỉnh từng thuộc tính của nhẫn.</p></div><Pill>{meshes.length+placements.length} lớp</Pill></div>
 <Tabs.Root value={panel} onValueChange={setPanel}><Tabs.List className="studio-subtabs !grid-cols-4"><Tabs.Trigger className="studio-subtab !px-1" value="custom"><SlidersHorizontal size={14}/>Sửa</Tabs.Trigger><Tabs.Trigger className="studio-subtab !px-1" value="scene"><Layers size={14}/>Scene</Tabs.Trigger><Tabs.Trigger className="studio-subtab !px-1" value="mesh"><Box size={14}/>Mesh</Tabs.Trigger><Tabs.Trigger className="studio-subtab !px-1" value="light"><Sun size={14}/>Sáng</Tabs.Trigger></Tabs.List>
 <Tabs.Content value="custom" className="mt-4 space-y-4"><div><div className="su-label mb-2">Kim loại thiết kế</div><p className="su-help mb-2">Áp dụng vào GLB xuất ra; chế độ xem ở toolbar chỉ để quan sát.</p><div className="grid grid-cols-2 gap-2">{[['original','Gốc'],['silver','Bạc'],['gold','Vàng'],['rose','Vàng hồng'],['platinum','Platinum']].map(([id,n])=><button key={id} type="button" aria-pressed={metal===id} className="studio-choice flex items-center gap-2 text-xs font-semibold" onClick={()=>chooseMetal(id)}><span className="h-5 w-5 shrink-0 rounded-full border border-black/10" style={{background:metals[id]||'linear-gradient(135deg,#f2f4f4,#89989c)'}}/>{n}</button>)}</div></div>
 <div className="border-t pt-4"><div className="mb-3 grid grid-cols-2 gap-2"><button className="studio-tool justify-center" aria-pressed={tool==='gem'} onClick={()=>{setTool('gem');setNotice('');}}><Gem size={15}/>Đính đá</button><button className="studio-tool justify-center" aria-pressed={tool==='engrave'} onClick={()=>{setTool('engrave');setNotice('');}}><Type size={15}/>Dấu khắc</button></div>
 {tool==='gem'&&<div className="mb-2"><Toggle label="Gắn đôi hai bên" description="Bấm một bên, bên kia tự gắn đối xứng. Hợp với mắt, vây." checked={pair} onCheckedChange={setPair}/></div>}
 {(tool==='gem'||tool==='engrave')&&<div className="mb-4"><Toggle label="Tự hút vào điểm cân đối" description="Chỉ hút khi trỏ gần đỉnh, giữa bản, đối xứng. Tắt để đặt chính xác từng điểm." checked={snap} onCheckedChange={setSnap}/></div>}
 {tool==='gem'?<div className="space-y-4"><div className="space-y-2"><span className="su-label">{pickedStone?'Sửa '+pickedStone.slot:'Loại đá'}</span><div className="grid grid-cols-2 gap-2">{STONES.map(g=><button type="button" key={g.id} className="studio-choice !p-2.5 flex items-center gap-2 text-xs font-semibold" aria-pressed={spec.stone===g.id} onClick={()=>changeSpec({stone:g.id})}><span className="h-4 w-4 shrink-0 rounded-full border border-black/10" style={{background:g.color}}/>{g.name}</button>)}</div></div>
 <div className="grid grid-cols-2 gap-2"><Field label="Kiểu cắt"><select className="field" value={spec.cut} onChange={e=>changeSpec({cut:e.target.value})}>{CUTS.map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></Field><Field label="Kiểu gắn"><select className="field" value={spec.setting} onChange={e=>changeSpec({setting:e.target.value})}>{Object.entries(SETTINGS).map(([id,x])=><option key={id} value={id}>{x.name}</option>)}</select></Field></div>
 <Field label="Đường kính đá (mm)"><div className="flex items-center gap-3"><input aria-label="Đường kính đá" type="range" className="min-w-0 flex-1 accent-teal" min={SIZE.min} max={SIZE.max} step={SIZE.step} value={spec.size} onChange={e=>changeSpec({size:Number(e.target.value)})}/><span className="rounded-lg border px-2 py-1 text-sm font-semibold">{spec.size} mm</span></div></Field>
 {pickedStone?<div className="grid grid-cols-2 gap-2"><Button size="sm" onClick={()=>setSelected('')}>Gắn viên mới</Button><Button size="sm" onClick={()=>remove(pickedStone.id)}><Trash2 size={14}/>Xóa viên này</Button></div>:<p className="su-help">{stoneCount}/{MAX_STONES} viên. Bấm vào viên đã gắn để sửa, kéo để di chuyển, giữ Shift rồi kéo lên/xuống để đổi cỡ.</p>}</div>:tool==='engrave'?<div className="space-y-4"><Field label="Dạng dấu khắc"><select className="field" value={engraveKind} onChange={e=>{setEngraveKind(e.target.value);setArt('');}}>{[['TEXT','Tên / ngày tháng'],['FINGERPRINT','Vân tay'],['SOUNDWAVE','Sóng âm (ảnh)']].map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></Field><Field label="Vị trí"><select className="field" value={engraveZone} onChange={e=>setEngraveZone(e.target.value)}>{[['INNER','Mặt trong'],['OUTER','Mặt ngoài'],['SIDE','Mặt cạnh']].map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></Field>
 {engraveKind==='TEXT'?<Field label="Nội dung"><input className="field" maxLength={36} value={text} onChange={e=>setText(e.target.value)}/></Field>:<label className="su-button su-outline w-full cursor-pointer"><Upload size={15}/>{art?'Đổi ảnh dấu khắc':'Tải SVG hoặc ảnh đen trắng'}<input type="file" accept="image/svg+xml,image/png,image/jpeg,image/webp" className="hidden" onChange={e=>onArt(e.target.files?.[0])}/></label>}
 {engraveKind==='FINGERPRINT'&&<div className="grid grid-cols-2 gap-2"><Field label="Bàn tay"><select className="field" value={hand} onChange={e=>setHand(e.target.value)}><option value="LEFT">Trái</option><option value="RIGHT">Phải</option></select></Field><Field label="Ngón tay"><select className="field" value={finger} onChange={e=>setFinger(e.target.value)}>{[['THUMB','Cái'],['INDEX','Trỏ'],['MIDDLE','Giữa'],['RING','Áp út'],['LITTLE','Út']].map(([v,n])=><option value={v} key={v}>{n}</option>)}</select></Field></div>}
 <Field label="Chiều rộng dấu (mm)"><div className="flex items-center gap-3"><input aria-label="Chiều rộng dấu khắc" type="range" className="min-w-0 flex-1 accent-teal" min="1" max="12" step=".5" value={engraveWidth} onChange={e=>setEngraveWidth(e.target.value)}/><span className="rounded-lg border px-2 py-1 text-sm font-semibold">{engraveWidth} mm</span></div></Field><p className="su-help">Rê chuột lên nhẫn để xem trước chữ khắc lõm (đỏ: không đặt được, ví dụ trùng dòng khác); đổi nội dung hoặc chiều rộng thì bản xem trước đổi theo. Kéo một dòng đã khắc để dời lên/xuống; giữ Shift rồi kéo lên/xuống để phóng to/thu nhỏ. Dòng chữ luôn nằm trong bản nhẫn. Đặt gần một dòng có sẵn thì tự thẳng hàng sát trên/dưới để khắc nhiều dòng (bật Tự hút). Dấu khắc là decal preview, không cắt sâu vào mesh. Ảnh dấu được xử lý tại trình duyệt.</p></div>:tool==='fill'?<div className="space-y-3 rounded-xl bg-stone-50 p-4"><p className="text-sm font-semibold">Lấp phần lõm ở lòng nhẫn</p><p className="su-help">Bấm vào giữa chỗ lõm. Đáy được nâng lên phẳng với hai gờ bên cạnh, size lòng nhẫn không đổi. Nhẫn sẽ nặng hơn vì thêm kim loại.</p><Button size="sm" className="w-full" disabled={!fills} onClick={undoLast}><Undo2 size={14}/>Hoàn tác lấp lõm</Button></div>:<div className="rounded-xl bg-stone-50 p-4 text-center"><Gem size={22} className="mx-auto mb-2 text-stone-400"/><p className="su-help">Chọn Đính đá hoặc Dấu khắc để mở cấu hình tương ứng.</p></div>}</div></Tabs.Content>
 <Tabs.Content value="mesh" className="mt-4 space-y-4"><div className="flex items-center justify-between"><span className="su-label">Các thành phần</span><Pill>{bodyCount} BODY</Pill></div><div className="max-h-64 space-y-2 overflow-y-auto">{meshes.map(m=><div key={m.id} className={'flex items-center gap-2 rounded-xl border p-2 '+(selected===m.id?'border-teal bg-emerald-50':'border-stone-200')}><button className="min-w-0 flex-1 text-left" onClick={()=>{setSelected(m.id);setTool('inspect');}}><div className="truncate text-xs font-bold">{m.name}</div><div className="text-[10px] text-stone-500">{m.faces.toLocaleString()} faces</div></button><select aria-label={'Phân loại '+m.name} className="rounded-lg border bg-white p-1.5 text-xs" value={m.role} onChange={e=>setRole(m.id,e.target.value)}>{roles.map(r=><option key={r}>{r}</option>)}</select></div>)}</div><Disclosure title={<><Ruler size={15}/>Kích thước & trục</>} defaultOpen><div className="grid grid-cols-3 gap-2"><Field label="Lòng (mm)"><input aria-label="Lòng nhẫn (mm)" className="field !px-2.5" type="number" min="10" max="30" step=".1" disabled={placements.length>0} value={inner} onChange={e=>setInner(e.target.value)} onBlur={()=>setInner(v=>Math.max(10,Math.min(30,Number(v)||18)))}/></Field><Field label="Trục lỗ"><select className="field !px-2.5" value={axisLock} disabled={placements.length>0} onChange={e=>setAxisLock(e.target.value)}><option value="">Tự động ({axis.toUpperCase()})</option>{['x','y','z'].map(a=><option key={a} value={a}>{a.toUpperCase()}</option>)}</select></Field><Field label="Đỉnh nhẫn"><select className="field !px-2.5" value={topDeg} disabled={placements.length>0} onChange={e=>setTopDeg(Number(e.target.value))}>{[0,90,180,270].map(d=><option key={d} value={d}>{d}°</option>)}</select></Field></div>
 {measured?<table className="w-full text-xs" data-testid="measured"><thead><tr className="text-left text-stone-500"><th className="py-1 font-medium">Đo được</th><th className="font-medium">GLB</th><th className="font-medium">Yêu cầu</th></tr></thead><tbody>{[['Lòng',measured.innerMm,want?.innerMm],['Rộng bản',measured.widthMm,want?.widthMm],['Độ dày',measured.thicknessMm,want?.thicknessMm],['Chỗ mỏng nhất',measured.minThicknessMm,null]].map(([n,v,w])=><tr key={n} className="border-t"><td className="py-1.5">{n}</td><td className={'font-bold '+(w&&Math.abs(v-w)>.2?'text-amber-700':'')}>{v.toFixed(2)} mm</td><td>{w?w+' mm'+(Math.abs(v-w)>.2?' · lệch '+(v-w>0?'+':'')+(v-w).toFixed(1):' ✓'):'—'}</td></tr>)}</tbody></table>:<p className="text-xs text-amber-800">Chưa đo được lòng nhẫn.</p>}
 <p className="su-help">Quy đổi theo lòng nhẫn. Bản và độ dày của GLB do AI tạo có thể lệch; kỹ thuật dựng CAD theo cột Yêu cầu.{placements.length>0?' Xóa đá và dấu khắc để đổi số đo.':''}</p></Disclosure></Tabs.Content>
 <Tabs.Content value="scene" className="mt-4 space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="su-label">Scene Outliner</span><Button size="sm" variant="ghost" onClick={showAll}><Eye size={14}/>Hiện tất cả</Button></div><p className="su-help">Chọn để highlight. Mắt để ẩn/hiện; biểu tượng focus để solo.</p>
 <div className="max-h-[390px] space-y-2 overflow-y-auto rounded-xl border bg-stone-50/60 p-2"><div className="flex items-center gap-2 px-1 py-1 text-xs font-bold text-stone-600"><Layers size={14}/>Mesh nguồn <span className="ml-auto">{meshes.length}</span></div>{meshes.map(m=><SceneRow key={m.id} name={m.name} detail={m.role+' · '+m.faces.toLocaleString('vi-VN')+' faces'} visible={shown(m.id)} selected={selected===m.id} solo={solo===m.id} onSelect={()=>selectLayer(m.id)} onToggle={()=>toggleVisibility(m.id)} onSolo={()=>soloLayer(m.id)}/>)}
 <div className="flex items-center gap-2 border-t px-1 pt-3 text-xs font-bold text-stone-600"><Gem size={14}/>Cá nhân hóa<span className="ml-auto">{placements.length}</span></div>{!placements.length?<p className="px-2 py-3 text-xs text-stone-400">Chưa có lớp tùy chỉnh.</p>:placements.map(x=><SceneRow key={x.id} name={x.slot?x.slot+' · '+x.stoneName:x.content||x.node} kind={x.type==='GEMSTONE'?'gem':'mark'} detail={x.slot?x.diameterMm+' mm · '+(SETTINGS[x.setting]?.name||'')+(x.warnings?.length?' · cần xem lại':''):x.type+' · '+x.anchor.surface} visible={shown(x.id)} selected={selected===x.id} solo={solo===x.id} onSelect={()=>{if(x.slot){setSelected(x.id);setTool('gem');setPanel('custom');setSpec({stone:x.stoneId,cut:x.cut,size:x.diameterMm,setting:x.setting});}else selectLayer(x.id);}} onToggle={()=>toggleVisibility(x.id)} onSolo={()=>soloLayer(x.id)} onRemove={()=>remove(x.id)}/>)}</div>
 {meshes.length===1&&<div className="rounded-xl border border-amber-100 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">GLB chỉ có một mesh. Dùng Blender Lab để tách các khối rời hoặc theo vật liệu; các phần đã nối liền có thể không tự tách được.</div>}
 <div className="grid grid-cols-2 gap-2"><Button size="sm" onClick={()=>download(JSON.stringify(metadata(),null,2),'memora-design.json','application/json')}><Download size={14}/>Metadata</Button><Button size="sm" variant="ghost" disabled={!placements.length} onClick={clear}><Trash2 size={14}/>Xóa dấu/đá</Button></div>{onOpenBlender&&<Button className="w-full" disabled={blenderBusy} onClick={onOpenBlender}><Layers size={15}/>Tách/sửa mesh trong Blender</Button>}<p className="su-help">Ẩn/solo chỉ để xem. Xuất GLB vẫn giữ toàn bộ lớp.</p></Tabs.Content>
 <Tabs.Content value="light" className="mt-4"><LightingPanel view={view} setView={setView}/></Tabs.Content></Tabs.Root>
 <div className="border-t pt-3 text-[11px] leading-relaxed text-stone-500"><b className="block text-teal">✓ Đá, dấu khắc và thiết lập được tự lưu trên trình duyệt này.</b>Bản xem trước chưa kiểm định khả năng sản xuất. GLB và metadata có thể chứa dấu cá nhân bạn thêm.</div></aside></div>;
}