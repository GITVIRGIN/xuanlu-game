import { heavenlyEncounterFloor } from './heavenly-siege.js';
import {usesC9P7Rules,usesC9P6Rules,usesC9P3Rules,usesC9P4Rules} from './difficulties.js';
import {choice,randomInt} from './rng.js';
import {trueMartialEnemies} from './data.js';

// Encounter pressure belongs to the whole formation, not a full HP curve per
// extra body. Fixed floor/route rules never inspect the player's build or wins.
export function c9EnemyIds(run) {
  const f=heavenlyEncounterFloor(run);
  const front=['deathSentry','bloodGolem'];
  if(f>=7)front.push('asuraShade');
  if(f>=15)front.push('trueDemon');
  const flank=['lavaWorm','venomSerpent'];
  if(f>=7)flank.push('thunderDragon');
  const ids=[choice(run,front.slice(-2)),choice(run,flank.slice(-2))];
  if(f>=9){
    const rear=['mindEater','deathSentry'];
    if(f>=12)rear.push('mindEater');
    if(f>=17)rear.push('doomPriest');
    ids.push(choice(run,rear.slice(-2).filter(id=>!ids.includes(id))));
  }
  return ids;
}

export function configureC9Encounter(run,enemies) {
  const side=run.currentNode?.type==='side';
  const budget=Math.round((150+32*heavenlyEncounterFloor(run))*(side?1.12:1)*randomInt(run,94,106)/100);
  const weights=enemies.map(e=>Math.sqrt(trueMartialEnemies[e.enemyId].maxHp));
  const total=weights.reduce((a,b)=>a+b,0);let assigned=0;
  enemies.forEach((e,i)=>{
    const hp=i===enemies.length-1?budget-assigned:Math.round(budget*weights[i]/total);
    assigned+=hp;e.hp=hp;e.maxHp=hp;e.block=0;e.formationSlot=i;
  });
  configureC9P3Attacks(run,enemies);
  setC9EncounterIntents(run,enemies,1);
  return enemies;
}

// C9P2 early bosses, and all C9P3 bosses, share one encounter budget with a guard. The guard opens
// with a visible preparation, then attacks on even turns. Removing it reduces
// pressure without changing the leader's already-revealed intent.
export function configureC9EarlyBoss(run,enemies) {
  const budget=Math.round((150+32*run.floor)*1.15*randomInt(run,94,106)/100);
  const leaderHp=Math.round(budget*.6);
  enemies.forEach((enemy,index)=>{
    enemy.hp=enemy.maxHp=index===0?leaderHp:budget-leaderHp;
    enemy.block=0;enemy.formationSlot=index;
    enemy.bossFormationRole=index===0?'leader':'guard';
  });
  configureC9P3Attacks(run,enemies);
  setC9EncounterIntents(run,enemies,1);
  return enemies;
}

export function setC9EncounterIntents(run,enemies,turn) {
  const living=enemies.filter(e=>e.hp>0&&e.formationSlot!=null);
  const resting=living.length>2?living[(turn-1)%living.length]:null;
  for(const enemy of enemies){
    if(enemy.hp<=0||enemy.formationSlot==null)continue;
    const definitions=trueMartialEnemies[enemy.enemyId].intents;
    if(enemy.bossFormationRole){
      const attacks=definitions.filter(x=>x.type==='attack');
      const coordinated=usesC9P6Rules(run)&&run.floor>=16;
      const resting=coordinated ? (enemy.bossFormationRole==='leader'?turn%3===2:turn%3===1) : usesC9P4Rules(run) ? (enemy.bossFormationRole==='leader'?turn%2===0:turn%2===1) : enemy.bossFormationRole==='guard'&&turn%2===1;
      enemy.intent=resting
        ?{type:'block',value:4,text:'整阵 4'}
        :{...choice(run,attacks)};
      continue;
    }
    // A single vanguard opens encounters from floor 6 in C9P6. The first
    // turn is preparation, rather than a full attack before new tools are drawn. Later, at most two living
    // enemies attack. Vacancies are filled only when next-turn intents reveal;
    // killing a foe never silently changes another foe's current intent.
    // C9P7 gives the two-body ascent (floors6-8) a visible two-turn opening.
    // Front and flank act in sequence; both resume pressure from turn3.
    // Existing HP/attack shares, boss rules and cross-battle resources stay intact.
    const staggered=usesC9P7Rules(run)&&run.floor>=6&&run.floor<=8&&turn<=2;
    const attacking=staggered?enemy===living[(turn-1)%Math.max(1,living.length)]:turn===1&&run.floor>=(usesC9P6Rules(run)?6:11)?enemy===living[0]:enemy!==resting;
    const pool=definitions.filter(x=>attacking?x.type==='attack':x.type!=='attack');
    enemy.intent={...choice(run,pool.length?pool:[{type:'block',value:4,text:'蓄势 4'}])};
  }
}

// Fix each foe's share at encounter creation. A dead or resting foe never
// transfers its attack allowance to a survivor. No player/outcome inputs.
// C9P6 late bosses use four 1.125-share strikes per three turns instead
// of three 1.5-share strikes. Base cycle allowance stays equal before rounding;
// the third beat asks for preparation, without raising the HP curve.
export function configureC9P3Attacks(run,enemies){
  if(!usesC9P3Rules(run))return enemies;
  const refs=enemies.map(e=>Math.max(1,...trueMartialEnemies[e.enemyId].intents.filter(i=>i.type==='attack').map(i=>i.value)));
  const weights=refs.map(Math.sqrt),slots=Math.min(2,enemies.length);
  const denominator=[...weights].sort((a,b)=>b-a).slice(0,slots).reduce((a,b)=>a+b,0);
  const budget=Math.round((31+1.35*heavenlyEncounterFloor(run)+Math.max(0,heavenlyEncounterFloor(run)-10)*(usesC9P4Rules(run)?1.8:4.5))*(run.currentNode?.type==='side'?1.1:1)*(enemies.length===1?.78:1));
  enemies.forEach((e,i)=>{e.encounterAttackBase=Math.floor(budget*weights[i]/denominator*(usesC9P4Rules(run)&&e.bossFormationRole?(usesC9P6Rules(run)&&run.floor>=16?1.125:1.5):1));e.encounterAttackReference=refs[i];e.encounterAttackSlots=slots;});
  return enemies;
}
