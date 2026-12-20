'use client';
import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {DecalGeometry} from 'three/addons/geometries/DecalGeometry.js';

const tones={silver:'#d9e1e6',gold:'#e5ba63',rose:'#dba096'};
const stones={sapphire:'#3978cf',ruby:'#c42b49',emerald:'#168e66',diamond:'#e6f5ff'};
function dispose(o){o.traverse(x=>{if(x.geometry)x.geometry.dispose();if(x.material)(Array.isArray(x.material)?x.material:[x.material]).forEach(m=>m.dispose());});}
export default function Viewer({url,metal,spin,tool,stone,engraving,clearCount,resetCount}){
 const host=useRef(null), state=useRef(null), live=useRef({}), [error,setError]=useState(''),[loading,setLoading]=useState(false);
 live.current={tool,stone,engraving};
 useEffect(()=>{
   const el=host.current; if(!el)return;
   let renderer;try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});}catch(e){setError('WebGL không khả dụng.');return;}
   const scene=new THREE.Scene();scene.background=new THREE.Color('#eaece9');
   const camera=new THREE.PerspectiveCamera(38,1,.01,100);camera.position.set(3.2,2.7,4);
   renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.25;
   el.appendChild(renderer.domElement);
   const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment(),env=pmrem.fromScene(room,.04);
   scene.environment=env.texture;room.dispose();pmrem.dispose();
   const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.minDistance=.75;controls.maxDistance=12;controls.autoRotateSpeed=1.6;
   const group=new THREE.Group(),marks=new THREE.Group();scene.add(group,marks);
   const s={scene,camera,renderer,controls,group,marks,original:new Map()};state.current=s;
   const ro=new ResizeObserver(()=>{const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();});ro.observe(el);
   let raf;function frame(){raf=requestAnimationFrame(frame);controls.update();renderer.render(scene,camera);}frame();
   let down;const canvas=renderer.domElement;
   const onDown=e=>{down=[e.clientX,e.clientY];};
   const onUp=e=>{
     if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5||!['gem','text'].includes(live.current.tool))return;
     const r=canvas.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),camera);
     const hit=ray.intersectObjects(group.children,true).find(h=>h.object.isMesh);if(!hit||!hit.face)return;
     const n=hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
     if(live.current.tool==='gem'){
       const gem=new THREE.Mesh(new THREE.OctahedronGeometry(.105,0),new THREE.MeshPhysicalMaterial({color:stones[live.current.stone]||stones.sapphire,metalness:.25,roughness:.08,clearcoat:1}));
       gem.position.copy(hit.point).addScaledVector(n,.06);gem.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),n);marks.add(gem);
     }else if(live.current.engraving.trim()){
       const c=document.createElement('canvas');c.width=1024;c.height=256;const ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);ctx.font='bold 98px Arial';ctx.fillStyle='#31302c';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(live.current.engraving.trim().slice(0,32),512,128,960);
       const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
       const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),n);
       const geo=new DecalGeometry(hit.object,hit.point,new THREE.Euler().setFromQuaternion(q),new THREE.Vector3(.62,.155,.14));
       const mat=new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4});marks.add(new THREE.Mesh(geo,mat));
     }
   };
   canvas.addEventListener('pointerdown',onDown);canvas.addEventListener('pointerup',onUp);
   return ()=>{cancelAnimationFrame(raf);ro.disconnect();canvas.removeEventListener('pointerdown',onDown);canvas.removeEventListener('pointerup',onUp);controls.dispose();dispose(group);dispose(marks);env.dispose();renderer.dispose();canvas.remove();state.current=null;};
 },[]);
 useEffect(()=>{
   const s=state.current;if(!s)return;let canceled=false;
   dispose(s.group);s.group.clear();dispose(s.marks);s.marks.clear();s.original.clear();setError('');setLoading(!!url);
   const attach=obj=>{
     if(canceled){dispose(obj);return;}
     const box=new THREE.Box3().setFromObject(obj),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),scale=2.25/Math.max(size.x,size.y,size.z,.00001);
     const centered=new THREE.Group();centered.add(obj);obj.position.sub(center);centered.scale.setScalar(scale);s.group.add(centered);
     centered.traverse(o=>{if(o.isMesh){s.original.set(o,o.material);}});
     if(tones[metal])for(const [o] of s.original){o.material=new THREE.MeshStandardMaterial({color:tones[metal],metalness:1,roughness:.24});}
     s.controls.reset();setLoading(false);
   };
   if(url)new GLTFLoader().load(url,g=>attach(g.scene),undefined,e=>{if(!canceled){setError('Không đọc được GLB: '+(e.message||'định dạng không hợp lệ'));setLoading(false);}});
   else {
     const sample=new THREE.Group(),band=new THREE.Mesh(new THREE.TorusGeometry(.85,.115,40,128),new THREE.MeshStandardMaterial({color:'#d9e1e6',metalness:1,roughness:.24}));sample.add(band);
     const setting=new THREE.Mesh(new THREE.CylinderGeometry(.24,.14,.16,24),new THREE.MeshStandardMaterial({color:'#d9e1e6',metalness:1,roughness:.24}));setting.position.y=.92;sample.add(setting);
     const gem=new THREE.Mesh(new THREE.OctahedronGeometry(.25,0),new THREE.MeshPhysicalMaterial({color:'#477acc',roughness:.12,metalness:.2,clearcoat:1}));gem.position.y=1.08;sample.add(gem);sample.rotation.x=-.24;attach(sample);
   }
   return ()=>{canceled=true;};
 },[url]);
 useEffect(()=>{const s=state.current;if(!s)return;for(const [obj,original] of s.original){if(obj.material!==original)obj.material.dispose();obj.material=tones[metal]?new THREE.MeshStandardMaterial({color:tones[metal],metalness:1,roughness:.24}):original;}},[metal]);
 useEffect(()=>{if(state.current)state.current.controls.autoRotate=spin;},[spin]);
 useEffect(()=>{const s=state.current;if(s){dispose(s.marks);s.marks.clear();}},[clearCount]);
 useEffect(()=>{state.current?.controls.reset();},[resetCount]);
 return <div className="relative h-[420px] w-full overflow-hidden rounded-xl bg-[#eaece9]"><div ref={host} className="h-full w-full touch-none"/><span className="absolute left-3 top-3 rounded-md bg-white/90 px-3 py-1.5 text-xs font-semibold">{url?'GLB preview':'DEMO · không tốn credits'}</span>{loading&&<div className="absolute inset-0 grid place-items-center bg-white/70 text-sm">Đang đọc GLB…</div>}{error&&<div className="absolute inset-x-3 bottom-3 rounded bg-red-50 p-3 text-sm text-red-700">{error}</div>}</div>;
}
