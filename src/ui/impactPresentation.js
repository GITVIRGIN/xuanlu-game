import { cards, statusInfo } from '../core/data.js';
import { cardDefinitionForRun } from '../core/card-definition.js';
import { assetUrl } from './assetPath.js';

export const IMPACT_ART = {
  physical: { url: '/assets/refactor-r14/painted-impact-atlas.png', cell: [0, 0] },
  fire: { url: '/assets/refactor-r14/painted-impact-atlas.png', cell: [1, 0] },
  blood: { url: '/assets/refactor-r14/painted-impact-atlas.png', cell: [0, 1] },
  arcane: { url: '/assets/refactor-r14/painted-impact-atlas.png', cell: [1, 1] },
  thunder: { url: '/assets/ui-r5/effects/effect_thunder_lightning_strike_r5_256.png' },
  poison: { url: '/assets/ui-r5/effects/effect_poison_toxic_cloud_r5_256.png' },
  block: { url: '/assets/ui-r5/effects/effect_block_guardian_shield_r5_256.png' },
};
export const NATURE_LABELS = {physical:'物理',fire:'火',blood:'血魔',arcane:'符术',thunder:'雷',poison:'毒',reflect:'反震'};
export const statusNature = id => ({burn:'fire',bleed:'blood',poison:'poison',thunderMark:'thunder',thunderFireMark:'thunder'})[id] ?? 'arcane';

// Only classifies the visual nature of an already-observed damage event.
// This is never used to decide whether a hit occurs or how much it deals.
export function directCardNature(cardId, run) {
  const card = cards[cardId];
  if (!card) return 'arcane';
  if (card.style === 'physical' || cardId === 'panguMark') return 'physical';
  if (card.style === 'bleed') return 'blood';
  if (card.style === 'poison') return 'poison';
  if (['shell','guard'].includes(card.style)) return 'reflect';
  if (['foxFire','fireRite','dragonRain'].includes(cardId)) return 'fire';
  const effects = cardDefinitionForRun(run, card).effects ?? [];
  if (card.style === 'spell' && effects.some(e=>e.type==='thunderMark'||e.status==='thunderMark')) return 'thunder';
  if (effects.some(e=>e.status==='burn')) return 'fire';
  return 'arcane';
}

export function presentImpact(event, run) {
  if (event.type === 'enemyStatusApplied') return {...event, outcome:'status',nature:statusNature(event.statusId),
    label:`${statusInfo[event.statusId]?.label ?? event.statusId} +${event.stacks}`,art:null};
  if (event.type === 'enemyGuardBreak') return {...event,outcome:'guard-break',nature:'arcane',label:`破防 ${event.amount}`,art:null};
  if (event.type !== 'enemyImpact') return null;
  const nature = event.damageKind === 'card' || event.damageKind === 'execute'
    ? directCardNature(event.sourceCardId, run) : event.damageKind;
  const outcome = event.hpLoss > 0 ? 'damage' : 'blocked';
  const reason = event.damageKind === 'execute' ? '斩杀' : event.mode === 'dot' ? '持续' : event.mode === 'trigger' ? '追加' : '';
  const elemental = [nature,...(event.components ?? [])].filter((v,i,a)=>a.indexOf(v)===i);
  const name = elemental.map(x=>NATURE_LABELS[x] ?? x).join('·');
  const label = outcome === 'blocked' ? `格挡吸收 ${event.absorbed}`
    : `${name}${reason} −${event.hpLoss}${event.absorbed?` · 挡 ${event.absorbed}`:''}${event.bypassBlock?' · 穿透':''}${event.killed?' · 击败':''}`;
  return {...event,nature,outcome,label,
    art:IMPACT_ART[outcome==='blocked'?'block':nature==='reflect'?'physical':nature] ?? IMPACT_ART.arcane,
    accent:outcome==='damage' && event.components?.length ? IMPACT_ART[event.components[0]]
      : outcome==='damage' && nature==='reflect' ? IMPACT_ART.block : null};
}

export function createImpactArt(art) {
  const frame=document.createElement('span');frame.className='impact-painting';
  const img=new Image();img.src=assetUrl(art.url);img.alt='';img.draggable=false;img.decoding='async';
  if(art.cell){img.style.width='200%';img.style.height='200%';img.style.left=`${-art.cell[0]*100}%`;img.style.top=`${-art.cell[1]*100}%`;}
  frame.append(img);img.onerror=()=>frame.remove();return frame;
}
