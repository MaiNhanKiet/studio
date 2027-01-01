'use client';
// Shape chat (Concept step): the customer describes the ring blank's SHAPE, LightRAG
// (/api/ring-design -> POST /v1/ring-design/analyze, Claude) asks what is missing with suggested
// options, and when READY the English shape description fills the "Tự mô tả" text.
// Material, stones and sizes stay on the Concept controls below. Model text is rendered as text.
// A picture (jpg/png, at most 7 MB) is sent with every message while the chat has one, as the
// backend does; it is also handed to the Concept step as the reference image.
import {useEffect, useRef, useState} from 'react';
import {MessageSquareText, Send, RotateCcw, Check, Loader2, TriangleAlert, ImagePlus, X} from 'lucide-react';
import {Button, Disclosure, cn} from './studio-ui';

const STORE = 'memora-shape-chat';
const PICTURE_STORE = 'memora-shape-chat-picture';
const EMPTY = {history: [], spec: null, turns: []};
const PICTURE_BYTES = 7 * 1024 * 1024; // the backend refuses a bigger one in the chat
const PICTURE_SENT = '(Đã gửi ảnh)';

function readPicture(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Không đọc được ảnh.'));
    reader.readAsDataURL(file);
  });
}
/** `data:image/png;base64,...` -> the `image` field of the analyzer. */
function imageField(url) {
  const m = /^data:(image\/(?:jpeg|png));base64,(.+)$/.exec(url || '');
  return m ? {mediaType: m[1], data: m[2]} : undefined;
}

function load() {
  try { return {...EMPTY, ...JSON.parse(sessionStorage.getItem(STORE) || '{}')}; } catch { return EMPTY; }
}

function Questions({questions, disabled, onAnswer, onCustom}) {
  const [picked, setPicked] = useState({});
  const [custom, setCustom] = useState('');
  const hasOptions = questions.some(q => q.options.length);
  return <div className="mt-2 space-y-3">
    {questions.map(q => <div key={q.field}>
      <p className="mb-1.5 text-sm font-semibold text-ink">{q.text}</p>
      {!!q.options.length && <div className="flex flex-wrap gap-1.5">
        {q.options.map(o => <button key={o.value} type="button" disabled={disabled}
          aria-pressed={picked[q.field]?.value === o.value}
          onClick={() => setPicked(p => ({...p, [q.field]: {field: q.field, value: o.value, label: o.label}}))}
          className="studio-choice !rounded-full !px-3 !py-1 text-xs font-semibold">{o.label}</button>)}
      </div>}
    </div>)}
    <div className="flex gap-2">
      <input aria-label="Câu trả lời khác" className="field !py-1.5 text-sm" placeholder="Khác (tự nhập)…"
        value={custom} disabled={disabled} onChange={e => setCustom(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && custom.trim()) { onCustom(custom.trim()); setCustom(''); } }}/>
      {hasOptions && <Button size="sm" variant="primary" disabled={disabled || !Object.keys(picked).length}
        onClick={() => onAnswer(Object.values(picked))}>Gửi lựa chọn</Button>}
    </div>
  </div>;
}

