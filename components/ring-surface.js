// Hình học nhẫn: tìm lỗ nhẫn, đo kích thước, lấy điểm tham chiếu trên bề mặt, tự hút và kiểm tra vị trí gắn đá.
// Không phụ thuộc React/DOM để có thể test bằng Node.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {SETTINGS,MAX_STONES,STONE_GAP_MM} from './stone-catalog.js';

const TAU=Math.PI*2,SECTORS=72;
const PLANE={x:[1,2],y:[2,0],z:[0,1]},COMP={x:0,y:1,z:2};
export const axisVector=a=>new THREE.Vector3(a==='x'?1:0,a==='y'?1:0,a==='z'?1:0);
export const wrap=t=>{t=(t+Math.PI)%TAU;if(t<0)t+=TAU;return t-Math.PI;};
const median=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};

function collect(meshes){
 const out=[],owner=[],a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),n=new THREE.Vector3();
 meshes.forEach((m,k)=>{
  m.updateMatrixWorld(true);const p=m.geometry.attributes.position,ix=m.geometry.index,count=ix?ix.count:p.count;
  for(let i=0;i+2<count;i+=3){
   const [i0,i1,i2]=ix?[ix.getX(i),ix.getX(i+1),ix.getX(i+2)]:[i,i+1,i+2];
   a.fromBufferAttribute(p,i0).applyMatrix4(m.matrixWorld);b.fromBufferAttribute(p,i1).applyMatrix4(m.matrixWorld);c.fromBufferAttribute(p,i2).applyMatrix4(m.matrixWorld);
   if(n.crossVectors(b.clone().sub(a),c.clone().sub(a)).lengthSq()<1e-20)continue;
   out.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);owner.push(k);
  }
 });
 return {tri:Float32Array.from(out),owner};
}

// Đường tròn lớn nhất lọt qua hình chiếu của nhẫn = lòng nhẫn thực tế khi đeo.
function largestHole(tri,axis){
 const [i,j]=PLANE[axis],n=tri.length/9,all=new Float32Array(n*12);let w=0,x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
 for(let t=0;t<n;t++)for(let k=0;k<3;k++){
  const p=t*9+k*3,q=t*9+((k+1)%3)*3,x=tri[p+i],y=tri[p+j];
  all[w++]=x;all[w++]=y;all[w++]=(x+tri[q+i])/2;all[w++]=(y+tri[q+j])/2;
  if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
 }
 const stride=Math.max(1,Math.floor(all.length/2/20000))*2,sub=[];for(let k=0;k<all.length;k+=stride)sub.push(all[k],all[k+1]);
 const mx=(x0+x1)/2,my=(y0+y1)/2,half=Math.max(x1-x0,y1-y0)/2;
 const dist=(pts,cx,cy,floor)=>{let d=1e18;for(let k=0;k<pts.length;k+=2){const dx=pts[k]-cx,dy=pts[k+1]-cy,q=dx*dx+dy*dy;if(q<d){d=q;if(d<=floor)return d;}}return d;};
 let cx=mx,cy=my;
 const search=(pts,from,to)=>{
  let best=dist(pts,cx,cy,-1);
  for(let step=from;step>to;step/=2)for(let moved=true,guard=0;moved&&guard<24;guard++){
   moved=false;
   for(let d=0;d<8;d++){const qx=cx+Math.cos(d*TAU/8)*step,qy=cy+Math.sin(d*TAU/8)*step;if(Math.hypot(qx-mx,qy-my)>half*.5)continue;const v=dist(pts,qx,qy,best);if(v>best*(1+1e-7)){best=v;cx=qx;cy=qy;moved=true;}}
  }
  return best;
 };
 search(sub,half*.2,half*.002);const best=search(all,half*.008,half*.0001);
 const seen=new Set();for(let k=0;k<sub.length;k+=2)seen.add(Math.floor((Math.atan2(sub[k+1]-cy,sub[k]-cx)+Math.PI)/TAU*16)%16);
 return {axis,radius:Math.sqrt(best),cx,cy,half,enclosed:seen.size>=13};
}
export function detectHole(tri,forced){
 const found=(forced?[forced]:['x','y','z']).map(a=>largestHole(tri,a)).filter(h=>h.enclosed&&h.radius>h.half*.25).sort((a,b)=>b.radius-a.radius)[0];
 return found||null;
}

