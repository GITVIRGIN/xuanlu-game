import {heavenlySiegeText} from '../src/core/heavenly-siege.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const root = process.env.XUANLU_PROJECT_ROOT || fileURLToPath(new URL('../', import.meta.url));
const {difficultyLabel}=await import(pathToFileURL(resolve(root,'src/core/difficulties.js')).href);
const {styleLabel}=await import(pathToFileURL(resolve(root,'src/core/archetypes.js')).href);
const {styleInfo}=await import(pathToFileURL(resolve(root,'src/core/data.js')).href);
const gestureUrl = process.env.XUANLU_GESTURE_MODULE
  ? pathToFileURL(resolve(process.env.XUANLU_GESTURE_MODULE))
  : pathToFileURL(resolve(root, 'src/ui/cardGestures.js'));
const { attachCardDetailGesture } = await import(gestureUrl.href);
const { assetUrl } = await import(pathToFileURL(resolve(root, 'src/ui/assetPath.js')));
const { R5_MAP_STAGE_BACKGROUNDS, mapStageBackgroundForFloor } = await import(pathToFileURL(resolve(root, 'src/ui/uiR5Assets.js')));

// These are deterministic input and renderer unit tests, not browser/touch QA.
class InputTarget {
  listeners = new Map();
  isConnected = true;
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(handler);
  }
  removeEventListener(type, handler) { this.listeners.get(type)?.delete(handler); }
  emit(type, data = {}) {
    const event = { type, pointerId: 1, button: 0, isPrimary: true, clientX: 40, clientY: 40,
      target: this, defaultPrevented: false, stopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopImmediatePropagation() { this.stopped = true; }, ...data };
    for (const listener of [...(this.listeners.get(type) || [])]) {
      listener(event);
      if (event.stopped) break;
    }
    return event;
  }
  listenerCount() { return [...this.listeners.values()].reduce((n, set) => n + set.size, 0); }
}

function gesture(t) {
  const window = new InputTarget(), document = new InputTarget(), card = new InputTarget();
  document.hidden = false;
  const timers = new Map(); let now = 1000, serial = 0, opened = 0, suppressed = 0;
  window.setTimeout = (fn, delay) => { const id = ++serial; timers.set(id, { fn, at: now + delay }); return id; };
  window.clearTimeout = id => timers.delete(id);
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: window });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
  t.mock.method(Date, 'now', () => now);
  const dispose = attachCardDetailGesture(card, {
    onOpen: () => opened++, suppressClick: () => suppressed++,
  });
  t.after(() => {
    dispose();
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow); else delete globalThis.window;
    if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument); else delete globalThis.document;
  });
  return { window, document, card, dispose,
    get opened() { return opened; }, get suppressed() { return suppressed; },
    get pending() { return timers.size; },
    advance(ms = 600) { now += ms; for (const [id, task] of [...timers]) if (task.at <= now) { timers.delete(id); task.fn(); } },
    release(data) { card.emit('pointerup', data); window.emit('pointerup', data); },
  };
}

