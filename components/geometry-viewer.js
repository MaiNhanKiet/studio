'use client';
import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {Loader2} from 'lucide-react';
import {createViewRig,applyViewRig,previewMaterial,cameraView,disposeRig} from './viewport-utils';

function disposeObject(root){root.traverse(x=>{if(x.geometry)x.geometry.dispose();if(x.material)(Array.isArray(x.material)?x.material:[x.material]).forEach(m=>m.dispose());});}
function clearHelpers(s){for(const h of s.helpers){s.scene.remove(h);h.geometry.dispose();h.material.dispose();}s.helpers=[];}
function clearMaterials(s){for(const [m,original] of s.original)m.material=original;for(const m of s.previewMats)m.dispose();s.previewMats.clear();}
function applyPreview(s,v){clearMaterials(s);for(const [m] of s.original){const mat=previewMaterial(v);if(mat){m.material=mat;s.previewMats.add(mat);}}applyViewRig(s,v);}
function applyLayers(s,{hidden,solo,selected}){clearHelpers(s);for(const [mesh,name] of s.names){mesh.visible=solo?name===solo:!(name&&hidden[name]);if(name&&selected.includes(name)&&mesh.visible){const h=new THREE.BoxHelper(mesh,0x15977b);s.scene.add(h);s.helpers.push(h);}}}
function originalNodeName(mesh,g,expected){
 let p=mesh;
 while(p){const assoc=g?.parser?.associations?.get(p),name=assoc?.nodes!==undefined?g.parser.json.nodes?.[assoc.nodes]?.name:p.userData?.name;if(name&&expected.has(name))return name;if(p.name&&expected.has(p.name))return p.name;p=p.parent;}
 return '';
}
export default function GeometryViewer({url,view,hidden,solo,selected,expectedNames,onMapped,onPick,spin,resetCount,cameraCommand}){
 const host=useRef(null),ref=useRef(null),live=useRef(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
 live.current={view,hidden,solo,selected,expectedNames,onMapped,onPick};
 useEffect(()=>{
  const el=host.current;if(!el)return;let renderer;try{renderer=new THREE.WebGLRenderer({antialias:true});}catch(e){setError('WebGL không khả dụng.');return;}
  const scene=new THREE.Scene();scene.background=new THREE.Color('#c6d0d4');const camera=new THREE.PerspectiveCamera(38,1,.01,100);camera.position.set(3,2.5,4);
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.toneMapping=THREE.ACESFilmicToneMapping;el.appendChild(renderer.domElement);
  const pm=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment(),env=pm.fromScene(room,.04);scene.environment=env.texture;room.dispose();pm.dispose();
  const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=.6;controls.maxDistance=12;
  const group=new THREE.Group();scene.add(group);const rig=createViewRig(scene);const s={scene,camera,renderer,controls,group,rig,original:new Map(),names:new Map(),previewMats:new Set(),helpers:[],axis:'z'};ref.current=s;applyViewRig(s,live.current.view);
  const ro=new ResizeObserver(()=>{const w=el.clientWidth,h=el.clientHeight;if(w&&h){renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}});ro.observe(el);
  let raf;function frame(){raf=requestAnimationFrame(frame);controls.update();renderer.render(scene,camera);}frame();
  let down;const canvas=renderer.domElement;const start=e=>{down=[e.clientX,e.clientY];};const end=e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;const b=canvas.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-b.left)/b.width*2-1,-(e.clientY-b.top)/b.height*2+1),camera);const hit=ray.intersectObjects([...s.names.keys()].filter(m=>m.visible),false)[0];if(hit){const name=s.names.get(hit.object);if(name)live.current.onPick?.(name,e.ctrlKey||e.metaKey||e.shiftKey);}};
  canvas.addEventListener('pointerdown',start);canvas.addEventListener('pointerup',end);
  return()=>{cancelAnimationFrame(raf);ro.disconnect();canvas.removeEventListener('pointerdown',start);canvas.removeEventListener('pointerup',end);controls.dispose();clearHelpers(s);clearMaterials(s);disposeObject(group);disposeRig(rig);env.dispose();renderer.dispose();canvas.remove();ref.current=null;};
 },[]);
 useEffect(()=>{
  const s=ref.current;if(!s)return;let canceled=false;clearHelpers(s);clearMaterials(s);disposeObject(s.group);s.group.clear();s.original.clear();s.names.clear();setError('');setLoading(!!url);live.current.onMapped?.([]);
  function attach(obj,g){
   if(canceled){disposeObject(obj);return;}
   obj.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(obj),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),max=Math.max(size.x,size.y,size.z);
   if(!Number.isFinite(max)||max<=1e-8){setError('Model không có hình học hợp lệ.');setLoading(false);return;}
   const centered=new THREE.Group();centered.add(obj);obj.position.sub(center);centered.scale.setScalar(2.4/max);s.group.add(centered);s.group.updateMatrixWorld(true);
   const expected=new Set(live.current.expectedNames||[]);obj.traverse(m=>{if(m.isMesh){s.original.set(m,m.material);s.names.set(m,originalNodeName(m,g,expected));}});
   const names=[...new Set([...s.names.values()].filter(Boolean))];live.current.onMapped?.(names);s.axis=['x','y','z'].sort((a,b)=>size[a]-size[b])[0];cameraView(s,s.axis,'angle',true);
   applyPreview(s,live.current.view);applyLayers(s,live.current);setLoading(false);
  }
  if(url)new GLTFLoader().load(url,g=>attach(g.scene,g),undefined,e=>{if(!canceled){setError('Không đọc được GLB: '+(e.message||'invalid asset'));setLoading(false);}});
  else{const g=new THREE.Group(),m=new THREE.Mesh(new THREE.TorusGeometry(1,.18,36,128),new THREE.MeshStandardMaterial({color:'#b3c3cb',metalness:1,roughness:.25}));m.name='Ring_Demo';g.add(m);attach(g);}
  return()=>{canceled=true;};
 },[url]);
 useEffect(()=>{const s=ref.current;if(s)applyPreview(s,view);},[view]);
 useEffect(()=>{const s=ref.current;if(s)applyLayers(s,{hidden,solo,selected});},[hidden,solo,selected]);
 useEffect(()=>{if(ref.current)ref.current.controls.autoRotate=spin;},[spin]);
 useEffect(()=>{const s=ref.current;if(s)s.controls.reset();},[resetCount]);
 useEffect(()=>{const s=ref.current;if(s&&cameraCommand)cameraView(s,s.axis,cameraCommand.mode);},[cameraCommand]);
 return <div className="studio-viewport"><div ref={host} className="h-full w-full touch-none"/><span className="absolute left-3 top-3 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs font-semibold shadow-sm">{url?'GLB preview':'DEMO · minh họa'}{solo?' · Solo':''}</span>{loading&&<div className="absolute inset-0 grid place-items-center bg-white/70"><div className="generation-skeleton absolute inset-0 opacity-60"/><div className="relative flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm"><Loader2 size={17} className="animate-spin text-teal"/>Đang đọc GLB…</div></div>}{error&&<div className="absolute inset-x-3 bottom-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}</div>;
}