export class RingSurface{
 constructor(meshes,{axis,topDeg=0}={}){
  const {tri,owner}=collect(meshes);this.tri=tri;this.owner=owner;this.meshes=meshes;this.count=tri.length/9;
  const hole=this.count?detectHole(tri,axis):null;this.ok=!!hole;if(!hole)return;
  this.axis=hole.axis;this.radius=hole.radius;this.a=axisVector(hole.axis);
  this.u=(hole.axis==='y'?new THREE.Vector3(0,0,1):new THREE.Vector3(0,1,0)).applyAxisAngle(this.a,THREE.MathUtils.degToRad(topDeg));this.v=new THREE.Vector3().crossVectors(this.a,this.u);
  const c=[0,0,0],[i,j]=PLANE[hole.axis],k=COMP[hole.axis];let lo=1e9,hi=-1e9;for(let p=k;p<tri.length;p+=3){if(tri[p]<lo)lo=tri[p];if(tri[p]>hi)hi=tri[p];}
  c[i]=hole.cx;c[j]=hole.cy;c[k]=(lo+hi)/2;this.center=new THREE.Vector3(...c);
  // Chia tam giác theo góc quanh lỗ nhẫn để dò nhanh.
  this.sectors=Array.from({length:SECTORS},()=>[]);this.min=new Array(SECTORS).fill(1e9);this.max=new Array(SECTORS).fill(-1e9);
  this.mid3=new Float32Array(this.count*3);this.rad=new Float32Array(this.count);
  const p=new THREE.Vector3();
  for(let t=0;t<this.count;t++){
   const th=[],ax=[];let mx=0,my=0,mz=0;
   for(let q=0;q<3;q++){p.fromArray(tri,t*9+q*3);mx+=p.x/3;my+=p.y/3;mz+=p.z/3;const s=this.polar(p);th.push(s.theta);ax.push(s.axial);const b=this.sector(s.theta);if(s.axial<this.min[b])this.min[b]=s.axial;if(s.axial>this.max[b])this.max[b]=s.axial;}
   this.mid3.set([mx,my,mz],t*3);let r=0;for(let q=0;q<3;q++)r=Math.max(r,Math.hypot(tri[t*9+q*3]-mx,tri[t*9+q*3+1]-my,tri[t*9+q*3+2]-mz));this.rad[t]=r;
   const d1=wrap(th[1]-th[0]),d2=wrap(th[2]-th[0]),from=Math.min(0,d1,d2),to=Math.max(0,d1,d2),s0=Math.floor((th[0]+from+Math.PI)/TAU*SECTORS),s1=Math.floor((th[0]+to+Math.PI)/TAU*SECTORS);
   for(let s=s0;s<=s1;s++)this.sectors[((s%SECTORS)+SECTORS)%SECTORS].push(t);
  }
  for(let s=0;s<SECTORS;s++)if(this.max[s]<this.min[s])for(let d=1;d<SECTORS;d++){const q=[(s+d)%SECTORS,(s-d+SECTORS)%SECTORS].find(x=>this.max[x]>=this.min[x]);if(q!==undefined){this.min[s]=this.min[q];this.max[s]=this.max[q];break;}}
 }
 sector(theta){return Math.min(SECTORS-1,Math.floor((wrap(theta)+Math.PI)/TAU*SECTORS));}
 polar(p){const d=p.clone().sub(this.center),x=d.dot(this.u),y=d.dot(this.v);return {theta:Math.atan2(y,x),axial:d.dot(this.a),rho:Math.hypot(x,y)};}
 dir(theta){return this.u.clone().multiplyScalar(Math.cos(theta)).addScaledVector(this.v,Math.sin(theta));}
 lerp(arr,theta){const f=(wrap(theta)+Math.PI)/TAU*SECTORS-.5,i=Math.floor(f),t=f-i,q=s=>arr[((s%SECTORS)+SECTORS)%SECTORS];return q(i)*(1-t)+q(i+1)*t;}
 mid(theta){return (this.lerp(this.min,theta)+this.lerp(this.max,theta))/2;}
 width(theta){return this.lerp(this.max,theta)-this.lerp(this.min,theta);}
 mmPerUnit(innerMm){return innerMm/(2*this.radius);}
 hit(t,o,d){
  const T=this.tri,k=t*9,ax=T[k],ay=T[k+1],az=T[k+2],e1x=T[k+3]-ax,e1y=T[k+4]-ay,e1z=T[k+5]-az,e2x=T[k+6]-ax,e2y=T[k+7]-ay,e2z=T[k+8]-az;
  const px=d.y*e2z-d.z*e2y,py=d.z*e2x-d.x*e2z,pz=d.x*e2y-d.y*e2x,det=e1x*px+e1y*py+e1z*pz;if(Math.abs(det)<1e-14)return null;
  const sx=o.x-ax,sy=o.y-ay,sz=o.z-az,u=(sx*px+sy*py+sz*pz)/det;if(u<-1e-5||u>1.00001)return null;
  const qx=sy*e1z-sz*e1y,qy=sz*e1x-sx*e1z,qz=sx*e1y-sy*e1x,v=(d.x*qx+d.y*qy+d.z*qz)/det;if(v<-1e-5||u+v>1.00001)return null;
  const s=(e2x*qx+e2y*qy+e2z*qz)/det;return s>1e-7?s:null;
 }
 normal(t){const T=this.tri,k=t*9;return new THREE.Vector3(T[k+3]-T[k],T[k+4]-T[k+1],T[k+5]-T[k+2]).cross(new THREE.Vector3(T[k+6]-T[k],T[k+7]-T[k+1],T[k+8]-T[k+2])).normalize();}
 // Điểm trên mặt ngoài/trong tại góc theta và vị trí ngang axial.
 point(theta,axial,side='OUTER'){
  const d=this.dir(theta),o=this.center.clone().addScaledVector(this.a,axial),hits=[];
  for(const t of this.sectors[this.sector(theta)]){const s=this.hit(t,o,d);if(s!==null)hits.push({s,t});}
  if(!hits.length)return null;hits.sort((a,b)=>a.s-b.s);
  const uniq=hits.filter((h,i)=>!i||h.s-hits[i-1].s>1e-5),inner=side==='INNER',h=inner?uniq[0]:uniq[uniq.length-1],other=inner?uniq[1]:uniq[uniq.length-2];
  const normal=this.normal(h.t);if((normal.dot(d)<0)!==inner)normal.negate();
  return {point:o.addScaledVector(d,h.s),normal,rho:h.s,wall:other?Math.abs(h.s-other.s):0,mesh:this.meshes[this.owner[h.t]],triangle:h.t};
 }
 tangent(normal,theta){const t=new THREE.Vector3().crossVectors(this.a,this.dir(theta));t.addScaledVector(normal,-t.dot(normal));return t.lengthSq()>1e-8?t.normalize():this.a.clone();}
 // Dò vành elip quanh điểm gắn: trả về pháp tuyến các điểm chạm, độ tụt và số điểm hụt.
 probe(point,normal,tangent,rx,rz,samples){
  const z=new THREE.Vector3().crossVectors(tangent,normal).normalize(),R=Math.max(rx,rz),h=R*1.2+.02,near=[],M=this.mid3,seen=new Set(),s=this.polar(point),span=Math.min(SECTORS/2,Math.ceil(R*1.5/s.rho/TAU*SECTORS)+1),base=this.sector(s.theta);
  for(let q=-span;q<=span;q++)for(const t of this.sectors[(base+q+SECTORS)%SECTORS]){if(seen.has(t))continue;seen.add(t);const k=t*3;if(Math.hypot(M[k]-point.x,M[k+1]-point.y,M[k+2]-point.z)<R*1.6+h+this.rad[t])near.push(t);}
  const down=normal.clone().negate(),normals=[],heights=[],pts=[];let drop=0,miss=0;
  for(let i=0;i<samples;i++){
   const q=i/samples*TAU,o=point.clone().addScaledVector(tangent,Math.cos(q)*rx).addScaledVector(z,Math.sin(q)*rz).addScaledVector(normal,h);let best=1e9,who=-1;
   for(const t of near){const d=this.hit(t,o,down);if(d!==null&&d<best){best=d;who=t;}}
   const n=who<0?null:this.normal(who);if(n&&n.dot(normal)<0)n.negate();
   if(!n||n.dot(normal)<.2){miss++;continue;}
   normals.push(n);heights.push(h-best);pts.push(o.addScaledVector(down,best));drop=Math.max(drop,Math.abs(best-h));
  }
  return {normals,drop,miss,heights,pts};
 }
 // Khoảng cách tới mặt đối diện khi đi từ bề mặt vào trong.
 depth(point,normal){const d=normal.clone().negate(),o=point.clone().addScaledVector(d,1e-4);let best=0;for(let t=0;t<this.count;t++){const s=this.hit(t,o,d);if(s!==null&&s>1e-3&&(!best||s<best))best=s;}return best;}
 // Điểm đối xứng qua mặt phẳng giữa bản nhẫn (mắt trái <-> mắt phải).
 mirror(point,normal,reach){
  const ax=point.clone().sub(this.center).dot(this.a),q=point.clone().addScaledVector(this.a,-2*ax),n=normal.clone().addScaledVector(this.a,-2*normal.dot(this.a)).normalize(),o=q.clone().addScaledVector(n,reach),d=n.clone().negate();let best=1e9,who=-1;
  for(let t=0;t<this.count;t++){const s=this.hit(t,o,d);if(s!==null&&s<best){best=s;who=t;}}
  if(who<0||best>reach*2)return null;const m=this.normal(who);if(m.dot(n)<0)m.negate();return {point:o.addScaledVector(d,best),normal:m};
 }
 // Số đo phần thân dưới (không tính phần đầu nhẫn nhô cao).
 measure(mm){
  const widths=[],walls=[];let min=1e9;
  for(let s=0;s<SECTORS;s++){const th=(s+.5)/SECTORS*TAU-Math.PI,h=this.point(th,this.mid(th));if(h?.wall)min=Math.min(min,h.wall);if(Math.abs(th)<Math.PI/2)continue;widths.push(this.width(th));if(h?.wall)walls.push(h.wall);}
  return {innerMm:2*this.radius*mm,widthMm:median(widths)*mm,thicknessMm:median(walls)*mm,minThicknessMm:min===1e9?0:min*mm};
 }
}

