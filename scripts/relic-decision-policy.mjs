import {cards} from '../src/core/data.js';
import {previewRelicVitals} from '../src/ui/relicRewardPreview.js';
export const RELIC_POLICY_VERSION = 'relic-cost-aware-1';

export function relicFeatures(cardIds, definitions) {
  const out={physical:0,damage:0,thunder:0,bleed:0,poison:0,burn:0,block:0,reflect:0,heal:0,siphon:0,cleanse:0,control:0,aoe:0};
  for(const id of cardIds){
    const card=definitions[id];if(!card)continue;const es=card.effects||[];
    const damaging=es.some(e=>['damage','execute'].includes(e.type));
    if(damaging)out.damage++;if(damaging&&card.style==='physical')out.physical++;
    if(es.some(e=>e.type==='thunderMark'||e.status==='thunderMark'))out.thunder++;
    for(const status of ['bleed','poison','burn'])if(es.some(e=>e.status===status))out[status]++;
    if(es.some(e=>['block','doubleBlock'].includes(e.type)))out.block++;
    if(es.some(e=>e.type==='shellReflect'))out.reflect++;
    if(es.some(e=>['heal','bleedSiphon'].includes(e.type)))out.heal++;
    if(es.some(e=>e.type==='bleedSiphon'))out.siphon++;
    if(es.some(e=>e.type==='cleanse'))out.cleanse++;
    if(es.some(e=>['stun','chaos','bind'].includes(e.status)))out.control++;
    if(es.some(e=>e.target==='allEnemies'))out.aoe++;
  }
  return out;
}

// No run outcome, desired win rate or batch counter enters this calculation.
export function scoreRelicOption(resources, offer, features, mode='costAware') {
  if(mode==='legacy')return 65;
  const after=previewRelicVitals(resources,offer);
  if(after.duplicate)return -1000;
  if(mode==='noSacrifice'&&offer.bloodSacrifice)return -1000;
  const c=key=>Math.min(6,features[key]||0),left=Math.max(0,(resources.trueMartial?25:18)-(resources.floor||1));
  const value={
    poJunLing:30+c('physical')*14,
    nineSkyTribulation:35+c('thunder')*16,
    asuraHeart:25+c('bleed')*6+c('siphon')*22,
    venomScripture:35+c('poison')*12,
    chaosTreasure:-80,
    turtleShell:65+c('reflect')*10+c('block')*3,
    bloodGourd:Math.min(65,25+left*1.5),
    thunderSeal:35+c('damage')*2,
    jadeRuyi:45,
    ghostLantern:30+c('aoe')*2,
    chaosFragment:60,
    bloodContract:Math.min(110,25+left*4),
    cursedMirror:45-(c('cleanse')?0:35),
    berserkBrand:20+c('physical')*15-(c('heal')?5:25),
    soulFurnace:75-(c('heal')?5:25),
    hollowBlessing:-1000,
    infernoLotus:c('burn')*12-(c('heal')?8:18),
    inverseScaleArmor:20+c('block')*8-(c('heal')?3:15),
    chaosBell:c('control')*7-25,
    bloodPrisonOath:10+c('bleed')*10-(c('siphon')?3:25),
    venomousCauldron:c('poison')*10-(c('cleanse')?5:45),
  }[offer.value]??0;
  let score=value-after.maxHpLoss*1.8-after.hpLoss*(resources.hp/resources.maxHp<.4?1.8:.75);
  if(after.maxHpLoss>0&&after.maxHp<60)score-=40;
  if(after.hp<Math.max(12,after.maxHp*.3)&&after.hpLoss>0)score-=40;
  return score;
}

export function scoreRelicReward(run,reward,profile='balanced',mode='costAware') {
  return scoreRelicOption(run,reward,relicFeatures((run.deck||[]).map(c=>c.cardId),cards),mode);
}
