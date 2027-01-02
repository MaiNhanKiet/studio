'use client';
import {useEffect,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import {Gem, Sparkles, KeyRound, Wallet, ImagePlus, Box, Layers, History, Upload, Download, Loader2, CheckCircle2, AlertCircle, ArrowRight, Eye, EyeOff, Settings2, ChevronRight, ArrowLeft, Image as ImageIcon, SlidersHorizontal, Check, FolderOpen, WandSparkles} from 'lucide-react';
import {Button,Pill,Field,Toggle,Meter,Disclosure,Modal,Notice,Busy,Tabs,cn} from './studio-ui';
import {Images,RotateCw} from 'lucide-react';
import {Trash2,ShieldCheck,Save} from 'lucide-react';
import MultiViewPanel,{ANGLES,EMPTY_VIEWS,NOTE_MAX,SelectedViews,stripOn,usableView} from './multiview-panel';
import BriefPanel from './brief-panel';
import {DEFAULT_BRIEF,cleanBrief,buildPrompt,briefReady,briefSummary,hasStones} from './ring-brief';
import {loadStudio,putImage,putViews,putModel,putDesign,dropModel,dropConcept,dropImage,blobToData} from './studio-store';
const RingStudio=dynamic(()=>import('./ring-studio'),{ssr:false,loading:()=> <div className="panel h-[440px] grid place-items-center text-sm text-stone-500">Đang mở 3D Studio…</div>});
const imageModels=[['nano-banana-2-lite','Nano Banana 2 Lite',3],['nano-banana','Nano Banana',3],['nano-banana-2-1','Nano Banana 2.1',4],['nano-banana-2','Nano Banana 2',6],['nano-banana-pro','Nano Banana Pro',9],['gpt-image-2','GPT Image 2',9]];
const modelOptions=[['meshy-t2','Meshy T2 · Separate parts',5],['meshy-t2.5','Meshy T2.5 · Detail',5],['meshy-t3-preview','Meshy T3 Preview · Triangle',10],['meshy-6-lite','Meshy 6 Lite · Standard',5],['meshy-6','Meshy 6 · Standard',20],['meshy-7.1','Meshy 7.1 · Standard',20],['meshy-7.5','Meshy 7.5 · Standard',20]];
const terminal=new Set(['SUCCEEDED','FAILED','CANCELED','CANCELLED','EXPIRED']);
const isImage=t=>['text-to-image','image-to-image'].includes(t?.type)||['concept','reimage','views','angle'].includes(t?.kind);
const isViews=t=>['views','angle'].includes(t?.kind)||!!t?.input?.generate_multi_view;
const taskStage=t=>isViews(t)?'views':isImage(t)?'concept':'model';
function GenerationPreview({kind,task,creating,fetching}){
 const image=kind==='concept'||kind==='views',Icon=kind==='views'?Images:image?ImagePlus:Box;
 const known=!creating&&task?.id&&typeof task.progress==='number';
 const pct=task?.status==='SUCCEEDED'&&fetching?100:known?Math.max(0,Math.min(100,task.progress)):null;
 const phase=creating?'Đang gửi yêu cầu…':fetching?'Đang tải '+(image?'ảnh kết quả':'mô hình GLB')+'…':['PENDING','QUEUED'].includes(task?.status)?'Đang chờ AI xử lý…':kind==='views'?'AI đang dựng góc nhìn…':image?'AI đang dựng ảnh concept…':'AI đang dựng hình học 3D…';
 return <div className="relative w-full min-h-[360px] flex items-center justify-center overflow-hidden p-5" role="status" aria-live="polite" aria-label={kind==='views'?'Đang tạo góc nhìn':image?'Đang tạo ảnh concept':'Đang tạo mô hình GLB'}><div aria-hidden="true" className="absolute inset-5 grid place-items-center"><div className="generation-skeleton h-full max-h-[320px] aspect-square max-w-full rounded-3xl opacity-70"/></div><div className="relative w-full max-w-sm rounded-2xl border border-white/80 bg-white/95 p-6 text-center shadow-lg backdrop-blur"><div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-teal"><Icon size={24} className="animate-pulse"/></div><h3 className="text-base font-bold">{kind==='views'?'Đang tạo góc nhìn':image?'Đang tạo ảnh concept':'Đang tạo mô hình GLB'}</h3><div className="mt-2 flex justify-center items-center gap-2 text-xs text-stone-500"><Loader2 size={14} className="animate-spin text-teal"/>{phase}</div><div className="mt-5">{pct!==null?<Meter value={pct}/>:<div className="su-progress"><div className="generation-indeterminate"/></div>}</div><div className="mt-2 flex justify-between text-xs text-stone-500"><span>{pct===null?'Đang xử lý':fetching?'Tải kết quả':'Tiến độ từ Meshy'}</span><b className="text-teal">{pct===null?'…':Math.round(pct)+'%'}</b></div><p className="mt-4 su-help">Kết quả sẽ tự hiển thị tại đây. Không cần bấm tạo lại.</p></div></div>;
}
export default function DesignStudio(){
 const [step,setStep]=useState('concept'),[editorVisited,setEditorVisited]=useState(false),[settingsOpen,setSettingsOpen]=useState(false),[historyOpen,setHistoryOpen]=useState(false),[confirmInfo,setConfirmInfo]=useState(null);
 const confirmRef=useRef(null),imageInput=useRef(null),glbInput=useRef(null),conceptCanvas=useRef(null),modelCanvas=useRef(null),lastStep=useRef('concept');
 const [key,setKey]=useState(''),[showKey,setShowKey]=useState(false),[configured,setConfigured]=useState(false),[checking,setChecking]=useState(false),[balance,setBalance]=useState(null);
 const [viewRetry,setViewRetry]=useState(null);// lần tạo góc nhìn bị lỗi: {kind,angle,sourceId,prompt,error}
 const [chatReference,setChatReference]=useState(null);// ảnh "Hình trên nhẫn" của chat: {items: [data URL], on}
 const [brief,setBrief]=useState(DEFAULT_BRIEF),[models,setModels]=useState([]),[modelBrief,setModelBrief]=useState(null),[ready,setReady]=useState(false),[meshCheck,setMeshCheck]=useState(null),[imageModel,setImageModel]=useState('nano-banana-2-lite'),[model,setModel]=useState('meshy-t2'),[polycount,setPolycount]=useState(10000),[texture,setTexture]=useState(false);
 const [pendingKind,setPendingKind]=useState(null),[viewSets,setViewSets]=useState({}),[reconstruction,setReconstruction]=useState('multi'),[multiModel,setMultiModel]=useState('meshy-7.5'),[multiPoly,setMultiPoly]=useState(30000),[remesh,setRemesh]=useState(true),[editPrompt,setEditPrompt]=useState('Refine this ring into a clean jewelry product render. Preserve the exact shape, proportions, material and ornamentation.');
 const [concepts,setConcepts]=useState([]),[selected,setSelected]=useState(''),[task,setTask]=useState(null),[history,setHistory]=useState([]),[creating,setCreating]=useState(false),[fetching,setFetching]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
 const [url,setUrl]=useState(''),[sourceTask,setSourceTask]=useState(null),[sourceName,setSourceName]=useState('');
 const keyRef=useRef(''),busyRef=useRef(false),assetRef=useRef(''),allUrls=useRef(new Set()),seq=useRef(0),conceptsRef=useRef([]),savedViews=useRef({}),edited=useRef(null),designs=useRef({}),modelId=useRef('demo'),resumed=useRef(false);
 keyRef.current=key;conceptsRef.current=concepts;
 useEffect(()=>{if(step==='edit')setEditorVisited(true);if(lastStep.current!==step){lastStep.current=step;window.scrollTo({top:0,behavior:'smooth'});}},[step]);
 useEffect(()=>{if(configured)api('?action=balance').then(setBalance).catch(()=>{});},[configured]);
 function askConfirm(label,cost){return new Promise(resolve=>{confirmRef.current=resolve;setConfirmInfo({label,cost});});}
 function finishConfirm(yes){const resolve=confirmRef.current;confirmRef.current=null;setConfirmInfo(null);resolve?.(yes);}
 const active=!!task?.id&&!terminal.has(task.status),busy=creating||active||fetching;
 const chosen=concepts.find(c=>c.id===selected),imageCost=imageModels.find(m=>m[0]===imageModel)[2],editCost=imageModel==='gpt-image-2'?12:imageCost;
 const viewSet=viewSets[chosen?.id]||EMPTY_VIEWS,viewGallery=chosen?[chosen,...viewSet.items.filter(x=>x.id!==chosen.id)]:[];
 const ordered=[viewSet.front,...viewSet.approved.filter(id=>id!==viewSet.front)].filter(Boolean).map(id=>viewGallery.find(x=>x.id===id)).filter(x=>x&&usableView(x,viewSet,chosen));
 const multiReady=ordered.length>=2&&ordered.length<=4&&ordered[0]?.id===viewSet.front&&viewSet.approved.includes(viewSet.front);
 const multi=reconstruction==='multi',needsTopBottom=ordered.some((c,i)=>i>0&&['top','bottom'].includes(viewSet.labels[c.id]||c.angle));
 const activeModel=multi?(needsTopBottom?'meshy-7.5':multiModel):model,availableModels=multi?modelOptions.filter(m=>!m[0].startsWith('meshy-t')&&(!needsTopBottom||m[0]==='meshy-7.5')):modelOptions;
 const modelCost=modelOptions.find(m=>m[0]===activeModel)[2]+(texture?10:0),smart=activeModel.startsWith('meshy-t'),splitAvailable=sourceTask&&['image-to-3d','multi-image-to-3d','text-to-3d'].includes(sourceTask.type)&&String(sourceTask.input?.ai_model||'').match(/^meshy-(6|7)/);
 function patchViews(sourceId,fn){if(sourceId)setViewSets(prev=>({...prev,[sourceId]:fn(prev[sourceId]||EMPTY_VIEWS)}));}
 function goSingle(){setReconstruction('single');setStep('model');}
 function goMulti(){if(multiReady){setReconstruction('multi');setStep('model');}}
 useEffect(()=>{fetch('/api/meshy?action=config').then(r=>r.json()).then(d=>setConfigured(d.configured)).catch(()=>{});try{setHistory(JSON.parse(localStorage.getItem('memora-studio-tasks-v2')||'[]'));}catch{}return()=>{for(const u of allUrls.current)URL.revokeObjectURL(u);};},[]);
  const saveFail=()=>setError('Trình duyệt không lưu được dữ liệu (hết dung lượng hoặc chế độ ẩn danh). Hãy tải ảnh/GLB về máy.');
 useEffect(()=>{
  let off=false;loadStudio().then(({images,views,models,designs:saved})=>{
   if(off)return;for(const d of saved)designs.current[d.id]=d;const open=x=>({...x,url:useUrl(x.blob)}),sorted=[...images].sort((a,b)=>b.created-a.created),list=sorted.filter(x=>x.role==='concept').map(open),sets={};
   for(const c of list){const v=views.find(x=>x.id===c.id);sets[c.id]={...EMPTY_VIEWS,...(v||{}),items:sorted.filter(x=>x.role==='view'&&x.sourceId===c.id).reverse().map(open)};savedViews.current[c.id]=JSON.stringify(v?{approved:v.approved,front:v.front,labels:v.labels,strip:v.strip}:{});}
   setConcepts(old=>[...old,...list.filter(x=>!old.some(y=>y.id===x.id))]);setViewSets(old=>({...sets,...old}));setSelected(old=>old||list[0]?.id||'');if(list[0]?.brief)setBrief(list[0].brief);
   setModels([...models].sort((a,b)=>b.created-a.created));
   let last='',was='';try{last=localStorage.getItem('memora-studio-model')||'';was=sessionStorage.getItem('memora-studio-step')||'';}catch{}
   const m=models.find(x=>x.id===last);if(m&&!assetRef.current){show(m);if(was==='edit')setStep('edit');}else if(last==='demo'&&was==='edit'&&!assetRef.current)setStep('edit');
  }).catch(()=>{if(!off)saveFail();}).finally(()=>{if(!off)setReady(true);});
  return()=>{off=true;};
 },[]);
 useEffect(()=>{if(!ready)return;for(const [id,v] of Object.entries(viewSets)){const meta={approved:v.approved,front:v.front,labels:v.labels,strip:v.strip},key=JSON.stringify(meta);if(savedViews.current[id]===key)continue;savedViews.current[id]=key;putViews({id,...meta}).catch(saveFail);}},[viewSets,ready]);
 // Tải lại trang giữa chừng: tiếp tục theo dõi task đang chạy (chỉ đọc, không tốn credit).
 useEffect(()=>{if(!ready||!configured||resumed.current)return;resumed.current=true;const h=history[0];if(h&&h.status&&!terminal.has(h.status)&&Date.now()-(h.created||h.updated||0)<7200000)openTask(h.id);},[ready,configured,history]);
 // Nhớ model đang mở (chung) và bước đang đứng (theo tab) để tải lại trang là làm tiếp.
 function track(id){modelId.current=id;try{localStorage.setItem('memora-studio-model',id);}catch{}}
 function onDesign(d){const x={...d,id:modelId.current,saved:Date.now()};if(!d.items.length&&!designs.current[x.id]&&x.id==='demo')return;designs.current[x.id]=x;putDesign(x).catch(saveFail);}
 useEffect(()=>{if(ready)try{sessionStorage.setItem('memora-studio-step',step);}catch{}},[step,ready]);
 function store(entry,blob,role,sourceId){const {url:_,data:__,...meta}=entry;return putImage({...meta,blob,role,sourceId:sourceId||null}).catch(saveFail);}
 // Link ảnh của Meshy có hạn: ảnh cũ hơn 20 giờ được gửi lại từ bản đã lưu.
 async function refFor(c){if(c.type==='meshy'&&Date.now()-(c.created||0)<72000000)return {taskId:c.taskId||c.id,index:c.index||0};return {data:c.data||await blobToData(c.blob)};}
 const headers=()=>({'Content-Type':'application/json',...(keyRef.current.trim()?{'x-meshy-key':keyRef.current.trim()}:{})});
 async function api(query,options={}){const r=await fetch('/api/meshy'+query,{...options,headers:headers(),cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error||'HTTP '+r.status);return d;}
 function remember(entry){setHistory(prev=>{const next=[{...prev.find(x=>x.id===entry.id),...entry},...prev.filter(x=>x.id!==entry.id)].slice(0,50);try{localStorage.setItem('memora-studio-tasks-v2',JSON.stringify(next));}catch{}return next;});}
 function useUrl(blob){const u=URL.createObjectURL(blob);allUrls.current.add(u);return u;}
 function revoke(u){if(u&&allUrls.current.has(u)){URL.revokeObjectURL(u);allUrls.current.delete(u);}}
 async function asset(kind,id,index=0){const r=await fetch('/api/meshy?action='+kind+'&id='+encodeURIComponent(id)+'&index='+index,{headers:headers(),cache:'no-store'});if(!r.ok){const d=await r.json();throw new Error(d.error||'Không tải được asset');}return r.blob();}
 async function check(){setChecking(true);setError('');try{const b=await api('?action=balance');setBalance(b);setStatus('Đã kết nối Meshy.');}catch(e){setBalance(null);setError(e.message);}finally{setChecking(false);}}
 async function loadResult(t){
   const current=++seq.current;setPendingKind(taskStage(t));setFetching(true);
   try{
     if(isImage(t)){
       const count=(t.output?.image_urls||t.image_urls)?.length||1,entries=[];
       for(let index=0;index<Math.min(4,count);index++){
         const blob=await asset('image',t.id,index);if(current!==seq.current)return;
         const imgUrl=useUrl(blob),decoded=new Image();decoded.src=imgUrl;try{await decoded.decode();}catch{}
         if(current!==seq.current){revoke(imgUrl);return;}
         entries.push({id:index===0?t.id:t.id+':'+index,taskId:t.id,index,url:imgUrl,blob,created:Date.now()-index,brief:t.uiContext?.brief||null,stripped:!!t.uiContext?.stripped,type:'meshy',label:count>1?'Góc AI '+(index+1):t.kind==='reimage'?'Concept tạo lại':'AI concept',model:t.input?.ai_model||imageModel,angle:t.uiContext?.angle||''});
       }
       const sourceId=t.uiContext?.sourceId;
       if(isViews(t)&&sourceId&&conceptsRef.current.some(c=>c.id===sourceId)){
         for(const x of entries)await store(x,x.blob,'view',sourceId);
         patchViews(sourceId,old=>({...old,items:[...old.items.filter(x=>!entries.some(y=>y.id===x.id)),...entries],...(entries.length>1?{approved:entries.map(x=>x.id),front:entries[0].id,labels:{...old.labels,...Object.fromEntries(entries.map((x,i)=>[x.id,(entries.length===2?['front','back']:['front','right','back',''])[i]]))}}:{})}));setSelected(sourceId);setStep('views');
         setStatus('Đã tải '+entries.length+' góc nhìn. Kiểm tra thiết kế và chọn ảnh để dựng 3D.');
       }else{
         for(const [i,x] of entries.entries())await store(x,x.blob,isViews(t)&&i?'view':'concept',isViews(t)&&i?entries[0].id:null);
         setConcepts(prev=>[...entries,...prev.filter(x=>!entries.some(y=>y.id===x.id))]);setSelected(entries[0].id);setStep('concept');
         if(isViews(t)){const first=entries[0];patchViews(first.id,old=>({...old,items:entries.slice(1)}));setStep('views');setStatus('Đã mở lại bộ ảnh. Hãy xác định lại mặt trước và chọn ảnh.');}
         else setStatus('Concept đã sẵn sàng. Tạo thêm góc nhìn hoặc dựng từ một ảnh.');
       }
     }else{
       const blob=await asset('asset',t.id);if(current!==seq.current)return;
       revoke(assetRef.current);assetRef.current=useUrl(blob);setUrl(assetRef.current);track(t.id);setSourceTask(t);setSourceName('memora-'+t.id+'.glb');setMeshCheck(null);const b=t.uiContext?.brief||null;setModelBrief(b);saveModel({id:t.id,name:'memora-'+t.id+'.glb',blob,brief:b,conceptId:t.uiContext?.sourceId||null,task:{id:t.id,type:t.type,input:{ai_model:t.input?.ai_model}}});setStep('edit');setStatus(t.prompt_ignored?'GLB đã tải; Meshy không thực hiện chính xác prompt tách phần.':'GLB đã tải. Kiểm tra mesh và trục nhẫn trong Studio.');
     }
   }catch(e){if(current===seq.current)setError(e.message);}finally{if(current===seq.current){setFetching(false);setPendingKind(null);}}
 }
 function saveModel(m){const x={created:Date.now(),...m};setModels(prev=>[x,...prev.filter(y=>y.id!==x.id)]);putModel(x).catch(saveFail);}
 useEffect(()=>{edited.current=null;},[url]);
 const currentGlb=()=>edited.current?Promise.resolve(edited.current):fetch(url).then(r=>{if(!r.ok)throw Error('Không đọc được GLB.');return r.blob();});
 // Lưới sửa trong Studio (lấp lõm): giữ một bản lưu riêng cho mỗi model, model gốc không đổi.
 const base=useRef(null);useEffect(()=>{base.current=null;},[url]);
 async function onGeometry(blob,tag){
  edited.current=tag?blob:null;setMeshCheck(null);if(!url)return;base.current||=modelId.current;
  const stem=(sourceName||'ring').replace(/\.glb$/i,'').replace(/-lap-lom$/,''),id='edit-'+stem,from=modelId.current,move=to=>{if(to!==from&&designs.current[from]){const d={...designs.current[from],id:to};designs.current[to]=d;putDesign(d).catch(saveFail);}track(to);};
  if(tag){saveModel({id,name:stem+'-'+tag+'.glb',blob,brief:modelBrief});move(id);setStatus('Đã lưu bản lấp lõm vào mục GLB đã lưu ở bước 3. Bản gốc vẫn còn.');return;}
  if(base.current===id){const b=await fetch(url).then(r=>r.blob());saveModel({id,name:sourceName,blob:b,brief:modelBrief});return;} // đang mở chính bản đã lấp: trả về như lúc mở
  move(base.current);setModels(prev=>prev.filter(x=>x.id!==id));delete designs.current[id];dropModel(id).catch(saveFail);
 }
 function show(m){revoke(assetRef.current);track(m.id);assetRef.current=useUrl(m.blob);setUrl(assetRef.current);setSourceTask(m.task||null);setSourceName(m.name);setModelBrief(m.brief||null);setMeshCheck(null);}
 function openModel(m){if(busy)return;seq.current++;show(m);setStep('edit');setError('');}
 function removeModel(m){if(!window.confirm('Xóa GLB đã lưu này?'))return;setModels(prev=>prev.filter(x=>x.id!==m.id));delete designs.current[m.id];dropModel(m.id).catch(saveFail);}
 function removeConcept(c){
  if(busy||!window.confirm('Xóa ảnh này và các góc nhìn của nó?'))return;const items=viewSets[c.id]?.items||[],next=concepts.filter(x=>x.id!==c.id);
  for(const x of [c,...items])revoke(x.url);setConcepts(next);setViewSets(old=>{const n={...old};delete n[c.id];return n;});delete savedViews.current[c.id];if(selected===c.id)setSelected(next[0]?.id||'');dropConcept(c.id,items.map(x=>x.id)).catch(saveFail);
 }
 // Kiểm tra / sửa lưới bằng Blender Engine trên server, không rời trang.
 async function runMesh(operation){
  if(!url||busy)return;if(operation==='repair'&&!window.confirm('Sửa lưới sẽ mở lại model. Đá và dấu khắc đã gắn sẽ bị xóa. Tiếp tục?'))return;
  setFetching(true);setError('');setMeshCheck({running:true});const token=++seq.current;
  try{
   const file=await currentGlb(),fd=new FormData();fd.append('operation',operation);fd.append('params',JSON.stringify(operation==='repair'?{objects:[],merge_distance_mm:.001,fill_holes:(meshCheck?.boundary_edges||0)>0}:{}));fd.append('file',file,'ring.glb');
   let r=await fetch('/api/blender/jobs',{method:'POST',headers:{'X-Memora-Local':'1'},body:fd}),j=await r.json();if(!r.ok)throw Error(j.detail||'Blender Engine lỗi');
   for(let i=0;i<200&&!['SUCCEEDED','FAILED'].includes(j.status);i++){await new Promise(q=>setTimeout(q,1500));r=await fetch('/api/blender/jobs/'+j.id,{cache:'no-store'});j=await r.json();}
   if(token!==seq.current)return;if(j.status!=='SUCCEEDED')throw Error(j.error||'Blender Engine chưa trả kết quả');
   if(operation==='repair'){const blob=await fetch('/api/blender/jobs/'+j.id+'/file',{cache:'no-store'}).then(q=>{if(!q.ok)throw Error('Không tải được GLB đã sửa.');return q.blob();});revoke(assetRef.current);assetRef.current=useUrl(blob);setUrl(assetRef.current);const name='memora-repair-'+j.id.slice(0,8)+'.glb';setSourceName(name);setSourceTask(null);track('repair-'+j.id);saveModel({id:'repair-'+j.id,name,blob,brief:modelBrief});}
   setMeshCheck(j.report.after);
  }catch(e){if(token===seq.current){setMeshCheck(null);setError('Blender: '+e.message);}}finally{setFetching(false);}
 }
 async function onTask(t){setTask(t);if(!terminal.has(t.status))setPendingKind(taskStage(t));remember({id:t.id,type:t.type,kind:t.kind,uiContext:t.uiContext,model:t.input?.ai_model,status:t.status,credits:t.consumed_credits,updated:Date.now()});if(t.status==='SUCCEEDED'){await loadResult(t);api('?action=balance').then(setBalance).catch(()=>{});}else if(terminal.has(t.status)){setPendingKind(null);const msg=t.task_error?.message||t.task_error?.code||'Task kết thúc: '+t.status;setError(msg);if(isViews(t)&&t.uiContext?.sourceId)setViewRetry({kind:t.kind==='angle'?'angle':'views',angle:t.uiContext.angle||'',sourceId:t.uiContext.sourceId,prompt:t.uiContext.prompt||'',error:msg});}}
 useEffect(()=>{
   if(!task?.id||terminal.has(task.status))return;let cancelled=false,timer;
   const poll=async()=>{try{const data=await api('?action=task&id='+encodeURIComponent(task.id));const t={...data,kind:data.kind||task.kind,uiContext:task.uiContext};if(cancelled)return;if(terminal.has(t.status)){await onTask(t);return;}setTask(t);setError('');}catch(e){if(!cancelled)setError(e.message);}if(!cancelled)timer=setTimeout(poll,4500);};
   timer=setTimeout(poll,3500);return()=>{cancelled=true;clearTimeout(timer);};
 },[task?.id,active]);
 async function create(payload,cost,label,uiContext=null){
  if(busyRef.current||busy)return;
  if(!key.trim()&&!configured){setError('Nhập Meshy API key trước.');return;}
  if(balance&&typeof balance.balance==='number'&&balance.balance<cost){setError('Không đủ credits dự kiến.');return;}
  busyRef.current=true;
  if(!await askConfirm(label,cost)){busyRef.current=false;return;}
  setTask(null);setPendingKind(['concept','reimage'].includes(payload.kind)?'concept':['views','angle'].includes(payload.kind)?'views':payload.kind==='split'?'edit':'model');setCreating(true);setError('');setStatus('');
  try{const d=await api('',{method:'POST',body:JSON.stringify(payload)});const id=d.id||d.result;if(typeof id!=='string')throw new Error('Meshy không trả task ID.');const t={...d,id,status:d.status||'PENDING',kind:payload.kind,uiContext};if(d.reused)setStatus('Dùng lại task đã tạo, không gửi yêu cầu tạo mới.');remember({id,type:t.type||payload.kind,model:payload.model,kind:payload.kind,uiContext,status:t.status,created:Date.now(),label});await onTask(t);}catch(e){setPendingKind(null);setError(e.message);if(['views','angle'].includes(payload.kind)&&uiContext?.sourceId)setViewRetry({kind:payload.kind,angle:uiContext.angle||'',sourceId:uiContext.sourceId,prompt:payload.prompt||'',error:e.message});}finally{setCreating(false);busyRef.current=false;}
 }
 function generateConcept(){
  if(!brief.text.trim()){setError('Chat mô tả hình dáng tới khi có "Mẫu phôi nhẫn", rồi bấm "Dùng mô tả này" hoặc "Làm giống ảnh mẫu".');return;}
  // Only the chat's shape: material, stones and sizes are chosen on the GLB (step 4).
  const b=cleanBrief({...DEFAULT_BRIEF,style:'custom',text:brief.text,copy:!!brief.copy,copyChanges:brief.copy?brief.copyChanges||'':'',copyMotif:!!(brief.copy&&brief.copyMotif)});setBrief(b);
  if(b.copy&&!(chatReference?.on&&(chatReference.copyItems||chatReference.models)?.length)){setError('"Làm giống ảnh mẫu" cần ảnh "Tham khảo mẫu" trong chat và ô dùng ảnh tham chiếu đang bật.');return;}// Copying sends only the ring designs to follow; otherwise the motifs first, then the designs.
  const refItems=b.copy?chatReference?.copyItems||chatReference?.models||[]:chatReference?.items||[];
  const ref=chatReference?.on&&refItems.length?{references:refItems.map(data=>({data}))}:{};create({kind:'concept',model:imageModel,prompt:buildPrompt(b),requestId:crypto.randomUUID(),...ref},imageCost,ref.references?'Tạo ảnh concept từ ảnh mẫu':'Tạo ảnh concept',{brief:b,fromPicture:!!ref.references});
 }
 async function regenerateConcept(){
   if(!chosen||!editPrompt.trim())return;
   const instructions='Create one standalone product image of this exact ring. Preserve all geometry, finger opening, stone count, proportions and motifs unless the requested edit explicitly changes them. No hands, no props, no collage. Requested edit: '+editPrompt.trim();
   create({kind:'reimage',model:imageModel,reference:await refFor(chosen),prompt:instructions.slice(0,800),requestId:crypto.randomUUID()},editCost,'Tạo lại ảnh từ concept đã chọn',{brief:chosen.brief||null});
 }
 // Prompt mặc định cho bộ góc tự động ('views') hoặc một góc ('angle'); '' nếu góc không hợp lệ.
 function viewsPrompt(kind,angle){
   const camera=ANGLES.find(a=>a[0]===angle)?.[2];
   if(!chosen||kind==='angle'&&!camera)return '';
   const strip=stripOn(viewSet,chosen),instructions=(kind==='views'?'Generate consistent separate front, side and back views of the identical ring, in that order. ':'Produce exactly one image: '+camera+'. ')+'Use the reference as the SAME physical ring, not a redesign. Preserve exact band silhouette, finger hole, proportions, thickness, metal and motifs. '
    +(strip?'REMOVE every gemstone, prong and stone setting, and close those spots with smooth continuous metal, so the ring is a bare metal blank. ':'Preserve number, size and location of gemstones and prongs. ')+'Change only camera orientation. Show the entire ring, centered, isolated, uniform neutral lighting, no hands, no text, no props.';
   return instructions.slice(0,800);
 }
 // custom: prompt người dùng sửa sau khi tạo góc nhìn bị lỗi. Prompt đã gửi được giữ trong uiContext để tạo lại khi lỗi.
 // note: ghi chú của người dùng (≤ NOTE_MAX ký tự), nối sau prompt chuẩn để sửa các góc bị sai mà vẫn giữ luật chuẩn.
 async function generateViews(kind,angle,fresh=false,custom='',note=''){
   if(!chosen)return;
   const base=viewsPrompt(kind,angle);if(!base)return;
   const extra=note.trim().slice(0,NOTE_MAX),strip=stripOn(viewSet,chosen),prompt=(custom.trim()||(extra?base+' Designer notes, follow them exactly: '+extra:base)).slice(0,800);setViewRetry(null);
   create({kind,model:imageModel,reference:await refFor(chosen),prompt,...(fresh||custom||extra?{requestId:crypto.randomUUID()}: {})},editCost,(custom?'Tạo lại với prompt đã sửa: ':extra?'Kèm ghi chú: ':'')+(kind==='views'?'Tạo bộ góc nhìn tự động':(fresh?'Tạo lại góc ':'Tạo góc ')+(ANGLES.find(a=>a[0]===angle)?.[1]||'')),{sourceId:chosen.id,angle:kind==='angle'?angle:'',stripped:strip,brief:chosen.brief||null,prompt,note:extra});
 }
 async function readImage(f){
   if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>20*1024*1024)throw Error('Ảnh phải là PNG/JPG/WebP ≤ 20 MB.');
   const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Không đọc được ảnh.'));reader.readAsDataURL(f);});
   const image=new Image();image.src=data;await image.decode();if(image.naturalWidth<32||image.naturalHeight<32)throw Error('Ảnh phải có chiều rộng và cao ít nhất 32 px.');
   return {id:'local-'+crypto.randomUUID(),type:'local',url:data,data,blob:f,created:Date.now(),label:f.name};
 }
  // Xóa một ảnh góc nhìn không dùng (không xóa ảnh gốc): bỏ khỏi danh sách chọn, mặt trước, nhãn góc và IndexedDB.
 function deleteView(id){
   if(!chosen||id===chosen.id)return;const sourceId=chosen.id,x=viewSet.items.find(v=>v.id===id);if(!x)return;
   patchViews(sourceId,old=>{const labels={...old.labels};delete labels[id];return {...old,items:old.items.filter(v=>v.id!==id),approved:old.approved.filter(v=>v!==id),front:old.front===id?'':old.front,labels};});
   dropImage(id).catch(saveFail);revoke(x.url);setStatus('Đã xóa 1 ảnh góc nhìn.');
 }
 async function uploadViews(files){
   if(busy||!chosen)return;const sourceId=chosen.id;setFetching(true);setError('');
   try{const items=[];for(const f of files.slice(0,12))items.push(await readImage(f));for(const x of items)await store(x,x.blob,'view',sourceId);patchViews(sourceId,old=>({...old,items:[...old.items,...items]}));setStatus('Đã thêm '+items.length+' ảnh góc nhìn.');}catch(e){setError(e.message);}finally{setFetching(false);}
 }
 async function generateModel(){
  if(!chosen){setError('Chọn hoặc tải ảnh concept trước.');return;}
  if(multi&&!multiReady){setError('Chọn 2–4 ảnh và chỉ định mặt trước tại bước góc nhìn.');return;}
  const payload=multi?{kind:'multi',model:activeModel,references:await Promise.all(ordered.map(refFor)),remesh,polycount:multiPoly,texture,pbr:texture}:{kind:'image',model:activeModel,polycount,texture,pbr:texture,reference:await refFor(chosen)};
  create(payload,modelCost,multi?'Tạo GLB từ '+ordered.length+' góc nhìn':'Tạo model GLB từ một ảnh',{sourceId:chosen.id,brief:chosen.brief||null});
 }
 function split(){if(!splitAvailable)return;create({kind:'split',inputTaskId:sourceTask.id,prompt:'Separate ring band, gemstone setting, center gemstone and side gemstones if present. Preserve assembled positions.'},10,'Thử Auto Split (10 credits)');}
 async function openTask(id){if(busy)return;setHistoryOpen(false);setError('');setFetching(true);try{const t=await api('?action=task&id='+encodeURIComponent(id));const saved=history.find(h=>h.id===id);await onTask({...t,kind:saved?.kind,uiContext:saved?.uiContext});}catch(e){setError(e.message);}finally{setFetching(false);}}
 async function uploadConcept(f){if(!f||busy)return;setFetching(true);try{const entry=await readImage(f);await store(entry,entry.blob,'concept');setConcepts(prev=>[entry,...prev]);setSelected(entry.id);setError('');}catch(e){setError(e.message);}finally{setFetching(false);}}
 function uploadGlb(f){if(!f)return;if(!f.name.toLowerCase().endsWith('.glb')){setError('Chọn file .glb');return;}seq.current++;revoke(assetRef.current);assetRef.current=useUrl(f);setUrl(assetRef.current);const id='file-'+f.name+'-'+f.size;track(id);saveModel({id,name:f.name,blob:f,brief:null});setSourceName(f.name);setSourceTask(null);setModelBrief(null);setMeshCheck(null);setStep('edit');setError('');}
 function resetDemo(){seq.current++;revoke(assetRef.current);assetRef.current='';track('demo');setUrl('');setSourceTask(null);setSourceName('');setModelBrief(null);setMeshCheck(null);setStep('edit');}
 async function openBlender(){
  if(!url){window.location.href='/blender';return;}
  if(!window.confirm('Chuyển GLB gốc sang Blender? Các lớp đính đá và dấu khắc chưa xuất sẽ không được chuyển.'))return;
  setFetching(true);setError('');
  try{
   const blob=await currentGlb();
   const fd=new FormData();fd.append('operation','inspect');fd.append('file',blob,sourceName||'ring.glb');
   const r=await fetch('/api/blender/jobs',{method:'POST',headers:{'X-Memora-Local':'1'},body:fd});
   const j=await r.json();if(!r.ok)throw new Error(typeof j.detail==='string'?j.detail:'Blender Server error');
   sessionStorage.setItem('memora-blender-brief',JSON.stringify(modelBrief));window.location.href='/blender?job='+encodeURIComponent(j.id);
  }catch(e){setError('Blender: '+e.message+'. Kiểm tra Blender Engine (Tailscale).');}finally{setFetching(false);}
 }
 useEffect(()=>{
  const id=sessionStorage.getItem('memora-blender-return');if(!id)return;
  sessionStorage.removeItem('memora-blender-return');
  if(!/^[a-f0-9]{32}$/.test(id))return;
  let cancelled=false;setFetching(true);
  fetch('/api/blender/jobs/'+id+'/file',{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('Không tải được GLB Blender.');return r.blob();}).then(blob=>{
   if(cancelled)return;revoke(assetRef.current);assetRef.current=useUrl(blob);setUrl(assetRef.current);setSourceTask(null);const name='memora-blender-'+id.slice(0,8)+'.glb';let b=null;try{b=JSON.parse(sessionStorage.getItem('memora-blender-brief')||'null');}catch{}setModelBrief(b);setSourceName(name);track('blender-'+id);saveModel({id:'blender-'+id,name,blob,brief:b});setStep('edit');setStatus('Đã nhập phiên bản GLB đã xử lý bằng Blender.');
  }).catch(e=>{if(!cancelled)setError(e.message);}).finally(()=>{if(!cancelled)setFetching(false);});
  return()=>{cancelled=true;};
 },[]);

 const meshIssues=meshCheck&&!meshCheck.running?(meshCheck.boundary_edges||0)+(meshCheck.non_manifold_edges||0):0;
 const steps=[{id:'concept',n:'01',title:'Concept',sub:'Tạo & sửa ảnh',Icon:ImagePlus,done:!!chosen},{id:'views',n:'02',title:'Góc nhìn',sub:'Multi-view',Icon:Images,done:multiReady},{id:'model',n:'03',title:'Dựng GLB',sub:'Image to 3D',Icon:Box,done:!!url},{id:'edit',n:'04',title:'Cá nhân hóa',sub:'3D Studio',Icon:SlidersHorizontal,done:false}];
 const pct=task?.status==='SUCCEEDED'?100:Math.max(0,Math.min(100,Number(task?.progress)||0));
 const conceptBusy=busy&&pendingKind==='concept',modelBusy=busy&&pendingKind==='model',viewsBusy=busy&&pendingKind==='views';
 const inlineBusy=(step==='concept'&&conceptBusy)||(step==='model'&&modelBusy)||(step==='views'&&viewsBusy);
 useEffect(()=>{if(!inlineBusy)return;const el=step==='concept'?conceptCanvas.current:step==='model'?modelCanvas.current:document.querySelector('[aria-label="Đang tạo góc nhìn"]');if(el&&window.matchMedia('(max-width:1023px)').matches)el.scrollIntoView({behavior:'smooth',block:'center'});},[inlineBusy,step]);
 const chooseFile=()=>imageInput.current?.click();
 const preview=chosen?<img key={chosen.id} src={chosen.url} alt="Concept nhẫn đã chọn" className="generation-reveal max-h-[450px] w-full object-contain p-6"/>:<div className="studio-empty"><div className="grid h-16 w-16 place-items-center rounded-2xl border bg-white text-teal shadow-sm"><ImageIcon size={30}/></div><h3 className="text-lg font-bold">Bắt đầu từ một ý tưởng</h3><p className="muted">Tạo ảnh bằng AI hoặc kéo thả một ảnh nhẫn có sẵn. Ảnh càng rõ hình khối, mô hình 3D càng dễ xử lý.</p><Button onClick={chooseFile} disabled={busy}><Upload size={16}/>Tải ảnh có sẵn</Button></div>;
 return <div className="studio-shell">
 <header className="studio-header"><div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-8">
  <a className="studio-brand" href="/"><span className="studio-logo"><Gem size={23}/></span><div><div className="text-xl font-extrabold tracking-tight">memora<span className="text-teal">.</span></div><div className="eyebrow !text-[9px]">Design workspace</div></div></a>
  <div className="flex flex-wrap items-center gap-2"><Pill tone={configured||key.trim()?'success':'amber'}><span className="h-2 w-2 rounded-full bg-current"/>{configured||key.trim()?'Meshy sẵn sàng':'Chưa có key'}</Pill><span className="su-pill su-pill-neutral"><Wallet size={14}/>{typeof balance?.balance==='number'?balance.balance.toLocaleString('vi-VN'):'—'} credits</span>
  <Button size="sm" onClick={()=>setHistoryOpen(true)}><History size={15}/><span className="hidden sm:inline">Lịch sử</span></Button><Button size="sm" onClick={()=>setSettingsOpen(true)} aria-label="Cài đặt"><Settings2 size={16}/><span className="hidden sm:inline">Cài đặt</span></Button></div>
 </div></header>
 <main className="studio-main">
 <div className="flex flex-wrap items-end justify-between gap-3"><div><div className="eyebrow text-teal">MEMORA · Creative studio</div><h1 className="mt-2 text-3xl font-bold tracking-tight md:text-[34px]">Thiết kế món trang sức của bạn.</h1><p className="mt-2 muted">Từ ý tưởng đến mô hình 3D, theo từng bước rõ ràng.</p></div><div className="flex gap-2"><Button size="sm" onClick={()=>glbInput.current?.click()} disabled={busy}><FolderOpen size={15}/>Mở GLB</Button><Button size="sm" onClick={resetDemo} disabled={busy}><Gem size={15}/>Thử demo</Button></div></div>
 <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e=>{uploadConcept(e.target.files?.[0]);e.target.value='';}} disabled={busy}/>
 <input ref={glbInput} type="file" accept=".glb" className="hidden" onChange={e=>{uploadGlb(e.target.files?.[0]);e.target.value='';}} disabled={busy}/>
 <Tabs.Root value={step} onValueChange={setStep}>
 <Tabs.List className="studio-steps !grid-cols-2 sm:!grid-cols-4" aria-label="Quy trình thiết kế">{steps.map(({id,title,sub,Icon,done,n})=><Tabs.Trigger key={id} value={id} className="studio-step"><span className="studio-step-num">{done&&step!==id?<Check size={19}/>:<Icon size={19}/>}</span><span className="min-w-0"><strong className="block truncate text-sm">{n}. {title}</strong><small className="block truncate text-xs text-stone-500">{sub}</small></span><ChevronRight size={16} className="ml-auto hidden shrink-0 opacity-40 md:block"/></Tabs.Trigger>)}</Tabs.List>
 <div className="mt-4 space-y-3">{error&&<Notice error onClose={()=>setError('')}>{error}</Notice>}{status&&<Notice onClose={()=>setStatus('')}>{status}</Notice>}
 {task&&!inlineBusy&&(busy||task.status!=='SUCCEEDED'||!!error)&&<div className="panel p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2 text-sm font-semibold">{busy?<Loader2 size={17} className="animate-spin text-teal"/>:<Box size={17} className="text-teal"/>}{task.type||task.kind||'Meshy task'}<Pill tone={task.status==='SUCCEEDED'?'success':terminal.has(task.status)?'amber':'neutral'}>{task.status}</Pill></div><div className="flex items-center gap-3 text-xs text-stone-500">{typeof task.consumed_credits==='number'&&<span>{task.consumed_credits} credits</span>}<b>{pct}%</b>{task.status==='SUCCEEDED'&&<Button size="sm" onClick={()=>loadResult(task)} disabled={busy}>Mở kết quả</Button>}</div></div><div className="mt-3"><Meter value={pct}/></div>{busy&&<div className="mt-2"><Busy>{creating?'Đang gửi yêu cầu…':fetching?'Đang tải kết quả…':'Đang xử lý trên Meshy…'}</Busy></div>}</div>}
 {!task&&busy&&!inlineBusy&&<Busy>Đang xử lý yêu cầu…</Busy>}</div>
 <Tabs.Content value="concept" className="mt-5">
 <div className="studio-workspace"><section className="studio-control"><div><Pill tone="success"><Sparkles size={13}/>Bước 1 / 4</Pill><h2 className="mt-3 text-xl font-bold">Tạo ảnh concept</h2><p className="mt-1 muted">Chat mô tả hình dáng hoặc gửi ảnh mẫu, rồi tạo ảnh concept. Tạo bao nhiêu lần cũng được, ảnh nào cũng được lưu.</p></div>
 <BriefPanel brief={brief} onChange={setBrief} disabled={busy} reference={chatReference} onReference={setChatReference}/>
 <Disclosure title={<><SlidersHorizontal size={16}/>Thiết lập AI nâng cao</>}><Field label="Model tạo ảnh"><select className="field" value={imageModel} onChange={e=>setImageModel(e.target.value)}>{imageModels.map(([id,n,c])=><option key={id} value={id}>{n} · {c} credits</option>)}</select></Field></Disclosure>
 <div className="border-t pt-4"><div className="mb-3 flex justify-between text-sm"><span className="text-stone-500">Chi phí dự kiến</span><b>{imageCost} credits</b></div><Button variant="primary" className="w-full" disabled={busy||!brief.text.trim()} onClick={generateConcept}>{busy?<Loader2 size={17} className="animate-spin"/>:<WandSparkles size={17}/>}Tạo ảnh concept</Button><Button variant="ghost" className="mt-2 w-full" onClick={chooseFile} disabled={busy}><Upload size={15}/>Hoặc dùng ảnh có sẵn</Button></div></section>
 <section className="studio-stage space-y-4"><div className="flex items-center justify-between"><div><h2 className="font-bold">Các lần tạo ảnh</h2><p className="su-help">Chọn một ảnh để tạo các góc nhìn và dựng 3D.</p></div><Pill><Save size={13}/>{concepts.length} ảnh đã lưu</Pill></div>
 <div ref={conceptCanvas} className="studio-canvas" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)uploadConcept(e.dataTransfer.files?.[0]);}} aria-busy={conceptBusy}>{conceptBusy?<GenerationPreview kind="concept" task={task} creating={creating} fetching={fetching}/>:preview}{chosen&&!conceptBusy&&<span className="absolute left-3 top-3"><Pill tone="success"><CheckCircle2 size={14}/>Đã chọn</Pill></span>}</div>
 {(concepts.length>0||conceptBusy)&&<div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{conceptBusy&&<div aria-hidden="true" className="generation-skeleton aspect-square rounded-xl border border-stone-200"/>}{concepts.map((c,i)=><div key={c.id} className="relative min-w-0"><button type="button" aria-label={'Chọn lần tạo '+(concepts.length-i)} aria-pressed={selected===c.id} className="studio-img w-full" disabled={busy} onClick={()=>setSelected(c.id)}><img src={c.url} alt={c.label||'Ảnh concept'} className="aspect-square w-full object-contain"/><div className="border-t bg-white px-2 py-1.5 text-[11px]"><b className="block truncate">Lần {concepts.length-i} · {c.label}</b><span className="block truncate text-stone-500">{c.created?new Date(c.created).toLocaleString('vi-VN',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):''}{(viewSets[c.id]?.items.length||0)>0?' · '+viewSets[c.id].items.length+' góc':''}</span></div></button><button type="button" aria-label={'Xóa lần tạo '+(concepts.length-i)} disabled={busy} onClick={()=>removeConcept(c)} className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-lg bg-white/90 text-stone-500 shadow-sm hover:text-red-600"><Trash2 size={13}/></button></div>)}</div>}
 {chosen?.brief&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-50 p-3 text-xs text-stone-600"><span className="min-w-0 flex-1">{briefSummary(chosen.brief)}</span><Button size="sm" disabled={busy} onClick={()=>setBrief(chosen.brief)}>Dùng lại yêu cầu này</Button></div>}
 {chosen&&<Disclosure title={<><RotateCw size={16}/>Tạo lại từ ảnh đã chọn</>}><Field label="Yêu cầu chỉnh sửa ảnh" hint="Ảnh mới được lưu thành phiên bản riêng."><textarea className="field min-h-20" value={editPrompt} maxLength={480} disabled={busy} onChange={e=>setEditPrompt(e.target.value)}/></Field><Button className="w-full" disabled={busy||!editPrompt.trim()} onClick={regenerateConcept}><RotateCw size={15}/>Tạo lại ảnh · {editCost} credits</Button></Disclosure>}
 <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"><p className="su-help max-w-[290px]">Tạo thêm góc nhìn để cung cấp nhiều thông tin hơn cho AI dựng 3D.</p><div className="flex flex-wrap gap-2"><Button disabled={!chosen||busy} onClick={goSingle}>Dựng từ 1 ảnh</Button><Button variant="primary" disabled={!chosen||busy} onClick={()=>setStep('views')}><Images size={16}/>Tạo nhiều góc nhìn<ArrowRight size={16}/></Button></div></div></section></div>
 </Tabs.Content>
 <Tabs.Content value="views" className="mt-5"><MultiViewPanel key={chosen?.id||'none'} source={chosen} set={viewSet} patch={fn=>patchViews(chosen?.id,fn)} busy={busy} progress={viewsBusy?<GenerationPreview kind="views" task={task} creating={creating} fetching={fetching}/>:null} imageModel={imageModel} imageModels={imageModels} onImageModel={setImageModel} cost={editCost} onGenerate={generateViews} retry={viewRetry&&viewRetry.sourceId===chosen?.id?viewRetry:null} defaultPrompt={viewRetry?viewsPrompt(viewRetry.kind,viewRetry.angle):''} onRetry={p=>viewRetry&&generateViews(viewRetry.kind,viewRetry.angle,true,p)} onDismissRetry={()=>setViewRetry(null)} onDelete={deleteView} onUpload={uploadViews} onNext={goMulti} onSingle={goSingle} onBack={()=>setStep('concept')}/></Tabs.Content>
 <Tabs.Content value="model" className="mt-5"><div className="studio-workspace"><section className="studio-control"><div><Pill tone="success"><Box size={13}/>Bước 3 / 4</Pill><h2 className="mt-3 text-xl font-bold">Chuyển ảnh thành GLB</h2><p className="mt-1 muted">{multi?'Dùng bộ ảnh đã duyệt để dựng cùng một mô hình.':'Dựng mô hình trực tiếp từ concept đã chọn.'}</p></div>
 <div className="grid grid-cols-2 gap-2"><button type="button" className="studio-choice text-xs font-semibold" aria-pressed={!multi} disabled={busy} onClick={()=>setReconstruction('single')}>Một ảnh</button><button type="button" className="studio-choice text-xs font-semibold" aria-pressed={multi} disabled={busy} onClick={()=>setReconstruction('multi')}>Nhiều góc</button></div>
 {multi&&!multiReady&&<div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Chưa có bộ ảnh được duyệt. <button type="button" className="underline font-semibold" onClick={()=>setStep('views')}>Chọn góc nhìn</button></div>}
 {!multi&&hasStones(chosen?.brief)&&<div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Ảnh này có đá nên GLB sẽ có đá dính liền thân nhẫn, khó thay đá thật. Nên dùng Nhiều góc với tùy chọn Bỏ đá.</div>}
 <Field label="Model 3D" hint={multi?(needsTopBottom?'Chọn Meshy 7.5 vì có góc từ trên/dưới.':'Multi-Image chỉ hỗ trợ Standard; không dùng Smart Topology.'):smart?'Smart Topology ưu tiên tách thành phần; cần kiểm tra mesh thực tế.':'Standard hỗ trợ thử Auto Split ở bước chỉnh sửa.'}><select className="field" value={activeModel} disabled={busy} onChange={e=>multi?setMultiModel(e.target.value):setModel(e.target.value)}>{availableModels.map(([id,n,c])=><option key={id} value={id}>{n} · {c} credits</option>)}</select></Field>
 <Toggle label="Texture 2K + PBR" description="Thêm 10 credits. Có thể bỏ qua nếu chỉ cần phôi." checked={texture} onCheckedChange={setTexture}/>
 <Disclosure title={<><SlidersHorizontal size={16}/>Thông số nâng cao</>}>{multi?<div className="space-y-3"><Toggle label="Remesh nhẹ để chỉnh sửa" description="Giảm số mặt để dễ chỉnh bằng Blender; có thể mất chi tiết nhỏ." checked={remesh} onCheckedChange={setRemesh} disabled={busy}/>{remesh&&<Field label="Target polycount" hint="100–300.000 mặt, mục tiêu mặc định 30.000."><input className="field" type="number" min={100} max={300000} step={1000} value={multiPoly} onChange={e=>setMultiPoly(e.target.value)}/></Field>}</div>:smart?<Field label="Target polycount" hint={'Tối đa '+(model==='meshy-t2'?'15.000':'30.000')+' polygon theo model.'}><input className="field" type="number" min={100} max={model==='meshy-t2'?15000:30000} step={500} value={polycount} onChange={e=>setPolycount(e.target.value)}/></Field>:<p className="su-help">Model Standard tự cấu hình topology.</p>}</Disclosure>
 <div className="rounded-xl bg-stone-50 p-4"><div className="flex justify-between text-sm"><span>Model 3D</span><b>{modelCost-(texture?10:0)}</b></div><div className="mt-2 flex justify-between text-sm"><span>Texture</span><b>{texture?10:0}</b></div><div className="mt-3 flex justify-between border-t pt-3 font-bold"><span>Tổng dự kiến</span><span className="text-teal">{modelCost} credits</span></div></div>
 <Button variant="primary" className="w-full" disabled={busy||!chosen||(multi&&!multiReady)} onClick={generateModel}><Box size={17}/>Tạo mô hình GLB</Button><Button variant="ghost" className="w-full" onClick={()=>setStep(multi?'views':'concept')}><ArrowLeft size={15}/>Quay lại chọn ảnh</Button></section>
 <section className="studio-stage space-y-4"><div className="flex items-center justify-between gap-3"><div><h2 className="font-bold">{multi?`Bộ ảnh nguồn · ${ordered.length} góc`:'Ảnh nguồn'}</h2><p className="su-help">{multi?'Mặt trước được gửi đầu tiên, các ảnh còn lại theo sau.':'Ảnh này sẽ được gửi đến Meshy khi bạn xác nhận.'}</p></div><Button size="sm" onClick={()=>setStep(multi?'views':'concept')}>Đổi ảnh</Button></div><div ref={modelCanvas} className="studio-canvas" aria-busy={modelBusy}>{modelBusy?<GenerationPreview kind="model" task={task} creating={creating} fetching={fetching}/>:multi?(ordered.length?<SelectedViews ordered={ordered} labels={viewSet.labels}/>:<div className="studio-empty"><Images size={30} className="text-teal"/><h3 className="font-bold">Chọn bộ ảnh</h3><Button onClick={()=>setStep('views')}>Mở Multi-view gallery</Button></div>):preview}</div><div className="flex flex-wrap justify-between items-center gap-3 border-t pt-4"><p className="su-help">GLB sẽ được mở trong 3D Studio khi tạo thành công.</p><Button onClick={()=>setStep('edit')} disabled={!url}>Mở model hiện có<ArrowRight size={16}/></Button></div>
 {models.length>0&&<div className="space-y-2 border-t pt-4"><h3 className="text-sm font-bold">GLB đã lưu ({models.length})</h3><div className="max-h-56 space-y-2 overflow-y-auto">{models.map(m=><div key={m.id} className="flex items-center gap-2 rounded-xl border p-2.5"><Box size={17} className="shrink-0 text-teal"/><div className="min-w-0 flex-1"><div className="truncate text-xs font-bold">{m.name}</div><div className="su-help truncate">{new Date(m.created).toLocaleString('vi-VN')} · {(m.blob.size/1048576).toFixed(1)} MB{m.brief?' · '+briefSummary(m.brief):''}</div></div><Button size="sm" disabled={busy} onClick={()=>openModel(m)}>Mở</Button><button type="button" aria-label={'Xóa '+m.name} className="p-1.5 text-stone-400 hover:text-red-600" disabled={busy} onClick={()=>removeModel(m)}><Trash2 size={14}/></button></div>)}</div></div>}</section></div></Tabs.Content>
 <Tabs.Content value="edit" forceMount hidden={step!=='edit'} className={step==='edit'?'mt-5 space-y-4':'hidden'}>
 {(editorVisited||step==='edit')&&ready&&<><div className="panel flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0"><div className="flex items-center gap-2"><Pill tone="success">Bước 4 / 4</Pill><span className="truncate max-w-[220px] text-sm font-bold">{sourceName||'Demo phôi nhẫn'}</span></div><p className="su-help mt-1">{meshCheck?.running?'Blender Engine đang xử lý…':meshCheck?(meshIssues?meshIssues+' cạnh lỗi trên lưới. Nên sửa trước khi gắn đá.':'Lưới kín, không lỗi · '+meshCheck.triangle_count.toLocaleString('vi-VN')+' tam giác · '+meshCheck.loose_parts+' khối'):modelBrief?briefSummary(modelBrief):'Kiểm tra lưới trước khi gắn đá hoặc khắc.'}</p></div><div className="flex flex-wrap items-center gap-2">{url&&<Button size="sm" onClick={()=>runMesh('inspect')} disabled={busy}>{meshCheck?.running?<Loader2 size={15} className="animate-spin"/>:<ShieldCheck size={15}/>}Kiểm tra lưới</Button>}{meshIssues>0&&<Button size="sm" variant="primary" onClick={()=>runMesh('repair')} disabled={busy}>Sửa lưới</Button>}<Button size="sm" onClick={openBlender} disabled={busy}><Layers size={15}/>Blender Lab</Button>{splitAvailable&&<Button size="sm" onClick={split} disabled={busy}><Layers size={15}/>Auto Split · 10 credits</Button>}{url&&<a className="su-button su-outline su-small" href={url} download={sourceName||'ring.glb'}><Download size={15}/>GLB gốc</a>}<Button size="sm" onClick={()=>glbInput.current?.click()} disabled={busy}><Upload size={15}/>Đổi model</Button></div></div><RingStudio url={url} sourceId={sourceTask?.id} brief={modelBrief} onGeometry={onGeometry} design={designs.current[modelId.current]||null} onDesign={onDesign} onOpenBlender={openBlender} blenderBusy={busy}/></>}
 </Tabs.Content></Tabs.Root>
 <footer className="flex flex-wrap justify-between gap-2 py-4 text-xs text-stone-400"><span>MEMORA · Local design workspace</span><span>API key giữ phía server · Mọi lượt tạo AI đều cần xác nhận</span></footer>
 </main>
 <Modal open={settingsOpen} onOpenChange={setSettingsOpen} title="Cài đặt kết nối" description="Key lưu phía server được ưu tiên sử dụng khi không nhập key riêng."><div className="space-y-4"><Field label="Meshy API key (tùy chọn)"><div className="relative"><input className="field pr-12" type={showKey?'text':'password'} autoComplete="off" placeholder={configured?'Đã cấu hình phía server':'Nhập API key'} value={key} onChange={e=>{setKey(e.target.value);setBalance(null);}} disabled={busy}/><button className="absolute right-3 top-3 text-stone-500" aria-label="Hiện hoặc ẩn key" onClick={()=>setShowKey(v=>!v)}>{showKey?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></Field><p className="su-help">Key nhập thủ công chỉ giữ trong bộ nhớ phiên, không lưu localStorage.</p><div className="flex items-center justify-between gap-2"><Pill tone={balance?'success':'neutral'}>{balance?'Đã xác thực':'Chưa kiểm tra'}</Pill><Button onClick={check} disabled={checking||(!key.trim()&&!configured)}>{checking?<Loader2 size={15} className="animate-spin"/>:<KeyRound size={15}/>}Kiểm tra số dư</Button></div>{balance&&<div className="rounded-xl bg-stone-50 p-4"><div className="su-help">Tổng số dư Meshy</div><div className="mt-1 text-2xl font-bold">{balance.balance?.toLocaleString('vi-VN')} credits</div></div>}<a href="/legacy" className="su-help underline">Mở công cụ test cũ</a></div></Modal>
 <Modal open={historyOpen} onOpenChange={setHistoryOpen} title="Lịch sử AI tasks" description="Mở lại ảnh hoặc mô hình đã tạo từ task ID, không cần tạo mới." wide><div className="max-h-[55vh] space-y-2 overflow-y-auto">{history.length?history.map(h=><div key={h.id} className="flex items-center justify-between gap-3 rounded-xl border p-3"><div className="min-w-0"><div className="truncate text-sm font-bold">{h.label||h.type||h.id}</div><div className="su-help truncate">{h.model||'Meshy'} · {h.status} · {typeof h.credits==='number'?h.credits+' credits · ':''}{h.created?new Date(h.created).toLocaleString('vi-VN'):''}</div></div><Button size="sm" disabled={busy} onClick={()=>openTask(h.id)}>Mở</Button></div>):<div className="py-10 text-center muted">Chưa có task trong lịch sử.</div>}</div></Modal>
 <Modal open={!!confirmInfo} onOpenChange={v=>{if(!v)finishConfirm(false);}} title={confirmInfo?.label||'Xác nhận'} description="Xác nhận trước khi gửi yêu cầu có thể tiêu hao credits."><div className="space-y-4"><div className="rounded-xl border bg-stone-50 p-4"><p className="su-help">Chi phí dự kiến</p><b className="text-2xl text-teal">{confirmInfo?.cost} credits</b><p className="mt-2 su-help">Các yêu cầu giống nhau có thể dùng lại task gần đây; thao tác tạo lại tạo task mới. Chi phí thực tế do Meshy xác định.</p></div><div className="grid grid-cols-2 gap-2"><Button onClick={()=>finishConfirm(false)}>Hủy</Button><Button variant="primary" onClick={()=>finishConfirm(true)}>Xác nhận<ArrowRight size={15}/></Button></div></div></Modal>
 </div>;
}