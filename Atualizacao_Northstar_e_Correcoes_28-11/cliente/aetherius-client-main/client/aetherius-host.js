(function () {
  'use strict';

  // Skyrim Platform repeats CHAR without another keydown. Allow at most one
  // insertion per Space press, even if the native keyup was lost.
  let spaceDown = null;
  let spaceChar = null;
  const editable = element => element instanceof HTMLElement &&
    (element.isContentEditable || element instanceof HTMLTextAreaElement ||
      (element instanceof HTMLInputElement && ['text', 'search', 'email', 'url', 'tel', 'password'].includes(element.type)));
  const space = event => event.key === ' ' || event.code === 'Space';
  function resetSpace() { spaceDown = spaceChar = null; }
  document.addEventListener('focusin', resetSpace, true);
  document.addEventListener('focusout', resetSpace, true);
  document.addEventListener('keydown', event => {
    resetSpace();
    if (space(event) && !event.repeat) spaceDown = event.target;
    if (space(event) && event.repeat && editable(event.target)) event.preventDefault();
  }, true);
  document.addEventListener('keyup', event => { if (space(event)) resetSpace(); }, true);
  window.addEventListener('blur', resetSpace);
  window.addEventListener('skymp5-client:browserUnfocused', resetSpace);
  document.addEventListener('keypress', event => {
    if (!space(event) && event.charCode !== 32) return;
    const accepted = spaceDown === event.target && !event.repeat;
    resetSpace();
    if (accepted) spaceChar = event.target;
    else event.preventDefault();
  }, true);
  document.addEventListener('beforeinput', event => {
    if (event.inputType !== 'insertText' || event.data !== ' ' || event.isComposing) return;
    if (event.target !== spaceChar && event.target !== spaceDown) event.preventDefault();
    resetSpace();
  }, true);

  const channel = 'aetherius-cef-host';
  const pages = {
    main: ['index.html', 'index.html?fixtures'],
    hud: ['hud.html'],
    loading: ['loading.html'],
    chargen: ['chargen.html']
  };
  const commands = {
    main: ['aetheriusUiSend', 'aetheriusUiSetFocus', 'aetheriusUiVisual'],
    chargen: ['aetheriusChargen']
  };

  if (window.parent !== window) {
    const page = location.pathname.split('/').pop() + location.search;
    const view = Object.keys(pages).find(name => pages[name].includes(page));
    const token = location.hash.slice(1);
    if (!view || !/^[0-9a-f]{32}$/.test(token)) return;

    const { port1, port2 } = new MessageChannel();
    for (const name of commands[view] || []) {
      window[name] = arg => port1.postMessage({ name, arg });
    }
    port1.onmessage = ({ data }) => {
      if (data?.op === 'exec' && typeof data.script === 'string') (0, eval)(data.script);
    };
    window.addEventListener('DOMContentLoaded', () => {
      window.parent.postMessage({ channel, op: 'ready', token }, '*', [port2]);
    }, { once: true });
    return;
  }

  const views = new Map();
  // The top-level dialogs start at z-index 9000.
  const layers = { hud: 10, main: 20, chargen: 30, loading: 40 };
  const sandbox = 'allow-scripts allow-same-origin';
  const deferred = [];
  const isolationTimeout = 5000;
  let isolation;
  let cancelIsolationCheck;
  let isolationWarning;

  function showIsolationWarning() {
    if (!isolationWarning) {
      const warning = document.createElement('div');
      warning.id = 'aetherius-isolation-warning';
      warning.setAttribute('role', 'alert');
      warning.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);max-width:calc(100vw - 32px);z-index:2000;padding:12px 16px;background:#171717;color:#fff;border:1px solid #edbb76;font:16px/1.4 sans-serif;pointer-events:none';
      warning.textContent = 'A interface do Aetherius não pôde iniciar com segurança. Atualize ou repare o renderer do Skyrim Platform pelo launcher.';
      isolationWarning = warning;
      document.body.appendChild(warning);
    }
    send('aetheriusHostIsolationWarning', true);
  }

  function finishIsolation(isolated) {
    cancelIsolationCheck?.();
    cancelIsolationCheck = undefined;
    isolation = isolated;
    const queued = deferred.splice(0);
    if (!isolated) {
      showIsolationWarning();
      console.error('Aetherius UI: o CEF não isolou os arquivos das views.');
      return;
    }
    if (isolationWarning) {
      isolationWarning.remove();
      isolationWarning = undefined;
      send('aetheriusHostIsolationWarning', false);
    }
    for (const args of queued) window.__aetheriusHost.handle(...args);
  }

  // Chromium gives separate file documents unique security origins. Retaining
  // the document's file privileges lets the view load its local assets.
  function verifyIsolation() {
    if (isolation !== undefined || !document.body) return;
    cancelIsolationCheck?.();
    if (location.protocol !== 'file:') {
      finishIsolation(false);
      return;
    }
    if (window.skyrimPlatform?.isolatedFrames !== true) {
      showIsolationWarning();
      const timeout = setTimeout(verifyIsolation, isolationTimeout);
      cancelIsolationCheck = () => clearTimeout(timeout);
      return;
    }
    const probe = document.createElement('iframe');
    probe.hidden = true;
    probe.setAttribute('sandbox', sandbox);
    probe.src = './aetheriusui/isolation.html';
    const onProbe = event => {
      if (event.source !== probe.contentWindow || event.data?.channel !== channel ||
          event.data.op !== 'isolation' || typeof event.data.isolated !== 'boolean') return;
      finishIsolation(event.origin === 'null' && event.data.isolated);
    };
    const timeout = setTimeout(() => {
      showIsolationWarning();
      verifyIsolation();
    }, isolationTimeout);
    cancelIsolationCheck = () => {
      clearTimeout(timeout);
      window.removeEventListener('message', onProbe);
      probe.remove();
    };
    window.addEventListener('message', onProbe);
    document.body.appendChild(probe);
  }
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', verifyIsolation, { once: true });
  else verifyIsolation();

  function blockingDialogOpen() {
    return !!document.querySelector('#access-revoked.visible, #server-down.visible, #aetherius-admin:not([hidden]), #aetherius-residences:not([hidden]), #aetherius-widgets:not(:empty)');
  }

  function send(...args) {
    window.skyrimPlatform?.sendMessage?.(...args);
  }

  function remove(view) {
    const entry = views.get(view);
    if (entry) {
      entry.port?.close();
      entry.frame.remove();
    }
    views.delete(view);
  }

  window.__aetheriusHost = {
    handle(text, releaseFocus) {
      const message = JSON.parse(text);
      const { op, view, id, page } = message;
      if (isolation !== true) {
        if (op === 'clear') {
          deferred.length = 0;
          if (isolationWarning) send('aetheriusHostIsolationWarning', true);
          verifyIsolation();
        } else if (isolation === undefined && deferred.length < 512) {
          deferred.push([text, releaseFocus]);
        }
        return;
      }
      if (releaseFocus) {
        const owner = views.get(releaseFocus.view);
        const owned = owner?.id === releaseFocus.id && document.activeElement === owner.frame;
        send('aetheriusHostReleaseFocus', releaseFocus.ticket, owned && !blockingDialogOpen());
      }
      if (op === 'clear') {
        for (const key of views.keys()) remove(key);
        return;
      }
      if (op === 'create' && Object.prototype.hasOwnProperty.call(pages, view) && pages[view].includes(page)) {
        remove(view);
        const frame = document.createElement('iframe');
        const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
        frame.title = 'Aetherius ' + view;
        frame.setAttribute('sandbox', view === 'main' ? sandbox + ' allow-forms' : sandbox);
        frame.src = './aetheriusui/' + page + '#' + token;
        frame.style.cssText = 'display:none;position:fixed;inset:0;width:100%;height:100%;border:0;background:transparent;z-index:' + (1000 + layers[view]);
        // Chromium paints an opaque canvas when the iframe and its document use different color schemes.
        frame.style.colorScheme = view === 'main' || view === 'hud' ? 'dark' : 'light';
        frame.style.pointerEvents = 'none';
        views.set(view, { id, frame, token, port: null, focused: false, pending: [] });
        document.body.appendChild(frame);
        return;
      }
      const entry = views.get(view);
      if (!entry || entry.id !== id) return;
      if (op === 'destroy') remove(view);
      else if (op === 'visible') {
        entry.frame.style.display = message.value ? 'block' : 'none';
        if (message.value && entry.focused) entry.frame.focus();
      } else if (op === 'focus') {
        entry.focused = message.value === true;
        resetSpace();
        entry.frame.style.pointerEvents = entry.focused ? 'auto' : 'none';
        if (entry.focused) entry.frame.focus();
        else entry.frame.blur();
      } else if (op === 'exec' && typeof message.script === 'string') {
        const packet = { op, script: message.script };
        if (entry.port) entry.port.postMessage(packet);
        else if (entry.pending.length < 128) entry.pending.push(packet);
      }
    }
  };

  window.addEventListener('message', event => {
    const message = event.data;
    const port = event.ports?.[0];
    if (event.origin !== 'null' || message?.channel !== channel || message.op !== 'ready' || !port) return;
    for (const [view, entry] of views) {
      if (event.source !== entry.frame.contentWindow || message.token !== entry.token || entry.port) continue;
      entry.port = port;
      port.onmessage = ({ data }) => {
        if (views.get(view) !== entry || !commands[view]?.includes(data?.name) || typeof data.arg !== 'string') return;
        if (view === 'main' || entry.focused) {
          send('aetheriusHost', view, entry.id, 'call', data.name, data.arg);
        }
      };
      for (const packet of entry.pending.splice(0)) port.postMessage(packet);
      send('aetheriusHost', view, entry.id, 'ready');
      return;
    }
    port.close();
  });
})();
