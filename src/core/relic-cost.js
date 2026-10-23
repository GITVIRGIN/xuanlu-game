import {usesC7Rhythm} from './difficulties.js';
// Shared acquisition preview. Old journals retain the historical stacked cost.
export function previewRelicVitals(resources,reward){
 const beforeHp=resources.hp,beforeMax=resources.maxHp;
 let hp=beforeHp,maxHp=beforeMax;
 const duplicate=(resources.relics||[]).includes(reward.value);
 if(!duplicate){
  if(reward.bloodSacrifice){
   if(usesC7Rhythm(resources))maxHp=Math.max(1,maxHp-Math.max(1,Math.ceil(maxHp*.2)));
   else maxHp=Math.max(1,maxHp-Math.max(1,Math.ceil(maxHp*.33)));
   hp=Math.min(hp,maxHp);
   if(!usesC7Rhythm(resources)&&hp>Math.floor(maxHp*.5))hp=Math.max(1,hp-Math.max(1,Math.floor(hp*.5)));
  }
  if(reward.value==='bloodContract'&&!(usesC7Rhythm(resources)&&reward.bloodSacrifice)){
   maxHp=Math.max(1,maxHp-Math.floor(maxHp*.2));hp=Math.min(hp,maxHp);
  }
 }
 return {hp,maxHp,hpLoss:beforeHp-hp,maxHpLoss:beforeMax-maxHp,duplicate};
}
