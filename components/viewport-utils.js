import * as THREE from 'three';
export const PREVIEW_MODES=[['design','Thiết kế'],['original','Gốc GLB'],['clay','Clay / Form'],['silver','Bạc'],['gold','Vàng'],['rose','Vàng hồng'],['wire','Wireframe'],['normal','Normals']];
export const PREVIEW_COLORS={silver:'#c8d2d8',gold:'#e4b454',rose:'#d9a199',clay:'#a4aeb5'};
export const VIEW_DEFAULTS={mode:'clay',light:'studio',exposure:1.05,roughness:.25,metalness:1,background:'neutral',grid:false,axes:false};
const rigs={studio:{ambient:.35,key:2.5,fill:1.2,rim:2.2,env:1},jewelry:{ambient:.2,key:3.4,fill:.75,rim:3.8,env:1.35},soft:{ambient:.65,key:1.5,fill:1.3,rim:.8,env:.7}};
export function createViewRig(scene){
 const ambient=new THREE.HemisphereLight(0xffffff,0x66717e,.35);
 const key=new THREE.DirectionalLight(0xfff3dc,2.5);key.position.set(3,4,5);
 const fill=new THREE.DirectionalLight(0xdceaff,1.2);fill.position.set(-4,2,3);
 const rim=new THREE.DirectionalLight(0xffffff,2.2);rim.position.set(0,3,-5);
 const grid=new THREE.GridHelper(8,32,0x718b87,0xb8c2c5);grid.position.y=-1.3;grid.visible=false;
 const axes=new THREE.AxesHelper(1.6);axes.visible=false;
 scene.add(ambient,key,fill,rim,grid,axes);
 return {ambient,key,fill,rim,grid,axes};
}
export function applyViewRig(s,v){
 const l=rigs[v.light]||rigs.studio;
 s.rig.ambient.intensity=l.ambient;s.rig.key.intensity=l.key;s.rig.fill.intensity=l.fill;s.rig.rim.intensity=l.rim;
 s.scene.environmentIntensity=l.env;s.renderer.toneMappingExposure=Number(v.exposure);
 s.scene.background.set(v.background==='dark'?'#252e35':v.background==='light'?'#f2f4f5':'#c6d0d4');
 s.rig.grid.visible=v.grid;s.rig.axes.visible=v.axes;
}
export function previewMaterial(v){
 if(v.mode==='wire')return new THREE.MeshBasicMaterial({color:0x136f67,wireframe:true,side:THREE.DoubleSide});
 if(v.mode==='normal')return new THREE.MeshNormalMaterial({side:THREE.DoubleSide});
 if(v.mode==='clay')return new THREE.MeshStandardMaterial({color:PREVIEW_COLORS.clay,metalness:0,roughness:.67});
 if(PREVIEW_COLORS[v.mode])return new THREE.MeshStandardMaterial({color:PREVIEW_COLORS[v.mode],metalness:Number(v.metalness),roughness:Number(v.roughness)});
 return null;
}
export function cameraView(s,axis='z',mode='angle',save=false){
 if(!s)return;
 const n=new THREE.Vector3(axis==='x'?1:0,axis==='y'?1:0,axis==='z'?1:0);
 const side=axis==='x'?new THREE.Vector3(0,0,1):new THREE.Vector3(1,0,0);
 const dir=mode==='front'?n:mode==='side'?side:n.clone().multiplyScalar(1.5).addScaledVector(side,.75).addScaledVector(new THREE.Vector3(0,1,0),axis==='y'?0:.55);
 s.controls.target.set(0,0,0);if(Math.abs(dir.clone().normalize().y)>.999)dir.addScaledVector(side,.001);
 s.camera.position.copy(dir.normalize().multiplyScalar(4.8));s.camera.lookAt(s.controls.target);s.controls.update();if(save)s.controls.saveState();
}
export function disposeRig(r){if(!r)return;for(const x of [r.grid,r.axes]){x.geometry.dispose();(Array.isArray(x.material)?x.material:[x.material]).forEach(m=>m.dispose());}}