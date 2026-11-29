'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const client = require('../src/client');
const { install } = require('../src');

function fixture({ removeOnUnequip = false, autoDraw = true } = {}) {
  let time = 10000, menu = true;
  const handlers = new Map(), hooks = [], messages = [], events = [], actors = new Map();
  function actor(id) {
    const value = { id, nodes: new Map(), faction: false, loaded: true, dead: false,
      getFormID: () => id, getAngleZ: () => 0, getAngleX: () => 0, getAngleY: () => 0,
      getPositionZ: () => 0, isDead() { return this.dead; }, is3DLoaded() { return this.loaded; },
      isSwimming: () => false, isOnMount: () => false, isWeaponDrawn: () => false,
      getAnimationVariableBool: () => false,
      setFactionRank() { this.faction = true; }, removeFromFaction() { this.faction = false; } };
    actors.set(id, value); return value;
  }
  const player = actor(0x14), remote = actor(100);
  const controls = { move: true, fight: true, sneak: true };
  const sp = { storage: { aetheriusInventoryOpen: true, get aetheriusUiFocused() { return menu; } },
    on(name, fn) { const list = handlers.get(name) || []; list.push(fn); handlers.set(name, list); },
    once(name, fn) { if (name === 'tick') fn(); },
    hooks: { sendAnimationEvent: { add: hook => hooks.push(hook) } },
    Actor: { from: a => a || null }, ObjectReference: { from: () => null }, Faction: { from: f => f },
    Game: { getPlayer: () => player, getFormEx: id => actors.get(id), getFormFromFile: () => ({}),
      isMovementControlsEnabled: () => controls.move, isFightingControlsEnabled: () => controls.fight,
      isSneakingControlsEnabled: () => controls.sneak,
      disablePlayerControls() { controls.move = controls.fight = controls.sneak = false; },
      enablePlayerControls(move, fight, _camera, _looking, sneak) { Object.assign(controls, { move, fight, sneak }); } },
    Ui: { isMenuOpen: () => false },
    NetImmerse: { hasNode: (a, name, first) => name === 'SkyInventoryHandFit' && a.nodes.has(first),
      setNodeScale: (a, name, scale, first) => { assert.equal(name, 'SkyInventoryHandFit'); a.nodes.set(first, scale); } },
    Debug: { sendAnimationEvent(a, name) {
      const e = { selfId: a.id, animEventName: name, animationSucceeded: true };
      hooks.forEach(h => h.enter(e)); events.push([a.id, name]);
      if (name === 'OffsetFlowerBasketStart' && autoDraw) { a.nodes.set(false, 1); a.nodes.set(true, 1); }
      if (name === 'AnimObjectUnequip' && removeOnUnequip) a.nodes.clear();
      hooks.forEach(h => h.leave(e));
    } }
  };
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [time])); } static now() { return time; } }
  const context = vm.createContext({ ctx: { sp, sendEvent: value => messages.push(value) }, Date: Clock });
  vm.runInContext(client.input, context);
  function step(ms = 100) { time += ms; for (const fn of handlers.get('update') || []) fn(); }
  function open() { sp.storage.aetheriusInventoryOpen = true; menu = true; step(); step(); step(); }
  function close() { sp.storage.aetheriusInventoryOpen = false; menu = false; step(); }
  function neighbor(value) { context.ctx.refr = remote; context.ctx.value = value; vm.runInContext(client.neighbor, context); }
  return { sp, player, remote, controls, events, messages, hooks, step, open, close, neighbor,
    emit: name => { for (const fn of handlers.get(name) || []) fn(); },
    reload: () => vm.runInContext(client.input, context),
    focus: value => { menu = value; }, snapshot: () => sp.storage.skyInventoryVisual.snapshot() };
}

