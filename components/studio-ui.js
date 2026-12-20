'use client';
import {useState} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tabs from '@radix-ui/react-tabs';
import * as Switch from '@radix-ui/react-switch';
import * as Progress from '@radix-ui/react-progress';
import * as Collapsible from '@radix-ui/react-collapsible';
import {X,ChevronDown,CheckCircle2,AlertCircle,Loader2} from 'lucide-react';
import {clsx} from 'clsx';
import {twMerge} from 'tailwind-merge';
export const cn=(...v)=>twMerge(clsx(v));
export function Button({variant='outline',size='default',className,children,...props}){
 return <button type="button" className={cn('su-button',({outline:'su-outline',primary:'su-primary',ghost:'su-ghost'}[variant]||'su-outline'),size==='sm'&&'su-small',className)} {...props}>{children}</button>;
}
export function Pill({children,tone='neutral'}){return <span className={cn('su-pill',({neutral:'su-pill-neutral',success:'su-pill-success',amber:'su-pill-amber'}[tone]||'su-pill-neutral'))}>{children}</span>;}
export function Field({label,hint,children}){return <label className="su-field"><span className="su-label">{label}</span>{children}{hint&&<span className="su-help">{hint}</span>}</label>;}
export function Toggle({checked,onCheckedChange,label,description,disabled}){
 return <div className="su-toggle-row"><div className="min-w-0"><div className="su-label">{label}</div>{description&&<div className="su-help">{description}</div>}</div><Switch.Root className="su-switch" checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} aria-label={label}><Switch.Thumb className="su-thumb"/></Switch.Root></div>;
}
export function Meter({value=0}){const n=Math.max(0,Math.min(100,Number(value)||0));return <Progress.Root className="su-progress" value={n} aria-label="Tiến độ"><Progress.Indicator className="su-progress-fill" style={{transform:'translateX(-'+(100-n)+'%)'}}/></Progress.Root>;}
export function Disclosure({title,children,defaultOpen=false}){
 const [open,setOpen]=useState(defaultOpen);
 return <Collapsible.Root open={open} onOpenChange={setOpen} className="su-disclosure"><Collapsible.Trigger className="su-disclosure-trigger">{title}<ChevronDown size={17} className={cn('transition-transform',open&&'rotate-180')}/></Collapsible.Trigger><Collapsible.Content className="su-disclosure-content">{children}</Collapsible.Content></Collapsible.Root>;
}
export function Modal({open,onOpenChange,title,description,children,wide=false}){
 return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal><Dialog.Overlay className="su-overlay"/><Dialog.Content className={cn('su-dialog',wide&&'su-dialog-wide')}><div className="pr-8"><Dialog.Title className="text-lg font-bold text-ink">{title}</Dialog.Title><Dialog.Description className="mt-1 text-sm text-stone-500">{description||' '}</Dialog.Description></div><Dialog.Close aria-label="Đóng" className="su-close"><X size={19}/></Dialog.Close><div className="mt-5">{children}</div></Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function Notice({error,children,onClose}){return <div role={error?'alert':'status'} className={cn('su-notice',error?'su-error':'su-info')}>{error?<AlertCircle size={17}/>:<CheckCircle2 size={17}/>}<span className="flex-1 min-w-0 break-words">{children}</span>{onClose&&<button type="button" aria-label="Đóng thông báo" onClick={onClose}><X size={15}/></button>}</div>;}
export function Busy({children}){return <div className="flex items-center gap-2 text-xs font-medium text-teal"><Loader2 size={15} className="animate-spin"/>{children}</div>;}
export {Tabs};