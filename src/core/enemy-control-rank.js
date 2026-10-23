// Ordinary encounters use three enemy roles. A follower's role is independent
// of the floor, the leader beside it, and its scaled maximum life.
const ordinaryRanks=Object.freeze({
 littleYao:'normal',shanxiao:'normal',foxYao:'normal',waterGhost:'normal',ironCorpse:'normal',
 yaoJiang:'elite',guiJiang:'elite',moZun:'elite',
 shanJun:'boss',panGuan:'boss',blackMountain:'boss',
});
export function ordinaryEnemyControlRank(enemy){
 return ordinaryRanks[enemy?.enemyId??enemy?.id];
}
