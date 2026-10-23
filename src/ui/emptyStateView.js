// The caller supplies legality from core validateAction; this module does not
// decide turns, draw cards, change energy, or consume pending selections.
export function emptyHandCopy(run) {
  if(run.pendingChoice)return {title:'等待回收选择',text:'先从弃牌堆选择要取回的牌，或跳过本次回收。'};
  if(run.pendingPurge)return {title:'等待剔牌',text:'完成当前剔牌选择后，再继续行旅。'};
  return {
    title:'手牌已用尽',
    text:`${run.energy>0?`剩余 ${run.energy} 点能量，当前没有可打出的牌。`:'本回合已没有手牌。'}可查看牌堆，或结束回合。结束后结算敌方行动，再进入下一回合。`,
  };
}
export function createEmptyHand(run,actions) {
  const section=document.createElement('div');section.className='hand-empty';
  const copy=document.createElement('div');copy.className='hand-empty-copy';copy.setAttribute('role','status');
  const {title,text}=emptyHandCopy(run),h=document.createElement('h3'),p=document.createElement('p');h.textContent=title;p.textContent=text;
  copy.append(h,p);const controls=document.createElement('div');controls.className='hand-empty-actions';controls.append(...actions);
  section.append(copy,controls);return section;
}
