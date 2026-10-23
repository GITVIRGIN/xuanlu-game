import { cards } from '../core/data.js';
import { presentImpact, createImpactArt, IMPACT_ART, NATURE_LABELS } from './impactPresentation.js';
import { assetUrl } from './assetPath.js';

// Presentation has its own lifetime. Re-rendering or selecting a target never
// replays an old impact; no timer writes to the game store or save.
export function createImpactFeedback({onSettled=()=>{}}={}) {
  const root=document.createElement('div');root.className='impact-feedback-root';root.setAttribute('aria-hidden','true');
  document.body.append(root);
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  let artReady=false;
  Promise.all([...new Set(Object.values(IMPACT_ART).map(a=>a.url))].map(url=>{const img=new Image();img.src=assetUrl(url);return img.decode().catch(()=>{});})).then(()=>{artReady=true;});
  let jobs=[],raf=0,serial=0,scene=null,terminal=false,playbackRate=1;
  const history=[];
  const log=(type,job)=>{history.push({type,id:job.id,targetUid:job.event.targetUid,nature:job.event.nature,outcome:job.event.outcome,at:performance.now()});if(history.length>1000)history.shift();};
  const enemyFor=uid=>[...document.querySelectorAll('.enemy[data-enemy-uid]')].find(e=>e.dataset.enemyUid===uid);
  const key=state=>state.run?.combat?.enemies.map(e=>e.uid).join('|') ?? null;
  function clear(reason='interrupted') {
    cancelAnimationFrame(raf);raf=0;
    for(const job of jobs){job.node?.remove();job.portraitAnimation?.cancel();log(reason,job);}jobs=[];root.replaceChildren();
    const wasTerminal=terminal;terminal=false;
    if(wasTerminal)onSettled();
  }
  function anchor(job,enemy) {
    const portrait=enemy.querySelector('.r5-enemy-battle') ?? enemy;
    const box=portrait.getBoundingClientRect(),card=enemy.getBoundingClientRect();
    const w=Math.min(190,card.width-8),x=Math.max(w/2+4,Math.min(innerWidth-w/2-4,box.left+box.width/2));
    job.node.style.left=`${x}px`;job.node.style.top=`${box.top+box.height*.5}px`;job.node.style.width=`${w}px`;
  }
  function start(job,enemy) {
    // New notices take the same compact slot; old captions never overprint it.
    for(const previous of jobs)if(previous!==job&&previous.event.targetUid===job.event.targetUid&&previous.node)previous.node.querySelector('.impact-caption').hidden=true;
    const e=job.event,n=document.createElement('div');n.className=`impact-event impact-${e.outcome} nature-${e.nature}`;
    Object.assign(n.dataset,{impactId:String(job.id),targetUid:e.targetUid,nature:e.nature,outcome:e.outcome,mode:e.mode??'status',hpLoss:String(e.hpLoss??0),absorbed:String(e.absorbed??0),sourceCardId:e.sourceCardId??'',reduced:String(job.reduced)});
    if(e.art&&!job.reduced){const art=createImpactArt(e.art);n.append(art);
      const motions={physical:['translate(-16px,12px) rotate(-12deg) scale(.65)','translate(0,0) rotate(0deg) scale(1)','translate(12px,-10px) rotate(8deg) scale(1.1)'],
        fire:['translateY(18px) scale(.55)','translateY(0) scale(1)','translateY(-20px) scale(1.2)'],
        thunder:['scale(.6,1.45)','scale(1,1)','scale(1.08,.95)'],blood:['rotate(-24deg) scale(.6)','rotate(0deg) scale(1)','rotate(24deg) scale(1.12)'],
        poison:['translate(-8px,9px) scale(.65)','translate(0,0) scale(.96)','translate(10px,-14px) scale(1.22)']};
      const m=motions[e.nature]??['scale(.65)','scale(1)','scale(1.12)'];
      art.animate([{opacity:0,transform:m[0]},{opacity:.96,transform:m[1],offset:.22},{opacity:0,transform:m[2]}],{duration:480/playbackRate,easing:'ease-out',fill:'both'});
      if(e.accent){const accent=createImpactArt(e.accent);accent.classList.add('impact-accent');n.append(accent);accent.animate([{opacity:0,transform:'scale(.4)'},{opacity:.65,transform:'scale(.7)',offset:.3},{opacity:0,transform:'scale(1)'}],{duration:450/playbackRate,fill:'both'});}
    }
    const caption=document.createElement('span');caption.className='impact-caption';caption.textContent=e.label;
    const source=document.createElement('small');source.textContent=e.mode==='dot'?'持续结算':cards[e.sourceCardId]?.name??(e.reason==='chaosAttack'?'离间内斗':'结算反馈');caption.append(source);n.append(caption);
    job.node=n;root.append(n);anchor(job,enemy);log('start',job);
    if(!job.reduced)caption.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)',offset:.15},{opacity:1,offset:.7},{opacity:0,transform:'translateY(-16px)'}],{duration:job.duration,fill:'both'});
    if(!job.reduced&&e.outcome==='damage'&&e.mode!=='dot')job.portraitAnimation=enemy.querySelector('.r5-enemy-battle')?.animate([{translate:'0 0'},{translate:'-3px 0',offset:.3},{translate:'2px 0',offset:.6},{translate:'0 0'}],{duration:180/playbackRate});
  }
  function tick(now) {
    raf=0;
    for(const job of jobs){
      if(now<job.at)continue;
      const enemy=enemyFor(job.event.targetUid);
      if(!enemy){job.done=true;job.node?.remove();log('target-removed',job);continue;}
      if(!job.node)start(job,enemy);
      anchor(job,enemy);
      if(now>=job.at+job.duration){job.node.remove();job.done=true;log('end',job);}
    }
    jobs=jobs.filter(j=>!j.done);
    if(jobs.length)raf=requestAnimationFrame(tick);
    else if(terminal){terminal=false;onSettled();}
  }
  function play(events,state,{holdResult=false}={}) {
    const now=performance.now();terminal=holdResult;
    // Coalesce status observations from the same command and target into one
    // non-impact notice. Damage events retain their individual order.
    const list=events.map(e=>presentImpact(e,state.run)).filter(Boolean),statusGroups=new Map(),ordered=[];
    for(const e of list){if(e.outcome==='status'){const old=statusGroups.get(e.targetUid);if(old){old.label+=` · ${e.label}`;continue;}statusGroups.set(e.targetUid,e);}ordered.push(e);}
    for(const event of ordered){
      const targetJobs=jobs.filter(j=>j.event.targetUid===event.targetUid),last=targetJobs.at(-1);
      // A very fast combo cannot build an unbounded animation backlog. Keep
      // seven individual beats, then summarize the remaining real outcomes.
      if(targetJobs.length>=8&&last&&!last.node){
        const old=last.event,count=(old.count??1)+1,hpLoss=(old.hpLoss??0)+(event.hpLoss??0),absorbed=(old.absorbed??0)+(event.absorbed??0);
        const natures=[...new Set([...(old.natures??[old.nature]),event.nature])];
        last.event={...old,outcome:'sequence',count,hpLoss,absorbed,natures,art:null,accent:null,sourceCardId:null,
          label:`${natures.map(n=>NATURE_LABELS[n]??n).join('·')} 连续结算 ${count} 次${hpLoss?` · −${hpLoss}`:''}${absorbed?` · 挡 ${absorbed}`:''}`};
        log('coalesced',last);continue;
      }
      const at=Math.max(now,last?last.at+260/playbackRate:now);
      const job={event,id:++serial,at,duration:(media.matches?500:620)/playbackRate,reduced:media.matches,node:null};jobs.push(job);log('queued',job);
    }
    if(jobs.length&&!raf)raf=requestAnimationFrame(tick);
    else if(terminal){terminal=false;onSettled();}
  }
  function reconcile(state) {const current=key(state);if(current!==scene){clear('scene-changed');scene=current;}}
  media.addEventListener('change',()=>clear('motion-preference-changed'));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear('page-hidden');});
  window.addEventListener('pagehide',()=>clear('page-hidden'));
  function setPlaybackRate(rate){if(![1,3].includes(rate))throw new Error('Unsupported animation rate');clear('animation-speed-changed');playbackRate=rate;}
  return {play,clear,reconcile,setPlaybackRate,get pending(){return jobs.length;},snapshot:()=>({pending:jobs.length,active:root.childElementCount,artReady,reduced:media.matches,playbackRate,history:history.map(e=>({...e}))})};
}
