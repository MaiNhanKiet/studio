'use client';
// Shape chat (Concept step): the customer describes the ring blank's SHAPE, LightRAG
// (/api/ring-design -> POST /v1/ring-design/analyze, Claude) asks what is missing with suggested
// options, and when READY the English shape description fills the "Tự mô tả" text.
// Material, stones and sizes stay on the Concept controls below. Model text is rendered as text.
import {useEffect, useRef, useState} from 'react';
import {MessageSquareText, Send, RotateCcw, Check, Loader2, TriangleAlert} from 'lucide-react';
import {Button, Disclosure, cn} from './studio-ui';

const STORE = 'memora-shape-chat';
const EMPTY = {history: [], spec: null, turns: []};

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

export default function ShapeChat({disabled, onApply}) {
  const [chat, setChat] = useState(EMPTY);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [health, setHealth] = useState(null);
  const [applied, setApplied] = useState(false);
  const logRef = useRef(null);

  useEffect(() => { setChat(load()); }, []);
  useEffect(() => { try { sessionStorage.setItem(STORE, JSON.stringify(chat)); } catch {} }, [chat]);
  useEffect(() => { logRef.current?.scrollTo({top: logRef.current.scrollHeight, behavior: 'smooth'}); }, [chat, busy]);
  useEffect(() => {
    fetch('/api/ring-design').then(r => r.json()).then(setHealth).catch(() => setHealth({lightrag: 'OFFLINE'}));
  }, []);

  async function send(payload, shown) {
    if (busy) return;
    setBusy(true); setError(''); setApplied(false);
    setChat(c => ({...c, turns: [...c.turns, {role: 'user', text: shown}]}));
    try {
      const res = await fetch('/api/ring-design', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({...payload, history: chat.history.slice(-12), spec: chat.spec, language: 'vi'}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error((json.code ? json.code + ': ' : '') + (json.message || 'HTTP ' + res.status));
      const data = json.data;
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
          onClick={() => { setChat(EMPTY); setError(''); setApplied(false); }}><RotateCcw size={14}/>Mới</Button>
      </div>
    </div>
    <p className="su-help">Chỉ mô tả hình dáng phôi (hình gì, nằm ở đâu, phong cách). Chất liệu, đá và kích thước chọn ở bên dưới.</p>
    <div ref={logRef} className="flex max-h-[420px] min-h-[120px] flex-col gap-2 overflow-y-auto rounded-lg bg-stone-50 p-2.5" aria-live="polite">
      {!chat.turns.length && <p className="m-auto text-center text-xs text-stone-400">Ví dụ: "Tôi muốn nhẫn hình con cá"</p>}
      {chat.turns.map((t, i) => t.role === 'user'
        ? <div key={i} className="self-end max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-teal px-3 py-2 text-sm text-white">{t.text}</div>
        : <BotTurn key={i} data={t.data} last={i === lastBot} disabled={off} applied={applied}
            onAnswer={answers => send({answers}, answers.map(a => a.label).join(', '))}
            onCustom={m => send({message: m}, m)} onApply={apply}/>)}
      {busy && <div className="flex items-center gap-2 self-start text-xs text-stone-500"><Loader2 size={14} className="animate-spin"/>Đang phân tích…</div>}
    </div>
    {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    <div className="flex gap-2">
      <textarea aria-label="Tin nhắn mô tả hình dáng" rows={2} className="field resize-none text-sm" value={text} disabled={off}
        placeholder="Mô tả hình dáng nhẫn…" onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}/>
      <Button variant="primary" aria-label="Gửi" disabled={off || !text.trim()} onClick={submit}><Send size={16}/></Button>
    </div>
  </div>;
}