test('explicit close hides a prop whose native unload has not completed, releases controls and publishes false immediately', () => {
  const f = fixture(); f.open();
  assert.equal(f.player.nodes.get(false), 1); assert.equal(f.controls.move, false);
  f.close();
  assert.equal(f.player.nodes.get(false), 0); assert.equal(f.player.nodes.get(true), 0);
  assert.equal(f.player.faction, false); assert.equal(f.controls.move, true);
  assert.equal(f.messages.at(-1), false);
  assert.equal(f.snapshot()[0].applied, false);
});

test('a late graph attachment and a rebuilt 3D stay hidden after closing; retries are bounded', () => {
  const f = fixture({ autoDraw: false }); f.open(); f.close();
  f.player.nodes.set(false, 1); f.player.nodes.set(true, 1); f.step();
  assert.equal(f.player.nodes.get(false), 0); assert.equal(f.player.nodes.get(true), 0);
  for (let n = 0; n < 80; n++) f.step();
  const count = f.events.filter(([, e]) => e === 'AnimObjectUnequip').length;
  assert.ok(count <= 4, 'one initial unload plus three retries');
  f.player.nodes.set(false, 1); f.step(); assert.equal(f.player.nodes.get(false), 0);
  assert.equal(f.events.filter(([, e]) => e === 'AnimObjectUnequip').length, count);
});

test('external animation handoff hides only our prop and does not reset or unload the new animation', () => {
  const f = fixture(); f.open(); const start = f.events.length;
  f.sp.Debug.sendAnimationEvent(f.player, 'DrinkPotionStart'); f.step();
  assert.equal(f.player.nodes.get(false), 0);
  for (let n = 0; n < 15; n++) f.step();
  assert.deepEqual(f.events.slice(start).map(([, e]) => e), ['DrinkPotionStart']);
  assert.equal(f.messages.at(-1), false); assert.equal(f.controls.move, true);
});

test('a new action during normal close cancels generic cleanup retries', () => {
  const f = fixture(); f.open(); f.close(); const start = f.events.length;
  f.sp.Debug.sendAnimationEvent(f.player, 'IdleSitStart');
  for (let n = 0; n < 10; n++) f.step();
  assert.deepEqual(f.events.slice(start).map(([, e]) => e), ['IdleSitStart']);
  assert.equal(f.player.nodes.get(false), 0);
});

test('reopening restores our hidden node and rapid close/open does not leave controls locked', () => {
  const f = fixture(); f.open(); f.close(); f.open();
  assert.equal(f.player.nodes.get(false), 1); assert.equal(f.player.faction, true);
  f.close(); assert.equal(f.player.nodes.get(false), 0); assert.equal(f.controls.move, true);
});

test('remote close and a late remote prop attachment are cleaned without local control changes', () => {
  const f = fixture(); f.sp.storage.aetheriusInventoryOpen = false;
  f.neighbor(true); f.step(); f.step(); assert.equal(f.remote.nodes.get(false), 1);
  f.neighbor(false); f.step(); assert.equal(f.remote.nodes.get(false), 0);
  f.remote.nodes.set(false, 1); f.step(); assert.equal(f.remote.nodes.get(false), 0);
  assert.equal(f.controls.move, true); assert.equal(f.remote.faction, false);
});

test('remote timeout and unloading/reloading the actor do not restore the bag', () => {
  const f = fixture(); f.sp.storage.aetheriusInventoryOpen = false;
  f.neighbor(true); f.step(); f.step(); f.remote.loaded = false; f.step();
  f.remote.loaded = true; f.remote.nodes.set(false, 1); f.step(4600);
  assert.equal(f.remote.nodes.get(false), 0); assert.equal(f.remote.faction, false);
});

test('loadGame clears the pose but keeps the late-attachment guard', () => {
  const f = fixture(); f.open(); f.emit('loadGame');
  assert.equal(f.sp.storage.aetheriusInventoryOpen, false);
  f.player.nodes.set(false, 1); f.step();
  assert.equal(f.player.nodes.get(false), 0); assert.equal(f.controls.move, true);
});

