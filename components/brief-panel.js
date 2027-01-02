'use client';
import {FileText} from 'lucide-react';
import {Disclosure} from './studio-ui';
import {buildPrompt,COPY_TEXT} from './ring-brief';
import ShapeChat from './shape-chat';
const TEXT_MAX=450;// a READY shape description from the chat is at most 450 characters
// Concept step: only the shape chat. Material, stones and sizes are chosen on the GLB (step 4), so
// the image prompt uses the neutral defaults of ring-brief (silver, no stones, 18/4/2 mm).
export default function BriefPanel({brief,onChange,disabled,reference,onReference}){
 const set=p=>onChange({...brief,...p}),prompt=buildPrompt(brief);
 return <div className="space-y-5">
 <ShapeChat disabled={disabled} onApply={d=>set({style:'custom',text:d.shapePrompt.slice(0,TEXT_MAX),copy:false})} onCopy={(d,refs)=>{set({style:'custom',text:COPY_TEXT,copy:true,copyChanges:d?.copyChanges||'',copyMotif:!!refs?.motifs?.length});if(reference)onReference({...reference,on:true,copyItems:[...(refs?.models||reference.models||[]),...(refs?.motifs||[])]});}} onPicture={({all,models})=>onReference?.(all.length?{items:all,models,on:reference?.on??true}:null)} onNewAnswer={()=>{if(brief.text||brief.copy)set({text:'',copy:false,copyChanges:'',copyMotif:false});}}/>
 {reference&&<label className="flex items-center gap-2 rounded-lg bg-teal/5 px-3 py-2 text-xs text-ink"><input type="checkbox" checked={reference.on} disabled={disabled} onChange={e=>onReference({...reference,on:e.target.checked})}/>{reference.items.map((u,i)=><img key={i} src={u} alt="" className="h-8 w-8 rounded object-contain bg-white"/>)}Dùng ảnh mẫu của chat làm ảnh tham chiếu khi tạo concept</label>}
 {brief.copy?<p className="su-help">Sẽ làm giống ảnh mẫu: gửi ảnh "Tham khảo mẫu" kèm lời dặn giữ nguyên dáng, chỉ bỏ đá, nền, tay.{brief.copyChanges?<> Chỉ đổi: <span lang="en" className="font-medium text-ink">{brief.copyChanges}</span></>:null}</p>:brief.text.trim()?<p className="su-help">Đã dùng mô tả từ chat. Chất liệu, đá và kích thước chọn ở bước 4 sau khi có GLB.</p>:<p className="su-help">Chat tới khi có "Mẫu phôi nhẫn" rồi bấm "Dùng mô tả này" hoặc "Làm giống ảnh mẫu". Mỗi lần AI trả lời lại thì cần chọn lại. Chất liệu, đá và kích thước chọn ở bước 4 sau khi có GLB.</p>}
 <Disclosure title={<><FileText size={16}/>Xem prompt gửi AI</>}><p data-testid="final-prompt" className="whitespace-pre-wrap break-words rounded-lg bg-stone-50 p-3 text-xs leading-relaxed text-stone-600">{prompt}</p><p className="su-help">{prompt.length}/800 ký tự</p></Disclosure>
 </div>;
}
