'use client';
// Shape chat (Concept step): the customer describes the ring blank's SHAPE, LightRAG
// (/api/ring-design -> POST /v1/ring-design/analyze, Claude) asks what is missing with suggested
// options, and when READY the English shape description fills the "Tự mô tả" text.
// Material, stones and sizes stay on the Concept controls below. Model text is rendered as text.
// Up to 3 pictures (any image, sent as resized JPEG) wait in a tray under the input, each with a
// role chip: "Hình trên nhẫn" (MOTIF: the thing becomes the motif) or "Tham khảo mẫu" (REFERENCE,
// default: a ring design to follow). Both are the Concept step's reference images. All of them go
// with every message, as the backend does; a change to the tray can be sent without text.
import {useEffect, useRef, useState} from 'react';
import {MessageSquareText, Send, RotateCcw, Check, Loader2, TriangleAlert, ImagePlus, X, Copy, WandSparkles} from 'lucide-react';
import {Button, Disclosure, cn} from './studio-ui';

const STORE = 'memora-shape-chat';
const PICTURE_STORE = 'memora-shape-chat-pictures';
// `language`: the one LightRAG decided last; a turn without text (chips, pictures) keeps it.
const EMPTY = {history: [], spec: null, turns: [], language: 'vi'};
const MAX_PICTURES = 3;
const PICTURE_BYTES = 5 * 1024 * 1024; // the backend refuses a bigger one in the chat
const ROLES = [['MOTIF', 'Hình trên nhẫn'], ['REFERENCE', 'Tham khảo mẫu']];
const roleName = role => (ROLES.find(r => r[0] === role) || ROLES[1])[1];
// The AI keeps a picture that gives nothing for the shape; the tray marks it (Kiệt, 2027-01-01).
const UNUSABLE = {TEXT_OR_DOCUMENT: 'ảnh chủ yếu là chữ hoặc giấy tờ', UNCLEAR: 'ảnh mờ hoặc quá tối', NO_SHAPE: 'không có vật hay hình dáng dùng được'};

// Claude shrinks a picture to about 1568 px on the long side anyway.
const PICTURE_EDGE = 1568;
/**
 * Any picture the browser can open (jpg, png, webp, avif…) -> a real JPEG data URL of at most
 * PICTURE_EDGE px. A file named .jpg is often a WEBP from the web, which LightRAG refuses (400).
 */
