import test from 'node:test';
import assert from 'node:assert/strict';
import {stat,readFile} from 'node:fs/promises';
import {cards} from '../src/core/data.js';
import {cardArtwork,r5MissingCardIds} from '../src/ui/uiR5Assets.js';

const originalPlaceholders=['dragonRain','shellTap','poisonBurst','echoBell','thunderWarGodSlash','breakArmyThunderMomentum','thunderLordBreakArmy','thunderBloodPulse','thunderBloodJudgement','thunderBloodExecution','thunderBloodSovereign','venomBloodPulse','rottenBloodVenomTide','rottenVenomSiphon','bloodVenomBloom','rottenBloodSovereign','guLockPulse','guForbiddenArray','guForbiddenDetonation','guForbiddenSovereign','turtleSealGuard','prisonXuanTurtle','xuanArmorBase','triggerThunderBloodBreakArmy','triggerThreeCalamityTribulation','triggerRottenGuPrison','triggerXuanGuPrison','triggerDemonSuppressArmor','triggerXuanThunderArmy','thunderBloodBreakArmy','threeCalamityBloodVenomTribulation','rottenBloodGuPrison','xuanGuPrisonSuppress','demonSuppressXuanArmor','xuanThunderBreakArmy'];

test('all 132 definitions resolve and every reviewed geometric placeholder points to a new painting',async()=>{
 assert.equal(Object.keys(cards).length,132);assert.deepEqual(r5MissingCardIds(Object.keys(cards)),[]);
 assert.equal(originalPlaceholders.length,35);
 for(const id of Object.keys(cards)){
  const art=cardArtwork(id);assert.equal(art.fallback,false,id);
  assert.ok((await stat(new URL(`../public${art.url}`,import.meta.url))).size>1000,id);
 }
 for(const id of originalPlaceholders){assert.ok(cards[id]);assert.ok(cardArtwork(id).kind.startsWith('painted'),id);}
});

test('new paintings have unique valid atlas cells, including all six reward proxies',()=>{
 const seen=new Set();let count=0;
 for(const id of Object.keys(cards)){
  const art=cardArtwork(id);if(art.kind!=='painted-atlas')continue;count++;
  const r=art.region;assert.ok(r.x>=0&&r.y>=0&&r.width>0&&r.height>0&&r.x+r.width<=1&&r.y+r.height<=1);
  const key=JSON.stringify([art.url,r]);assert.ok(!seen.has(key),id);seen.add(key);
 }
 assert.equal(count,36);
 const rewards=Object.keys(cards).filter(id=>id.startsWith('trigger'));assert.equal(rewards.length,6);
 for(const id of rewards)assert.equal(cardArtwork(id).kind,'painted-atlas');
});

test('legacy crop metadata preserves source geometry and callers cannot mutate the registry',()=>{
 for(const id of Object.keys(cards)){
  const art=cardArtwork(id);if(art.kind!=='legacy-cropped')continue;
  const r=art.region;
  assert.ok(r.x>=0&&r.y>=0&&r.width>0&&r.height>0&&r.x+r.width<=1&&r.y+r.height<=1,id);
  assert.equal(art.aspectRatio,16/9*r.width/r.height,`${id}: source geometry must not stretch`);
 }
 const a=cardArtwork('dragonRain');a.region.x=99;assert.equal(cardArtwork('dragonRain').region.x,0);
 assert.equal(cardArtwork('unknown-test-only').fallback,true);
});

test('R13 P1 paintings retain unique rows and native source proportions',async()=>{
 const seen=new Set();
 for(const id of ['thunderCharm','fireRite','bloodOath']){
  const a=cardArtwork(id),r=a.region,bytes=await readFile(new URL(`../public${a.url}`,import.meta.url));
  assert.equal(a.kind,'painted-polish-atlas');assert.equal(a.fallback,false);
  assert.equal(bytes.subarray(1,4).toString(),'PNG');
  const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20);
  assert.ok(w*r.width>=900&&h*r.height>=500,'new source detail, not a small thumbnail');
  assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=1&&r.y+r.height<=1);
  assert.ok(Math.abs(a.aspectRatio-(w*r.width)/(h*r.height))<1e-9,'no stretched painting');
  const key=JSON.stringify([a.url,r]);assert.ok(!seen.has(key));seen.add(key);
 }
 assert.equal(seen.size,3);
});