function BotTurn({data, last, disabled, onAnswer, onCustom, onApply, applied}) {
  const parts = data.reply.split('\n\n');
  const extra = data.multiMaterial ? parts[1] : null; // the one-material sentence
  return <div className="self-start max-w-full rounded-2xl rounded-bl-md bg-stone-100 px-3 py-2.5 text-sm">
    {data.notice && <div className="mb-2 flex gap-2 rounded-lg border-l-4 border-amber-400 bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
      <TriangleAlert size={15} className="mt-0.5 shrink-0"/><div className="space-y-1"><p>{data.notice}</p>{extra && <p>{extra}</p>}</div>
    </div>}
    {data.status === 'NEED_INFO' && last
      ? <Questions questions={data.questions} disabled={disabled} onAnswer={onAnswer} onCustom={onCustom}/>
      : <p className="whitespace-pre-wrap">{data.status === 'NEED_INFO' ? data.questions.map(q => q.text).join('\n') : parts[parts.length - 1]}</p>}
    {data.status === 'READY' && <div className="mt-2 rounded-xl border border-teal/40 bg-white p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-teal">Mẫu phôi nhẫn</p>
      <p className="mt-1 text-sm text-ink">{data.summary}</p>
      <Disclosure title="Mô tả hình dáng gửi AI (tiếng Anh)">
        <p className="whitespace-pre-wrap break-words rounded-lg bg-stone-50 p-2 text-xs text-stone-600">{data.shapePrompt}</p>
      </Disclosure>
      {last && <Button variant="primary" size="sm" className="mt-2 w-full" disabled={disabled} onClick={() => onApply(data)}>
        {applied ? <><Check size={15}/>Đã dùng mô tả này</> : 'Dùng mô tả này cho ảnh concept'}
      </Button>}
      {last && <p className="su-help mt-1">Muốn đổi gì cứ nhắn tiếp; phần "(mặc định)" cũng đổi được.</p>}
    </div>}
  </div>;
}

