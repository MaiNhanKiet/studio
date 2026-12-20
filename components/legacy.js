'use client';
import {useEffect,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import {Gem,Sparkles,KeyRound,Wallet,Box,ImagePlus,Type,Upload,Download,RefreshCw,RotateCcw,MousePointer2,History,CheckCircle2,AlertCircle,Loader2,SlidersHorizontal,Eye,EyeOff} from 'lucide-react';
const Viewer=dynamic(()=>import('../components/viewer'),{ssr:false,loading:()=> <div className="h-[420px] rounded-xl bg-stone-100 grid place-items-center">Đang mở 3D studio…</div>});
const presets=[
 ['Ocean wave','A single sterling silver ring with a flowing ocean wave band, open circular finger hole, one round blue sapphire in a delicate bezel setting, refined polished jewelry, isolated product, no stand, no text.'],
 ['Celestial','A single elegant gold ring with a crescent moon motif, small star details, one round amethyst, continuous circular open finger hole, isolated luxury jewelry product, no background, no stand.'],
 ['Minimal signet','A single minimalist sterling silver signet ring with a smooth oval face for personalized engraving, solid band with open circular finger hole, realistic polished metal, isolated jewelry, no stand, no text.']
];
const modelOptions=[['meshy-6-lite','Meshy 6 Lite · tiết kiệm',5],['meshy-6','Meshy 6',20],['meshy-7.1','Meshy 7.1',20],['meshy-7.5','Meshy 7.5 · chi tiết cao',20],['meshy-t2','Meshy T2 · thử nghiệm tách mesh',null],['meshy-t2.5','Meshy T2.5 · topology',null]];
const terminal=['SUCCEEDED','FAILED','CANCELED','CANCELLED','EXPIRED'];
function Field({name,children}){return <label className="block space-y-2"><span className="text-sm font-semibold">{name}</span>{children}</label>;}
export default function Page(){
 const [key,setKey]=useState(''),[showKey,setShowKey]=useState(false),[configured,setConfigured]=useState(false),[balance,setBalance]=useState(null),[checking,setChecking]=useState(false);
 const [kind,setKind]=useState('text'),[prompt,setPrompt]=useState(presets[0][1]),[image,setImage]=useState(''),[model,setModel]=useState('meshy-6-lite'),[texture,setTexture]=useState(false),[pbr,setPbr]=useState(false);
 const [task,setTask]=useState(null),[creating,setCreating]=useState(false),[error,setError]=useState(''),[history,setHistory]=useState([]),[url,setUrl]=useState(''),[fileName,setFileName]=useState(''),[fetching,setFetching]=useState(false);
 const [metal,setMetal]=useState('original'),[spin,setSpin]=useState(false),[tool,setTool]=useState('orbit'),[stone,setStone]=useState('sapphire'),[engraving,setEngraving]=useState('MEMORA 2026'),[clearCount,setClearCount]=useState(0),[resetCount,setResetCount]=useState(0);
 const assetRef=useRef(''),requestRef=useRef(0),keyRef=useRef(key);keyRef.current=key;
 const opts=modelOptions.find(x=>x[0]===model),cost=opts[2]===null?null:opts[2]+(texture?10:0);
 const active=!!task?.id&&!terminal.includes(task.status),busy=creating||active;
 useEffect(()=>{fetch('/api/meshy?action=config').then(r=>r.json()).then(d=>setConfigured(d.configured)).catch(()=>{});try{setHistory(JSON.parse(localStorage.getItem('memora-glb-history')||'[]'));}catch{}return()=>{if(assetRef.current)URL.revokeObjectURL(assetRef.current);};},[]);
 function headers(k=keyRef.current){return {'Content-Type':'application/json',...(k.trim()?{'x-meshy-key':k.trim()}:{})};}
 async function api(query,options={}){
   const res=await fetch('/api/meshy'+query,{...options,headers:headers(),cache:'no-store'});
   const data=await res.json();if(!res.ok)throw new Error(data.error||'HTTP '+res.status);return data;
 }
 function remember(entry){setHistory(prev=>{const next=[{...prev.find(x=>x.id===entry.id),...entry},...prev.filter(x=>x.id!==entry.id)].slice(0,30);try{localStorage.setItem('memora-glb-history',JSON.stringify(next));}catch{}return next;});}
 function useBlob(blob,name){if(assetRef.current)URL.revokeObjectURL(assetRef.current);assetRef.current=URL.createObjectURL(blob);setUrl(assetRef.current);setFileName(name);setMetal('original');}
 async function checkBalance(){setChecking(true);setError('');try{setBalance(await api('?action=balance'));}catch(e){setBalance(null);setError(e.message);}finally{setChecking(false);}}
 async function loadAsset(id){
   const seq=++requestRef.current;setFetching(true);
   try{const res=await fetch('/api/meshy?action=asset&id='+encodeURIComponent(id),{headers:headers(),cache:'no-store'});if(!res.ok){const d=await res.json();throw new Error(d.error||'Không tải được GLB');}const blob=await res.blob();if(seq===requestRef.current)useBlob(blob,'memora-'+id+'.glb');}
   catch(e){if(seq===requestRef.current)setError(e.message);}finally{if(seq===requestRef.current)setFetching(false);}
 }
 async function generate(){
   if(!key.trim()&&!configured){setError('Hãy nhập Meshy API key trước.');return;}
   if(kind==='text'&&!prompt.trim()||kind==='image'&&!image){setError('Hãy cung cấp prompt hoặc ảnh.');return;}
   if(balance&&cost!==null&&balance.balance<cost){setError('Không đủ credits dự kiến.');return;}
   if(!window.confirm('Tạo model Meshy thật? '+(cost===null?'Chi phí theo bảng giá Meshy.':('Dự kiến '+cost+' credits.'))))return;
   setCreating(true);setError('');
   try{const d=await api('',{method:'POST',body:JSON.stringify({kind,prompt,image,model,texture,pbr})});const id=d.id||d.result?.id||d.result;if(typeof id!=='string')throw new Error('Meshy không trả Task ID.');const t={...d,id,status:d.status||'PENDING'};setTask(t);remember({id,status:t.status,model,kind,label:kind==='text'?prompt.slice(0,100):'Ảnh tham chiếu',created:Date.now()});if(t.status==='SUCCEEDED')loadAsset(id);}
   catch(e){setError(e.message);}finally{setCreating(false);}
 }
 useEffect(()=>{
   if(!task?.id||terminal.includes(task.status))return;let canceled=false;
   const id=task.id;
   const tick=async()=>{try{const t=await api('?action=task&id='+encodeURIComponent(id));if(canceled)return;setTask(t);if(terminal.includes(t.status)){remember({id,status:t.status});if(t.status==='SUCCEEDED')loadAsset(id);else setError(t.task_error?.message||t.error?.message||'Task kết thúc: '+t.status);api('?action=balance').then(setBalance).catch(()=>{});}}catch(e){if(!canceled)setError(e.message);}};
   const timer=setInterval(tick,4500);return()=>{canceled=true;clearInterval(timer);};
 },[task?.id,task?.status]);
 async function openTask(id){setError('');try{const t=await api('?action=task&id='+encodeURIComponent(id));setTask(t);remember({id,status:t.status});if(t.status==='SUCCEEDED')loadAsset(id);}catch(e){setError(e.message);}}
 function uploadImage(f){if(!f)return;if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>20*1024*1024){setError('Chọn PNG, JPG hoặc WebP tối đa 20 MB.');return;}const r=new FileReader();r.onload=()=>{setImage(r.result);setError('');};r.readAsDataURL(f);}
 function uploadGlb(f){if(!f)return;if(!f.name.toLowerCase().endsWith('.glb')){setError('Chọn file .glb');return;}requestRef.current++;setFetching(false);useBlob(f,f.name);}
 return <div className="min-h-screen">
 <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/95 backdrop-blur"><div className="mx-auto flex max-w-[1500px] items-center justify-between px-5 py-4 md:px-8">
  <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-teal text-white"><Gem size={22}/></div><div><div className="text-lg font-bold tracking-tight">memora<span className="text-teal">.</span></div><div className="eyebrow !text-[9px]">3D design lab</div></div></div>
  <div className="flex items-center gap-3"><span className="hidden rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-medium sm:block">Meshy API v2</span><div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-bold text-teal"><Wallet size={16}/>{balance?balance.balance.toLocaleString():'—'} credits</div></div>
 </div></header>
 <main className="mx-auto max-w-[1500px] space-y-5 px-5 py-7 md:px-8">
  <div><div className="eyebrow">Experimental studio / 01</div><h1 className="mt-2 text-3xl font-bold tracking-tight md:text-4xl">Tạo nhẫn cá nhân hóa bằng AI</h1><p className="mt-2 muted">Thử Meshy, xem GLB và kiểm chứng khả năng tùy chỉnh trang sức mà không cần backend chính.</p></div>
  <section className="panel flex flex-col gap-3 p-4 md:flex-row md:items-end"><div className="flex-1"><Field name="Meshy API key"><div className="relative"><input type={showKey?'text':'password'} className="field pr-12" autoComplete="off" value={key} onChange={e=>{setKey(e.target.value);setBalance(null);}} placeholder={configured?'Đã cấu hình key phía server':'Nhập API key để kết nối'}/><button className="absolute right-3 top-2.5 text-stone-500" aria-label="Hiện/ẩn key" onClick={()=>setShowKey(v=>!v)}>{showKey?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></Field></div><button className="btn" disabled={checking||(!key.trim()&&!configured)} onClick={checkBalance}>{checking?<Loader2 size={16} className="animate-spin"/>:<KeyRound size={16}/>} Kiểm tra kết nối</button>{balance&&<div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-teal"><CheckCircle2 size={16}/> Đã kết nối · {balance.balance} credits</div>}</section>
  {error&&<div role="alert" className="flex gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertCircle size={18} className="shrink-0"/><span className="flex-1">{error}</span><button onClick={()=>setError('')} className="font-bold">×</button></div>}
  <div className="grid gap-5 lg:grid-cols-[minmax(320px,370px)_minmax(0,1fr)]">
   <section className="panel space-y-5 p-5"><div className="flex items-center gap-2"><Sparkles className="text-teal" size={20}/><h2 className="text-lg font-bold">AI Generator</h2></div>
    <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">{[['text','Prompt',Type],['image','Ảnh mẫu',ImagePlus]].map(([id,name,Icon])=><button key={id} onClick={()=>setKind(id)} className={'flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold '+(kind===id?'bg-white shadow-sm':'text-stone-500')}><Icon size={16}/>{name}</button>)}</div>
    {kind==='text'?<><Field name="Mô tả thiết kế"><textarea className="field min-h-[145px] resize-y" maxLength={800} value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="Mô tả hình dáng, đá, chất liệu..."/></Field><div className="flex flex-wrap gap-2">{presets.map(([name,p])=><button className="rounded-full border px-3 py-1 text-xs hover:bg-stone-100" key={name} onClick={()=>setPrompt(p)}>{name}</button>)}<span className="ml-auto text-xs text-stone-400">{prompt.length}/800</span></div></>:<Field name="Ảnh nhẫn tham chiếu"><label className="grid min-h-[155px] cursor-pointer place-items-center rounded-xl border-2 border-dashed border-stone-200 p-4 text-center"><input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e=>uploadImage(e.target.files?.[0])}/>{image?<img src={image} alt="Ảnh tham chiếu" className="max-h-40 rounded object-contain"/>:<div className="muted"><Upload className="mx-auto mb-2"/>Chọn ảnh PNG, JPG, WebP</div>}</label></Field>}
    <Field name="Model AI"><select className="field" value={model} onChange={e=>setModel(e.target.value)}>{modelOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></Field>
    <div className="space-y-3"><label className="flex items-center justify-between text-sm"><span><b>Texture 2K</b><br/><span className="muted">Thêm màu sắc và bề mặt</span></span><input type="checkbox" className="h-5 w-5 accent-teal" checked={texture} onChange={e=>setTexture(e.target.checked)}/></label><label className="flex items-center justify-between text-sm"><span><b>PBR maps</b><br/><span className="muted">Kim loại, roughness, normal</span></span><input type="checkbox" className="h-5 w-5 accent-teal" checked={pbr} disabled={!texture} onChange={e=>setPbr(e.target.checked)}/></label></div>
    <div className="rounded-xl bg-stone-50 p-4"><div className="flex justify-between text-sm"><span className="text-stone-500">Chi phí dự kiến</span><strong>{cost===null?'Theo bảng giá':cost+' credits'}</strong></div>{balance&&cost!==null&&<div className="mt-2 flex justify-between text-xs text-stone-500"><span>Còn lại sau khi tạo</span><span>{balance.balance-cost} credits</span></div>}</div>
    <button className="btn primary w-full" disabled={busy} onClick={generate}>{busy?<Loader2 className="animate-spin" size={17}/>:<Sparkles size={17}/>} {busy?'Đang xử lý task…':'Tạo nhẫn 3D'}</button>
    {task&&<div className="space-y-2 rounded-xl border p-3"><div className="flex justify-between text-xs font-semibold"><span>{task.status}</span><span>{task.status==='SUCCEEDED'?100:task.progress||0}%</span></div><div className="h-2 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-teal transition-all" style={{width:Math.max(0,Math.min(100,task.status==='SUCCEEDED'?100:task.progress||0))+'%'}}/></div><div className="break-all text-[10px] text-stone-400">{task.id}</div>{task.status==='SUCCEEDED'&&<button className="btn w-full" disabled={fetching} onClick={()=>loadAsset(task.id)}>Mở lại GLB</button>}</div>}
   </section>
   <section className="panel min-w-0 space-y-4 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><Box className="text-teal" size={20}/><h2 className="text-lg font-bold">3D Preview Studio</h2></div><div className="flex flex-wrap gap-2"><label className="btn cursor-pointer"><Upload size={15}/> Mở GLB<input type="file" accept=".glb" className="hidden" onChange={e=>uploadGlb(e.target.files?.[0])}/></label><a href={url||undefined} download={fileName||'ring.glb'} className={'btn '+(!url?'pointer-events-none opacity-50':'')}><Download size={15}/> GLB gốc</a></div></div>
    <Viewer url={url} metal={metal} spin={spin} tool={tool} stone={stone} engraving={engraving} clearCount={clearCount} resetCount={resetCount}/>
    <div className="flex flex-wrap items-center gap-2"><button className="btn" onClick={()=>setResetCount(x=>x+1)}><RotateCcw size={15}/> Reset góc</button><button className={'btn '+(spin?'!border-teal !text-teal':'')} onClick={()=>setSpin(x=>!x)}><RefreshCw size={15}/> Tự xoay</button><button className="btn" onClick={()=>{requestRef.current++;setFetching(false);if(assetRef.current)URL.revokeObjectURL(assetRef.current);assetRef.current='';setUrl('');setFileName('');}}>Demo nhẫn</button><span className="ml-auto muted">{fetching?'Đang tải model…':'Kéo để xoay · cuộn để zoom'}</span></div>
    <div className="border-t pt-4"><div className="mb-3 flex items-center gap-2"><SlidersHorizontal size={17}/><h3 className="font-bold">Customization thử nghiệm</h3></div>
     <div className="grid gap-4 md:grid-cols-2"><Field name="Màu kim loại (toàn mesh)"><div className="flex flex-wrap gap-2">{[['original','Gốc'],['silver','Bạc'],['gold','Vàng'],['rose','Vàng hồng']].map(([id,n])=><button key={id} className={'btn !px-3 '+(metal===id?'!border-teal !text-teal':'')} onClick={()=>setMetal(id)}>{id!=='original'&&<span className="h-3 w-3 rounded-full border" style={{background:{silver:'#d9e1e6',gold:'#e5ba63',rose:'#dba096'}[id]}}/>}{n}</button>)}</div></Field>
     <Field name="Chọn thao tác"><div className="flex flex-wrap gap-2">{[['orbit','Xoay',MousePointer2],['gem','Đính đá',Gem],['text','Khắc chữ',Type]].map(([id,n,Icon])=><button key={id} className={'btn !px-3 '+(tool===id?'!border-teal !text-teal':'')} onClick={()=>setTool(id)}><Icon size={15}/>{n}</button>)}</div></Field>
     <Field name="Đá preview"><select className="field" value={stone} onChange={e=>setStone(e.target.value)}><option value="sapphire">Sapphire xanh</option><option value="ruby">Ruby đỏ</option><option value="emerald">Emerald lục</option><option value="diamond">Diamond trắng</option></select></Field>
     <Field name="Tên / năm sinh / chữ khắc"><input className="field" value={engraving} maxLength={32} onChange={e=>setEngraving(e.target.value)}/></Field></div>
     <div className="mt-3 flex flex-wrap items-center gap-3"><p className="flex-1 muted">{tool==='orbit'?'Chọn công cụ đính đá hoặc khắc chữ rồi bấm lên bề mặt model.':'Bấm vào vị trí trên bề mặt nhẫn để đặt '+(tool==='gem'?'đá.':'chữ.')}</p><button className="btn !py-1.5" onClick={()=>setClearCount(x=>x+1)}>Xóa các dấu thêm</button></div><p className="mt-2 text-xs text-stone-400">Màu áp dụng toàn mesh, đá/chữ là lớp mô phỏng. Tải GLB gốc không chứa các chỉnh sửa này.</p>
    </div>
   </section>
  </div>
  <section className="panel p-5"><div className="mb-4 flex items-center justify-between"><div className="flex items-center gap-2"><History size={19} className="text-teal"/><h2 className="text-lg font-bold">Lịch sử tạo model</h2></div><span className="muted">Lưu trên trình duyệt</span></div>
   {history.length===0?<div className="rounded-lg border border-dashed p-6 text-center muted">Chưa có task. Nhấn Tạo nhẫn 3D để bắt đầu.</div>:<div className="divide-y">{history.map(h=><div key={h.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{h.label||h.id}</div><div className="text-xs text-stone-500">{h.model||'Meshy'} · {h.status} · {h.created?new Date(h.created).toLocaleString('vi-VN'):''}</div></div><button className="btn" disabled={busy} onClick={()=>openTask(h.id)}>Mở task</button></div>)}</div>}
  </section>
  <footer className="pb-4 text-center text-xs text-stone-400">MEMORA R&D · Local prototype · API key không lưu vào localStorage</footer>
 </main></div>;
}