const stretchOf=cut=>cut==='oval'?1.45:1;
export function stoneRadius(spec,mm){return spec.size/2/mm;}
// Kiểm tra một vị trí. placed: [{id,theta,axial,point,spec}], marks: [{matrix,w,h}]
export function evaluateStone(surface,mm,spec,theta,axial,placed=[],marks=[],selfId=null){
 const bad=(reason,extra={})=>({ok:false,reason,theta,axial,...extra});
 const h=surface.point(theta,axial,'OUTER');if(!h)return bad('Không có bề mặt ngoài tại đây.');
 const rule=SETTINGS[spec.setting]||SETTINGS.PRONG_4,r=stoneRadius(spec,mm),k=stretchOf(spec.cut),rx=r*rule.base*k+rule.edge/mm,rz=r*rule.base+rule.edge/mm;
 const first=surface.probe(h.point,h.normal,surface.tangent(h.normal,theta),rx*.75,rz*.75,8);
 const normal=h.normal.clone();for(const n of first.normals)normal.add(n);normal.normalize();
 const tangent=surface.tangent(normal,theta),rim=surface.probe(h.point,normal,tangent,rx,rz,16);
 const lift=r*rule.lift,embed=Math.min(rim.drop,rx)+.08/mm,quaternion=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(tangent,normal,new THREE.Vector3().crossVectors(tangent,normal)));
 const pose={theta,axial,point:h.point,normal,tangent,quaternion,position:h.point.clone().addScaledVector(normal,lift),lift,embed,wallMm:h.wall*mm};
 const others=placed.filter(x=>x.id!==selfId);
 if(others.length>=MAX_STONES)return bad('Đã đạt tối đa '+MAX_STONES+' viên đá.',pose);
 if(others.some(x=>x.point.distanceTo(h.point)<r*k+stoneRadius(x.spec,mm)*stretchOf(x.spec.cut)+STONE_GAP_MM/mm))return bad('Quá gần viên đá khác.',pose);
 for(const m of marks){const q=h.point.clone().applyMatrix4(m.inverse);if(Math.abs(q.x)<m.w/2+r*k&&Math.abs(q.y)<m.h/2+r&&Math.abs(q.z)<1.2/mm)return bad('Đè lên dấu khắc.',pose);}
 if(rim.miss>0||rim.drop*mm>rule.drop(spec.size))return bad('Quá sát mép hoặc bề mặt không đủ rộng. Thử đá nhỏ hơn.',pose);
 if(pose.wallMm-rule.seat(spec.size)<rule.wall)return bad('Thân nhẫn chỉ dày '+pose.wallMm.toFixed(1)+' mm, không đủ cho ổ đá này.',pose);
 return {ok:true,reason:'',...pose};
}
// Tự hút vào đỉnh nhẫn, vị trí đối xứng, cách đều, chính giữa hai viên, sát viên bên cạnh và đường giữa bản nhẫn.
export function snapCandidates(surface,mm,spec,theta,axial,placed=[],selfId=null,radiusMm=1.4){
 const others=placed.filter(x=>x.id!==selfId&&!x.offBand).sort((a,b)=>a.theta-b.theta),rho=surface.point(theta,surface.mid(theta))?.rho||surface.radius,limit=radiusMm/mm/rho,r=stoneRadius(spec,mm)*stretchOf(spec.cut),list=[[0,'Đỉnh nhẫn',0]];
 const sep=o=>2*Math.asin(Math.min(1,(r+stoneRadius(o.spec,mm)*stretchOf(o.spec.cut)+STONE_GAP_MM/mm)*1.03/(2*rho)));
 for(const o of others){if(Math.abs(o.theta)>.02)list.push([-o.theta,'Đối xứng',1]);const d=sep(o);list.push([o.theta+d,'Sát viên bên cạnh',4],[o.theta-d,'Sát viên bên cạnh',4]);}
 for(let i=1;i<others.length;i++){const a=others[i-1].theta,b=others[i].theta,d=b-a;list.push([(a+b)/2,'Chính giữa hai viên',2],[b+d,'Cách đều',3],[a-d,'Cách đều',3]);}
 const free=list.map(([t,label,rank])=>({t:wrap(t),label,rank,d:Math.abs(wrap(t-theta))})).filter(c=>c.d<=limit&&!others.some(o=>Math.abs(wrap(o.theta-c.t))<sep(o)*.95)).sort((a,b)=>(a.d+a.rank*limit*.04)-(b.d+b.rank*limit*.04));
 const near=others.filter(o=>Math.abs(o.axial-axial)<.5/mm).sort((a,b)=>Math.abs(a.axial-axial)-Math.abs(b.axial-axial))[0];
 return [...free,{t:theta,label:''}].map(c=>{
  const mid=surface.mid(c.t),toMid=Math.abs(axial-mid)<Math.max(.8/mm,surface.width(c.t)*.28)&&!!surface.point(c.t,mid);
  return {theta:c.t,axial:toMid?mid:near?near.axial:axial,label:c.label||(toMid?'Giữa bản nhẫn':'')};
 });
}
export const snapStone=(...a)=>snapCandidates(...a)[0];
// Vị trí tốt nhất cho con trỏ: điểm hút hợp lệ gần nhất, rồi đúng chỗ đang trỏ; nếu không có thì trả lý do của điểm hút đầu tiên.
export function placeStone(surface,mm,spec,theta,axial,{placed=[],marks=[],selfId=null,snap=true}={}){
 const raw={theta,axial,label:''},tries=snap?[...snapCandidates(surface,mm,spec,theta,axial,placed,selfId),raw]:[raw];let first=null;
 for(const c of tries){const e={...evaluateStone(surface,mm,spec,c.theta,c.axial,placed,marks,selfId),label:c.label};if(e.ok)return e;first||=e;}
 return first;
}

