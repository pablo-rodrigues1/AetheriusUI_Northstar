(function () {
  'use strict';
  const pending = new Map();
  let sequence = 0;
  function send(action, payload) {
    if (typeof window.aetheriusUiVisual !== 'function') throw new Error('Apresentação nativa indisponível fora do Skyrim.');
    window.aetheriusUiVisual(JSON.stringify(Object.assign({ action: action }, payload)));
  }
  function request(action, payload, signal) {
    if (signal?.aborted) return Promise.reject(new Error('Abertura cancelada.'));
    const requestId = 'visual-' + Date.now().toString(36) + '-' + (++sequence);
    return new Promise(function (resolve, reject) {
      if (pending.size >= 16) { reject(new Error('Apresentação nativa ocupada.')); return; }
      function cleanup() { clearTimeout(timer); pending.delete(requestId); signal?.removeEventListener('abort', cancel); }
      function cancel() { cleanup(); if (action === 'mapOpen') { try { send('mapCancel', { requestId: requestId }); } catch (_) {} } reject(new Error('Abertura cancelada.')); }
      const timer = setTimeout(function () { cancel(); }, 8000);
      signal?.addEventListener('abort', cancel, { once: true });
      pending.set(requestId, { commit: function () { signal?.removeEventListener('abort', cancel); }, resolve: function (value) { cleanup(); resolve(value); }, reject: function (error) { cleanup(); reject(error); } });
      try { send(action, Object.assign({ requestId: requestId }, payload)); } catch (error) { cleanup(); reject(error); }
    });
  }
  window.addEventListener('aetherius-native-visual', function (event) {
    const value = event.detail;
    if (!value || typeof value.requestId !== 'string') return;
    const waiter = pending.get(value.requestId);
    if (!waiter) return;
    if (value.ok === true && value.status === 'committed') { waiter.commit(); return; }
    if (value.ok !== true) waiter.reject(new Error(value.reason || 'Apresentação nativa indisponível.'));
    else waiter.resolve(value);
  });
  window.AetheriusNativePresentation = Object.freeze({ openMap: function (signal) { return request('mapOpen', {}, signal); } });
  window.AetheriusSpellDescription = Object.freeze({
    get available() { return typeof window.aetheriusUiVisual === 'function'; },
    read: function (key) {
      if (typeof key !== 'string' || !/^[0-9a-fA-F]{1,8}$/.test(key)) return Promise.reject(new Error('Feitiço inválido.'));
      return request('spellDescription', { key: key }).then(function (value) { return typeof value.description === 'string' ? value.description.slice(0, 2400) : ''; });
    }
  });
  window.AetheriusItemDescription = Object.freeze({
    get available() { return typeof window.aetheriusUiVisual === 'function'; },
    read: function (key, enchantmentKey) {
      if (typeof key !== 'string' || !/^[0-9a-fA-F]{1,8}$/.test(key) ||
          (enchantmentKey !== undefined && (typeof enchantmentKey !== 'string' || !/^[0-9a-fA-F]{1,8}$/.test(enchantmentKey))))
        return Promise.reject(new Error('Item ou encantamento inválido.'));
      return request('itemDescription', { key: key, enchantmentKey: enchantmentKey }).then(function (value) {
        return { description: typeof value.description === 'string' ? value.description.slice(0, 2400) : '',
          enchantmentDescription: typeof value.enchantmentDescription === 'string' ? value.enchantmentDescription.slice(0, 2400) : '' };
      });
    }
  });
  // Aetherius: efeitos ativos lidos do próprio jogo pela bridge (somente consulta).
  window.AetheriusActiveEffects = Object.freeze({
    get available() { return typeof window.aetheriusUiVisual === 'function'; },
    list: function () { return request('activeEffects', {}).then(function (value) { return Array.isArray(value.effects) ? value.effects : []; }); }
  });
  window.AetheriusInventoryPreview = Object.freeze({
    async show() { return { ready: false, reason: 'Prévia 3D indisponível no navegador CEF.' }; },
    rect() {},
    camera() {},
    hide() {},
    clear() {}
  });
}());
