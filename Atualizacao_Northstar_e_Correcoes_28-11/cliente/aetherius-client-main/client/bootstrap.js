/* Aetherius local Skyrim Platform CEF bootstrap. GPL-3.0. */
(function (root) {
  'use strict';

  function send(...args) {
    const platform = root.skyrimPlatform;
    if (typeof platform?.sendMessage !== 'function') return false;
    platform.sendMessage(...args);
    return true;
  }

  const pageId = Date.now() + ':' + Math.random();
  let readyTimer;
  root.__aetheriusFrontLoadedAck = id => {
    if (id === pageId) clearTimeout(readyTimer);
  };

  function ready() {
    readyTimer = setTimeout(ready, 1000);
    send('front-loaded', pageId);
  }

  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();

  root.addEventListener('keydown', event => {
    if (event.repeat || event.defaultPrevented || !['Escape', 'F1', 'F2', 'F6'].includes(event.key)) return;
    const critical = root.document.querySelector('#access-revoked.visible, #server-down.visible, #aetherius-widgets:not(:empty)');
    if (critical && event.key !== 'F1') return;
    if (send('aetherius::browser-shortcut', event.key)) event.preventDefault();
  });
})(window);