// Gắn tự do lên mọi bề mặt: bám đúng điểm và hướng đang trỏ. Chỉ chặn khi hai viên đá chồng nhau;
// các vấn đề gia công (mỏng, hẹp, mặt trong...) trả về trong warn để cảnh báo và ghi cho kỹ thuật.
export function evaluateFree(surface,mm,spec,point,hitNormal,{placed=[],marks=[],selfId=null}={}){
 const rule=SETTINGS[spec.setting]||SETTINGS.FLUSH,r=stoneRadius(spec,mm),k=stretchOf(spec.cut),{theta,axial}=surface.polar(point),normal=hitNormal.clone();
 // Hướng đá = mặt phẳng khớp với cả vành quanh viên đá, không phụ thuộc gờ nhỏ ngay dưới con trỏ.
 for(let pass=0;pass<3;pass++){const q=surface.probe(point,normal,surface.tangent(normal,theta),r*1.35*k,r*1.35,16);if(q.pts.length<10)break;const n=new THREE.Vector3();q.pts.forEach((a,i)=>n.add(new THREE.Vector3().crossVectors(a.clone().sub(point),q.pts[(i+1)%q.pts.length].clone().sub(point))));if(n.lengthSq()<1e-18)break;n.normalize();if(n.dot(normal)<0)n.negate();if(n.dot(hitNormal)<.3)break;normal.copy(n);}
 const tangent=surface.tangent(normal,theta),rim=surface.probe(point,normal,tangent,r*1.08*k,r*1.08,16),dome=surface.probe(point,normal,tangent,r*.5*k,r*.5,8),hs=[...rim.heights].sort((a,b)=>a-b),low=hs[0]??0,high=hs[Math.floor(hs.length*.75)]??0,seat=Math.min(r,Math.max(high,Math.max(0,...dome.heights)-r*.2)),lift=seat+r*rule.lift,embed=Math.min(r*1.5,Math.max(0,-low))+.1/mm,face=normal.dot(surface.dir(theta)),wallMm=surface.depth(point,normal)*mm;
 const pose={free:true,offBand:face<.7,theta,axial,point:point.clone(),hitNormal:hitNormal.clone(),normal,tangent,quaternion:new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(tangent,normal,new THREE.Vector3().crossVectors(tangent,normal))),position:point.clone().addScaledVector(normal,lift),lift,embed,wallMm,label:''},bad=reason=>({ok:false,reason,...pose});
 const others=placed.filter(x=>x.id!==selfId);
 if(others.length>=MAX_STONES)return bad('Đã đạt tối đa '+MAX_STONES+' viên đá.');
 if(others.some(x=>x.point.distanceTo(point)<(r*k+stoneRadius(x.spec,mm)*stretchOf(x.spec.cut))*.97))return bad('Chồng lên viên đá khác.');
 const warn=[];
 if(surface.polar(pose.position.clone().addScaledVector(normal,r*.3)).rho<surface.radius+.15/mm)warn.push('đá chạm ngón tay khi đeo');
 if(rim.miss>4||(hs[hs.length-1]-low)>r*1.6+.15/mm)warn.push('chỗ này hẹp hoặc cong so với cỡ đá');
 if(wallMm-rule.seat(spec.size)<.5)warn.push('chỉ dày '+wallMm.toFixed(1)+' mm');
 if(marks.some(m=>{const q=point.clone().applyMatrix4(m.inverse);return Math.abs(q.x)<m.w/2+r*k&&Math.abs(q.y)<m.h/2+r&&Math.abs(q.z)<1.2/mm;}))warn.push('đè lên dấu khắc');
 return {ok:true,reason:'',...pose,warn};
}

