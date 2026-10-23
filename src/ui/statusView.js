import {statusPresentation,combatStatusItems} from './statusPresentation.js';
function node(tag,className,text){const n=document.createElement(tag);n.className=className;if(text!==undefined)n.textContent=text;return n;}
export function createStatusOverview({statuses,ownerKey,ownerName,run,onOpen}){
 const active=combatStatusItems(statuses,run,ownerKey),section=node('section','combat-status-overview');
 section.dataset.statusesComplete='true';
 section.dataset.statusOwner=ownerKey;section.setAttribute('aria-label',`${ownerName}的持续状态`);
 const header=node('div','combat-status-heading');header.append(node('span','',active.length?`持续状态 · ${active.length}`:'无持续状态'));
 if(active.length)header.append(node('small','','点按查看作用'));section.append(header);
 if(!active.length){section.classList.add('is-empty');return section;}
 const mobileSummary=node('button','combat-status-mobile-summary');mobileSummary.type='button';
 mobileSummary.setAttribute('aria-haspopup','dialog');mobileSummary.dataset.statusOpener=`${ownerKey}:mobile-all`;
 const mobileLabels=[];
 for(const s of active){const p=statusPresentation(s,run,ownerKey==='player'?'player':'enemy'),label=`${p.label} · ${p.amount}`;mobileLabels.push(label);mobileSummary.append(node('strong','',label));}
 mobileSummary.append(node('small','','详情 ›'));mobileSummary.setAttribute('aria-label',`${ownerName}：${mobileLabels.join('，')}；查看全部状态详情`);
 mobileSummary.addEventListener('click',e=>{e.stopPropagation();onOpen(null,e.currentTarget);});section.append(mobileSummary);
 const grid=node('div','combat-status-list'),shown=active.slice(0,3);
 for(const s of shown){
  const p=statusPresentation(s,run,ownerKey==='player'?'player':'enemy'),chip=node('button','combat-status-button');chip.type='button';chip.dataset.status=s.id;
  chip.setAttribute('aria-label',`${ownerName}：${p.label} ${p.amount}，${p.summary}；查看详情`);chip.setAttribute('aria-haspopup','dialog');chip.dataset.statusOpener=`${ownerKey}:${s.id}`;
  chip.append(node('strong','',`${p.label} · ${p.amount}`),node('span','combat-status-effect',p.summary),node('small','combat-status-timing-hint',p.timing));
  chip.addEventListener('click',e=>{e.stopPropagation();onOpen(s.id,e.currentTarget);});grid.append(chip);
 }
 section.append(grid);
 if(active.length>shown.length){
  const compact=node('div','combat-status-compact-list');
  for(const s of active.slice(shown.length)){
   const p=statusPresentation(s,run,ownerKey==='player'?'player':'enemy'),chip=node('button','combat-status-button is-compact');chip.type='button';chip.dataset.status=s.id;chip.dataset.statusOpener=`${ownerKey}:${s.id}`;
   chip.setAttribute('aria-label',`${ownerName}：${p.label} ${p.amount}，${p.summary}；查看详情`);chip.setAttribute('aria-haspopup','dialog');chip.append(node('strong','',`${p.label} · ${p.amount}`));
   chip.addEventListener('click',e=>{e.stopPropagation();onOpen(s.id,e.currentTarget);});compact.append(chip);
  }
  section.append(compact);
  const more=node('button','combat-status-more',`查看全部 ${active.length} 项说明`);more.type='button';more.dataset.statusOpener=`${ownerKey}:all`;more.setAttribute('aria-haspopup','dialog');
  more.addEventListener('click',e=>{e.stopPropagation();onOpen(null,e.currentTarget);});section.append(more);
 }
 return section;
}
export function createStatusDialog({statuses,ownerKey,ownerName,run,selectedId,anchor,onClose}){
 const mobile=window.innerWidth<=700,layer=node('div',`combat-status-layer ${mobile?'is-mobile':'is-desktop'}`);layer.dataset.statusDialog='true';
 if(mobile){const bg=node('button','combat-status-backdrop');bg.type='button';bg.tabIndex=-1;bg.setAttribute('aria-label','关闭状态详情');bg.addEventListener('click',onClose);layer.append(bg);}
 const panel=node('aside','combat-status-dialog');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal',mobile?'true':'false');panel.setAttribute('aria-labelledby','combat-status-dialog-title');panel.tabIndex=-1;
 const head=node('div','combat-status-dialog-head'),title=node('h2','',`${ownerName} · 持续状态`);title.id='combat-status-dialog-title';
 const close=node('button','combat-status-close','关闭 ×');close.type='button';close.setAttribute('aria-label','关闭状态详情');close.addEventListener('click',onClose);head.append(title,close);panel.append(head);
 panel.append(node('p','combat-status-help','层数是强度或可消耗量；具体触发与消失时机如下。'));
 const list=node('div','combat-status-details'),active=combatStatusItems(statuses,run,ownerKey);
 if(!active.length)list.append(node('p','','无持续状态。格挡与行动意图单独显示。'));
 for(const s of active){
  const p=statusPresentation(s,run,ownerKey==='player'?'player':'enemy'),item=node('article',`combat-status-detail ${s.id===selectedId?'is-selected':''}`);item.dataset.status=s.id;
  item.append(node('h3','',`${p.label} · ${p.amount}`),node('p','combat-status-summary',p.summary),node('p','combat-status-timing',p.timing),node('p','',p.explanation));list.append(item);
 }
 panel.append(list);panel.addEventListener('click',e=>e.stopPropagation());layer.append(panel);
 if(!mobile){const width=Math.min(380,innerWidth-32),right=(anchor?.right??24)+12,maxHeight=Math.min(570,innerHeight-32);panel.style.left=`${Math.max(16,Math.min(right,innerWidth-width-16))}px`;panel.style.top=`${Math.max(16,Math.min(anchor?.top??80,innerHeight-maxHeight-16))}px`;panel.style.width=`${width}px`;}
 panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}if(mobile&&e.key==='Tab'){e.preventDefault();close.focus();}});
 requestAnimationFrame(()=>{if(panel.isConnected){panel.focus({preventScroll:true});const chosen=list.querySelector('.is-selected');if(chosen)list.scrollTop=chosen.offsetTop-list.offsetTop;}});
 return layer;
}