test('short click and keyboard activation do not open long-press details', t => {
  const g = gesture(t); g.card.emit('pointerdown'); g.advance(100); g.release(); g.advance();
  assert.equal(g.opened, 0); assert.equal(g.card.emit('click', { detail: 0 }).defaultPrevented, false);
});
test('stationary primary hold opens exactly once and suppresses its release click', t => {
  const g = gesture(t); g.card.emit('pointerdown'); g.advance(); g.advance();
  assert.equal(g.opened, 1); assert.equal(g.suppressed, 1);
  assert.equal(g.card.emit('click').defaultPrevented, true);
});
test('right click opens once with no delayed second popup', t => {
  const g = gesture(t); g.card.emit('pointerdown', { button: 2 });
  g.card.emit('contextmenu'); g.advance(); assert.equal(g.opened, 1);
});
test('dragging within the same card cancels long press', t => {
  const g = gesture(t); g.card.emit('pointerdown');
  g.window.emit('pointermove', { clientX: 70 }); g.advance(); assert.equal(g.opened, 0);
});
test('small finger jitter still permits deliberate long press', t => {
  const g = gesture(t); g.card.emit('pointerdown');
  g.window.emit('pointermove', { clientX: 44, clientY: 43 }); g.advance(); assert.equal(g.opened, 1);
});
for (const action of ['pointerleave', 'lostpointercapture', 'pointercancel', 'blur', 'pagehide', 'hidden']) {
  test(`${action} cancels an unfinished card gesture`, t => {
    const g = gesture(t); g.card.emit('pointerdown');
    if (action === 'hidden') { g.document.hidden = true; g.document.emit('visibilitychange'); }
    else if (['blur', 'pagehide'].includes(action)) g.window.emit(action);
    else { g.card.emit(action); g.window.emit(action); }
    g.advance(); assert.equal(g.opened, 0); assert.equal(g.pending, 0);
  });
}
test('a detached or disposed card cannot reopen stale details after rendering', t => {
  const g = gesture(t); g.card.emit('pointerdown'); g.card.isConnected = false;
  g.advance(); assert.equal(g.opened, 0);
  g.card.isConnected = true; g.card.emit('pointerdown'); g.dispose(); g.advance();
  assert.equal(g.opened, 0); assert.equal(g.card.listenerCount(), 0);
});
test('a secondary touch cannot start a new detail timer', t => {
  const g = gesture(t); g.card.emit('pointerdown', { isPrimary: false, pointerId: 2 });
  g.advance(); assert.equal(g.opened, 0);
});
test('release outside the card ends the gesture and removes temporary listeners', t => {
  const g = gesture(t); g.card.emit('pointerdown'); g.window.emit('pointerup'); g.advance();
  assert.equal(g.opened, 0); assert.equal(g.window.listenerCount(), 0);
  assert.equal(g.document.listenerCount(), 0);
});
test('an unrelated pointer release does not terminate the primary hold', t => {
  const g = gesture(t); g.card.emit('pointerdown'); g.window.emit('pointerup', { pointerId: 2 });
  g.advance(); assert.equal(g.opened, 1); assert.equal(g.window.listenerCount(), 0);
});
test('a native context menu after a handled hold does not open details twice', t => {
  const g = gesture(t); g.card.emit('pointerdown'); g.advance(); g.card.emit('contextmenu');
  assert.equal(g.opened, 1);
});

// Execute the actual five renderer functions with only their DOM/panel sinks
// stubbed. This catches bypassing assetUrl at a call site, not just its resolver.
const main = await readFile(resolve(root, 'src/app/main.js'), 'utf8');
function renderFunction(name) {
  const start = main.indexOf(`function ${name}(`);
  assert.ok(start >= 0);
  const end = main.indexOf('\n}', start);
  assert.ok(end > start);
  return main.slice(start, end + 2);
}
class View extends InputTarget {
  dataset = {};
  values = new Map();
  style = { setProperty: (key, value) => this.values.set(key, value) };
  append() {}
}
for (const [name, key] of [
  ['renderHome', 'stageGate'], ['renderMartialSelect', 'skyPlatform'],
  ['renderRoute', 'spiritSpring'], ['renderShop', 'mountainRoad'], ['renderGameOver', 'spiritSpring'],
]) {
  test(`${name} resolves its background from the embedded offline bundle`, () => {
    const old = globalThis.__XUANLU_EMBEDDED_ASSETS__;
    const url = R5_MAP_STAGE_BACKGROUNDS[key].url;
    globalThis.__XUANLU_EMBEDDED_ASSETS__ = { [url.replace(/^\//, '')]: 'data:image/png;base64,dGVzdA==' };
    try {
      const sink = () => new View();
      const context = { heavenlySiegeText, assetUrl, R5_MAP_STAGE_BACKGROUNDS, mapStageBackgroundForFloor, difficultyLabel,styleLabel,styleInfo,
        el: sink, button: sink, stat: sink, document: { createElement: sink },
        state: { run: { floor: 10, gold: 0, hp:72, maxHp:72, maxEnergy:3, deck:[], deckLimit:30, nodeChoices: [], shopStock: [] } },
        effectiveMaxEnergy: run => run.maxEnergy,
        renderDifficultyButtons: () => [], canShowTrueMartialEntry: () => false,
        renderCodex: sink, renderProgression: sink, renderRunPanel: sink,
        renderRouteNode: sink, renderShopItem: sink, renderRunSummary: sink, createCardArtwork: sink,
      };
      const view = runInNewContext(`${renderFunction(name)}\n${name}()`, context);
      assert.equal(view.values.get('--scene-art'), 'url("data:image/png;base64,dGVzdA==")');
    } finally {
      if (old === undefined) delete globalThis.__XUANLU_EMBEDDED_ASSETS__;
      else globalThis.__XUANLU_EMBEDDED_ASSETS__ = old;
    }
  });
}
