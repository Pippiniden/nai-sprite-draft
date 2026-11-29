import { saveProject } from './state.js';
import { esc, uid } from './util.js';

/* Split prompts. The base prompt and each character prompt can be divided into
   several parts (e.g. body / outfit / accessories) so an outfit can be swapped or
   switched off without retyping the rest.

   The joined string (`project.basePrompt`, `character.prompt`) stays authoritative:
   sending, tag suppression, backups and older builds only ever read that string.
   The parts live next to it (`basePromptParts`, `promptParts`) and are rebuilt from
   the string whenever the two disagree, e.g. after a restore from an old backup. */

export function joinParts(parts){
  const on=parts.filter(p=>p.on!==false);
  // A single part is passed through untouched so nothing changes for unsplit prompts.
  if(parts.length===1)return on.length?on[0].text:'';
  return on.map(p=>(p.text||'').trim()).filter(Boolean).join(', ');
}
/* Returns obj[partsKey], creating or repairing it so it matches obj[strKey]. */
export function ensureParts(obj,strKey,partsKey){
  const str=obj[strKey]||'';
  let parts=obj[partsKey];
  if(!Array.isArray(parts)||!parts.length||joinParts(parts)!==str){
    parts=[{id:uid(),label:'',text:str,on:true}];
    obj[partsKey]=parts;
  }
  for(const p of parts){if(!p.id)p.id=uid();if(typeof p.text!=='string')p.text=String(p.text||'');if(p.on===undefined)p.on=true;if(p.label===undefined)p.label='';}
  return parts;
}
export const copyParts=parts=>Array.isArray(parts)?parts.map(p=>({id:uid(),label:p.label||'',text:p.text||'',on:p.on!==false})):undefined;

/* Render the editor for one split prompt into `host`.
   get(): the object holding the prompt (re-read on every action, since the current
   character can change underneath us). */
export function renderSplitPrompt(host,{get,strKey,partsKey,placeholder,rows=4,onChange}){
  const obj=get();if(!obj){host.innerHTML='';return;}
  const parts=ensureParts(obj,strKey,partsKey);
  const multi=parts.length>1;
  const commit=()=>{obj[strKey]=joinParts(parts);saveProject();onChange?.();};
  const redraw=()=>renderSplitPrompt(host,{get,strKey,partsKey,placeholder,rows,onChange});
  host.classList.add('psplit');
  host.innerHTML=parts.map((p,i)=>`
    <div class="psplit-part${p.on===false?' off':''}" data-i="${i}">
      ${multi?`<div class="psplit-head">
        <input type="checkbox" class="ps-on" ${p.on!==false?'checked':''} title="オフにすると、この区分は送信されません">
        <input type="text" class="ps-label" value="${esc(p.label)}" placeholder="区分 ${i+1}（例: 服装A）">
        <button class="ps-up" title="上へ" ${i===0?'disabled':''}>↑</button>
        <button class="ps-down" title="下へ" ${i===parts.length-1?'disabled':''}>↓</button>
        <button class="ps-dup" title="この区分を複製">⧉</button>
        <button class="ps-del danger" title="この区分を削除">✕</button>
      </div>`:''}
      <textarea rows="${multi?Math.max(2,rows-2):rows}" placeholder="${esc(i===0?placeholder||'':'追加の区分（送信時は前の区分と「, 」でつながります）')}">${esc(p.text)}</textarea>
    </div>`).join('')+
    `<div class="psplit-foot"><button class="ps-add" title="プロンプトの区分を追加">＋ 区分を追加</button>${multi?`<span class="hint" style="margin:0">送信時はオンの区分を上から順に「, 」でつなぎます</span>`:''}</div>`;
  host.querySelectorAll('.psplit-part').forEach(el=>{
    const i=+el.dataset.i,p=parts[i];
    el.querySelector('textarea').addEventListener('input',e=>{p.text=e.target.value;commit();});
    if(!multi)return;
    el.querySelector('.ps-on').addEventListener('change',e=>{p.on=e.target.checked;el.classList.toggle('off',!p.on);commit();});
    el.querySelector('.ps-label').addEventListener('input',e=>{p.label=e.target.value;saveProject();});
    el.querySelector('.ps-up').onclick=()=>{[parts[i-1],parts[i]]=[parts[i],parts[i-1]];commit();redraw();};
    el.querySelector('.ps-down').onclick=()=>{[parts[i+1],parts[i]]=[parts[i],parts[i+1]];commit();redraw();};
    el.querySelector('.ps-dup').onclick=()=>{parts.splice(i+1,0,{id:uid(),label:p.label?p.label+' コピー':'',text:p.text,on:p.on});commit();redraw();};
    el.querySelector('.ps-del').onclick=()=>{
      if(p.text.trim()&&!confirm(`区分「${p.label||'区分 '+(i+1)}」を削除します。よろしいですか？`))return;
      parts.splice(i,1);if(parts.length===1)parts[0].on=true;commit();redraw();
    };
  });
  host.querySelector('.ps-add').onclick=()=>{
    parts.push({id:uid(),label:'',text:'',on:true});commit();redraw();
    [...host.querySelectorAll('.psplit-part textarea')].pop()?.focus();
  };
}