export function createFormationDialog({formation,onClose}){
 const mobile=window.innerWidth<=700,layer=node('div',`combat-status-layer formation-detail-layer ${mobile?'is-mobile':'is-desktop'}`);
 if(mobile){const bg=node('button','combat-status-backdrop');bg.type='button';bg.tabIndex=-1;bg.setAttribute('aria-label','关闭阵势详情');bg.addEventListener('click',onClose);layer.append(bg);}
 const panel=node('aside','combat-status-dialog formation-detail-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal',mobile?'true':'false');panel.setAttribute('aria-labelledby','formation-detail-title');panel.tabIndex=-1;
 const title=node('h2','',formation.name);title.id='formation-detail-title';
 const close=node('button','combat-status-close','关闭 ×');close.type='button';close.setAttribute('aria-label','关闭阵势详情');close.addEventListener('click',onClose);
 const head=node('div','combat-status-dialog-head');head.append(title,close);panel.append(head);
 const body=node('div','formation-detail-content');body.append(node('p','',formation.summary));
 const lines=[...(formation.detailLines||[]),formation.stageLabel?`阶段：${formation.stageLabel}`:'',formation.nextTrigger?`触发：${formation.nextTrigger}`:'',formation.tip?`建议：${formation.tip}`:''].filter(Boolean);
 const list=node('ul','');for(const line of lines)list.append(node('li','',line));body.append(list);panel.append(body);
 panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}if(mobile&&e.key==='Tab'){e.preventDefault();close.focus();}});
 if(!mobile){panel.style.width='min(420px,calc(100vw - 32px))';panel.style.right='16px';panel.style.top='100px';panel.style.maxHeight='calc(100dvh - 116px)';}
 layer.append(panel);requestAnimationFrame(()=>panel.isConnected&&panel.focus({preventScroll:true}));return layer;
}
