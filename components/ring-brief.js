// Yêu cầu thiết kế của người dùng -> prompt cho AI. Giới hạn prompt của Meshy: 800 ký tự.
import {stoneOf} from './stone-catalog.js';
export const STYLES=[
 ['band','Nhẫn trơn','Classic plain band ring with softly rounded edges'],
 ['signet','Signet','Contemporary oval signet ring with a smooth broad flat face'],
 ['twist','Dây xoắn','Refined intertwined ribbon ring with gently twisted shoulders'],
 ['wave','Sóng biển','Sculptural ocean-wave ring with flowing asymmetric curves'],
 ['bypass','Ôm chéo','Elegant bypass ring whose two ends overlap diagonally'],
 ['celestial','Thiên thể','Celestial crescent-moon inspired band with subtle star motifs'],
 ['custom','Tự mô tả','']
];
export const METALS=[
 ['silver','Bạc 925','#cbd3d7','925 sterling silver'],['gold','Vàng','#d8ae58','yellow gold'],
 ['rose','Vàng hồng','#d8a093','rose gold'],['platinum','Platinum','#aebfc9','platinum']
];
export const FINISHES=[['polished','Bóng gương','mirror-polished'],['brushed','Xước mờ','brushed satin'],['hammered','Búa gõ','softly hammered']];
export const LAYOUTS=[
 ['none','Không đá',''],['single','1 viên chính','one single {s} center stone on top of the ring'],
 ['three','3 viên','three {s} stones in a symmetrical row on top of the ring'],['row','Dải đá','a symmetrical row of small {s} stones across the top half of the band']
];
export const LIMITS={innerMm:[13,24,.1],widthMm:[1.5,14,.1],thicknessMm:[1,5,.1],stoneMm:[1,5,.1]};
export const DEFAULT_BRIEF={style:'band',text:'',metal:'silver',finish:'polished',layout:'none',stone:'MOI',cut:'round',stoneMm:2,innerMm:18,widthMm:4,thicknessMm:2};
export const hasStones=b=>!!b&&b.layout!=='none';
const find=(list,id)=>list.find(x=>x[0]===id)||list[0];
const num=(v,[min,max],d)=>{const n=Number(v);return Number.isFinite(n)&&n>0?Math.min(max,Math.max(min,n)):d;};
export function cleanBrief(b){const c={...DEFAULT_BRIEF,...b};for(const k of Object.keys(LIMITS))c[k]=Math.round(num(c[k],LIMITS[k],DEFAULT_BRIEF[k])*10)/10;return c;}
export function briefReady(b){return b.style!=='custom'||!!b.text.trim();}
// "Làm giống ảnh mẫu": the chat's pictures go with the prompt, and the prompt only says to remake
// that ring cleanly: no AI description and no forced sizes (the proportions are those of the photo).
export const COPY_TEXT='(Làm giống ảnh mẫu)';
// `changes`: what the customer asked to change on the pictured ring (LightRAG copyChanges, English).
const COPY_KEEP='the same overall shape, band profile, width, proportions, pattern, openwork, twists and motifs';
const COPY_TAIL='Single-material metal ring in polished 925 sterling silver. Bare metal only: remove every gemstone, no stone settings, no prongs, no empty bezels or holes. '
 +'One complete ring, clear round finger hole, three-quarter product view, clean continuous geometry, centered, isolated on a plain background. No text, hands, pedestal, box or other objects.';
// `motif`: the last reference image is a motif picture ("Hình trên nhẫn"), not a ring to copy.
function copyPrompt(changes,motif){
 const c=(changes||'').trim().replace(/[.\s]+$/,'');
 const which=motif?'the first reference image(s)':'the reference image(s)';
 const head=c?'Recreate the ring shown in '+which+', keeping '+COPY_KEEP+', with only this change: '+c.slice(0,250)+'. '
  :'Recreate exactly the ring shown in '+which+': '+COPY_KEEP+'. ';
 return head+(motif?'The last reference image shows only the motif to add to it, not a ring to copy. ':'')+COPY_TAIL;
}
export function buildPrompt(raw){
 if(raw?.copy)return copyPrompt(raw.copyChanges,raw.copyMotif);
 const b=cleanBrief(raw),style=find(STYLES,b.style)[2],pct=v=>Math.round(v/b.innerMm*100)+'%';
 const stones=hasStones(b)?'Stones: '+find(LAYOUTS,b.layout)[2].replace('{s}',b.cut+'-cut '+stoneOf(b.stone).prompt)+', about '+b.stoneMm+' mm each, in a neat prong setting. ':'Bare metal only: no gemstones, no stone settings. ';
 const tail='Metal: '+find(FINISHES,b.finish)[2]+' '+find(METALS,b.metal)[3]+'. '+stones
  +'Proportions: inner diameter '+b.innerMm+' mm, band width '+b.widthMm+' mm ('+pct(b.widthMm)+' of inner diameter), wall thickness '+b.thicknessMm+' mm ('+pct(b.thicknessMm)+'). '
  +'One complete ring, clear round finger hole, three-quarter product view, clean continuous geometry, centered, isolated. No text, hands, pedestal or other objects.';
 const head=style?style+'. ':'',room=800-tail.length-head.length-2,text=b.text.trim().slice(0,Math.max(0,room));
 return (head+(text?text.replace(/[.\s]+$/,'')+'. ':'')+tail).slice(0,800);
}
export function briefSummary(raw){
 if(!raw)return '';const b=cleanBrief(raw),s=hasStones(b)?find(LAYOUTS,b.layout)[1]+' '+stoneOf(b.stone).name+' '+b.stoneMm+' mm':'Không đá';
 return [find(STYLES,b.style)[1],find(METALS,b.metal)[1],s,'lòng '+b.innerMm+' · bản '+b.widthMm+' · dày '+b.thicknessMm+' mm'].join(' · ');
}
