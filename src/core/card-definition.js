import {usesC9P8Rules,usesC9P9Rules,usesC9P10Rules} from './difficulties.js';
import { usesC9P3Rules, usesC9P1Rules, usesC8P11Rules, usesC8P9Rules, usesC8P8Rules, usesC8P7Rules, usesC8P6Rules, usesC8P5Rules, usesC8P1Rules, usesC8P2Rules, usesC8P3Rules, usesC7Rhythm, isRebalancedRules, tuningForRun, usesC8Rules } from './difficulties.js';
import {C8P3_ASURA_SIPHON_CONSUMPTION,directThunderMasteryCapForRun,tribulationThresholdForRun} from './rules.js';
// Shared by effect execution, card text and automated decision support.
// Printed mode cost stays separate from effectiveCardCost's mastery discounts.
export function cardDefinitionForRun(run, definition) {
  let resolved=resolvedCardDefinitionForRun(run,definition);
  if(usesC8P11Rules(run)&&run.trueMartial&&definition?.id==='warGodStrike')resolved={...resolved,energyDiscountPerTurn:1,text:'造成20点伤害。轻耗：每回合首张战神一击少消耗1点能量，同回合其余战神一击消耗2点能量。真武专属。'};
  if(usesC8P5Rules(run)&&run.trueMartial&&resolved?.effects?.some(e=>e.type==='poisonBurst'&&!(e.consumeRatio>0)))resolved={...resolved,text:resolved.text+' 每次毒爆结算后消耗目标一半毒瘴（向上取整，凝滞不免耗）。',effects:resolved.effects.map(e=>e.type==='poisonBurst'&&!(e.consumeRatio>0)?{...e,consumeRatio:.5}:e)};
  if(usesC8P5Rules(run)&&['regular','hard'].includes(run.difficulty)&&definition?.id==='softBoneSmoke')resolved={...resolved,text:'若敌阵已有毒瘴，先获得 9 点格挡；再对所有敌人施加 7 层毒瘴。',effects:[{type:'block',target:'self',value:9,requiresPoisonedEnemy:true},{type:'status',target:'allEnemies',status:'poison',stacks:7}]};
  if(usesC8P7Rules(run)&&['regular','hard'].includes(run.difficulty)&&definition?.id==='softBoneSmoke')resolved={...resolved,text:'若敌阵已有毒瘴，先消耗每名中毒敌人25%毒瘴（向上取整，凝滞不免耗），获得 9 点格挡；再对所有敌人施加 7 层毒瘴。',effects:[{type:'block',target:'self',value:9,requiresPoisonedEnemy:true,poisonGuardConsumeRatio:.25},{type:'status',target:'allEnemies',status:'poison',stacks:7}]};
  if(usesC8P9Rules(run)&&run.trueMartial&&definition?.id==='venomFang')resolved={...resolved,text:'先消耗目标6层毒瘴，获得5点格挡；不足6层时不换盾。再施加6层毒瘴。凝滞不免耗。真武专属。',effects:[{type:'block',target:'self',value:5,poisonGuard:{source:'target',amount:6}},{type:'status',target:'enemy',status:'poison',stacks:6}]};
  if(usesC9P1Rules(run)&&definition?.id==='venomFang')resolved={...resolved,text:'目标有至少6层毒瘴时：消耗6层毒瘴，获得9点格挡，不再补毒。否则：只施加6层毒瘴，不获得格挡。两种效果择一，凝滞不免耗。真武专属。',effects:[{type:'block',target:'self',value:9,poisonGuard:{source:'target',amount:6},fallbackPoison:6}]};
  if(usesC8P9Rules(run)&&['regular','hard'].includes(run.difficulty)&&definition?.id==='softBoneSmoke')resolved={...resolved,text:'先从毒瘴最多的一名敌人消耗25%毒瘴（向上取整，凝滞不免耗），获得9点格挡；敌阵无毒时不换盾。再对所有敌人施加7层毒瘴。',effects:[{type:'block',target:'self',value:9,poisonGuard:{source:'strongest',ratio:.25}},{type:'status',target:'allEnemies',status:'poison',stacks:7}]};
  if(usesC8P5Rules(run)&&['regular','hard'].includes(run.difficulty)&&resolved?.effects?.some(e=>e.type==='bleedSiphon'))resolved={...resolved,text:resolved.text.replace(/目标原有[^。]+(?:正收益|正收益)。/g,'')+' 汲血后消耗供血敌人25%流血（向上取整；凝滞不免耗，满血仍消耗）。',effects:resolved.effects.map(e=>e.type==='bleedSiphon'?{...e,siphonConsumeRatio:0.25}:e)};
  if(usesC9P3Rules(run)&&definition?.id==='boneDust')resolved={...resolved,text:'对所有敌人施加8层毒瘴。毒瘴会削弱敌人攻击。真武专属。',effects:[{type:'status',target:'allEnemies',status:'poison',stacks:8}]};
  if(usesC9P3Rules(run)&&['bloodOath','asuraBlood'].includes(definition?.id)){
    const wide=definition.id==='asuraBlood';
    resolved={...resolved,text:wide?'失去8点生命。先从敌方已有流血汲血，每2层回复1生命；再对所有敌人施加16层流血，造成14点群体伤害。首次铺血不提供汲血。':'失去3点生命。先从目标已有流血汲血，每2层回复1生命；再施加7层流血，造成9点伤害。首次铺血不提供汲血。',effects:[resolved.effects[0],resolved.effects[2],resolved.effects[1],resolved.effects[3]]};
  }
  const wideControl=e=>e.type==='status'&&e.target==='allEnemies'&&['bind','chaos','stun'].includes(e.status);
  if(usesC9P3Rules(run)&&resolved?.effects?.some(wideControl))resolved={...resolved,text:resolved.text+' 群体控制层数不受箓印加成；其他效果照常加成。',effects:resolved.effects.map(e=>wideControl(e)?{...e,mythStatusBonusCap:0}:e)};
  const mark=e=>e.type==='thunderMark'||e.type==='status'&&e.status==='thunderMark',cap=directThunderMasteryCapForRun(run);
  if(Number.isFinite(cap)&&resolved?.effects?.some(mark))resolved={...resolved,text:resolved.text+' 箓印对直接施加的雷痕最多额外加1层。',effects:resolved.effects.map(e=>mark(e)?{...e,mythStatusBonusCap:cap}:e)};
  if(usesC8P6Rules(run)&&run.trueMartial&&resolved?.effects?.some(e=>e.type==='bleedSiphon'))return {...resolved,text:resolved.text+' 汲血后消耗每名供血敌人一半流血（向上取整，凝滞不免耗，满血仍消耗）；'+(usesC8P8Rules(run)?'修罗心只将流血换取的基础回复翻倍，箓印等固定回复只加一次；成本只支付一次。':'修罗心仍使回复翻倍，但不再额外消耗。'),effects:resolved.effects.map(e=>e.type==='bleedSiphon'?{...e,siphonConsumeRatio:.5,asuraConsumeRatio:0}:e)};
  if(usesC8P3Rules(run)&&run.trueMartial&&resolved?.effects?.some(e=>e.type==='bleedSiphon'))return {...resolved,text:resolved.text+' 拥有修罗心时，双倍汲血后消耗每名供血敌人一半的流血（向上取整，凝滞不免耗，满血仍消耗）。',effects:resolved.effects.map(e=>e.type==='bleedSiphon'?{...e,asuraConsumeRatio:C8P3_ASURA_SIPHON_CONSUMPTION}:e)};
  if(usesC9P10Rules(run)&&resolved?.fusionStyles?.includes('shell')){
    let effects=resolved.effects.map(e=>({...e})),text=resolved.text;
    if(resolved.id==='xuanArmorGodBreak'){
      effects=effects.filter(e=>e.type!=='gainEnergy');
      text=text.replace('，获得 1 点能量','')+' 本牌消耗2点能量，不返还能量。';
    }
    if(effects.some(e=>e.type==='status'&&['stun','bind','chaos'].includes(e.status))){
      let controlWritten=false;
      effects=effects.flatMap(e=>{
        if(e.type!=='status'||!['stun','bind','chaos'].includes(e.status))return [e];
        if(controlWritten)return [];
        controlWritten=true;return [{...e,status:'bind',stacks:1,mythStatusBonusCap:0}];
      });
      text=text.replace(/眩晕 1 层和禁锢 2 层/g,'禁锢 1 层').replace(/2 层禁锢/g,'1 层禁锢');
      text+=' 护甲融合控制仅施加1层禁锢，不受箓印额外加层。';
    }
    if(effects.some(e=>e.type==='shellReflect')){
      effects=effects.map(e=>e.type==='shellReflect'?{...e,consumeRatio:e.ratio,spendBlockForDamage:true}:e);
      text=text.replace(/对所有敌人反震，造成当前格挡 (\d+)% 的伤害/g,'对所有敌人反震：消耗当前格挡的 $1%（向上取整），以实际消耗量造成基础伤害').replace(/反震后消耗当前格挡的 20%（向上取整），多目标只消耗一次。/g,'');
      text+=' 全体目标只付一次格挡；箓印不再额外直接加反震伤害，玄龟甲与脆化仍生效。';
    }
    resolved={...resolved,effects,text};
  }
  if(usesC9P9Rules(run)&&resolved?.style==='physical')resolved={...resolved,text:resolved.text.replace(/战意存在时，物理牌伤害 \+战意；每打出一张物理伤害牌后战意 \+7。/g,'')+' 首次物理伤害释放全部当前战意，每名敌人仅首段追加这份伤害；后续牌须重新蓄势。重斩先支付12层横扫，再释放余量；伤害后的牌面蓄势留给下一张牌。'};
  else if(usesC9P8Rules(run)&&resolved?.style==='physical')resolved={...resolved,text:resolved.text.replace(/战意存在时，物理牌伤害 \+战意；每打出一张物理伤害牌后战意 \+7。/g,'')+' 战意仅由牌面蓄势增加；每张物理伤害牌对每名敌人仅首段获得战意加成。'};
  return resolved;
}
function resolvedCardDefinitionForRun(run, definition) {
  if (!definition) return null;
  const modeDefinition = !run?.trueMartial || !definition.trueMartial ? definition : {
    ...definition,
    text: definition.trueMartial.text || definition.text,
    cost: definition.trueMartial.cost ?? definition.cost,
    effects: definition.trueMartial.effects || definition.effects,
  };
  if(usesC8P7Rules(run)&&run.trueMartial&&definition.id==='attractThunder')return {...modeDefinition,text:'施加 2 层雷痕。真武：零费起势，不生成灵气。',effects:[{type:'thunderMark',target:'enemy',stacks:2}]};
  if(usesC8P7Rules(run)&&run.trueMartial&&definition.id==='thunderCharm')return {...modeDefinition,text:'造成 8 点伤害，施加 3 层雷痕，获得 1 点灵气。真武：直伤与增伤兼备。',effects:[{type:'damage',target:'enemy',value:8},{type:'thunderMark',target:'enemy',stacks:3},{type:'status',target:'self',status:'spirit',stacks:1}]};
  if(usesC8P7Rules(run)&&run.trueMartial&&definition.id==='thunderCall')return {...modeDefinition,text:'造成 5 点伤害，施加 4 层雷痕。真武专属。',effects:[{type:'damage',target:'enemy',value:5},{type:'thunderMark',target:'enemy',value:4}]};
  if(usesC8P7Rules(run)&&['regular','hard'].includes(run.difficulty)&&definition.id==='bindingRope')return {...modeDefinition,text:'造成 4 点伤害；目标正处于破控恢复或脆化时，额外造成 8 点伤害（同次不叠加）。然后施加 2 层禁锢；破控恢复期间仍免疫禁锢。',effects:[{type:'damage',target:'enemy',value:4,brittleBonus:8,breakRecoveryBonus:8,controlBonusLabel:'控势缚妖'},{type:'status',target:'enemy',status:'bind',stacks:2}]};
  if(usesC8P8Rules(run)&&['regular','hard'].includes(run.difficulty)&&definition.id==='bloodOath')return {...modeDefinition,text:'失去 3 点生命。先从目标已有的流血汲血，每 2 层回复 1 点生命；然后施加 7 层流血，再造成 9 点伤害。首次铺血不提供汲血。',effects:[modeDefinition.effects[0],modeDefinition.effects[2],modeDefinition.effects[1],modeDefinition.effects[3]]};
  if(usesC8P8Rules(run)&&definition.id==='nineHeavenTribulation')return {...modeDefinition,text:`施加 8 层雷痕，抽 1 张牌。雷痕满 ${tribulationThresholdForRun(run)} 层会触发天劫。`};
  if(definition.id==='thunderBurst')return {...modeDefinition,text:`施加 5 层雷痕。雷痕叠至 ${tribulationThresholdForRun(run)} 层时自动触发天劫；箓印加层照常生效。真武专属。`};
  if(definition.id==='armorBreaker')return {...modeDefinition,text:'造成 8 点伤害；目标生命不高于 50% 时，基础伤害翻倍。'+(usesC8P2Rules(run)?'箓印固定加伤正常加算。':'旧规则：此牌的直伤不叠加箓印固定加伤。')+'真武专属。'};
  if(definition.id==='killingIntent')return {...modeDefinition,text:'造成 16 点伤害，然后无视格挡斩杀生命不高于 35% 的目标。'+(usesC8P2Rules(run)?'':'旧规则：未斩杀时还会追加一次0基础伤害的攻击，仍受增益影响。')+'真武专属。'};
  if(usesC8P2Rules(run)&&!run.trueMartial&&definition.id==='echoBell')return {...modeDefinition,cost:2};
  if((usesC8P2Rules(run)||usesC8P1Rules(run)&&run.trueMartial)&&modeDefinition.effects?.some(e=>e.type==='spikeBurst'))return {...modeDefinition,text:modeDefinition.text+' 主动荆棘爆发后消耗当前荆棘的25%（向上取整），多目标只消耗一次。'};
  if(usesC8Rules(run) && definition.id==='heavySlash')return {...modeDefinition,text:'造成 22 点伤害。若已有至少 12 层战意，先消耗 12 层战意，改为对所有敌人造成这次伤害。',effects:[{type:'intentCleave',target:'enemy',value:22,spend:12}]};
  if(usesC8Rules(run) && run.trueMartial && definition.id==='thunderArmy')return {...modeDefinition,text:'对所有敌人造成 10 点伤害，并施加 4 层雷痕。真武专属。',effects:[{type:'damage',target:'allEnemies',value:10},{type:'thunderMark',target:'allEnemies',value:4}]};
  if(usesC8Rules(run) && definition.id==='shellTap')return {...modeDefinition,text:'获得 6 点格挡。对目标反震，造成当前格挡 35% 的伤害，随后消耗当前格挡的 25%（向上取整）。',effects:[{type:'block',target:'self',value:6},{type:'shellReflect',target:'enemy',ratio:.35,consumeRatio:.25}]};
  if(usesC8P2Rules(run)&&modeDefinition.effects?.some(e=>e.type==='shellReflect'&&!(e.consumeRatio>0))){
    const ratio=modeDefinition.effects.find(e=>e.type==='shellReflect').ratio,percent=Math.round(ratio*140),effects=modeDefinition.effects.map(e=>e.type==='shellReflect'?{...e,ratio:percent/100,consumeRatio:.2}:e);
    let text=modeDefinition.text.replace(/当前格挡\s*\d+%/g,`当前格挡 ${percent}%`).replace(/反震\s*\d+%/g,`对所有敌人反震，造成当前格挡 ${percent}% 的伤害`).replace(/，?不消耗格挡/g,'');
    if(effects.some(e=>e.type==='damage'&&e.target==='enemy'))text=text.replace(/造成 (\d+) 点伤害/,'对目标造成 $1 点伤害');
    return {...modeDefinition,text:text+' 反震后消耗当前格挡的 20%（向上取整），多目标只消耗一次。',effects};
  }
  if(usesC8Rules(run) && run.trueMartial && definition.id==='poisonBurst')return {...modeDefinition,text:'立即触发目标当前毒瘴伤害，随后消耗一半毒瘴（向上取整）。真武专属。',effects:[{type:'poisonBurst',target:'enemy',consumeRatio:.5}]};
  if(usesC7Rhythm(run)&&definition.id==='bloodFang')return {...modeDefinition,text:"先消耗目标 6 层流血，固定回复 6 生命（每目标每回合限一次）；再施加 5 层流血。未满 6 层时只施加流血。",effects:[{type:"bloodHarvest",target:"enemy",stacks:6,value:6},{type:"status",target:"enemy",status:"bleed",stacks:5}]};
  if(isRebalancedRules(run)&&definition.id==='bloodRecycle')return {...modeDefinition,effects:modeDefinition.effects.map(e=>e.type==='bleedSiphon'?{...e,ratio:2}:e)};
  if(usesC8P6Rules(run)&&run.trueMartial&&definition.id==='curseKill')return {...modeDefinition,text:'造成 8 伤；目标正被离间、禁锢、眩晕或处于破控恢复、心防崩裂的脆化时，额外造成 17 伤。同次不叠加。真武专属。',effects:modeDefinition.effects.map(e=>e.type==='damage'?{...e,value:8,controlledBonus:17,brittleBonus:17,breakRecoveryBonus:17}:e)};
  if(tuningForRun(run).curseKillConditional&&definition.id==='curseKill')return {...modeDefinition,text:"造成 8 伤；目标被离间、禁锢或眩晕时额外造成 17 伤。真武专属。",effects:modeDefinition.effects.map(e=>e.type==='damage'?{...e,value:8,controlledBonus:17}:e)};
  return modeDefinition;
}
