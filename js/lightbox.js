import { matchFilter } from './expressions.js';
import { adoptImage, deleteImage, holdImage, imgURL } from './images.js';
import { addI2iFromBlob, addRefFromBlob, editFromBlob } from './refs.js';
import { state } from './state.js';
import { askChoice, toast } from './ui.js';
import { $ } from './util.js';

/* ---- Lightbox ---- */
export const lb={list:[],idx:0,exprId:null};
export function lbBuildList(exprId){
  return state.images.filter(i=>i.exprId===exprId).filter(matchFilter)
    .sort((a,b)=>a.createdAt-b.createdAt).map(i=>i.id);
}
export function openLightbox(imageId){
  const rec=state.images.find(i=>i.id===imageId);if(!rec)return;
  lb.exprId=rec.exprId;
  lb.list=lbBuildList(rec.exprId);
  lb.idx=lb.list.indexOf(imageId);if(lb.idx<0)lb.idx=0;
  $('#lightbox').classList.add('show');renderLightbox();
}
/* ↑↓ mode: 'all' visits every expression that has images; 'unadopted' skips
   expressions where something is already adopted (held-only ones are visited);
   'undecided' skips expressions where something is adopted or held.
   Cycles all → unadopted → undecided. Remembered across visits. */
const EXPR_MODE_KEY='nai_lb_expr_mode';
const EXPR_MODES={
  all:{label:'↕ すべての表情',msg:'↑↓ ですべての表情を巡ります',none:'ほかに表示できる表情がありません',skip:()=>false},
  unadopted:{label:'↕ 採用なしのみ',msg:'↑↓ で採用のない表情（保留のみを含む）を巡ります',none:'採用のない表情はほかにありません',
    skip:id=>state.images.some(i=>i.exprId===id&&i.adopted)},
  undecided:{label:'↕ 未判定のみ',msg:'↑↓ で未判定の表情だけを巡ります',none:'未判定の表情はほかにありません',
    skip:id=>state.images.some(i=>i.exprId===id&&(i.adopted||i.held))},
};
const EXPR_ORDER=['all','unadopted','undecided'];
let exprMode=localStorage.getItem(EXPR_MODE_KEY);
if(!EXPR_MODES[exprMode])exprMode='all';
function renderExprMode(){
  const b=$('#lbExprMode');const on=exprMode!=='all';
  b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));
  b.innerHTML=EXPR_MODES[exprMode].label+' <kbd>U</kbd>';
}
function toggleExprMode(){
  exprMode=EXPR_ORDER[(EXPR_ORDER.indexOf(exprMode)+1)%EXPR_ORDER.length];
  localStorage.setItem(EXPR_MODE_KEY,exprMode);
  renderExprMode();
  showWrap(EXPR_MODES[exprMode].msg);
}
/* Jump to the previous / next expression that has images under the current filter. */
export function lbGoExpr(dir){
  const p=state.project;if(!p)return;
  const exprs=p.expressions;
  if(exprs.length<=1){showWrap('ほかに表情がありません');return;}
  const cur=exprs.findIndex(e=>e.id===lb.exprId);
  if(cur<0)return;
  const mode=EXPR_MODES[exprMode];const filtered=exprMode!=='all';
  // in a filtered mode, landing back on the current expression is not progress
  const maxStep=filtered?exprs.length-1:exprs.length;
  for(let step=1;step<=maxStep;step++){
    const i=(cur+dir*step+exprs.length*step)%exprs.length;
    const ex=exprs[i];
    if(mode.skip(ex.id))continue;                 // excluded by the current mode
    const list=lbBuildList(ex.id);
    if(!list.length)continue;                     // skip expressions with nothing to show
    const wrapped=dir>0?i<=cur:i>=cur;
    lb.exprId=ex.id;lb.list=list;lb.idx=0;
    renderLightbox();
    const pos=`${i+1}/${exprs.length}`;
    showWrap((wrapped?'↻ ':'')+`${ex.name}（${pos}・${list.length} 枚）`);
    return true;
  }
  showWrap(mode.none);
  return false;
}
export function renderLightbox(){
  const id=lb.list[lb.idx];const rec=state.images.find(i=>i.id===id);
  if(!rec){closeLightbox();return;}
  const ex=state.project.expressions.find(e=>e.id===rec.exprId);
  const exIdx=state.project.expressions.findIndex(e=>e.id===rec.exprId);
  const exTotal=state.project.expressions.length;
  $('#lbImg').src=imgURL(rec);
  const frame=$('#lbFrame');
  frame.classList.toggle('adopted',!!rec.adopted);
  frame.classList.toggle('held',!!rec.held&&!rec.adopted);
  $('#lbState').textContent=rec.adopted?'★ 採用':(rec.held?'◆ 保留':'');
  let status='';if(rec.adopted)status=' ★採用';else if(rec.held)status=' ◆保留';
  const exLabel=exIdx>=0?`${ex.name}（表情 ${exIdx+1}/${exTotal}）`:(ex?ex.name:'?');
  const vtxt=rec.variantLabel?`　[${rec.variantLabel}]`:'';
  $('#lbMeta').textContent=`${exLabel}　画像 ${lb.idx+1}/${lb.list.length}　${rec.width}×${rec.height}${vtxt}${status}`;
  $('#lbAdopt').innerHTML=(rec.adopted?'★ 採用を取り消す':'★ 採用')+' <kbd>A</kbd>';
  $('#lbAdopt').classList.toggle('primary',!rec.adopted);
  $('#lbHold').innerHTML=(rec.held?'◆ 保留を解除':'◆ 保留')+' <kbd>S</kbd>';
}
export function closeLightbox(){
  const box=$('#lightbox');if(!box.classList.contains('show'))return;
  box.classList.remove('show');
  // ↑↓ may have carried the user across expressions; land the page on the one they
  // ended on, at the image they were looking at, instead of where they started.
  const card=document.querySelector(`.expr[data-id="${lb.exprId}"]`);if(!card)return;
  const thumb=card.querySelector(`.thumb[data-iid="${lb.list[lb.idx]}"]`);
  (thumb||card).scrollIntoView({block:'nearest'});
  card.classList.remove('flash');void card.offsetWidth;card.classList.add('flash');
}
$('#lbClose').onclick=closeLightbox;
export function showWrap(msg){
  const el=$('#lbWrap'),stage=document.querySelector('#lightbox .stage');
  el.textContent=msg;
  el.classList.remove('show');stage.classList.remove('wrapped');
  void el.offsetWidth; // restart the animation
  el.classList.add('show');stage.classList.add('wrapped');
  clearTimeout(showWrap._t);
  showWrap._t=setTimeout(()=>{el.classList.remove('show');stage.classList.remove('wrapped');},760);
}
export function lbGo(dir){
  if(lb.list.length<=1){
    if(lb.list.length===1)showWrap('この表情の候補は 1 枚だけです');
    return;
  }
  const next=(lb.idx+dir+lb.list.length)%lb.list.length;
  if(dir>0&&next===0)showWrap('↻ 最初の画像に戻りました');
  else if(dir<0&&next===lb.list.length-1)showWrap('↻ 最後の画像に移動しました');
  lb.idx=next;renderLightbox();
}
$('#lbPrev').onclick=()=>lbGo(-1);
$('#lbNext').onclick=()=>lbGo(1);
$('#lbExprPrev').onclick=()=>lbGoExpr(-1);
$('#lbExprNext').onclick=()=>lbGoExpr(1);
$('#lbExprMode').onclick=toggleExprMode;
renderExprMode();
$('#lbAdopt').onclick=async()=>{const r=await adoptImage(lb.list[lb.idx]);renderLightbox();if(r==='cleared')toast('採用を取り消しました');};
$('#lbHold').onclick=async()=>{await holdImage(lb.list[lb.idx]);renderLightbox();};
$('#lbSeedCopy').onclick=()=>{const rec=state.images.find(i=>i.id===lb.list[lb.idx]);if(rec){navigator.clipboard?.writeText(String(rec.seed));toast('シード値をコピーしました: '+rec.seed,'ok');}};
$('#lbUseRef').onclick=()=>{const rec=state.images.find(i=>i.id===lb.list[lb.idx]);if(rec)addRefFromBlob(rec.blob,'precise');};
$('#lbUseI2i').onclick=()=>{const rec=state.images.find(i=>i.id===lb.list[lb.idx]);if(rec)addI2iFromBlob(rec.blob,false,rec.exprId);};
$('#lbInpaint').onclick=()=>{const rec=state.images.find(i=>i.id===lb.list[lb.idx]);if(rec)editFromBlob(rec.blob,'paint',rec.exprId);};
$('#lbDelete').onclick=async()=>{
  const id=lb.list[lb.idx];
  const rec=state.images.find(i=>i.id===id);if(!rec)return;
  // Deletion is permanent, so ask first. Focus lands on 削除, so D → Enter stays quick.
  const mark=rec.adopted?'（採用済みの画像です）':rec.held?'（保留中の画像です）':'';
  const ok=await askChoice('画像を削除',`<p>この画像を削除します${mark}。削除した画像は元に戻せません。</p>`,[
    {value:null,label:'キャンセル'},
    {value:'del',label:'削除',cls:'danger'}
  ]);
  if(ok!=='del'||lb.list[lb.idx]!==id)return;
  await deleteImage(id);lb.list.splice(lb.idx,1);
  if(!lb.list.length){
    // this expression is now empty — carry on with the next one if there is one
    const others=state.project.expressions.some(e=>e.id!==lb.exprId&&lbBuildList(e.id).length);
    if(!(others&&lbGoExpr(1)))closeLightbox();
    return;
  }
  lb.idx=Math.min(lb.idx,lb.list.length-1);renderLightbox();
};
document.addEventListener('keydown',e=>{
  if(!$('#lightbox').classList.contains('show'))return;
  // a dialog on top (e.g. the delete confirmation) owns the keyboard
  if(document.querySelector('.modal-backdrop.show'))return;
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const k=e.key.toLowerCase();
  const hit=k=>{e.preventDefault();};
  switch(k){
    case 'escape': closeLightbox(); break;
    case 'arrowleft': hit(); $('#lbPrev').click(); break;
    case 'arrowright': hit(); $('#lbNext').click(); break;
    case 'arrowup': case 'q': hit(); lbGoExpr(-1); break;   // 前の表情へ
    case 'arrowdown': case 'e': hit(); lbGoExpr(1); break;  // 次の表情へ
    case 'a': case 'enter': case ' ':
      hit(); $('#lbAdopt').click(); break;          // 採用
    case 's': case 'h':
      hit(); $('#lbHold').click(); break;           // 保留
    case 'd': case 'delete':                          // Backspace is too easy to hit by mistake
      hit(); $('#lbDelete').click(); break;         // 削除
    case 'c':
      hit(); $('#lbSeedCopy').click(); break;       // シードをコピー
    case 'u':
      hit(); toggleExprMode(); break;               // ↑↓ の移動モード切り替え
  }
});
$('#lightbox').addEventListener('click',e=>{if(e.target.id==='lightbox'||e.target.classList.contains('stage'))closeLightbox();});