test('transient native focus menu rebuild keeps an open inventory pose', () => {
  const f = fixture(); f.open(); f.focus(false); f.step(100); f.focus(true); f.step(100);
  assert.equal(f.player.nodes.get(false), 1); assert.equal(f.player.faction, true);
  assert.equal(f.messages.at(-1), true);
});

test('reloading the input script reuses the visual without duplicating animation hooks', () => {
  const f = fixture(); f.open(); const visual = f.sp.storage.skyInventoryVisual; f.reload();
  assert.equal(f.sp.storage.skyInventoryVisual, visual); assert.equal(f.hooks.length, 1); f.open();
  assert.equal(f.player.nodes.get(false), 1); f.close();
  assert.equal(f.player.nodes.get(false), 0); assert.equal(f.controls.move, true);
  assert.equal(f.messages.at(-1), false);
});

test('fresh closed remote state hides an old bag without unloading an unrelated animation', () => {
  const f = fixture(); f.sp.storage.aetheriusInventoryOpen = false;
  f.remote.nodes.set(false, 1); f.remote.faction = true; f.neighbor(false); f.step();
  assert.equal(f.remote.nodes.get(false), 0); assert.equal(f.remote.faction, false);
  assert.equal(f.events.length, 0);
});

test('death owns its control lock while inventory cleanup hides the bag', () => {
  const f = fixture(); f.open(); f.sp.storage.skyDeathInputState = { phase: 'DOWNED' }; f.step();
  assert.equal(f.player.nodes.get(false), 0); assert.equal(f.controls.move, false);
});

test('server accepts close even when opening heartbeats exhausted the rate budget', () => {
  const props = new Map(), writes = [];
  const mp = { get: (_id, name) => name === 'onlinePlayers' ? [10] : false,
    set: (id, name, value) => { props.set(id + name, value); writes.push(value); },
    makeProperty() {}, makeEventSource() {} };
  const api = install(mp, { now: () => 1000 });
  try {
    for (let n = 0; n < 12; n++) mp._skyInventoryMenu(10, true);
    assert.ok(api.stats.rateLimited > 0); assert.equal(props.get('10skyInventoryPose'), true);
    assert.equal(mp._skyInventoryMenu(10, false), true); assert.equal(props.get('10skyInventoryPose'), false);
    const count = writes.length; mp._skyInventoryMenu(10, false); assert.equal(writes.length, count);
  } finally { api.dispose(); }
});

// Aetherius (25/11): a mochila de outro jogador chega pelo sincronismo de animação depois do fechamento.
test('a replicated backpack start on a remote actor without an open inventory is removed on the next update', () => {
  const f = fixture();
  f.sp.Debug.sendAnimationEvent(f.remote, 'OffsetFlowerBasketStart'); // replay do SkyMP, sem linha aberta
  f.remote.faction = true;
  assert.equal(f.remote.nodes.get(false), 1);
  f.step();
  assert.equal(f.remote.nodes.get(false), 0); assert.equal(f.remote.nodes.get(true), 0);
  assert.equal(f.remote.faction, false);
  const after = f.events.filter(([id]) => id === f.remote.id).map(([, e]) => e);
  assert.deepEqual(after.slice(-2), ['AnimObjectUnequip', 'OffsetStop']);
});

test('a remote backpack whose inventory is open is not removed', () => {
  const f = fixture();
  f.neighbor(true); f.step(); f.step(); f.step();
  const before = f.events.filter(([id, e]) => id === f.remote.id && e === 'AnimObjectUnequip').length;
  f.sp.Debug.sendAnimationEvent(f.remote, 'OffsetFlowerBasketStart');
  f.step();
  assert.equal(f.events.filter(([id, e]) => id === f.remote.id && e === 'AnimObjectUnequip').length, before);
  assert.equal(f.remote.nodes.get(false), 1);
});
