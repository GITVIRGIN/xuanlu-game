import {startCombat,effectiveMaxEnergy} from '../core/combat.js';
import {statusInfo} from '../core/data.js';

// Executes the real entry rules on a private copy. Only predictable player
// resources/statuses are returned; no enemy, shuffled card, RNG or route data.
export function previewCombatEntry(state,overrides={}){
 if(!state?.run||state.run.finished)return null;
 const draft=structuredClone(state),run=draft.run;
 for(const key of ['hp','maxHp'])if(overrides[key]!=null)run[key]=overrides[key];
 if(overrides.relic&&!run.relics.includes(overrides.relic))run.relics.push(overrides.relic);
 const before={hp:run.hp,maxHp:run.maxHp,statuses:structuredClone(run.statuses)};
 if(state.phase==='reward'&&run.currentNode?.type==='main')run.floor=Math.min(25,run.floor+1);
 draft.phase='route';run.combat=null;run.pendingChoice=null;
 run.currentNode={type:'main',title:'下一战入场预览',tier:Math.ceil(run.floor/(run.trueMartial?5:6)),rewardKind:'main'};
 startCombat(draft);
 const prior=new Map(before.statuses.map(s=>[s.id,s.stacks]));
 const next=new Map(run.statuses.map(s=>[s.id,s.stacks]));
 const statusChanges=[...new Set([...prior.keys(),...next.keys()])].map(id=>({id,label:statusInfo[id]?.label??id,before:prior.get(id)??0,after:next.get(id)??0})).filter(s=>s.before||s.after);
 return {beforeHp:before.hp,maxHp:run.maxHp,hp:run.hp,hpLoss:Math.max(0,before.hp-run.hp),fatal:draft.phase==='gameOver'||run.hp<=0,energy:run.energy,maxEnergy:effectiveMaxEnergy(run),block:run.combat?.block??0,statusChanges,entryLog:(run.combat?.log??[]).filter(t=>/^你 受到|^你 的|^魂炉|^业火莲/.test(t))};
}

export function createEntryPreviewPanel(preview,{title='下一战入场预览',compact=false}={}){
 if(!preview)return document.createDocumentFragment();
 const make=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text!=null)n.textContent=text;return n;};
 const panel=make('section',`entry-preview ${preview.fatal?'is-fatal':preview.hpLoss?'has-cost':''} ${compact?'is-compact':''}`);
 panel.dataset.entryHp=String(preview.hp);panel.dataset.entryHpLoss=String(preview.hpLoss);panel.dataset.entryFatal=String(preview.fatal);
 panel.setAttribute('aria-label',title);
 panel.append(make('strong','entry-preview-title',title),make('p','entry-preview-hp',`生命 ${preview.beforeHp}/${preview.maxHp} → ${preview.hp}/${preview.maxHp}${preview.hpLoss?`（入场损失 ${preview.hpLoss}）`:'（入场不扣血）'}`));
 if(preview.fatal)panel.append(make('p','entry-preview-danger','入场即死亡：当前生命无法承受自动结算，尚未获得行动机会。优先寻找能改善入场生命的机缘，或在可进入的商店疗伤。'));
 else if(!compact)panel.append(make('p','entry-preview-resources',`结算后：能量 ${preview.energy}/${preview.maxEnergy} · 格挡 ${preview.block}`));
 const statuses=make('div','entry-preview-statuses');
 for(const status of preview.statusChanges)statuses.append(make('span','entry-preview-status',`${status.label} ${status.before} → ${status.after}${status.before===status.after?' · 保留':''}`));
 if(preview.statusChanges.length)panel.append(statuses);else panel.append(make('small','','当前无持续状态。'));
 if(!compact&&preview.entryLog.length){const details=make('details','entry-preview-breakdown');details.append(make('summary','','查看入场结算明细'));for(const line of preview.entryLog)details.append(make('p','',line));panel.append(details);}
 panel.append(make('small','entry-preview-order','先结算流血 → 灼烧 → 毒瘴，再获得开场格挡。这里只计算入场自动效果，不包含敌人的行动。'));
 return panel;
}
