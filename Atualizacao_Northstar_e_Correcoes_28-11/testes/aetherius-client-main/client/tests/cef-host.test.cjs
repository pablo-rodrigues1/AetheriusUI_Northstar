const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const hostSource = fs.readFileSync(path.join(__dirname, '../aetherius-host.js'), 'utf8');
const bootstrapSource = fs.readFileSync(path.join(__dirname, '../bootstrap.js'), 'utf8');

function setup(isolatedFrames = true) {
  const handlers = new Set();
  const messages = [];
  const frames = [];
  const warnings = [];
  const timers = new Map();
  let nextTimer = 0;
  let critical = false;
  const window = {
    skyrimPlatform: { isolatedFrames, sendMessage: (...args) => messages.push(args) },
    addEventListener: (_, handler) => handlers.add(handler),
    removeEventListener: (_, handler) => handlers.delete(handler)
  };
  window.parent = window;
  const document = {
    readyState: 'complete',
    querySelector: () => critical,
    createElement(tagName) {
      return {
        tagName,
        style: {},
        contentWindow: {},
        setAttribute(name, value) { this[name] = value; },
        remove() { this.removed = true; },
        focus() { document.activeElement = this; },
        blur() { if (document.activeElement === this) document.activeElement = null; }
      };
    },
    body: { appendChild: element => (element.tagName === 'iframe' ? frames : warnings).push(element) }
  };
  vm.runInNewContext(hostSource, {
    window, document, crypto: webcrypto, location: { protocol: 'file:' },
    setTimeout(fn) { timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    console: { error() {} }
  });
  const handle = (op, options = {}, release) => window.__aetheriusHost.handle(JSON.stringify({ op, ...options }), release);
  const from = (source, op, options = {}, ports = [], origin = 'null') => {
    for (const handler of [...handlers]) {
      handler({ source, origin, ports, data: { channel: 'aetherius-cef-host', op, ...options } });
    }
  };
  const verify = (allowed = true, frame = frames.at(-1)) => from(frame.contentWindow, 'isolation', { isolated: allowed });
  const timeout = () => {
    const [[id, fn]] = timers;
    timers.delete(id);
    fn();
  };
  const connect = (frame, { source = frame.contentWindow, token = frame.src.split('#')[1], origin } = {}) => {
    const delivered = [];
    const port = { postMessage: packet => delivered.push(packet), close() { this.closed = true; } };
    from(source, 'ready', { token }, [port], origin);
    return { delivered, port, call: (name, arg) => port.onmessage({ data: { name, arg } }) };
  };
  return {
    frames, warnings, timers, messages, handle, verify, connect, timeout,
    enableIsolation: () => { window.skyrimPlatform.isolatedFrames = true; },
    setCritical: value => { critical = value; }
  };
}

test('waits for the file origin check and rejects renderers without isolation', () => {
  for (const [hasMarker, passes] of [[false, false], [true, false], [true, true]]) {
    const { frames, warnings, timers, handle, verify } = setup(hasMarker);
    handle('create', { view: 'main', id: 1, page: 'index.html' });
    assert.equal(frames.length, Number(hasMarker));
    if (hasMarker) verify(passes);
    assert.equal(frames.filter(frame => !frame.removed).length, Number(passes));
    assert.equal(warnings.length, Number(!passes));
    if (warnings.length) assert.match(warnings[0].textContent, /renderer do Skyrim Platform/);
    assert.equal(timers.size, Number(!hasMarker));
    if (hasMarker && !passes) {
      handle('clear');
      assert.equal(frames.length, 1);
      assert.equal(timers.size, 0);
    }
  }
});

test('a timed-out isolation probe retries, delivers the queue and clears the warning', () => {
  const { frames, warnings, timers, messages, handle, verify, timeout } = setup();
  const first = frames[0];
  handle('create', { view: 'main', id: 1, page: 'index.html' });
  timeout();
  assert.equal(first.removed, true);
  assert.equal(frames.length, 2);
  assert.equal(warnings[0].role, 'alert');
  verify(false, first);
  assert.equal(timers.size, 1);
  verify();
  assert.equal(frames.at(-1).title, 'Aetherius main');
  assert.equal(warnings[0].removed, true);
  assert.equal(timers.size, 0);
  assert.deepEqual(messages, [
    ['aetheriusHostIsolationWarning', true],
    ['aetheriusHostIsolationWarning', false]
  ]);
});

test('reset immediately retries isolation and discards the pre-reset commands', () => {
  const { frames, warnings, timers, handle, verify, enableIsolation } = setup(false);
  handle('create', { view: 'main', id: 1, page: 'index.html' });
  enableIsolation();
  handle('clear');
  handle('create', { view: 'chargen', id: 2, page: 'chargen.html' });
  assert.equal(timers.size, 1);
  verify();
  assert.deepEqual(frames.filter(frame => !frame.removed).map(frame => frame.title), ['Aetherius chargen']);
  assert.equal(warnings[0].removed, true);
});

test('binds a document port and routes only the commands allowed for its view', () => {
  const { frames, messages, handle, verify, connect } = setup();
  verify();
  handle('create', { view: 'main', id: 1, page: 'https://example.org/' });
  assert.equal(frames.length, 1);
  handle('create', { view: 'main', id: 1, page: 'index.html' });
  handle('create', { view: 'chargen', id: 2, page: 'chargen.html' });
  const [, main, chargen] = frames;
  assert.match(main.sandbox, /allow-forms/);
  assert.doesNotMatch(chargen.sandbox, /allow-forms/);
  handle('exec', { view: 'main', id: 1, script: 'applyState()' });
  assert.equal(connect(main, { source: {} }).port.closed, true);
  assert.equal(connect(main, { origin: 'https://example.org' }).delivered.length, 0);
  assert.equal(connect(main, { token: 'wrong' }).port.closed, true);
  const a = connect(main);
  const b = connect(chargen);
  assert.equal(a.delivered[0].script, 'applyState()');
  a.call('aetheriusUiSetFocus', 'true');
  a.call('aetheriusChargen', '{}');
  b.call('aetheriusChargen', '{}');
  handle('focus', { view: 'chargen', id: 2, value: true });
  b.call('aetheriusUiSend', '{}');
  b.call('aetheriusChargen', '{"type":"sound"}');
  handle('create', { view: 'main', id: 3, page: 'index.html' });
  a.call('aetheriusUiSend', '{}');
  assert.equal(a.port.closed, true);
  assert.deepEqual(messages, [
    ['aetheriusHost', 'main', 1, 'ready'],
    ['aetheriusHost', 'chargen', 2, 'ready'],
    ['aetheriusHost', 'main', 1, 'call', 'aetheriusUiSetFocus', 'true'],
    ['aetheriusHost', 'chargen', 2, 'call', 'aetheriusChargen', '{"type":"sound"}']
  ]);
});

test('releases browser focus only for the active iframe with no critical dialog', () => {
  const { messages, handle, verify, setCritical } = setup();
  verify();
  handle('create', { view: 'main', id: 1, page: 'index.html' });
  handle('create', { view: 'chargen', id: 2, page: 'chargen.html' });
  handle('focus', { view: 'main', id: 1, value: true });
  handle('focus', { view: 'chargen', id: 2, value: false }, { view: 'chargen', id: 2, ticket: 1 });
  setCritical(true);
  handle('focus', { view: 'main', id: 1, value: false }, { view: 'main', id: 1, ticket: 2 });
  setCritical(false);
  handle('focus', { view: 'main', id: 1, value: true });
  handle('destroy', { view: 'main', id: 1 }, { view: 'main', id: 1, ticket: 3 });
  assert.deepEqual(messages, [
    ['aetheriusHostReleaseFocus', 1, false],
    ['aetheriusHostReleaseFocus', 2, false],
    ['aetheriusHostReleaseFocus', 3, true]
  ]);
});

test('matches the embedded documents’ color schemes to preserve canvas transparency', () => {
  const { frames, handle, verify } = setup();
  verify();
  for (const [view, page, scheme] of [
    ['main', 'index.html', 'dark'],
    ['hud', 'hud.html', 'dark'],
    ['chargen', 'chargen.html', 'light'],
    ['loading', 'loading.html', 'light']
  ]) {
    handle('create', { view, id: 1, page });
    assert.equal(frames.at(-1).style.colorScheme, scheme);
  }
});

test('retries front-loaded until the current page is acknowledged', () => {
  const messages = [];
  const timers = new Map();
  let nextTimer = 0;
  const window = { document: { readyState: 'complete' }, addEventListener() {} };
  vm.runInNewContext(bootstrapSource, {
    window,
    setTimeout(fn) { timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout(id) { timers.delete(id); }
  });
  const tick = () => {
    const [[id, fn]] = timers;
    timers.delete(id);
    fn();
  };
  window.skyrimPlatform = { sendMessage: (...args) => messages.push(args) };
  tick();
  window.__aetheriusFrontLoadedAck('another-page');
  tick();
  assert.equal(messages[0][0], 'front-loaded');
  assert.deepEqual(messages[1], messages[0]);
  window.__aetheriusFrontLoadedAck(messages[0][1]);
  assert.equal(timers.size, 0);
});