// Theo con trỏ: hút vào điểm cân đối nếu điểm đó hợp lệ và ở ngay gần (pullMm); còn lại gắn đúng chỗ đang trỏ.
export function followCursor(surface,mm,spec,point,hitNormal,{placed=[],marks=[],selfId=null,snap=true,pullMm=.8}={}){
 if(snap){const q=surface.polar(point);for(const c of snapCandidates(surface,mm,spec,q.theta,q.axial,placed,selfId)){if(!c.label)continue;const e=evaluateStone(surface,mm,spec,c.theta,c.axial,placed,marks,selfId);if(e.ok&&e.point.distanceTo(point)*mm<=pullMm)return {...e,label:c.label,warn:[]};}}
 return evaluateFree(surface,mm,spec,point,hitNormal,{placed,marks,selfId});
}

// ----- Lấp phần lõm ở mặt trong: nâng đáy lõm lên ngang hai gờ hai bên, không đổi cấu trúc lưới (lưới kín vẫn kín). -----
export function findRecess(surface,mm,theta,axial){
 const N=360,M=80,lo=Math.min(...surface.min),hi=Math.max(...surface.max),step=(hi-lo)/M,at=m=>lo+(m+.5)*step,cache=new Map();
 const column=c=>{if(!cache.has(c)){const th=(c+.5)/N*TAU-Math.PI;cache.set(c,Array.from({length:M},(_,m)=>surface.point(th,at(m),'INNER')?.rho??Infinity));}return cache.get(c);};
 // Từ đáy lõm đi ra một phía: qua sườn dốc (thấp hơn đáy ít nhất drop) rồi xuống tới đỉnh gờ. Gặp khoảng hở thì không phải chỗ lõm kín.
 const rim=(rho,m,dir,drop)=>{let top=rho[m],i=m;for(;;){i+=dir;if(i<0||i>=M||!Number.isFinite(rho[i]))return -1;top=Math.max(top,rho[i]);if(rho[i]<top-drop)break;}while(i+dir>=0&&i+dir<M&&rho[i+dir]<rho[i]-.02/mm)i+=dir;return i;};
 const pocketAt=(c,m)=>{const rho=column(c);if(m<0||m>=M||!Number.isFinite(rho[m]))return null;for(const d of [.3,.12]){const a=rim(rho,m,-1,d/mm),b=rim(rho,m,1,d/mm);if(a>=0&&b>=0)return {c,m:Math.round((a+b)/2),axL:at(a),axR:at(b),rhoL:rho[a],rhoR:rho[b],floor:Math.max(...rho.slice(a,b+1))};}return null;};
 const c0=Math.min(N-1,Math.floor((wrap(theta)+Math.PI)/TAU*N)),m0=Math.max(0,Math.min(M-1,Math.round((axial-lo)/step-.5)));let seed=null;
 for(let d=0;d*step*mm<=2&&!seed;d++)seed=pocketAt(c0,m0+d)||pocketAt(c0,m0-d); // bấm lệch tới 2 mm vẫn nhận ra chỗ lõm bên cạnh
 if(!seed)return null;
 const pocket=new Map([[c0,seed]]);for(const dir of [1,-1])for(let g=seed,n=1;n<N;n++){const c=(c0+dir*n+N*2)%N;if(pocket.has(c))break;const q=pocketAt(c,g.m);if(!q||Math.abs(q.axL-g.axL)*mm>1.2||Math.abs(q.axR-g.axR)*mm>1.2)break;pocket.set(c,q);g=q;}
 const smooth=new Map();let depth=0;for(const [c,g] of pocket){let span=0;while(span<3&&pocket.has((c+span+1)%N)&&pocket.has((c-span-1+N)%N))span++; // cửa sổ đối xứng để không bị trễ ở hai đầu
  const w=[];for(let d=-span;d<=span;d++)w.push(pocket.get((c+d+N)%N));const avg=k=>w.reduce((x,q)=>x+q[k],0)/w.length;smooth.set(c,{axL:avg('axL'),axR:avg('axR'),rhoL:avg('rhoL'),rhoR:avg('rhoR'),floor:Math.max(...w.map(q=>q.floor))});depth=Math.max(depth,(g.floor-Math.max(g.rhoL,g.rhoR))*mm);}
 return {N,pocket:smooth,depthMm:depth,spanDeg:pocket.size*360/N};
}
export function fillRecess(surface,mm,recess){
 const {N,pocket}=recess,undo=[],p=new THREE.Vector3(),key=(a,i)=>Math.round(a.getX(i)*2e4)+','+Math.round(a.getY(i)*2e4)+','+Math.round(a.getZ(i)*2e4);let moved=0;
 // Nội suy theo góc; ngoài hai đầu thì kéo dài theo độ dốc của gờ tối đa 1,5°.
 const keys=['axL','axR','rhoL','rhoR','floor'],mix=(a,b,t)=>Object.fromEntries(keys.map(k=>[k,a[k]+(b[k]-a[k])*t]));
 const entry=theta=>{
  const f=(wrap(theta)+Math.PI)/TAU*N-.5,c=Math.floor(f),t=f-c,at=x=>pocket.get((x+N*2)%N),a=at(c),b=at(c+1);if(a&&b)return mix(a,b,t);
  for(const [edge,dir] of [[c,1],[c+1,-1],[c-1,1],[c+2,-1]]){const e=at(edge),p=at(edge-dir);if(e&&p&&!at(edge+dir)){const d=Math.abs(f-edge);return d<=1.5?{...mix(p,e,1+d),floor:e.floor}:null;}}
  return null;
 };
 // Chỉ nhận điểm nhìn thấy được từ lòng nhẫn (kể cả sườn dốc), không đụng khe hở hay mặt ngoài phía sau.
 const seen=q=>{let far=0;for(const [dt,da] of [[0,0],[0,.06],[0,-.06],[.006,0],[-.006,0]]){const h=surface.point(q.theta+dt,q.axial+da/mm,'INNER');if(h)far=Math.max(far,h.rho);}return q.rho<=far+.12/mm;};
 for(const mesh of surface.meshes){
  const g=mesh.geometry,pos=g.attributes.position,nor=g.attributes.normal,ids=new Set(),old={mesh,position:pos.array.slice(),normal:nor?.array.slice()};
  const ix=g.index,n=ix?ix.count:pos.count,todo=new Map(),byKey=new Map();
  for(let i=0;i<pos.count;i++){
   p.fromBufferAttribute(pos,i);const q=surface.polar(p),e=entry(q.theta);if(!e||q.axial<=e.axL||q.axial>=e.axR)continue;
   const t=(q.axial-e.axL)/(e.axR-e.axL),target=e.rhoL+(e.rhoR-e.rhoL)*t;if(q.rho<=target+.005/mm||q.rho>e.floor+.35/mm)continue;
   const k=key(pos,i);if(!byKey.has(k))byKey.set(k,[]);byKey.get(k).push(i);todo.set(i,{q,target,ok:q.rho<=e.floor+.2/mm&&seen(q)});
  }
  // Góc khuất dưới đáy lõm: lan theo cạnh lưới, bỏ qua mặt hướng ra ngoài (khe hở, mặt ngoài nhẫn).
  const face=new Map(),links=new Map(),u=new THREE.Vector3(),v=new THREE.Vector3(),w=new THREE.Vector3();
  for(let f=0;f<n;f+=3){const a=[0,1,2].map(k=>ix?ix.getX(f+k):f+k);if(!a.some(x=>todo.has(x)))continue;u.fromBufferAttribute(pos,a[0]);v.fromBufferAttribute(pos,a[1]).sub(u);w.fromBufferAttribute(pos,a[2]).sub(u);const m=v.clone().cross(w),ks=a.map(x=>key(pos,x));for(const k of ks){if(!face.has(k)){face.set(k,new THREE.Vector3());links.set(k,new Set());}face.get(k).add(m);ks.forEach(x=>x!==k&&links.get(k).add(x));}}
  const queue=[],done=new Set();for(const [k,list] of byKey)if(list.some(i=>todo.get(i).ok)){done.add(k);queue.push(k);}
  const hops=new Map(queue.map(k=>[k,0]));for(let at=0;at<queue.length;at++)if(hops.get(queue[at])<3)for(const k of links.get(queue[at])||[]){if(done.has(k)||!byKey.has(k))continue;const {q}=todo.get(byKey.get(k)[0]),m=face.get(k);if(m.lengthSq()>0&&m.clone().normalize().dot(surface.dir(q.theta))>.3)continue;done.add(k);hops.set(k,hops.get(queue[at])+1);queue.push(k);}
  for(const k of done)for(const i of byKey.get(k)){const {q,target}=todo.get(i);p.fromBufferAttribute(pos,i).addScaledVector(surface.dir(q.theta),target-q.rho);pos.setXYZ(i,p.x,p.y,p.z);ids.add(i);}
  if(!ids.size)continue;undo.push(old);moved+=ids.size;pos.needsUpdate=true;g.computeBoundingBox();g.computeBoundingSphere();
  if(nor){ // chỉ tính lại pháp tuyến quanh vùng vừa lấp
   const sum=new Map(),touch=new Set(),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),f=[];
   for(let i=0;i<n;i+=3){const v=[0,1,2].map(k=>ix?ix.getX(i+k):i+k);if(v.some(x=>ids.has(x)))v.forEach(x=>touch.add(key(pos,x)));}
   for(let i=0;i<n;i+=3){const v=[0,1,2].map(k=>ix?ix.getX(i+k):i+k),ks=v.map(x=>key(pos,x));if(!ks.some(x=>touch.has(x)))continue;a.fromBufferAttribute(pos,v[0]);b.fromBufferAttribute(pos,v[1]);c.fromBufferAttribute(pos,v[2]);const m=b.clone().sub(a).cross(c.clone().sub(a));ks.forEach(x=>{if(!sum.has(x))sum.set(x,new THREE.Vector3());sum.get(x).add(m);});f.push(v);}
   for(const v of f)for(const x of v){const k=key(pos,x),m=sum.get(k);if(touch.has(k)&&m.lengthSq()>1e-18){const u=m.clone().normalize();nor.setXYZ(x,u.x,u.y,u.z);}}nor.needsUpdate=true;
  }
 }
 return {moved,undo};
}
export function undoFill(undo){for(const {mesh,position,normal} of undo){const g=mesh.geometry;g.attributes.position.array.set(position);g.attributes.position.needsUpdate=true;if(normal){g.attributes.normal.array.set(normal);g.attributes.normal.needsUpdate=true;}g.computeBoundingBox();g.computeBoundingSphere();}}

