import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {enemies,trueMartialEnemies} from '../src/core/data.js';
import {enemyBattleArt,r5MissingEnemyIds,r5FallbackEnemyBattleUrl} from '../src/ui/uiR5Assets.js';

test('every playable enemy has intentional art; all True Martial identities use distinct regions',async()=>{
  const ids=[...Object.keys(enemies),...Object.keys(trueMartialEnemies)];
  assert.equal(ids.length,23);assert.deepEqual(r5MissingEnemyIds(ids),[]);
  const regions=new Set();
  for(const id of ids){
    const art=enemyBattleArt(id);assert.equal(art.fallback,false,id);
    const bytes=await readFile(new URL(`../public${art.url}`,import.meta.url));
    assert.equal(bytes.subarray(1,4).toString(),'PNG',id);
    if(trueMartialEnemies[id]){
      assert.ok(art.columns>1&&art.rows>1,id);
      assert.ok(art.column>=0&&art.column<art.columns&&art.row>=0&&art.row<art.rows,id);
      assert.equal(bytes.readUInt32BE(16)/art.columns,bytes.readUInt32BE(20)/art.rows,'square undistorted region');
      const region=`${art.url}:${art.column}:${art.row}`;assert.ok(!regions.has(region),`duplicate portrait ${id}`);regions.add(region);
    }else{
      assert.equal(art.url,`/assets/ui-r5/enemies/enemy_${id}_portrait.png`,'show the retained complete portrait');
      assert.equal(art.kind,'legacy-portrait');
      const original=await readFile(new URL(`../public/assets/ui-r5/enemies/enemy_${id}_battle.png`,import.meta.url));
      assert.equal(original.subarray(1,4).toString(),'PNG','original battle slice remains preserved');
    }
  }
  assert.equal(regions.size,12);
});

test('unknown or older enemy IDs still have a safe fallback',()=>{
  const art=enemyBattleArt('unknown-future-enemy');assert.equal(art.fallback,true);assert.equal(art.url,r5FallbackEnemyBattleUrl());
});
