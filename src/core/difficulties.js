// Run-specific rule routing: absent version is the frozen published/R9.1 rules.
export const LEGACY_RULES_VERSION = 'legacy-r91';
export const SCAFFOLD_RULES_VERSION = 'four-difficulty-v1';
export const C1_RULES_VERSION = 'four-difficulty-c1';
export const C2_RULES_VERSION = 'four-difficulty-c2';
export const C3_RULES_VERSION = 'four-difficulty-c3';
export const C4_RULES_VERSION = 'four-difficulty-c4';
export const C5_RULES_VERSION = 'four-difficulty-c5';
export const C6_RULES_VERSION = 'four-difficulty-c6';
export const C6P1_RULES_VERSION = 'four-difficulty-c6p1';
export const C7_RULES_VERSION = 'four-difficulty-c7';
export const C7P1_RULES_VERSION = 'four-difficulty-c7p1';
export const C8_RULES_VERSION = 'four-difficulty-c8';
export const C8P1_RULES_VERSION = 'four-difficulty-c8p1';
export const C8P2_RULES_VERSION = 'four-difficulty-c8p2';
export const C8P3_RULES_VERSION = 'four-difficulty-c8p3';
export const C8P4_RULES_VERSION = 'four-difficulty-c8p4';
export const C8P5_RULES_VERSION = 'four-difficulty-c8p5';
export const C8P6_RULES_VERSION = 'four-difficulty-c8p6';
export const C8P7_RULES_VERSION = 'four-difficulty-c8p7';
export const C8P8_RULES_VERSION = 'four-difficulty-c8p8';
export const C8P9_RULES_VERSION = 'four-difficulty-c8p9';
export const C8P10_RULES_VERSION = 'four-difficulty-c8p10';
export const C8P11_RULES_VERSION = 'four-difficulty-c8p11';
export const C8P12_RULES_VERSION = 'four-difficulty-c8p12';
export const C9P1_RULES_VERSION = 'four-difficulty-c9p1';
export const C9P2_RULES_VERSION = 'four-difficulty-c9p2';
export const C9P3_RULES_VERSION = 'four-difficulty-c9p3';
export const C9P4_RULES_VERSION = 'four-difficulty-c9p4';
export const C9P5_RULES_VERSION = 'four-difficulty-c9p5';
export const C9P6_RULES_VERSION = 'four-difficulty-c9p6';
export const C9P7_RULES_VERSION = 'four-difficulty-c9p7';
export const C9P8_RULES_VERSION = 'four-difficulty-c9p8';
export const C9P9_RULES_VERSION = 'four-difficulty-c9p9';
export const C9P10_RULES_VERSION = 'four-difficulty-c9p10';
export const C9P11_RULES_VERSION = 'four-difficulty-c9p11';
export const CURRENT_RULES_VERSION = C9P11_RULES_VERSION;
export const usesC9P11Rules = run => run?.rulesVersion === C9P11_RULES_VERSION && Boolean(run?.trueMartial);
export const usesC9P10Rules = run => [C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion) && Boolean(run?.trueMartial);
export const usesC9P9Rules = run => [C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion) && Boolean(run?.trueMartial);
export const usesC9P8Rules = run => [C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion) && Boolean(run?.trueMartial);
export const usesC9P7Rules = run => [C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion) && Boolean(run?.trueMartial);
export const usesC9P6Rules = run => [C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion) && Boolean(run?.trueMartial);
export const usesC9P5Rules = run => [C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion) && Boolean(run?.trueMartial);
export const usesC9P4Rules = run => [C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion) && Boolean(run?.trueMartial);
export const usesC9P3Rules = run => [C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion) && Boolean(run?.trueMartial);
export const usesC9P2Rules = run => [C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion) && Boolean(run?.trueMartial);
export const usesC9P1Rules = run => [C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion) && Boolean(run?.trueMartial);
export const usesC8Rules = run => [C8_RULES_VERSION,C8P1_RULES_VERSION,C8P2_RULES_VERSION,C8P3_RULES_VERSION,C8P4_RULES_VERSION,C8P5_RULES_VERSION,C8P6_RULES_VERSION,C8P7_RULES_VERSION,C8P8_RULES_VERSION,C8P9_RULES_VERSION,C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const usesC8P1Rules = run => [C8P1_RULES_VERSION,C8P2_RULES_VERSION,C8P3_RULES_VERSION,C8P4_RULES_VERSION,C8P5_RULES_VERSION,C8P6_RULES_VERSION,C8P7_RULES_VERSION,C8P8_RULES_VERSION,C8P9_RULES_VERSION,C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const usesC8P2Rules = run => [C8P2_RULES_VERSION,C8P3_RULES_VERSION,C8P4_RULES_VERSION,C8P5_RULES_VERSION,C8P6_RULES_VERSION,C8P7_RULES_VERSION,C8P8_RULES_VERSION,C8P9_RULES_VERSION,C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const usesC8P3Rules = run => [C8P3_RULES_VERSION,C8P4_RULES_VERSION,C8P5_RULES_VERSION,C8P6_RULES_VERSION,C8P7_RULES_VERSION,C8P8_RULES_VERSION,C8P9_RULES_VERSION,C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const usesC8P4Rules = run => [C8P4_RULES_VERSION,C8P5_RULES_VERSION,C8P6_RULES_VERSION,C8P7_RULES_VERSION,C8P8_RULES_VERSION,C8P9_RULES_VERSION,C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const usesC8P5Rules = run => [C8P5_RULES_VERSION,C8P6_RULES_VERSION,C8P7_RULES_VERSION,C8P8_RULES_VERSION,C8P9_RULES_VERSION,C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const usesC8P6Rules = run => [C8P6_RULES_VERSION,C8P7_RULES_VERSION,C8P8_RULES_VERSION,C8P9_RULES_VERSION,C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const usesC8P7Rules = run => [C8P7_RULES_VERSION,C8P8_RULES_VERSION,C8P9_RULES_VERSION,C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const usesC8P8Rules = run => [C8P8_RULES_VERSION,C8P9_RULES_VERSION,C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const usesC8P9Rules = run => [C8P9_RULES_VERSION,C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const usesC8P10Rules = run => [C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const usesC8P11Rules = run => [C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const usesC8P12Rules = run => [C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion);
export const locksExchangeReplacements = run => usesC8P1Rules(run) && Boolean(run?.trueMartial);
export const isOrdinaryCardForRun = (run,card) => usesC8P2Rules(run)?card?.trueMartial!==true:!card?.trueMartial;
export const SUPPORTED_RULES_VERSIONS = Object.freeze([LEGACY_RULES_VERSION, SCAFFOLD_RULES_VERSION, C1_RULES_VERSION, C2_RULES_VERSION, C3_RULES_VERSION, C4_RULES_VERSION, C5_RULES_VERSION, C6_RULES_VERSION, C6P1_RULES_VERSION, C7_RULES_VERSION, C7P1_RULES_VERSION, C8_RULES_VERSION, C8P1_RULES_VERSION, C8P2_RULES_VERSION, C8P3_RULES_VERSION, C8P4_RULES_VERSION, C8P5_RULES_VERSION, C8P6_RULES_VERSION, C8P7_RULES_VERSION, C8P8_RULES_VERSION, C8P9_RULES_VERSION, C8P10_RULES_VERSION, C8P11_RULES_VERSION, C8P12_RULES_VERSION, C9P1_RULES_VERSION, C9P2_RULES_VERSION, C9P3_RULES_VERSION, C9P4_RULES_VERSION, C9P5_RULES_VERSION, C9P6_RULES_VERSION, C9P7_RULES_VERSION, C9P8_RULES_VERSION, C9P9_RULES_VERSION, C9P10_RULES_VERSION, CURRENT_RULES_VERSION]);
export const DIFFICULTY_BEGINNER = 'beginner';
export const DIFFICULTY_REGULAR = 'regular';
export const DIFFICULTY_HARD = 'hard';
export const DIFFICULTY_TRUE_MARTIAL = 'trueMartial';
export const DIFFICULTIES = Object.freeze([
  Object.freeze({id:'beginner',label:'入门难度',shortLabel:'入门',startAction:'startRun',maxFloor:18,rolls:3,description:'行旅符护身，学习构筑与结算。'}),
  Object.freeze({id:'regular',label:'正常难度',shortLabel:'正常',startAction:'startRegular',maxFloor:18,rolls:3,description:'在生存与成型之间作出取舍。'}),
  Object.freeze({id:'hard',label:'困难难度',shortLabel:'困难',startAction:'startHard',maxFloor:18,rolls:3,description:'更紧的容错，考验路线与出牌顺序。'}),
  Object.freeze({id:'trueMartial',label:'真武模式',shortLabel:'真武',startAction:'martialSelect',maxFloor:25,rolls:5,requiresUnlock:true,description:'以专属流派挑战五段阵势。'}),
]);
export const DIFFICULTY_BY_ID = Object.freeze(Object.fromEntries(DIFFICULTIES.map(d=>[d.id,d])));
export const DIFFICULTY_LABELS = Object.freeze(Object.fromEntries(DIFFICULTIES.map(d=>[d.id,d.label])));
export const MAX_FLOOR = DIFFICULTY_BY_ID.beginner.maxFloor;
export const TRUE_MARTIAL_MAX_FLOOR = DIFFICULTY_BY_ID.trueMartial.maxFloor;
export const ROLL_MAX_BEGINNER = DIFFICULTY_BY_ID.beginner.rolls;
export const ROLL_MAX_REGULAR = DIFFICULTY_BY_ID.regular.rolls;
export const ROLL_MAX_TRUE_MARTIAL = DIFFICULTY_BY_ID.trueMartial.rolls;
export const isCurrentRules = run => SUPPORTED_RULES_VERSIONS.includes(run?.rulesVersion) && run.rulesVersion !== LEGACY_RULES_VERSION;
export const isRebalancedRules = run => isCurrentRules(run) && run.rulesVersion !== SCAFFOLD_RULES_VERSION;
export const rulesVersionForRun = run => run?.rulesVersion ?? LEGACY_RULES_VERSION;
export function difficultyForRun(run) {
  return DIFFICULTY_BY_ID[run?.difficulty] ?? DIFFICULTY_BY_ID[run?.trueMartial?'trueMartial':'beginner'];
}
export function difficultyLabel(run) {
  const label= !isCurrentRules(run)&&run?.difficulty==='regular' ? '常规难度' : difficultyForRun(run).label;
  return label + (run?.rulesVersion !== CURRENT_RULES_VERSION ? ' · 旧规则' : '');
}
export const legacyDifficultyTuning = {
  beginner: {
    travelBlock: 6,
    travelDrawExtra: 0,
    lateEnemyPressure: 1.20,
    rewardFocusMult: 0.74,
    enemyHpMult: 0.93,
    physicalRewardMult: 0.90,
    spellRewardMult: 0.82,
    controlRewardMult: 0.62,
    poisonRewardMult: 1.12,
    shellRewardMult: 1.34,
    bleedRewardMult: 1.00,
    playerPoisonApplyMult: 1.0,
  },
  regular: {
    travelBlock: 0,
    travelDrawExtra: 0,
    lateEnemyPressure: 0.95,
    rewardFocusMult: 1.08,
    enemyHpMult: 0.88,
    controlRewardMult: 0.42,
    poisonRewardMult: 0.66,
    bleedRewardMult: 0.88,
    physicalRewardMult: 1.32,
    shellRewardMult: 0.88,
    spellRewardMult: 1.58,
    playerPoisonApplyMult: 0.85,
  },
  trueMartial: {
    travelBlock: 0,
    travelDrawExtra: 0,
    lateEnemyPressure: 1.0,    // TM already has high baseline
    rewardFocusMult: 1.0,
    enemyHpMult: 1.12,         // TM baseline
    playerPoisonApplyMult: 1.0,
  },
};

// Preserve the already-created structural-preview saves without reinterpretation.
export const scaffoldDifficultyTuning = Object.fromEntries(DIFFICULTIES.map(d=>[
  d.id, {...legacyDifficultyTuning[d.id==='hard'?'regular':d.id]},
]));
const common={startingEnergy:3,startingHand:5,travelBlock:0,travelDrawExtra:0,lateEnemyPressure:1,rewardFocusMult:1,
  physicalRewardMult:1,spellRewardMult:1,bleedRewardMult:1,shellRewardMult:1,poisonRewardMult:1,controlRewardMult:1,
  playerPoisonApplyMult:1,openingSpellCharges:0,openingSpellBurn:0,openingSpellMarks:0,enemyBlockMult:1,blockDecayRate:0};
export const c1DifficultyTuning = {
  beginner:{...common,startingEnergy:4,startingHand:6,travelBlock:8,enemyHpMult:.86,hpGrowthPerFloor:.02,attackMult:.85,enemyStatusMult:.85,enemyBlockMult:.9,floorAttackStep:.25,openingSpellCharges:2,openingSpellBurn:3,openingSpellMarks:2,openingBleed:3,openingPoison:3},
  regular:{...common,travelBlock:4,enemyHpMult:.9,hpGrowthPerFloor:.025,attackMult:.86,enemyStatusMult:.85,floorAttackStep:.35},
  hard:{...common,enemyHpMult:1,hpGrowthPerFloor:.03,attackMult:1.05,enemyStatusMult:1,floorAttackStep:.45,blockDecayRate:.08},
  trueMartial:{...common,enemyHpMult:1.12,hpGrowthPerFloor:.025,attackMult:1.4,enemyStatusMult:1.15,tmAttackBonusByFiveFloors:[0,2,4,6,8],blockDecayRate:.2,controlRecoveryActions:2},
};
export const c2DifficultyTuning = Object.fromEntries(DIFFICULTIES.map(d=>[d.id,{...c1DifficultyTuning[d.id],curseKillConditional:true}]));
Object.assign(c2DifficultyTuning.trueMartial,{
  hpMultiplierByFiveFloors:[1,1.2,1.6,2.2,3.4],hpStepWithinStage:.05,finalBossHpMult:1.35,
  attackMultiplierByFiveFloors:[1.15,1.25,1.4,1.55,1.7],tmAttackBonusByFiveFloors:[0,2,4,7,10],
  blockDecayRate:.3,controlRecoveryActions:3,controlSkipLimits:{normal:4,elite:3,boss:2},friendlyFireCountsForBreak:true,
});
export const c3DifficultyTuning = Object.fromEntries(DIFFICULTIES.map(d=>[d.id,{...c2DifficultyTuning[d.id]}]));
Object.assign(c3DifficultyTuning.trueMartial,{
  finalBossHpMult:1.6,blockDecayRate:.5,controlRecoveryActions:4,
  starterReplacements:{physical:[{from:'strike',to:'readyStance'},{from:'strike',to:'guard'}]},
});
export const c4DifficultyTuning = Object.fromEntries(DIFFICULTIES.map(d=>[d.id,{...c3DifficultyTuning[d.id]}]));
Object.assign(c4DifficultyTuning.regular,{
  hpGrowthPerFloor:.035,ordinaryFinalBossHpMult:2.4,blockDecayRate:.03,
  controlRecoveryActions:1,controlSkipLimits:{normal:6,elite:5,boss:4},friendlyFireCountsForBreak:true,
});
Object.assign(c4DifficultyTuning.hard,{
  hpGrowthPerFloor:.04,ordinaryFinalBossHpMult:3.2,blockDecayRate:.15,
  controlRecoveryActions:2,controlSkipLimits:{normal:5,elite:4,boss:3},friendlyFireCountsForBreak:true,
});
Object.assign(c4DifficultyTuning.trueMartial,{
  hpMultiplierByFiveFloors:[1,1.2,1.6,2.2,4.1],
  attackMultiplierByFiveFloors:[1.15,1.25,1.4,1.55,1.85],tmAttackBonusByFiveFloors:[0,2,4,7,12],
});
// C4 is retained verbatim for existing saves and replay journals.
// C5 hard pressure is fixed by floor, never by wins, player cards or meta level.
export const c5DifficultyTuning = Object.fromEntries(DIFFICULTIES.map(d=>[d.id,{...c4DifficultyTuning[d.id]}]));
Object.assign(c5DifficultyTuning.hard,{
  enemyHpMult:1.1,hpGrowthPerFloor:.11,
  attackMultiplierByFiveFloors:[1.2,1.8,2.5,3,3],
});
// C6 repairs card cycling and regular encounter choices. Enemy HP/attack tables remain C5.
export const currentDifficultyTuning = Object.fromEntries(DIFFICULTIES.map(d=>[d.id,{...c5DifficultyTuning[d.id]}]));
export const usesC6CardCycle = run => [C6_RULES_VERSION, C6P1_RULES_VERSION, C7_RULES_VERSION, C7P1_RULES_VERSION, C8_RULES_VERSION, C8P1_RULES_VERSION, C8P2_RULES_VERSION, C8P3_RULES_VERSION, C8P4_RULES_VERSION, C8P5_RULES_VERSION, C8P6_RULES_VERSION, C8P7_RULES_VERSION, C8P8_RULES_VERSION, C8P9_RULES_VERSION, C8P10_RULES_VERSION, C8P11_RULES_VERSION, C8P12_RULES_VERSION, C9P1_RULES_VERSION, C9P2_RULES_VERSION, C9P3_RULES_VERSION, C9P4_RULES_VERSION, C9P5_RULES_VERSION, C9P6_RULES_VERSION, C9P7_RULES_VERSION, C9P8_RULES_VERSION, C9P9_RULES_VERSION, C9P10_RULES_VERSION, CURRENT_RULES_VERSION].includes(run?.rulesVersion);
export const usesC7Rhythm = run => [C7_RULES_VERSION,C7P1_RULES_VERSION,C8_RULES_VERSION,C8P1_RULES_VERSION,C8P2_RULES_VERSION,C8P3_RULES_VERSION,C8P4_RULES_VERSION,C8P5_RULES_VERSION,C8P6_RULES_VERSION,C8P7_RULES_VERSION,C8P8_RULES_VERSION,C8P9_RULES_VERSION,C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(run?.rulesVersion) && Boolean(run?.trueMartial);
export const c8DifficultyTuning=Object.fromEntries(DIFFICULTIES.map(d=>[d.id,{...currentDifficultyTuning[d.id]}]));
c8DifficultyTuning.regular.controlRecoveryActions=2;
c8DifficultyTuning.trueMartial.starterReplacements={...c8DifficultyTuning.trueMartial.starterReplacements,poison:[{from:'strike',to:'guard'}]};
// Hard now inherits the ordinary five-card turn and escorted encounters. Its
// old single-enemy 3x attack compensation must not stack with that pressure.
c8DifficultyTuning.hard={...currentDifficultyTuning.regular,enemyHpMult:.92,attackMult:.87,blockDecayRate:.06,controlRecoveryActions:3,cleanseInterval:2,controlSkipLimits:{normal:4,elite:3,boss:2}};
export const c8p1DifficultyTuning=Object.fromEntries(DIFFICULTIES.map(d=>[d.id,{...c8DifficultyTuning[d.id]}]));
c8p1DifficultyTuning.regular.controlRecoveryActions=4;
c8p1DifficultyTuning.hard.controlRecoveryActions=4;
export const c8p2DifficultyTuning=Object.fromEntries(DIFFICULTIES.map(d=>[d.id,structuredClone(c8p1DifficultyTuning[d.id])]));
c8p2DifficultyTuning.regular.cleanseInterval=3;
export function ordinaryBossPressureInfo(run){
 if(!usesC8P2Rules(run)||!['regular','hard'].includes(run?.difficulty)||run.floor<9||run.floor%3!==0||run.currentNode?.type!=='main')return null;
 const turn=run.combat?.turn??1;return {startTurn:6,step:1,current:Math.max(0,turn-5),turnsUntil:Math.max(0,6-turn)};
}
export const ordinaryBossPressure=run=>ordinaryBossPressureInfo(run)?.current??0;
// Fixed floor-based pressure, interpolated instead of the old floor-21 cliff.
// Endpoint pressure is retained; neither player build nor past wins are inputs.
export const C7_PRESSURE_KNOTS=Object.freeze([
  {floor:1,hp:1,attack:1.15,bonus:0},{floor:6,hp:1.4,attack:1.3,bonus:2},
  {floor:11,hp:1.9,attack:1.45,bonus:4},{floor:16,hp:2.8,attack:1.6,bonus:7},
  {floor:21,hp:3.8,attack:1.78,bonus:10},{floor:25,hp:4.3,attack:1.85,bonus:12},
]);
export const C8_HP_KNOTS=Object.freeze(C7_PRESSURE_KNOTS.map((x,i)=>({...x,hp:[1,1.4,1.8,2.5,3.1,3.4][i]})));
export function rhythmPressureAtFloor(floor,key,version=C7P1_RULES_VERSION){
 const knots=usesC8Rules({rulesVersion:version})&&key==='hp'?C8_HP_KNOTS:C7_PRESSURE_KNOTS;
 const f=Math.max(1,Math.min(25,floor));
 for(let i=1;i<knots.length;i++){
  const a=knots[i-1],b=knots[i];
  if(f<=b.floor)return a[key]+(b[key]-a[key])*(f-a.floor)/(b.floor-a.floor);
 }
 return knots.at(-1)[key];
}
export const usesC6Regular = run => usesC6CardCycle(run) && (run.difficulty === 'regular' || usesC8Rules(run) && run.difficulty==='hard');
export const REGULAR_BOSS_ESCORT_COUNTS = Object.freeze([1,2,3,3,4,4]);
export const controlBreakEnabled = run=>Boolean(run?.trueMartial||tuningForRun(run).controlSkipLimits);
export function startingDeckForRules(ids,run,style) {
  const result=[...ids];
  for(const swap of tuningForRun(run).starterReplacements?.[style]??[]) {
    const index=result.indexOf(swap.from);if(index<0)throw new Error('Invalid configured starting deck replacement');
    result[index]=swap.to;
  }
  return result;
}
export function tuningForRun(run) {
  if(usesC9P4Rules(run))return {...c8p2DifficultyTuning.trueMartial,controlRecoveryActions:2};
  const version=rulesVersionForRun(run);
  const registry=version===LEGACY_RULES_VERSION?legacyDifficultyTuning:version===SCAFFOLD_RULES_VERSION?scaffoldDifficultyTuning:version===C1_RULES_VERSION?c1DifficultyTuning:version===C2_RULES_VERSION?c2DifficultyTuning:version===C3_RULES_VERSION?c3DifficultyTuning:version===C4_RULES_VERSION?c4DifficultyTuning:version===C5_RULES_VERSION?c5DifficultyTuning:[C8P2_RULES_VERSION,C8P3_RULES_VERSION,C8P4_RULES_VERSION,C8P5_RULES_VERSION,C8P6_RULES_VERSION,C8P7_RULES_VERSION,C8P8_RULES_VERSION,C8P9_RULES_VERSION,C8P10_RULES_VERSION,C8P11_RULES_VERSION,C8P12_RULES_VERSION,C9P1_RULES_VERSION,C9P2_RULES_VERSION,C9P3_RULES_VERSION,C9P4_RULES_VERSION,C9P5_RULES_VERSION,C9P6_RULES_VERSION,C9P7_RULES_VERSION,C9P8_RULES_VERSION,C9P9_RULES_VERSION,C9P10_RULES_VERSION,C9P11_RULES_VERSION].includes(version)?c8p2DifficultyTuning:version===C8P1_RULES_VERSION?c8p1DifficultyTuning:version===C8_RULES_VERSION?c8DifficultyTuning:currentDifficultyTuning;
  return registry[run?.difficulty] ?? registry.beginner;
}
export function blockDecayForRun(run,block) {
  const rate=isRebalancedRules(run)?tuningForRun(run).blockDecayRate:0;
  return Math.min(block,Math.max(1,Math.ceil(Math.max(0,block-20)*(rate||0))));
}
export function blockDecayExplanation(run) {
  const rate=isRebalancedRules(run)?tuningForRun(run).blockDecayRate:0;
  return rate?`回合开始格挡至少衰减1点；超过20点的部分按${Math.round(rate*100)}%计算衰减，向上取整。`:'回合开始格挡自然衰减1点。';
}
export function enemyStatusValue(run,value) {
  return isRebalancedRules(run)?Math.max(1,Math.round(value*tuningForRun(run).enemyStatusMult)):value;
}
export function enemyAttackValue(run,value) {
  const tune=tuningForRun(run),stage=Math.min(4,Math.max(0,Math.floor(((run?.floor??1)-1)/5)));
  const multiplier=usesC7Rhythm(run)?rhythmPressureAtFloor(run.floor,'attack'):tune.attackMultiplierByFiveFloors?.[stage]??tune.attackMult;
  return isRebalancedRules(run)?Math.round(value*multiplier):value;
}
export function enemyBlockValue(run,value) {
  const formationScale=usesC9P1Rules(run)&&run.combat?.enemies.some(e=>e.formationSlot!=null)?0.5:1;
  return isRebalancedRules(run)?Math.round(value*tuningForRun(run).enemyBlockMult*formationScale):value;
}
