import {enemies,trueMartialEnemies} from '../src/core/data.js';
// Only announced intent text and the visible status icon are read. Public
// definitions disambiguate an action name; no enemy instance or RNG is used.
const names=new Map(Object.values({...enemies,...trueMartialEnemies}).flatMap(e=>e.intents??[]).filter(i=>i.type==='status').map(i=>[i.text.replace(/\s*\d+\s*$/,'').trim(),i.status]));
const statusIds=new Set(['poison','bleed','burn','curse']);
export function publicStatusIntent(enemy){
 if(['attack','block'].includes(enemy.intentType))return null;
 const match=String(enemy.intent??'').trim().match(/^(.*?)\s+(\d+)$/);if(!match)return null;
 const status=statusIds.has(enemy.intentType)?enemy.intentType:names.get(match[1]);
 return status?{status,stacks:Number(match[2])}:null;
}
export function publicEnemyCanAct(enemy,mature=true){
 const s=enemy.statusMap??{},blood=(s.bleed??0)+(s.bleed&&mature?3:0),burn=s.burn??0;
 const preActionDot=s.brittle>0?Math.ceil(blood*1.5)+Math.ceil(burn*1.5):blood+burn;
 return enemy.hp[0]>0&&preActionDot<enemy.hp[0]+enemy.block&&!s.stun&&!s.chaos&&!(s.bind&&enemy.intentType!=='block');
}
