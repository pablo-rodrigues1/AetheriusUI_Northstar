(function () {
  'use strict';
  const ui = window.AetheriusUI;
  if (!ui || typeof window.AetheriusHousesRender !== 'function') {
    throw Error('Casas exige o CORE UI e seu renderizador.');
  }
  ui.registerModule({
    id: 'house', label: 'CASAS', version: '1.0.0',
    sdkMin: '1.0.0', sdkMaxExclusive: '2.0.0', rootRoute: '/house', radialSlot: 10,
    assets: ['modules/house/house-render.js', 'modules/house/house-module.js', 'modules/house/house-module.css'],
    capabilities: ['house.read', 'house.write'],
    mount(container, context) {
      // Northstar (28/11): mesma moldura translúcida e paleta das telas de Classe aprovadas.
      const shell = document.getElementById('aetherius-shell');
      shell?.classList.add('is-house-workspace');
      const northstarTheme = Array.from(document.querySelectorAll('link[rel=stylesheet]')).find(link => /(?:^|\/)theme\.css(?:[?#]|$)/.test(link.getAttribute('href') || ''));
      const themeWasDisabled = northstarTheme?.disabled === true;
      if (northstarTheme) northstarTheme.disabled = true;
      container.classList.add('aetherius-house-module');
      const content = container.closest('.module-content');
      content?.classList.add('sh-core-content');
      const status = document.createElement('p');
      status.className = 'sh-core-status';
      status.setAttribute('role', 'status');
      status.textContent = 'Consultando sua Casa…';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Atualizar';
      retry.hidden = true;
      const root = document.createElement('div');
      root.id = 'skyhouses';
      container.append(status, retry, root);
      const view = {};
      let busy = false, disposed = false, timer;

      function current() { return !disposed && !context.signal.aborted; }
      async function call(action, payload) {
        if (!current()) throw Error('Painel fechado.');
        // The CORE SDK resolves the payload and rejects protocol errors.
        const result = await context.request('house', action, payload);
        if (!current()) throw Error('Painel fechado.');
        if (!result?.ok) throw Error(result?.error?.message || 'Casas temporariamente indisponíveis.');
        return result;
      }
      async function readModel(result) {
        if (result.model) return result.model;
        if (!Number.isSafeInteger(result.parts) || result.parts < 2 || result.parts > 512 ||
            typeof result.snapshotId !== 'string' || typeof result.part !== 'string') {
          throw Error('Resposta de Casas incompatível.');
        }
        const parts = [result.part];
        while (parts.length < result.parts) {
          const index = parts.length;
          const part = await call('snapshotPart', { snapshotId: result.snapshotId, index, limit: 3 });
          const following = part.following ?? [];
          if (part.snapshotId !== result.snapshotId || part.index !== index || typeof part.part !== 'string' ||
              !Array.isArray(following) || following.length > 2 || index + 1 + following.length > result.parts ||
              following.some(fragment => typeof fragment !== 'string')) {
            throw Error('A consulta mudou. Atualize o painel.');
          }
          parts.push(part.part, ...following);
        }
        return JSON.parse(parts.join(''));
      }
      async function load(action = 'snapshot', payload = {}) {
        if (!current() || busy) return;
        busy = true;
        clearTimeout(timer);
        root.inert = true;
        retry.disabled = true;
        try {
          const result = await call(action, payload);
          const model = await readModel(result);
          if (!current()) return;
          if (view.self !== model.self || view.house !== model.house?.id) {
            for (const key of Object.keys(view)) delete view[key];
          }
          view.self = model.self;
          view.house = model.house?.id;
          root.hidden = false;
          status.textContent = result.accepted === false && !model.notice ? 'Ação recusada. Aguarde e tente novamente.' : '';
          status.hidden = !status.textContent;
          retry.hidden = true;
          window.AetheriusHousesRender(model, { root, state: view, send, embedded: true });
        } catch (error) {
          if (!current()) return;
          root.hidden = true;
          status.hidden = false;
          status.textContent = error.message;
          retry.hidden = false;
        } finally {
          busy = false;
          root.inert = false;
          retry.disabled = false;
          if (current()) timer = setTimeout(() => load(), 8000);
        }
      }
      function send(action, data = {}) {
        if (!current()) return;
        if (action === 'close') { ui.nativeTab(); return; }
        void load('action', { action, data });
      }
      function unmount() {
        if (disposed) return;
        disposed = true;
        clearTimeout(timer);
        if (northstarTheme) northstarTheme.disabled = themeWasDisabled;
        shell?.classList.remove('is-house-workspace');
        content?.classList.remove('sh-core-content');
        container.replaceChildren();
        context.signal.removeEventListener('abort', unmount);
      }
      retry.onclick = () => load();
      context.signal.addEventListener('abort', unmount, { once: true });
      void load();
      return { unmount };
    }
  });
})();
