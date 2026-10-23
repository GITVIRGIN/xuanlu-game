import {usesC8P1Rules} from './difficulties.js';
// Animation events never consume RNG. C8P1 also persists display order so a
// reload does not move the newest cards from the front back to the old order.
const traces=new WeakMap();
export function beginHandTrace(state){traces.set(state,[]);}
export function recordHandArrival(state,cardUid){traces.get(state)?.push({type:'handCardAdded',cardUid});}
export function finishHandTrace(state,commit=true){const result=traces.get(state)||[];traces.delete(state);return commit?result:[];}
export function settleHandDisplayOrder(previous,next,events){
 const r=next.run,c=r?.combat;if(!usesC8P1Rules(r)||!c)return;
 const ids=c.hand.map(x=>x.uid),live=new Set(ids),old=previous.run?.combat?.flags.handDisplayOrder??previous.run?.combat?.hand.map(x=>x.uid)??[];
 const arrivals=[...new Set(events.map(x=>x.cardUid))].filter(id=>live.has(id)),seen=new Set(arrivals);
 for(const id of ids)if(!old.includes(id)&&!seen.has(id)){arrivals.push(id);seen.add(id);}
 c.flags.handDisplayOrder=[...arrivals,...old.filter(id=>live.has(id)&&!seen.has(id))];
}