export default function ShapeChat({disabled, onApply, onPicture}) {
  const [chat, setChat] = useState(EMPTY);
  const [picture, setPicture] = useState(null); // data URL
  const fileRef = useRef(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [health, setHealth] = useState(null);
  const [applied, setApplied] = useState(false);
  const logRef = useRef(null);

  useEffect(() => { setChat(load()); try { setPicture(sessionStorage.getItem(PICTURE_STORE)); } catch {} }, []);
  useEffect(() => { try { sessionStorage.setItem(STORE, JSON.stringify(chat)); } catch {} }, [chat]);
  // A big picture may not fit in sessionStorage: then it is only kept until the page reloads.
  useEffect(() => {
    try { if (picture) sessionStorage.setItem(PICTURE_STORE, picture); else sessionStorage.removeItem(PICTURE_STORE); } catch {}
    onPicture?.(picture);
  }, [picture]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { logRef.current?.scrollTo({top: logRef.current.scrollHeight, behavior: 'smooth'}); }, [chat, busy]);
  useEffect(() => {
    fetch('/api/ring-design').then(r => r.json()).then(setHealth).catch(() => setHealth({lightrag: 'OFFLINE'}));
  }, []);

  async function send(payload, shown, newPicture) {
    if (busy) return;
    const image = imageField(newPicture ?? picture);
    setBusy(true); setError(''); setApplied(false);
    setChat(c => ({...c, turns: [...c.turns, {role: 'user', text: shown, picture: newPicture || undefined}]}));
    try {
      const res = await fetch('/api/ring-design', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({...payload, ...(image ? {image} : {}), history: chat.history.slice(-12), spec: chat.spec, language: 'vi'}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error((json.code ? json.code + ': ' : '') + (json.message || 'HTTP ' + res.status));
      const data = json.data;
      if (newPicture) setPicture(newPicture);
      setChat(c => ({
        spec: data.spec,
        history: [...c.history, {role: 'user', content: shown.slice(0, 4000)}, {role: 'assistant', content: data.reply.slice(0, 4000)}],
        turns: [...c.turns, {role: 'bot', data}],
      }));
    } catch (e) {
      setError(e.message);
      setChat(c => ({...c, turns: c.turns.slice(0, -1)})); // let the customer resend
      if (payload.message) setText(payload.message);
    } finally { setBusy(false); }
  }

  function submit() { const t = text.trim(); if (!t) return; setText(''); send({message: t}, t); }
  async function pick(file) {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) { setError('Chỉ nhận ảnh JPG hoặc PNG.'); return; }
    if (file.size > PICTURE_BYTES) { setError('Ảnh lớn hơn 7 MB, bạn chọn ảnh nhỏ hơn nhé.'); return; }
    let url;
    try { url = await readPicture(file); } catch (e) { setError(e.message); return; }
    const t = text.trim(); setText('');
    send(t ? {message: t} : {}, [PICTURE_SENT, t].filter(Boolean).join('\n'), url);
  }
  function apply(data) { onApply(data); setApplied(true); }
  const off = disabled || busy;
  const lastBot = chat.turns.map(t => t.role).lastIndexOf('bot');
  const healthOk = health?.lightrag === 'UP' && health?.secretLoaded;

  return <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-3">
    <div className="flex items-center justify-between gap-2">
      <span className="su-label flex items-center gap-2"><MessageSquareText size={15}/>Mô tả hình dáng bằng AI</span>
      <div className="flex items-center gap-2">
        <span title={health ? 'LightRAG ' + health.lightrag + (health.secretLoaded ? '' : ', thiếu secret') : ''}
          className={cn('h-2 w-2 rounded-full', health === null ? 'bg-stone-300' : healthOk ? 'bg-emerald-500' : 'bg-red-500')}/>
        <Button size="sm" variant="ghost" disabled={busy || !chat.turns.length}
          onClick={() => { setChat(EMPTY); setPicture(null); setError(''); setApplied(false); }}><RotateCcw size={14}/>Mới</Button>
      </div>
    </div>
    <p className="su-help">Chỉ mô tả hình dáng phôi (hình gì, nằm ở đâu, phong cách), hoặc gửi ảnh mẫu. Chất liệu, đá và kích thước chọn ở bên dưới.</p>
    <div ref={logRef} className="flex max-h-[420px] min-h-[120px] flex-col gap-2 overflow-y-auto rounded-lg bg-stone-50 p-2.5" aria-live="polite">
      {!chat.turns.length && <p className="m-auto text-center text-xs text-stone-400">Ví dụ: "Tôi muốn nhẫn hình con cá"</p>}
      {chat.turns.map((t, i) => t.role === 'user'
        ? <div key={i} className="self-end max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-teal px-3 py-2 text-sm text-white">
            {t.picture && <img src={t.picture} alt="Ảnh mẫu đã gửi" className="mb-1.5 max-h-32 rounded-lg bg-white object-contain"/>}
            {t.text}</div>
        : <BotTurn key={i} data={t.data} last={i === lastBot} disabled={off} applied={applied}
            onAnswer={answers => send({answers}, answers.map(a => a.label).join(', '))}
            onCustom={m => send({message: m}, m)} onApply={apply}/>)}
      {busy && <div className="flex items-center gap-2 self-start text-xs text-stone-500"><Loader2 size={14} className="animate-spin"/>{picture || chat.turns.at(-1)?.picture ? 'Đang xem ảnh và phân tích…' : 'Đang phân tích…'}</div>}
    </div>
    {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    {picture && <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 p-1.5">
      <img src={picture} alt="Ảnh mẫu AI đang xem" className="h-12 w-12 rounded-md bg-white object-contain"/>
      <p className="flex-1 text-xs text-stone-600">AI đọc dáng nhẫn từ ảnh này ở mỗi tin nhắn (bỏ qua màu, đá, chữ). Ảnh cũng là ảnh tham chiếu khi tạo concept.</p>
      <Button size="sm" variant="ghost" aria-label="Bỏ ảnh mẫu" disabled={busy} onClick={() => setPicture(null)}><X size={14}/></Button>
    </div>}
    <div className="flex gap-2">
      <textarea aria-label="Tin nhắn mô tả hình dáng" rows={2} className="field resize-none text-sm" value={text} disabled={off}
        placeholder="Mô tả hình dáng nhẫn…" onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}/>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png" className="hidden"
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; pick(f); }}/>
      <Button variant="outline" aria-label={picture ? 'Đổi ảnh mẫu' : 'Gửi ảnh mẫu'} title={picture ? 'Đổi ảnh mẫu' : 'Gửi ảnh mẫu (JPG/PNG, tối đa 7 MB)'}
        disabled={off} onClick={() => fileRef.current?.click()}><ImagePlus size={16}/></Button>
      <Button variant="primary" aria-label="Gửi" disabled={off || !text.trim()} onClick={submit}><Send size={16}/></Button>
    </div>
  </div>;
}
