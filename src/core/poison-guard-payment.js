// Pure resource payment over public enemy HP and poison counts.
export function poisonGuardPayment(enemies,rule,targetUid){
 if(!rule)return {funded:true,spent:0,payments:[]};
 const alive=enemies.filter(e=>e.hp>0&&e.poison>0);
 const sources=rule.source==='target'?alive.filter(e=>e.uid===targetUid):rule.source==='strongest'?alive.reduce((best,e)=>!best.length||e.poison>best[0].poison?[e]:best,[]):alive;
 if(!sources.length||rule.amount&&sources.some(e=>e.poison<rule.amount))return {funded:false,spent:0,payments:[]};
 const payments=sources.map(e=>({uid:e.uid,spent:rule.amount??Math.ceil(e.poison*rule.ratio)}));
 return {funded:true,spent:payments.reduce((n,e)=>n+e.spent,0),payments};
}
