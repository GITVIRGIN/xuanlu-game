import {usesC8Rules,usesC8P3Rules,usesC8P6Rules,usesC8P12Rules} from './difficulties.js';
import {cards} from './data.js';
import {C8P3_SHELL_GUARD,C8P3_SHELL_GUARD_SPEND} from './rules.js';
export function spellSpecializationCount(run){return (run?.deck??[]).filter(c=>cards[c.cardId]?.style==='spell').length;}
export function ordinaryShellGuardInfo(run){
 if(!usesC8P3Rules(run)||run.trueMartial||!run.combat)return null;
 const count=(run.deck??[]).filter(c=>c.cardId!=='guard'&&cards[c.cardId]?.style==='shell').length;
 const used=run.combat.flags?.styleRelicGuard;
 const cumulative=usesC8P12Rules(run),paid=run.combat.flags?.paidSpikeGuard;
 const spent=cumulative&&paid?.turn===run.combat.turn?paid.spent:0;
 return {count,cumulative,spent,required:4,amount:C8P3_SHELL_GUARD,minimumSpent:C8P3_SHELL_GUARD_SPEND,active:count>=4,used:used?.turn===run.combat.turn&&used.relics.includes('turtleShell')};
}
export function grantStyleRelicGuard(state,relicId,reason){
 const r=state.run,c=r?.combat;if(state.phase!=='combat'||!r||!usesC8Rules(r))return false;
 const ordinaryThunder=!r.trueMartial&&relicId==='nineSkyTribulation'&&spellSpecializationCount(r)>=4;
 const ordinaryShell=relicId==='turtleShell'&&ordinaryShellGuardInfo(r)?.active;
 if(!ordinaryThunder&&!ordinaryShell&&(!r.trueMartial||!r.relics.includes(relicId)))return false;
 const used=c.flags.styleRelicGuard??={turn:c.turn,relics:[]};
 if(used.turn!==c.turn){used.turn=c.turn;used.relics=[];}
 if(used.relics.includes(relicId))return false;
 const amount=ordinaryShell||usesC8P6Rules(r)&&relicId==='turtleShell'?C8P3_SHELL_GUARD:ordinaryThunder||relicId==='venomScripture'?6:8;used.relics.push(relicId);c.block+=amount;c.log.push(`${reason}：本回合首次触发，获得 ${amount} 点格挡。`);return true;
}

// Called only after a surviving, damaging spike retaliation has paid one spike.
// Locked block, ward absorption, DoT and passive turns never reach this ledger.
export function grantPaidSpikeGuard(state,spentBlock){
 const run=state.run,combat=run?.combat;
 if(state.phase!=='combat'||!combat||run.hp<=0||!(spentBlock>0))return false;
 const ordinary=ordinaryShellGuardInfo(run)?.active;
 const martial=usesC8P6Rules(run)&&run.trueMartial&&run.relics.includes('turtleShell');
 if(!ordinary&&!martial)return false;
 let paidBlock=spentBlock;
 if(usesC8P12Rules(run)){
  const paid=combat.flags.paidSpikeGuard??={turn:combat.turn,spent:0};
  if(paid.turn!==combat.turn){paid.turn=combat.turn;paid.spent=0;}
  paid.spent=Math.min(C8P3_SHELL_GUARD_SPEND,paid.spent+spentBlock);
  paidBlock=paid.spent;
 }
 return paidBlock>=C8P3_SHELL_GUARD_SPEND&&grantStyleRelicGuard(state,'turtleShell','荆棘护身');
}
