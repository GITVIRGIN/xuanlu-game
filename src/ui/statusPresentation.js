import {usesC9P8Rules,usesC9P9Rules} from '../core/difficulties.js';
import {statusInfo} from '../core/data.js';
import {venomNaturalFuelForRun} from '../core/rules.js';
import {tribulationThresholdForRun,THUNDER_TRIBULATION_THRESHOLD,THUNDER_FIRE_MARK_DAMAGE,poisonAttackReductionForStacks,tribulationDamageForRun,C8P2_SPIKE_RETURN_RATIO,bleedHitConsumptionForRun,bleedHitSpendsThroughStasisForRun,poisonNaturalConsumptionForRun} from '../core/rules.js';
import {ordinaryShellGuardInfo} from '../core/relic-triggers.js';
import {controlBreakWindowInfo} from '../core/combat.js';
import {usesC9P4Rules,usesC8P1Rules,usesC8P2Rules,usesC8P4Rules,usesC8P5Rules,usesC8P6Rules,usesC8P7Rules,usesC8P8Rules,usesC8P9Rules,usesC8P12Rules} from '../core/difficulties.js';

// Break recovery lives on the enemy, never in the persistent status array.
export function combatStatusItems(statuses,run,ownerKey){
 const items=(statuses??[]).filter(s=>s.stacks>0);
 const shell=ownerKey==='player'?ordinaryShellGuardInfo(run):null;
 if(shell?.count>0)items.unshift({id:'shellGuard',stacks:shell.count,...shell});
 const enemy=run?.combat?.enemies?.find(e=>e.uid===ownerKey),recovery=enemy?.controlBreak;
 if(recovery?.active)items.unshift({id:'controlRecovery',stacks:recovery.remainingActions??1,vanguard:recovery.reason==='formation-vanguard',permanent:recovery.remainingActions==null});
 else {
  const window=controlBreakWindowInfo(run,enemy);
  if(window&&(window.used>0||items.some(s=>['chaos','bind','stun'].includes(s.id))))items.unshift({id:'controlTolerance',stacks:window.remaining,limit:window.limit,rank:window.rank,boundBlockPreservesStreak:window.boundBlockPreservesStreak});
 }
 return items;
}