// ----- Dựng đá và chấu. Gốc cụm = tâm vành đá (girdle), +Y hướng ra ngoài, theo chuẩn GEM_SLOT của memora-3d. -----
export function facetGeometry(cut,r){
 const n=cut==='square'?4:16,k=stretchOf(cut),turn=cut==='square'?Math.PI/4:0,pos=[],indices=[],rings=[[.58,.30],[.96,.04],[1,0],[.92,-.07],[0,-.75]];
 for(const [radius,y] of rings)for(let i=0;i<n;i++){const a=i/n*TAU+turn;pos.push(Math.cos(a)*radius*r*k,y*r,Math.sin(a)*radius*r);}
 for(let j=0;j<rings.length-1;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n,c=(j+1)*n+i,d=(j+1)*n+(i+1)%n;indices.push(a,b,c);if(rings[j+1][0])indices.push(b,d,c);}
 for(let i=1;i<n-1;i++)indices.push(0,i+1,i);
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(indices);const flat=g.toNonIndexed();g.dispose();flat.computeVertexNormals();return flat;
}
function rod(a,b,r0,r1){const d=b.clone().sub(a),g=new THREE.CylinderGeometry(r1,r0,d.length(),10);g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize()));g.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);return g;}
export function settingGeometry(spec,r,lift,embed){
 const k=stretchOf(spec.cut),parts=[],ring=(radius,y,tube)=>{const g=new THREE.TorusGeometry(radius,tube,10,40);g.rotateX(Math.PI/2);g.scale(k,1,1);g.translate(0,y,0);return g;};
 if(spec.setting==='FLUSH'){const h=Math.max(r*.2,embed+lift+r*.05),tube=new THREE.CylinderGeometry(r*1.15,r*1.15,h,40,1,false);tube.scale(k,1,1);tube.translate(0,-h/2-r*.02,0);parts.push(tube,ring(r*1.06,0,r*.1));}
 else{
  const base=-lift-embed,p=r*.11;parts.push(ring(r*.58,-lift+p*.5,p),ring(r*.84,-r*.3,p*.75));
  for(let i=0;i<4;i++){const a=Math.PI/4+i*Math.PI/2,at=(q,y)=>new THREE.Vector3(Math.cos(a)*q*r*k,y,Math.sin(a)*q*r),tip=at(.93,r*.2),ball=new THREE.SphereGeometry(p*1.15,10,8);ball.translate(tip.x,tip.y,tip.z);parts.push(rod(at(.56,base),at(1.03,-r*.02),p,p),rod(at(1.03,-r*.04),tip,p,p),ball);}
 }
 const g=mergeGeometries(parts);parts.forEach(x=>x.dispose());return g;
}
