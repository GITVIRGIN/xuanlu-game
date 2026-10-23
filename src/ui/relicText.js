import {usesC9P8Rules,usesC9P9Rules} from '../core/difficulties.js';
import {usesC9P5Rules,usesC9P4Rules,usesC9P1Rules,usesC8P12Rules,usesC8P8Rules,usesC8P6Rules,usesC8P5Rules,usesC8P1Rules,usesC8P3Rules,usesC8Rules} from '../core/difficulties.js';
import {relics} from '../core/data.js';
export function relicTextForRun(run,id){
 if(usesC9P9Rules(run)&&id==='poJunLing')return '每场战斗开局格挡+22。物理伤害牌实际消耗战意时，每名敌人仅首段追加10点真伤；每回合首次此类出牌再获得8点格挡。重斩支付的横扫战意也计入消耗。没有消耗战意则不触发。真武专属。';
 if(usesC9P8Rules(run)&&id==='poJunLing')return '每场战斗开局格挡+22；每张物理伤害牌对每名敌人仅首段追加10点真伤，连击不重复追加。战意不少于12时，每回合首张物理伤害牌额外获得8点格挡。真武专属。';
 if(usesC9P5Rules(run)&&id==='bloodContract')return '获得时最大生命降低20%；每场获胜后回复最多15点生命，但最多恢复至本战入场时的生命，不修复旧伤。跨战状态照常保留。';
 if(usesC9P4Rules(run)&&id==='venomScripture')return '敌方自然毒伤和毒爆伤害翻倍。强化自然毒伤结算后，除正常减少外，额外消耗触发前25%的毒瘴（向上取整，凝滞不免耗）；毒爆只支付卡牌标注的成本。每场开局最前方敌人获得8层毒瘴。每回合首次毒爆实际消耗至少6层毒瘴时获得6格挡，所有目标共用一次。真武专属。';
 if(usesC9P1Rules(run)&&id==='venomScripture')return '敌方毒瘴自然伤害和毒爆伤害翻倍。每场开局只对最前方敌人施加8层毒瘴；其他敌人需要卡牌铺毒。每回合首次毒爆实际消耗至少6层毒瘴时，获得6点格挡；所有目标共用一次。真武专属。';
 if(usesC8P8Rules(run)&&id==='nineSkyTribulation')return '每12层雷痕触发60点无视格挡的天劫。每次触发时，若灵气至少3层，自动消耗3层，将该次天劫提高到120点；不足时仍触发60点。群攻与多次天劫逐次共用灵气。每场战斗开局敌方获得3层雷痕；每回合首次天劫获得8点格挡。真武专属。';
 if(usesC8P8Rules(run)&&id==='asuraHeart')return '汲血时，将流血换取的基础回复翻倍；箓印等固定回复只加一次，血牙固定治疗不翻倍。每回合首次成功汲血获得8点格挡。汲血后消耗每名供血敌人一半流血，向上取整；凝滞不免耗，满血仍支付，成本只扣一次。真武专属。';
 if(usesC8P12Rules(run)&&id==='turtleShell')return relics[id].text+' 本回合荆棘反击累计实际耗甲达到12点后，回补4点格挡。多次小攻击可合计，所有敌人共用每回合一次，下一回合重新累计。每次都须存活并消耗荆棘；锁甲、护体独挡、持续伤害、无荆棘和被击倒不计入。';
 if(usesC8P6Rules(run)&&id==='turtleShell')return relics[id].text+' 本回合首次实际耗甲至少12点的荆棘反击后，回补4点格挡。必须存活且消耗1层荆棘；锁甲未耗、护体独挡与没有攻击不触发。每回合一次。';
 if(usesC8P6Rules(run)&&id==='asuraHeart')return relics[id].text+' 每回合首次成功汲血获得8点格挡；血牙固定治疗不翻倍。所有真武汲血均消耗每名供血敌人一半流血，向上取整、只支付一次；凝滞不免耗，满血仍支付。';
 if(usesC8P5Rules(run)&&id==='nineSkyTribulation')return '每12层雷痕释放120点无视格挡的天劫；每场战斗开局敌方获得3层雷痕。每回合首次触发天劫，获得8点格挡。真武专属。';
 if(usesC8P1Rules(run)&&id==='venomScripture')return relics[id].text+' 每回合首次毒爆实际消耗至少6层毒瘴时，获得6点格挡；所有目标共用一次。';
 if(usesC8Rules(run)){
  if(id==='poJunLing')return relics[id].text+' 战意不少于12时，每回合首张物理伤害牌额外获得8点格挡。';
  if(id==='nineSkyTribulation')return relics[id].text+' 每回合首次触发天劫，获得8点格挡。';
  if(id==='asuraHeart')return relics[id].text+' 每回合首次成功汲血，获得8点格挡；血牙的固定治疗量不翻倍。'+(usesC8P3Rules(run)?' 双倍汲血结算后消耗每名供血敌人一半流血，向上取整；凝滞不能免除这项消耗，满血仍会支付。':'');
 }
 if(id==='chaosTreasure'&&usesC8Rules(run))return '开局敌方获得 1 层定力。对敌人施加离间、禁锢或眩晕时，获得 8 点格挡；即使被抵抗也生效，所有目标共用每回合一次。真武专属。';
 return relics[id]?.text??'';
}