// Layers are strength/charges, not a universal number of remaining rounds.
export function statusPresentation(status,run=null,owner='enemy'){
 const threatRecovery=usesC9P4Rules(run);
 const n=Math.max(0,status.stacks??0),player=owner==='player';
 if(status.id==='shellGuard'&&status.cumulative)return {id:status.id,label:'荆棘护身',stacks:n,amount:`${status.count}/${status.required} 张`,summary:status.active?`累计耗甲≥${status.minimumSpent}后 +${status.amount}格挡`:'补齐非基础龟壳牌后激活',timing:status.used?'本回合已回补':`本回合耗甲 ${status.spent}/${status.minimumSpent}`,explanation:`牌组里至少有${status.required}张非基础龟壳牌时生效（护身咒不计入，其他同名牌按张数计）。你存活并消耗荆棘完成反击后，把该次实际耗掉的格挡计入本回合累计；达到${status.minimumSpent}点，回补${status.amount}点格挡。多次小攻击可以合计，但所有敌人共用每回合一次回补，下一回合重新累计。护体独自挡住、格挡锁定、持续伤害、没有荆棘或被击倒均不计入。当前${status.count}张；本回合已计${status.spent}点。`};
 if(status.id==='shellGuard')return {id:status.id,label:'荆棘护身',stacks:n,amount:`${status.count}/${status.required} 张`,summary:status.active?`耗甲≥${status.minimumSpent}反击后 +${status.amount}格挡`:'补齐非基础龟壳牌后激活',timing:'每回合限一次',explanation:`牌组里至少有${status.required}张非基础龟壳牌时生效（护身咒不计入，其他同名牌按张数计）。你存活、荆棘反击已消耗1层，并且这次攻击实际耗掉至少${status.minimumSpent}格挡后，回补${status.amount}点格挡。每回合一次；没有攻击或格挡锁定没有实际耗甲时不触发。当前${status.count}张。`};
 if(status.id==='controlTolerance')return {id:status.id,label:'连控余量',stacks:n,amount:`${n} 次行动`,summary:`${status.rank?({boss:'首领',elite:'强敌',normal:'普通敌人'}[status.rank]+' · '):''}连续受控上限 ${status.limit} 次`,timing:`再受控 ${n} 次后挣脱`,explanation:'眩晕、禁锢、离间导致行动跳过或攻击同伴，都计入连续受控。达到上限后清除行动控制，进入有限破控恢复；'+(threatRecovery?'整阵格挡不增加、也不清空计数；真正攻击或施法后才会清空计数。':status.boundBlockPreservesStreak?'禁锢期间的格挡不增加、也不清空计数；脱离控制后正常行动才会清空计数。':'正常行动会清空连续计数。')+'大量叠加控制还可能提前触发心防崩裂。'};
 if(status.id==='controlRecovery')return {id:status.id,label:status.vanguard?'轮值破阵':'破控恢复',stacks:n,
  amount:status.permanent?'本场战斗':`${n} 次行动`,summary:'暂时免疫离间、禁锢、眩晕',
  timing:status.permanent?'旧规则：本场不恢复':`再${threatRecovery?'攻击或施法':'正常行动'} ${n} 次后恢复受控`,
  explanation:status.permanent?'这是旧行旅保留的破控规则：本场战斗中持续阻止新的离间、禁锢、眩晕。新行旅使用有限恢复窗口。':`敌人挣脱控制后的恢复窗口。新的离间、禁锢、眩晕会被阻止；${threatRecovery?'仅实际攻击或施法推进；整阵格挡和跳过行动都不推进。':'正常攻击、格挡或施法各推进一次，跳过行动不推进。'}剩余 ${n} 次${threatRecovery?'攻击或施法':'正常行动'}后可再次施加控制。毒瘴、雷痕等其他状态照常结算。${usesC8P7Rules(run)&&["regular","hard"].includes(run.difficulty)?"此窗口可用缚妖索追击，额外造成8点伤害；仍免疫其禁锢。":""}${usesC8P6Rules(run)&&run.trueMartial?"此窗口仍可用咒杀术追击，获得17点条件加伤。":""}`};
 const decay='每轮敌方行动结束后旧层数减少 1；本轮新获得的层数首次不自然衰减。';
 const time=player?'你的回合开始时':status.id==='poison'?'敌方行动结束后':'敌方行动前';
 const map={
  burn:['持续伤害',`${time}结算`,`${time}按当前 ${n} 层结算基础灼烧伤害，先扣格挡；随后消退一半，向上取整。伤害会受遗物、箓印等修正。`],
  bleed:player?["持续伤害","你的回合开始时结算","你的回合开始时按层数结算流血伤害，先扣格挡，然后减少 1 层；凝滞可保留这次减少。敌方攻击不会额外引爆你的流血。"]:bleedHitSpendsThroughStasisForRun(run)?['持续伤害 · 付费追伤',`${time} / 受击时`,`${time}按层数结算流血伤害后减少1层，凝滞可保留这次自然减少。被卡牌攻击时先按当时层数追加伤害，再消耗25%流血（向上取整，至少2层，不足扣到0）；当前${n}层会消耗${bleedHitConsumptionForRun(run,n)}层。每段攻击分别支付，凝滞不免耗；伤害先扣格挡。汲血另消耗每名供血敌人一半流血。`]:['持续伤害 · 受击追伤',`${time} / 受击时`,`${time}按层数结算流血伤害后减少1层；被卡牌攻击时按当时层数追加伤害，随后消耗${bleedHitConsumptionForRun(run)}层（不足时扣到0）。多段攻击每段分别结算，伤害先扣格挡；凝滞可保留这次减少。血魔牌可利用流血汲血。`],
  poison:[player?'持续毒伤':`持续毒伤 · 攻击 −${poisonAttackReductionForStacks(n)}`,`${time}结算`,`${time}按层数结算毒伤，先扣格挡，然后减少 ${poisonNaturalConsumptionForRun(run,player)} 层（不足时扣到0）；凝滞可保留这次减少。${player ? "" : `敌人当前攻击虚弱 ${poisonAttackReductionForStacks(n)} 点，每 2 层毒瘴使攻击降低 1，最多降低 5；`}伤害可受遗物和箓印修正。`],
  curse:[`额外承伤 +${n}`,'回合末衰减',`敌人受到卡牌直伤或天劫时额外承伤 ${n}；你受到敌方攻击时也会额外承伤。${decay}`],
  spirit:['提高卡牌伤害','回合末衰减',`当前 ${n} 点灵气。1 费及以下牌最多承载 4 点，2 费牌承载 8 点，更高费用最多承载 12 点，采用牌面费用。${usesC8P8Rules(run)&&run.trueMartial&&run.relics?.includes('nineSkyTribulation')?'九天雷劫每次触发时，灵气至少3层就消耗3层，将该次天劫由60提高到120点；不足时不扣灵气，仍触发60点。群攻逐个目标结算。':''}${decay}`],
  battleIntent:usesC9P9Rules(run)?[`下次释放 ${n}`,'攻击消耗 · 回合末衰减',`下张物理伤害牌在首次伤害时消耗全部当前战意，每名敌人仅首段追加这份伤害。后续牌须重新蓄势；重斩先支付12层横扫再释放余量，上限36。${decay}`]:usesC9P8Rules(run)?[`每牌首段 +${n}`,'牌面蓄势 · 回合末衰减',`每张物理伤害牌对每名敌人仅首段获得 ${n} 点战意加成；后续连击保留基础伤害。战意仅由牌面蓄势增加，上限36。${decay}`]:[`物理伤害 +${n}`,'出牌增长 · 回合末衰减',`物理伤害获得 ${n} 点加成。已有战意时，每打出一张物理伤害牌后增加 7 层，上限 36。${decay}`],
  blockShield:['攻击不消耗格挡','回合末衰减',`敌方攻击仍被格挡抵消，但不扣除格挡值；持续伤害及回合开始的格挡衰减仍会消耗格挡。${decay}`],
  spikes:usesC8P2Rules(run)?['格挡受击后反伤','实际耗甲后 · 消耗1层',`先结算敌方攻击；你存活且实际消耗了格挡时，向攻击者反击，消耗1层荆棘。伤害取本次耗掉格挡的${Math.round(C8P2_SPIKE_RETURN_RATIO*100)}%与当前荆棘层数×3中的较小值，向下取整；玄龟甲可加强。${usesC8P6Rules(run)&&run.trueMartial&&run.relics?.includes("turtleShell")?(usesC8P12Rules(run)?"本回合荆棘反击累计实际耗甲达到12点后，回补4点格挡；多次小攻击可以合计，所有敌人共用每回合一次，下一回合重新累计。必须存活且支付荆棘，持续伤害不计入。":"本回合首次实际耗甲至少12点的荆棘反击后，回补4点格挡；必须存活，每回合一次。") :""}护体独自挡住或格挡锁定未耗甲时不反击。不再于回合开始自动反震。主动荆棘爆发后另消耗25%荆棘，多目标共用一次成本。${decay}`]:['回合开始依格挡反震','回合开始触发',`你的回合开始，在格挡自然衰减与持续伤害结算后，向一名敌人反震。基础伤害取剩余格挡与荆棘层数 × 3 中较小值，玄龟甲可加强。不是每次受击自动反伤。${usesC8P1Rules(run)&&run.trueMartial?'自动反震消耗1层荆棘。主动荆棘爆发后消耗25%的荆棘，向上取整，多目标共用一次成本。':''}${decay}`],
  ward:[`抵消敌方攻击 ${n} 点`,'受击消耗 · 回合末衰减',`敌方攻击先消耗护体抵消伤害，再扣格挡与生命。护体不抵消流血、灼烧、毒瘴的回合伤害。${decay}`],
  stun:['跳过敌方行动','行动时消耗 1 层','敌人行动前先检查眩晕：本次行动跳过，并减少 1 层。眩晕先于离间、禁锢结算；定力和真武破控仍可能影响后续控制。'],
  chaos:['攻击同伴 / 本次空过','行动消耗 · 回合末衰减',`攻击时有存活同伴就转攻同伴，否则空过；非攻击意图也会空过。触发时消耗 1 层，旧层还会在回合末自然减少，凝滞可替代消耗。因此 ${n} 层不等于 ${n} 个完整回合。`],
  bind:['封锁攻击与施法','行动时消耗 1 层','攻击或施法意图会被跳过，格挡意图仍会执行，生效后减少 1 层。'+(usesC8P4Rules(run)?'禁锢期间的格挡不增加、也不清空连续受控计数。':'')+'若眩晕或离间已先接管本次行动，禁锢不在该分支消耗。'],
  brittle:[player?'对敌结算的脆化标记':'受到伤害 ×1.5','回合末衰减',`敌人受到伤害时按 1.5 倍放大并向上取整，层数不继续叠乘倍率。心防崩裂可以施加脆化并清空格挡。${decay}`],
  stasis:[`保留消耗 ${n} 次`,'替代消耗 · 回合末衰减',`流血、毒瘴、离间将要减少时，先消耗 1 层凝滞，让原状态保留。凝滞本身不会让敌人跳过行动。${usesC8P5Rules(run)?'汲血和毒爆标注的支付成本不受凝滞保护。':''}${usesC8P7Rules(run)&&['regular','hard'].includes(run.difficulty)?'软骨烟换取格挡所支付的25%毒瘴也不受凝滞保护。':''}${usesC8P9Rules(run)&&run.trueMartial?'毒牙换盾消耗的6层毒瘴也不受凝滞保护。':''}${usesC8P6Rules(run)&&run.trueMartial?'卡牌命中引发的流血追伤也需要支付25%流血成本；自然流血减少仍受保护。':''}${decay}`],
  thunderMark:[`距天劫还差 ${Math.max(0,tribulationThresholdForRun(run)-n)} 层`,'达到阈值即触发',`敌人每满 ${tribulationThresholdForRun(run)} 层雷痕，消耗 ${tribulationThresholdForRun(run)} 层并触发 ${tribulationDamageForRun(run)} 点无视格挡的天劫，当前还差 ${Math.max(0,tribulationThresholdForRun(run)-n)} 层。雷火烙印、诅咒可追加伤害；雷痕不按回合自然消退。${usesC8P8Rules(run)&&run.trueMartial&&run.relics?.includes('nineSkyTribulation')?'上方伤害按当前灵气显示。每次强化天劫需3层灵气；群攻与多次触发共用灵气，后续不足3层的天劫为60点。':''}`],
  thunderFireMark:[`下次天劫额外 +${n*THUNDER_FIRE_MARK_DAMAGE}`,'天劫触发时全部消耗','法术结算时，目标灼烧与雷痕均至少 4 层，就消耗 4 层灼烧形成 1 层雷火烙印。每层为下一次天劫追加 40 点伤害，上限 3 层，触发后全部消耗。'],
  controlResist:[`抵消新控制 ${n} 层`,'抵消时消耗','抵消即将施加的离间、禁锢、眩晕，每抵消 1 层便消耗 1 层定力。敌人被控制影响行动后可获得定力；正常行动后减少 1 层。已存在的控制不会因此自动清除。'],
  clearMind:['特殊机制标记','当前不自动提供免控','醒神是保留的特殊机制标记；当前普通敌方行动使用定力与破控规则，不会仅凭该标记自动免控。不能把它当作下次行动必定成功的保证。'],
 };
 if(status.id==='poison'&&venomNaturalFuelForRun(run,n,player))map.poison[2]+=`万毒真经使自然毒伤翻倍，同时额外消耗触发前25%的毒瘴；当前额外消耗${venomNaturalFuelForRun(run,n,player)}层，凝滞不免耗。毒爆不支付这项额外自然触发成本。`;
 if(status.id==='stasis'&&venomNaturalFuelForRun(run,1,player))map.stasis[2]+='万毒真经强化自然毒伤消耗的25%毒瘴也不受凝滞保护。';
 const [summary,timing,explanation]=map[status.id]??['特殊状态','暂无固定持续时间',statusInfo[status.id]?.text??'该存档中的特殊状态没有登记说明。'];
 return {id:status.id,label:statusInfo[status.id]?.label??status.id,stacks:n,amount:`${n} 层`,summary,timing,explanation};
}
export function describeStatus(status,run=null,owner='enemy'){
 const p=statusPresentation(status,run,owner);
 return {key:`status:${owner}:${status.id}`,type:'状态说明',title:`${p.label} · ${p.amount}`,main:p.summary,lines:[`结算时机：${p.timing}`,p.explanation,'层数表示当前强度或可消耗量，不统一代表剩余回合。战后清除你的灵气、战意、荆棘；其他状态依各自规则保留或消退。']};
}
