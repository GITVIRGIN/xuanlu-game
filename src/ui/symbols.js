// Purpose-specific UI symbols, drawn at icon scale. Text labels carry the meaning;
// these are never used as character art, large feedback, or scene decoration.
const paths = {
  attack: ['M5 19 17 7l2-4-4 2L3 17', 'm4 13 7 7M3 21l3-3'],
  block: ['M12 3 4 6v6c0 4 4 7 8 9 4-2 8-5 8-9V6Z','M12 7v10M8 12h8'],
  gold: ['M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z','M10 9h4v6h-4Z'],
  relic: ['M8 3h8M9 3v5l-5 5 8 8 8-8-5-5V3','m8 13 4 4 4-4-4-4Z'],
  scroll: ['M6 4h12v16H6Z','M4 4h4M16 4h4M4 20h4M16 20h4M9 8h6M9 12h6M9 16h4'],
  heart: ['M12 20S3 14 3 8a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6-9 12-9 12Z'],
  burn: ['M13 2c1 6-5 6-3 11 2-1 3-3 4-5 6 5 7 13-2 13C3 21 3 12 7 8c-1 5 1 5 2 5-1-6 4-7 4-11Z'],
  bleed: ['M12 2C10 6 5 11 5 15a7 7 0 0 0 14 0c0-4-5-9-7-13Z','M8 15c0 2 1 3 3 3'],
  poison: ['M9 3h6M10 3v5L5 17c-1 2 0 4 2 4h10c2 0 3-2 2-4l-5-9V3','M7 14h10M10 17l4 2M14 17l-4 2'],
  curse: ['M7 3h10v13l-5 5-5-5Z','m9 7 6 6m0-6-6 6M12 5v10'],
  spirit: ['M12 3c-3 4 4 4 0 8s3 4 0 7','M5 8c-3 4 3 5 0 9M19 8c-3 4 3 5 0 9M7 21h10'],
  thunder: ['m14 2-9 12h6l-1 8 9-12h-6Z'],
  stun: ['M4 13a8 8 0 0 0 16 0','M7 12h2m6 0h2M8 18h8','m12 2 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z'],
  battleIntent: ['m5 19 12-12 2-4-4 2L3 17','m5 13 6 6M14 17l5 4M17 14l4 5'],
  spikes: ['M3 19h18M5 19V7l5 8 2-12 3 12 5-8v12'],
  controlResist: ['M12 3 4 6v6c0 4 4 7 8 9 4-2 8-5 8-9V6Z','m8 12 3 3 5-6'],
  clearMind: ['M2 12c5-8 15-8 20 0-5 8-15 8-20 0Z','M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z','M12 2v3M12 19v3'],
  chaos: ['M4 6h3c5 0 5 12 10 12h3M4 18h3c5 0 5-12 10-12h3','m17 3 3 3-3 3m0 6 3 3-3 3'],
  bind: ['M9 5 5 9a4 4 0 0 0 6 6l2-2M15 19l4-4a4 4 0 0 0-6-6l-2 2','m8 16 8-8'],
  brittle: ['M11 3 4 6v6c0 4 4 7 8 9l-1-7 4-3-3-4 2-4 6 3v6c0 3-2 5-4 7'],
  stasis: ['M6 3h12M6 21h12M7 3v4l5 5-5 5v4M17 3v4l-5 5 5 5v4'],
  ward: ['M12 3 4 6v6c0 4 4 7 8 9 4-2 8-5 8-9V6Z','M8 11c3-3 5-3 8 0M8 15c3-3 5-3 8 0'],
  thunderFire: ['m14 2-8 10h6l-2 6 8-10h-6Z','M5 14c-4 5 0 8 4 7M19 13c4 5 1 8-3 8'],
  weak: ['M5 19 10 14l-1-3 4-1 4-7 2 4-7 7-2 1','m4 14 6 6M3 21l3-3'],
  vulnerable: ['M11 3 4 6v6c0 4 4 7 8 9M15 3l5 3v4M12 12h9m-4-4 4 4-4 4'],
  mindCollapse: ['M5 13V9a7 7 0 0 1 14 0v4l-4 2v6H9v-6Z','m12 3-2 6 4 3-3 6M8 10h1M16 10h1'],
  bleedSiphon: ['M9 3c-2 4-5 7-5 10a5 5 0 0 0 10 0c0-3-3-6-5-10Z','M15 7h5v11h-5m2-3-3 3 3 3'],
  shellReflect: ['M10 3 3 6v6c0 4 3 7 7 9V3','M13 8h3a5 5 0 0 1 0 10h-2m2-3-3 3 3 3'],
  dualFusion: ['M4 3v6l8 8 8-8V3M4 7h16M12 17v5'],
  tripleFusion: ['M3 3v6l9 8 9-8V3M12 3v19M3 7h18'],
};
const aliases = {blockShield:'block',thunderMark:'thunder',thunderTribulation:'thunderFire',nineSkyThunder:'thunder',thunderFireMark:'thunderFire',thunderFireResonance:'thunderFire',spikeBurst:'spikes',strength:'battleIntent',agility:'clearMind',draw:'scroll',discard:'scroll',gatherAsh:'scroll',trueMartial:'attack',thunderJie:'thunderFire'};
export function createSymbol(id, className='uiimg-icon') {
  const shape=paths[aliases[id]??id];
  if(!shape)return null;
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class',`${className} semantic-symbol`);
  svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');
  svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
  svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.dataset.symbol=id;
  for(const d of shape){const p=document.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p);}
  return svg;
}
