import test from 'node:test';
import assert from 'node:assert/strict';
import {attachHandViewport} from '../src/ui/handView.js';

// Resource-lifetime tests with suspended rendering callbacks. These are not
// browser-memory measurements or a claim that a native Codex crash is fixed.
function environment(t) {
  const frames = new Map(), timers = new Map(), observed = new Set(), callbacks = [];
  let serial = 0;
  const globals = {
    window: {innerWidth: 390},
    getComputedStyle: () => ({scrollPaddingLeft: '0'}),
    matchMedia: () => ({matches: false}),
    requestAnimationFrame: fn => {frames.set(++serial, fn); return serial;},
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: fn => {timers.set(++serial, fn); return serial;},
    clearTimeout: id => timers.delete(id),
    ResizeObserver: class {
      constructor(callback) {this.callback = callback; callbacks.push(callback);}
      observe(target) {this.target = target; observed.add(this);}
      disconnect() {observed.delete(this); this.target = null;}
    },
  };
  for (const [key,value] of Object.entries(globals)) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {value, configurable: true, writable: true});
    t.after(() => {if (prior) Object.defineProperty(globalThis,key,prior); else delete globalThis[key];});
  }
  const frame = () => {for (const [id,fn] of [...frames]) {frames.delete(id); fn();}};
  const tick = () => {for (const [id,fn] of [...timers]) {timers.delete(id); fn();}};
  return {frames,timers,observed,callbacks,frame,tick};
}

function handView() {
  const listeners = new Map(), previous = {}, next = {}, hint = {};
  const controls = {querySelector: s => s.includes('previous') ? previous : next};
  const hand = {
    isConnected: true, scrollLeft: 0, scrollWidth: 800, clientWidth: 300,
    parentElement: {querySelector: () => controls},
    addEventListener(type,fn) {if (!listeners.has(type)) listeners.set(type,new Set()); listeners.get(type).add(fn);},
    removeEventListener(type,fn) {listeners.get(type)?.delete(fn);},
    getBoundingClientRect: () => ({left:0,right:300}),
    querySelectorAll: () => [0,250,500].map(left => ({getBoundingClientRect: () => ({left:left-hand.scrollLeft,right:left-hand.scrollLeft+220})})),
    scrollTo({left}) {this.scrollLeft = left; this.scrolls = (this.scrolls || 0) + 1;},
    emit(type,data={}) {for (const fn of [...(listeners.get(type)||[])]) fn(data);},
  };
  return {hand,hint,controls,previous,next,listenerCount: () => [...listeners.values()].reduce((n,set)=>n+set.size,0)};
}

test('rapid replacement releases each hand even when no resize or frame callback runs', t => {
  const env = environment(t);
  for (let i=0;i<5000;i++) {
    const view = handView(), dispose = attachHandViewport(view.hand,view.hint);
    view.hand.emit('scroll');
    view.hand.isConnected = false;
    dispose();
    assert.equal(env.observed.size,0);
    assert.equal(env.frames.size,0);
    assert.equal(env.timers.size,0);
    assert.equal(view.listenerCount(),0);
  }
});

test('late callbacks and repeated cleanup cannot update or scroll a disposed view', t => {
  const env = environment(t), view = handView();
  const dispose = attachHandViewport(view.hand,view.hint);
  view.hand.scrollLeft = 130; view.hand.emit('scroll');
  const lateFrame = [...env.frames.values()][0], lateTimer = [...env.timers.values()][0];
  dispose(); dispose();
  view.hint.textContent = 'replacement';
  lateFrame(); lateTimer(); env.callbacks[0]();
  assert.equal(view.hint.textContent,'replacement');
  assert.equal(view.hand.scrolls,undefined);
  assert.equal(view.listenerCount(),0);
});

test('current hand retains overflow hints and touch snap behavior', t => {
  const env = environment(t), view = handView();
  const dispose = attachHandViewport(view.hand,view.hint);
  env.frame();
  assert.equal(view.hint.textContent,'向左滑动 · 右侧还有 2 张');
  assert.equal(view.previous.disabled,true); assert.equal(view.next.disabled,false);
  view.hand.scrollLeft = 130; view.hand.emit('touchstart'); view.hand.emit('scroll'); env.tick();
  assert.equal(view.hand.scrollLeft,130);
  view.hand.emit('touchend',{touches:[]}); env.tick();
  assert.equal(view.hand.scrollLeft,250);
  view.hand.scrollLeft = 500; view.hand.emit('scroll');
  assert.equal(view.next.disabled,true);
  assert.equal(view.hint.textContent,'向右滑动 · 左侧还有 2 张');
  view.hand.scrollWidth = 300; env.callbacks[0]();
  assert.equal(view.hint.hidden,true); assert.equal(view.controls.hidden,true);
  dispose();
});
