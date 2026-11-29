// Template Northstar: módulo CEF mínimo (aetheriusui). Copie, troque "exemplo" pelo id do seu sistema
// e siga docs/DESIGN.md. Tudo o que é estado de jogo vem do servidor por context.request; a tela só
// mostra o snapshot, envia intenções e exibe a resposta (inclusive o motivo da recusa).
(function () {
  'use strict';
  const ui = window.AetheriusUI;
  if (!ui) throw Error('Exemplo exige o CORE UI.');

  // Tradução local de códigos sem mensagem. A mensagem do servidor sempre tem prioridade.
  const ERROS = {
    insufficient_materials: 'Faltam materiais para esta receita.',
    rate_limited: 'Muitos pedidos seguidos. Aguarde um instante.'
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    // textContent, nunca innerHTML: nomes e mensagens vêm do servidor.
    if (text !== undefined) node.textContent = text;
    return node;
  }

  ui.registerModule({
    id: 'exemplo', label: 'EXEMPLO', version: '1.0.0',
    sdkMin: '1.0.0', sdkMaxExclusive: '2.0.0', rootRoute: '/exemplo', radialSlot: 12,
    assets: ['modules/exemplo/exemplo-module.js', 'modules/exemplo/exemplo-module.css'],
    capabilities: ['exemplo.read', 'exemplo.write'],
    mount(container, context) {
      let disposed = false, busy = false, model = null, selectedId = null;
      const current = () => !disposed && !context.signal.aborted;

      const root = el('div', 'ns-ex');
      const status = el('p', 'ns-ex-status', 'Consultando o servidor…');
      status.setAttribute('role', 'status');
      container.append(root);
      root.append(status);

      async function call(action, payload) {
        const result = await context.request('exemplo', action, payload);
        if (!current()) throw Error('Painel fechado.');
        if (!result?.ok) throw Object.assign(Error(result?.message || result?.error?.message || ''), { code: result?.code || result?.error?.code });
        return result;
      }

      function reasonOf(error, fallback) {
        return error?.message || ERROS[error?.code] || error?.code || fallback;
      }

      async function load() {
        if (!current() || busy) return;
        busy = true;
        root.setAttribute('aria-busy', 'true');
        try {
          model = (await call('snapshot', {})).model;
          if (!selectedId || !model.items.some(item => item.id === selectedId)) selectedId = model.items[0]?.id ?? null;
          render();
        } catch (error) {
          if (!current()) return;
          renderError(reasonOf(error, 'Não foi possível obter os dados agora.'));
        } finally {
          busy = false;
          root.removeAttribute('aria-busy');
        }
      }

      function renderError(message) {
        root.replaceChildren();
        const empty = el('div', 'ns-ex-empty');
        const text = el('p', 'ns-ex-feedback is-error', message);
        text.setAttribute('role', 'alert');
        const retry = el('button', 'ns-btn', 'Atualizar');
        retry.type = 'button';
        retry.addEventListener('click', load);
        empty.append(text, retry);
        root.append(empty);
      }

      function header() {
        const head = el('header', 'ns-ex-head');
        const copy = el('div', 'ns-ex-head-copy');
        copy.append(el('span', 'ns-kicker', model.kicker), el('h2', 'ns-ex-title', model.title), el('p', 'ns-ex-lead', model.description));
        const rank = el('div', 'ns-rank');
        const rankCopy = el('div', 'ns-rank-copy');
        const bar = el('progress');
        bar.max = 100; bar.value = model.rank.progress;
        bar.setAttribute('aria-label', 'Progresso no grau');
        rankCopy.append(el('strong', '', model.rank.name), bar, el('small', '', model.rank.caption));
        const diamond = el('div', 'ns-diamond');
        diamond.setAttribute('aria-label', 'Grau ' + model.rank.numeral);
        diamond.append(el('span', '', model.rank.numeral));
        const actions = el('div', 'ns-ex-head-actions');
        const refresh = el('button', 'ns-button-link', 'ATUALIZAR');
        refresh.type = 'button';
        refresh.addEventListener('click', load);
        actions.append(refresh);
        rank.append(rankCopy, diamond);
        head.append(copy, rank, actions);
        return head;
      }

      function list() {
        const col = el('div', 'ns-ex-col');
        col.append(el('h3', 'ns-col-title', 'RECEITAS'));
        const items = el('ul', 'ns-ex-list');
        items.setAttribute('role', 'listbox');
        items.setAttribute('aria-label', 'Receitas');
        for (const item of model.items) {
          const row = el('li', 'ns-ex-row');
          row.setAttribute('role', 'option');
          row.tabIndex = item.id === selectedId ? 0 : -1;
          row.setAttribute('aria-selected', String(item.id === selectedId));
          row.append(el('span', 'ns-ex-row-name', item.name), el('span', 'ns-ex-row-detail', item.type));
          row.addEventListener('click', () => { selectedId = item.id; render(); });
          row.addEventListener('keydown', event => {
            const index = model.items.indexOf(item);
            const next = event.key === 'ArrowDown' ? model.items[index + 1] : event.key === 'ArrowUp' ? model.items[index - 1] : null;
            if (!next) return;
            event.preventDefault();
            selectedId = next.id;
            render();
            root.querySelector('[aria-selected="true"]')?.focus();
          });
          items.append(row);
        }
        col.append(items);
        return col;
      }

      function side(item) {
        const col = el('div', 'ns-ex-col ns-ex-side');
        col.append(el('h3', 'ns-col-title ns-rule', 'REQUISITOS'));
        const reqs = el('ul', 'ns-req-list');
        for (const req of item.requirements) {
          const ok = req.have >= req.need;
          const li = el('li');
          const amount = el('strong', ok ? 'is-ready' : 'is-missing', req.have + ' / ' + req.need);
          amount.setAttribute('aria-label', ok ? 'Suficiente' : 'Faltam ' + (req.need - req.have));
          li.append(el('span', 'ns-req-name', req.name), amount);
          reqs.append(li);
        }
        col.append(reqs);

        col.append(el('h3', 'ns-col-title ns-rule', 'RESULTADO'));
        const result = el('div', 'ns-result');
        const copy = el('div');
        copy.append(el('strong', '', item.name), el('small', '', item.type));
        result.append(copy, el('span', 'ns-badge', 'TIER ' + item.tier));
        col.append(result);

        const label = el('label', 'ns-field');
        label.append(el('span', '', 'Observação'));
        const note = el('input');
        note.type = 'text'; note.maxLength = 120; note.placeholder = 'Opcional, até 120 caracteres';
        label.append(note);
        col.append(label);

        const missing = item.requirements.some(req => req.have < req.need);
        const confirm = el('button', 'ns-btn is-primary', 'Iniciar Fabricação');
        confirm.type = 'button';
        confirm.disabled = missing;
        const hint = el('p', 'ns-ex-hint', missing ? 'Prepare todos os requisitos para começar.' : 'O servidor confirma materiais e resultado.');
        const feedback = el('p', 'ns-ex-feedback');
        feedback.setAttribute('role', 'status');
        confirm.addEventListener('click', async () => {
          if (busy) return;
          busy = true;
          confirm.disabled = true;
          confirm.textContent = 'Enviando…';
          feedback.className = 'ns-ex-feedback';
          feedback.setAttribute('role', 'status');
          feedback.textContent = '';
          try {
            const result = await call('confirm', { id: item.id, note: note.value.trim() });
            feedback.textContent = result.message || 'Pedido confirmado pelo servidor.';
          } catch (error) {
            if (!current()) return;
            feedback.className = 'ns-ex-feedback is-error';
            feedback.setAttribute('role', 'alert');
            feedback.textContent = reasonOf(error, 'Não foi possível concluir agora. Clique em Atualizar para consultar o servidor.');
          } finally {
            busy = false;
            if (current()) { confirm.disabled = missing; confirm.textContent = 'Iniciar Fabricação'; }
          }
        });
        col.append(confirm, hint, feedback);
        return col;
      }

      function render() {
        if (!current()) return;
        root.replaceChildren();
        if (!model.items.length) {
          const empty = el('div', 'ns-ex-empty');
          empty.append(el('h3', '', 'Nenhuma receita'), el('p', '', 'Interaja com uma bancada para ver as receitas.'));
          root.append(header(), empty);
          return;
        }
        const item = model.items.find(entry => entry.id === selectedId);
        const columns = el('div', 'ns-ex-columns');
        columns.append(list(), side(item));
        root.append(header(), columns);
      }

      function unmount() {
        if (disposed) return;
        disposed = true;
        context.signal.removeEventListener('abort', unmount);
        root.remove();
      }
      context.signal.addEventListener('abort', unmount, { once: true });
      load();
      return { unmount };
    }
  });
})();
