import test from 'node:test';
import assert from 'node:assert/strict';
import {appBasePath,assetUrl} from '../src/ui/assetPath.js';
test('asset base follows the served module on root and GitHub project sites',()=>{
 for(const [moduleUrl,base]of [
  ['https://gitvirgin.github.io/xuanlu-game/src/ui/assetPath.js','/xuanlu-game/'],
  ['http://127.0.0.1:5173/src/ui/assetPath.js','/'],
  ['https://example.org/games/xuanlu/src/ui/assetPath.js?v=1','/games/xuanlu/']
 ])assert.equal(appBasePath(moduleUrl),base);
});
test('explicit deployment override preserves asset URLs and relative paths',()=>{
 const previous=globalThis.__DSG_BASE_PATH__;
 try{
  globalThis.__DSG_BASE_PATH__='/xuanlu-game';
  assert.equal(appBasePath('https://example.org/src/ui/assetPath.js'),'/xuanlu-game/');
  assert.equal(assetUrl('/assets/cards/a.png'),'/xuanlu-game/assets/cards/a.png');
  assert.equal(assetUrl('public/assets/a.png'),'/xuanlu-game/public/assets/a.png');
  assert.equal(assetUrl('../assets/a.png'),'../assets/a.png');
  assert.equal(assetUrl('https://example.org/a.png'),'https://example.org/a.png');
 }finally{if(previous===undefined)delete globalThis.__DSG_BASE_PATH__;else globalThis.__DSG_BASE_PATH__=previous;}
});
