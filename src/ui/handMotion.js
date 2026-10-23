export function nextHandOrder(previous,current,arrivals=[]){
 const live=new Set(current),old=new Set(previous),incoming=[...new Set(arrivals)].filter(id=>live.has(id));
 for(const id of current)if(!old.has(id)&&!incoming.includes(id))incoming.push(id);
 const first=new Set(incoming);
 return [...incoming,...previous.filter(id=>live.has(id)&&!first.has(id))];
}

// FLIP presentation, keyed by physical card UID. No effect/RNG/state writes.
export function createHandMotion(){
 let key=null,order=[],previous=new Map(),arrived=new Set(),oldHand=null;
 const running=new Set();
 const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function play(node,frames,options,onDone=()=>{}){
  if(typeof node.animate!=='function'){onDone();return;}
  const animation=node.animate(frames,options);running.add(animation);
  animation.finished.catch(()=>{}).finally(()=>{running.delete(animation);onDone();});
 }
 return {
  capture(hand){
   previous=new Map();oldHand=hand?.getBoundingClientRect();
   if(hand)for(const slot of hand.querySelectorAll('[data-card-uid]'))previous.set(slot.dataset.cardUid,{rect:slot.getBoundingClientRect(),slot});
   for(const animation of running)animation.cancel();running.clear();
  },
  reconcile(combatKey,cards,events=[],savedOrder=[]){
   const ids=cards.map(c=>c.uid);
   if(key!==combatKey){key=combatKey;order=savedOrder.filter(id=>ids.includes(id));previous.clear();}
   const arrivals=events.map(e=>e.cardUid),old=new Set(order);
   arrived=new Set([...arrivals,...ids.filter(id=>!old.has(id))]);
   order=nextHandOrder(order,ids,arrivals);
   const byId=new Map(cards.map(c=>[c.uid,c]));return order.map(id=>byId.get(id));
  },
  get hasArrivals(){return arrived.size>0;},
  finish(hand,rate=1){
   if(!hand){key=null;order=[];previous.clear();return;}
   hand.setAttribute('aria-busy','false');
   if(reduced()){arrived.clear();previous.clear();return;}
   const speed=rate===3?3:1,settle=()=>{if(!running.size)hand.setAttribute('aria-busy','false');};
   hand.setAttribute('aria-busy','true');
   let stagger=0;
   const viewport=hand.getBoundingClientRect();
   for(const slot of hand.querySelectorAll('[data-card-uid]')){
    const uid=slot.dataset.cardUid,rect=slot.getBoundingClientRect();
    if(rect.right<viewport.left||rect.left>viewport.right)continue;
    if(arrived.has(uid)){
     play(slot,[{opacity:0,translate:'-24px -12px',scale:.94},{opacity:1,translate:'0 0',scale:1}],{duration:260/speed,delay:Math.min(stagger++*35,140)/speed,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards'},settle);
    }else{
     const old=previous.get(uid)?.rect;if(!old)continue;
     const dx=old.left-rect.left,dy=old.top-rect.top;
     if(Math.abs(dx)>.5||Math.abs(dy)>.5)play(slot,[{translate:`${dx}px ${dy}px`},{translate:'0 0'}],{duration:230/speed,easing:'cubic-bezier(.2,.8,.2,1)'},settle);
    }
   }
   arrived.clear();previous.clear();settle();
  }
 };
}