async function readPicture(file) {
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error(file.name + ': trình duyệt không mở được ảnh này (HEIC?), bạn chọn ảnh JPG/PNG khác.'); }
  const scale = Math.min(1, PICTURE_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); // transparent logos on white
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.9);
}
/** `{url: 'data:image/png;base64,...', role}` -> one of the analyzer's `images`. */
function imageField({url, role}) {
  const m = /^data:(image\/(?:jpeg|png));base64,(.+)$/.exec(url || '');
  return m ? {role, mediaType: m[1], data: m[2]} : undefined;
}
function loadPictures() {
  try { const v = JSON.parse(sessionStorage.getItem(PICTURE_STORE) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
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

/**
 * The two ways out of a READY answer. "Làm giống ảnh mẫu" shows with a usable "Tham khảo mẫu" picture
 * and comes first, as the main button, when the customer asked to copy it (`copyRequested`).
 */
function ReadyActions({data, disabled, applied, canCopy, onApply, onCopy}) {
  const copyFirst = canCopy && data.copyRequested;
  const useText = <Button key="text" variant={copyFirst ? 'outline' : 'primary'} size="sm" className="w-full" disabled={disabled} onClick={() => onApply(data)}>
    {applied === 'text' ? <><Check size={15}/>Đã dùng mô tả này</> : <><WandSparkles size={15}/>Dùng mô tả này</>}
  </Button>;
  const changes = copyFirst && data.copyChanges;
  const copy = canCopy && <Button key="copy" variant={copyFirst ? 'primary' : 'outline'} size="sm" className="w-full" disabled={disabled} onClick={() => onCopy(data)}>
    {applied === 'copy' ? <><Check size={15}/>{changes ? 'Giống mẫu + thay đổi' : 'Sẽ làm giống ảnh mẫu'}</> : <><Copy size={15}/>{changes ? 'Giống mẫu + thay đổi' : 'Làm giống ảnh mẫu'}</>}
  </Button>;
  return <div className="mt-3 space-y-1.5">
    {copyFirst ? [copy, useText] : [useText, copy]}
    <p className="su-help pt-0.5">
      {canCopy && (copyFirst ? 'Bạn muốn làm giống ảnh: ' : '"Làm giống ảnh mẫu": ') + 'gửi ảnh mẫu kèm lời dặn giữ nguyên dáng, chỉ bỏ đá, nền, tay' + (changes ? ', và chỉ đổi đúng phần bạn yêu cầu. ' : '. ')}
      Muốn đổi gì cứ nhắn tiếp, phần "(mặc định)" cũng đổi được.
    </p>
  </div>;
}

function BotTurn({data, last, disabled, onAnswer, onCustom, onApply, applied, canCopy, onCopy}) {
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
      {last && <ReadyActions data={data} disabled={disabled} applied={applied} canCopy={canCopy} onApply={onApply} onCopy={onCopy}/>}
    </div>}
  </div>;
}

export default function ShapeChat({disabled, onApply, onCopy, onPicture, onNewAnswer}) {
  const [chat, setChat] = useState(EMPTY);
  const [pictures, setPictures] = useState([]); // [{id, url, role}]
  const [dirty, setDirty] = useState(false); // the tray changed since the last message
  const [unusable, setUnusable] = useState({}); // picture id -> reason, from the last answer
  const [copyPick, setCopyPick] = useState([]); // ids of the "Tham khảo mẫu" pictures to copy ([] = all)
  const fileRef = useRef(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [health, setHealth] = useState(null);
  const [applied, setApplied] = useState(false);
  const logRef = useRef(null);

  useEffect(() => { setChat(load()); setPictures(loadPictures()); }, []);
  useEffect(() => { try { sessionStorage.setItem(STORE, JSON.stringify(chat)); } catch {} }, [chat]);
  // Big pictures may not fit in sessionStorage: then they are only kept until the page reloads.
  useEffect(() => {
    try { sessionStorage.setItem(PICTURE_STORE, JSON.stringify(pictures)); } catch { try { sessionStorage.removeItem(PICTURE_STORE); } catch {} }
    // References of the concept: MOTIF first, then the ring designs to follow; never a red one.
    const usable = pictures.filter(p => !unusable[p.id]);
    const motif = usable.filter(p => p.role === 'MOTIF').map(p => p.url), models = usable.filter(p => p.role !== 'MOTIF').map(p => p.url);
    onPicture?.({all: [...motif, ...models], models});
  }, [pictures, unusable]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { logRef.current?.scrollTo({top: logRef.current.scrollHeight, behavior: 'smooth'}); }, [chat, busy]);
  useEffect(() => {
    fetch('/api/ring-design').then(r => r.json()).then(setHealth).catch(() => setHealth({lightrag: 'OFFLINE'}));
  }, []);

  async function send(payload, shown) {
    if (busy) return;
    // A picture the AI found unusable stays in the tray, marked red, but is not sent any more.
    const sent = pictures.filter(p => imageField(p) && !unusable[p.id]), images = sent.map(imageField);
    // A turn that brings a change of the tray shows it, and says it in the history.
    const tray = dirty ? (pictures.length ? '(Ảnh: ' + pictures.map((p, i) => (i + 1) + ' ' + roleName(p.role)).join(', ') + ')' : '(Đã bỏ hết ảnh)') : '';
    shown = [tray, shown].filter(Boolean).join('\n');
    setBusy(true); setError(''); setApplied(false);
    setChat(c => ({...c, turns: [...c.turns, {role: 'user', text: shown, pictures: dirty ? pictures.map(p => ({url: p.url, role: p.role})) : undefined}]}));
    try {
      const res = await fetch('/api/ring-design', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({...payload, ...(images.length ? {images} : {}), history: chat.history.slice(-12), spec: chat.spec, language: chat.language || 'vi'}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error((json.code ? json.code + ': ' : '') + (json.message || 'HTTP ' + res.status)
        + (res.status === 422 && sent.length ? ' Có thể do ảnh trong khay: bạn thử bỏ ảnh rồi gửi lại.' : ''));
      const data = json.data;
      setDirty(false);
      // A new answer makes an earlier "Dùng mô tả này" / "Làm giống ảnh mẫu" out of date.
      onNewAnswer?.();
      setCopyPick((data.copyPictures || []).map(n => sent[n - 1]?.id).filter(Boolean));
      setChoose(null);
      setUnusable(old => ({...old, ...Object.fromEntries((data.unusablePictures || []).filter(u => sent[u.picture - 1]).map(u => [sent[u.picture - 1].id, u.reason]))}));
      setChat(c => ({
        language: data.language || c.language,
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

  function submit() {
    const t = text.trim();
    if (!t && !(dirty && (pictures.length || chat.turns.length))) return;
    setText(''); send(t ? {message: t} : {}, t);
  }
  async function pick(files) {
    const room = MAX_PICTURES - pictures.length, added = [];
    for (const file of [...files].slice(0, Math.max(0, room))) {
      if (file.type && !file.type.startsWith('image/')) { setError(file.name + ' không phải ảnh.'); continue; }
      if (file.size > 4 * PICTURE_BYTES) { setError(file.name + ' lớn hơn 20 MB, bạn chọn ảnh nhỏ hơn nhé.'); continue; }
      try { added.push({id: crypto.randomUUID(), url: await readPicture(file), role: 'REFERENCE'}); } catch (e) { setError(e.message); }
    }
    if (files.length > room) setError('Tối đa ' + MAX_PICTURES + ' ảnh.');
    if (added.length) { setPictures(p => [...p, ...added]); setDirty(true); }
  }
  const changeTray = next => { setPictures(next); setDirty(true); };
  function apply(data) { onApply(data); setApplied('text'); }
  // Copying sends the chosen ring pictures, then the motif pictures. With two or more ring pictures
  // and no choice from the AI, the customer picks first (Meshy would blend different rings).
  const [choose, setChoose] = useState(null); // the READY data waiting for a picture choice
  const usablePics = pictures.filter(p => !unusable[p.id]);
  const models = usablePics.filter(p => p.role !== 'MOTIF');
  function sendCopy(data, chosen) {
    onCopy?.(data, {models: chosen.map(p => p.url), motifs: usablePics.filter(p => p.role === 'MOTIF').map(p => p.url)});
    setApplied('copy'); setChoose(null);
  }
  function copy(data) {
    const picked = models.filter(p => copyPick.includes(p.id));
    if (picked.length) return sendCopy(data, picked);
    if (models.length > 1) return setChoose(data);
    sendCopy(data, models);
  }
  // Only a ring design to follow can be copied; a motif picture (a logo, an animal) cannot.
  const canCopy = !!onCopy && pictures.some(p => p.role !== 'MOTIF' && !unusable[p.id]);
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
          onClick={() => { setChat(EMPTY); setPictures([]); setDirty(false); setUnusable({}); setCopyPick([]); setChoose(null); setError(''); setApplied(false); }}><RotateCcw size={14}/>Mới</Button>
      </div>
    </div>
    <p className="su-help">Chỉ mô tả hình dáng phôi (hình gì, nằm ở đâu, phong cách), hoặc gửi tối đa 3 ảnh mẫu. Chất liệu, đá và kích thước chọn ở bước 4 sau khi có GLB.</p>
    <div ref={logRef} className="flex max-h-[420px] min-h-[120px] flex-col gap-2 overflow-y-auto rounded-lg bg-stone-50 p-2.5" aria-live="polite">
      {!chat.turns.length && <p className="m-auto text-center text-xs text-stone-400">Ví dụ: "Tôi muốn nhẫn hình con cá"</p>}
      {chat.turns.map((t, i) => t.role === 'user'
        ? <div key={i} className="self-end max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-teal px-3 py-2 text-sm text-white">
            {!!t.pictures?.length && <div className="mb-1.5 flex gap-1.5">{t.pictures.map((p, k) =>
              <img key={k} src={p.url} alt={'Ảnh ' + (k + 1) + ': ' + roleName(p.role)} className="h-16 w-16 rounded-lg bg-white object-contain"/>)}</div>}
            {t.text}</div>
        : <BotTurn key={i} data={t.data} last={i === lastBot} disabled={off} applied={applied}
            onAnswer={answers => send({answers}, answers.map(a => a.label).join(', '))}
            onCustom={m => send({message: m}, m)} onApply={apply} canCopy={canCopy} onCopy={copy}/>)}
      {choose && <div className="self-start max-w-full rounded-2xl rounded-bl-md bg-amber-50 px-3 py-2.5 text-sm" role="group" aria-label="Làm theo ảnh nào">
        <p className="mb-1.5 font-semibold text-ink">Bạn muốn làm giống ảnh mẫu nào?</p>
        <div className="flex flex-wrap gap-1.5">
          {pictures.map((p, i) => ({p, i})).filter(({p}) => models.includes(p)).map(({p, i}) =>
            <button key={p.id} type="button" className="studio-choice flex items-center gap-1.5 !rounded-full !px-2 !py-1 text-xs font-semibold" onClick={() => sendCopy(choose, [p])}>
              <img src={p.url} alt="" className="h-6 w-6 rounded-full object-cover"/>Ảnh {i + 1}</button>)}
          <button type="button" className="studio-choice !rounded-full !px-3 !py-1 text-xs font-semibold" onClick={() => sendCopy(choose, models)}>Kết hợp các ảnh</button>
        </div>
      </div>}
      {busy && <div className="flex items-center gap-2 self-start text-xs text-stone-500"><Loader2 size={14} className="animate-spin"/>{pictures.length ? 'Đang xem ảnh và phân tích…' : 'Đang phân tích…'}</div>}
    </div>
    {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    {!!pictures.length && <div className="space-y-1.5 rounded-lg border border-stone-200 bg-stone-50 p-2">
      {pictures.map((p, i) => <div key={p.id} className="flex items-center gap-2">
        <img src={p.url} alt={'Ảnh mẫu ' + (i + 1)} className={cn('h-12 w-12 shrink-0 rounded-md bg-white object-contain', unusable[p.id] && 'opacity-50 ring-2 ring-red-400')}/>
        <div className="flex flex-1 flex-wrap items-center gap-1" role="group" aria-label={'Ảnh ' + (i + 1) + ' dùng để'}>
          {ROLES.map(([role, name]) => <button key={role} type="button" disabled={busy} aria-pressed={p.role === role}
            onClick={() => p.role !== role && changeTray(pictures.map(x => x.id === p.id ? {...x, role} : x))}
            className="studio-choice !rounded-full !px-2.5 !py-1 text-xs font-semibold">{name}</button>)}
          {unusable[p.id] && <span className="w-full text-xs font-semibold text-red-600">Không dùng được: {UNUSABLE[unusable[p.id]] || 'không hợp lệ'}. AI không xem ảnh này nữa, bấm X để bỏ.</span>}
        </div>
        <Button size="sm" variant="ghost" aria-label={'Bỏ ảnh ' + (i + 1)} disabled={busy} onClick={() => changeTray(pictures.filter(x => x.id !== p.id))}><X size={14}/></Button>
      </div>)}
      <p className="su-help">"Hình trên nhẫn": lấy vật trong ảnh làm hình trang trí (logo, ảnh được cách điệu). "Tham khảo mẫu": mẫu nhẫn để làm theo (dáng bản, hoa văn, khoét rỗng). Cả hai đều là ảnh tham chiếu khi tạo concept. AI bỏ qua màu, đá, chữ.{dirty ? ' Bấm Gửi để AI xem thay đổi.' : ''}</p>
    </div>}
    <div className="flex gap-2">
      <textarea aria-label="Tin nhắn mô tả hình dáng" rows={2} className="field resize-none text-sm" value={text} disabled={off}
        placeholder="Mô tả hình dáng nhẫn…" onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}/>
      <input ref={fileRef} type="file" multiple accept="image/*" className="hidden"
        onChange={e => { const f = [...(e.target.files || [])]; e.target.value = ''; pick(f); }}/>
      <Button variant="outline" aria-label="Thêm ảnh mẫu" title={'Thêm ảnh mẫu (tối đa ' + MAX_PICTURES + ' ảnh; ảnh được chuyển sang JPEG, cạnh dài ' + PICTURE_EDGE + ' px)'}
        disabled={off || pictures.length >= MAX_PICTURES} onClick={() => fileRef.current?.click()}><ImagePlus size={16}/></Button>
      <Button variant="primary" aria-label="Gửi" disabled={off || !(text.trim() || (dirty && (pictures.length || chat.turns.length)))} onClick={submit}><Send size={16}/></Button>
    </div>
  </div>;
}
