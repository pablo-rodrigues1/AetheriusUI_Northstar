/* Aetherius (06/11): tela de baú (baús, cestos e o saque do ferido do SkyDeath), no lugar do
   ContainerMenu do jogo. Quem move os itens é o cliente (containerControl.ts, moduleId 'container'),
   e o servidor valida cada item pelos ganchos do SkyMP. A página só desenha as listas.
   Aetherius (09/11): visual do inventário da UI CORE e prévia 3D do item selecionado no centro
   (AetheriusInventoryPreviewController, o mesmo renderer do inventário; o token vem no snapshot). */
(function () {
  'use strict';
  const root = document.getElementById('aetherius-container');
  if (!root || !window.AetheriusUI) return;

  const CATEGORY = { weapon: 'ARMA', ammo: 'MUNIÇÃO', armor: 'ARMADURA', potion: 'POÇÃO', food: 'COMIDA', poison: 'VENENO', ingredient: 'INGREDIENTE', book: 'LIVRO', scroll: 'PERGAMINHO', soulgem: 'GEMA DA ALMA', key: 'CHAVE', misc: 'DIVERSOS' };
  const PREVIEW_DELAY_MS = 120;
  const title = root.querySelector('.ct-title');
  const kind = root.querySelector('.ct-theirs .ct-kind');
  const weight = root.querySelector('.ct-weight');
  const banner = root.querySelector('.ct-owned');
  const lists = { container: root.querySelector('[data-list="container"]'), player: root.querySelector('[data-list="player"]') };
  const detail = root.querySelector('.ct-detail');
  const takeAll = root.querySelector('.ct-take-all');
  const toast = root.querySelector('.ct-toast');
  const itemDescriptions = new Map();
  let model = null, busy = false, open = false;
  let selected = null; // { side, id }
  let preview = null, previewTimer = 0, descriptionSeq = 0, detailKey = '';

  const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };
  const num = value => value === undefined || value === null || value === '' ? '—' : String(Math.round(Number(value) * 100) / 100).replace('.', ',');
  let toastTimer = 0;
  function notice(message, bad) {
    clearTimeout(toastTimer);
    toast.textContent = message || '';
    toast.className = 'ct-toast' + (message ? ' visible' : '') + (bad ? ' bad' : '');
    if (message) toastTimer = setTimeout(function () { toast.className = 'ct-toast'; }, 4000);
  }

  function previewController() {
    if (!preview && typeof window.AetheriusInventoryPreviewController === 'function') preview = new window.AetheriusInventoryPreviewController();
    return preview;
  }
  function hidePreview() { clearTimeout(previewTimer); if (preview) preview.hide(); }

  function request(action, payload) {
    if (busy) return Promise.resolve(null);
    busy = true;
    root.classList.add('is-busy');
    return window.AetheriusUI.request('container', action, payload || {}).then(function (result) {
      if (result && result.ok === false) notice(result.error && result.error.message || 'O baú não respondeu.', true);
      else if (result && result.ok) render(result);
      return result;
    }).catch(function (error) { notice(error && error.message || 'O baú não respondeu.', true); return null; })
      .finally(function () { busy = false; root.classList.remove('is-busy'); });
  }

  const itemsOf = side => (model && model[side]) || [];
  const findItem = sel => sel ? itemsOf(sel.side).find(function (item) { return item.id === sel.id; }) || null : null;
  const blockedFor = (item, side) => !model || model.owned || (side === 'player' && item.storable === false);

  function move(side, item, all) {
    if (!item || blockedFor(item, side)) return;
    request(side === 'container' ? 'take' : 'store', { id: item.id, count: all ? item.count : 1 });
  }

  function row(item, side) {
    const line = el('li', 'ct-row' + (blockedFor(item, side) ? ' is-blocked' : ''));
    line.dataset.side = side;
    line.dataset.id = String(item.id);
    line.tabIndex = -1;
    const name = el('span', 'ct-name', item.name);
    if (item.worn) name.append(el('em', '', ' · EM USO'));
    line.append(name, el('span', 'ct-cat', CATEGORY[item.category] || ''), el('span', 'ct-count', item.count > 1 ? String(item.count) : '1'),
      el('span', 'ct-w', item.weight ? num(item.weight) : '—'));
    // Botões na própria linha, como na versão anterior: 1 unidade e a pilha inteira.
    const blocked = blockedFor(item, side);
    const one = el('button', 'ct-action ct-row-btn', side === 'container' ? 'PEGAR' : 'GUARDAR');
    one.type = 'button';
    one.disabled = blocked;
    one.title = item.count > 1 ? 'Um (Shift: todos)' : '';
    one.addEventListener('click', function (event) { event.stopPropagation(); move(side, item, event.shiftKey); });
    one.addEventListener('dblclick', function (event) { event.stopPropagation(); });
    line.append(one);
    if (item.count > 1) {
      const all = el('button', 'ct-action ct-row-btn', 'TODOS');
      all.type = 'button';
      all.disabled = blocked;
      all.addEventListener('click', function (event) { event.stopPropagation(); move(side, item, true); });
      all.addEventListener('dblclick', function (event) { event.stopPropagation(); });
      line.append(all);
    } else line.append(el('span'));
    if (selected && selected.side === side && selected.id === item.id) line.classList.add('is-selected');
    return line;
  }

  function fill(side, emptyText) {
    const list = lists[side], items = itemsOf(side);
    if (!items.length) { list.replaceChildren(el('li', 'ct-empty', emptyText)); return; }
    const frag = document.createDocumentFragment();
    items.forEach(function (item) { frag.append(row(item, side)); });
    list.replaceChildren(frag);
  }

  function select(next, scroll) {
    selected = next;
    root.querySelectorAll('.ct-row.is-selected').forEach(function (node) { node.classList.remove('is-selected'); });
    if (next) {
      const node = lists[next.side].querySelector('.ct-row[data-id="' + next.id + '"]');
      if (node) { node.classList.add('is-selected'); if (scroll) node.scrollIntoView({ block: 'nearest' }); }
    }
    renderDetail();
  }

  function renderDetail() {
    const item = findItem(selected);
    // Snapshot novo com o mesmo item e os mesmos dados: não recarrega o modelo 3D (evita piscar).
    const key = item ? [selected.side, item.id, item.count, item.name, item.worn, item.storable, model.owned].join('|') : '';
    if (key && key === detailKey && detail.isConnected && detail.firstChild) return;
    detailKey = key;
    hidePreview();
    detail.replaceChildren();
    if (!item) { detail.append(el('p', 'ct-select-empty', 'Selecione um item para ver os detalhes.')); return; }
    const side = selected.side;

    const stage = el('div', 'ct-preview-stage');
    const area = el('div', 'ct-preview');
    area.setAttribute('aria-label', 'Visualização do item');
    const status = el('span', '', '');
    status.setAttribute('data-preview-status', '');
    area.append(status);
    const controls = el('div', 'ct-preview-controls');
    [['↺', 'Girar para esquerda', function (p) { p.rotate(-15, 0); }], ['↻', 'Girar para direita', function (p) { p.rotate(15, 0); }],
      ['−', 'Afastar modelo', function (p) { p.zoom(.15); }], ['+', 'Aproximar modelo', function (p) { p.zoom(-.15); }]].forEach(function (spec) {
      const button = el('button', '', spec[0]);
      button.type = 'button';
      button.setAttribute('aria-label', spec[1]);
      button.addEventListener('click', function () { const p = previewController(); if (p && p.available) spec[2](p); });
      controls.append(button);
    });
    stage.append(area, controls);

    const card = el('section', 'ct-card');
    card.append(el('h3', '', item.name));
    if (CATEGORY[item.category]) card.append(el('p', 'ct-card-type', CATEGORY[item.category]));
    const stats = el('dl', 'ct-stats');
    [['PESO', num(item.weight)], ['VALOR', num(item.value)], ['QTD', String(item.count)]].forEach(function (pair) {
      const box = el('div'); box.append(el('dt', '', pair[0]), el('dd', '', pair[1])); stats.append(box);
    });
    card.append(stats);
    const description = el('p', 'ct-description', '');
    // Aetherius (13/11): como no inventário, a descrição do item e a do encantamento aparecem as duas
    // (antes só a primeira que existisse: faltava "Você reflete 100%..." na Ahzidal's Armor).
    const enchantment = el('p', 'ct-description', '');
    card.append(description, enchantment);
    const state = [side === 'container' ? (model.kind === 'body' ? 'NO CORPO' : 'NO BAÚ') : 'NO SEU INVENTÁRIO'];
    if (item.worn) state.push('EM USO');
    if (side === 'player' && item.storable === false) state.push('NÃO PODE SER GUARDADO');
    card.append(el('p', 'ct-card-state', state.join(' · ')));

    const actions = el('div', 'ct-card-actions');
    const verb = side === 'container' ? 'PEGAR' : 'GUARDAR';
    const one = el('button', 'ct-action', verb + ' ');
    one.type = 'button';
    one.append(el('kbd', '', 'E'));
    one.disabled = blockedFor(item, side);
    one.addEventListener('click', function () { move(side, item, false); });
    actions.append(one);
    if (item.count > 1) {
      const all = el('button', 'ct-action', verb + ' TODOS ');
      all.type = 'button';
      all.append(el('kbd', '', 'Shift+E'));
      all.disabled = blockedFor(item, side);
      all.addEventListener('click', function () { move(side, item, true); });
      actions.append(all);
    }
    card.append(actions);
    detail.append(stage, card);

    const controller = previewController();
    const available = !!(controller && controller.available && item.previewToken);
    controls.querySelectorAll('button').forEach(function (button) { button.disabled = !available; });
    if (!controller || !controller.available) status.textContent = 'Prévia disponível só no jogo.';
    else if (!item.previewToken) status.textContent = 'Modelo não suportado.';
    else {
      status.textContent = 'Carregando modelo…';
      const token = item.previewToken;
      previewTimer = setTimeout(function () { if (open && area.isConnected) controller.mount(area, token); }, PREVIEW_DELAY_MS);
    }

    const read = window.AetheriusItemDescription;
    const formKey = (item.id >>> 0).toString(16);
    if (itemDescriptions.has(formKey)) {
      const cached = itemDescriptions.get(formKey);
      description.textContent = cached.description || '';
      enchantment.textContent = cached.enchantmentDescription && cached.enchantmentDescription !== cached.description ? cached.enchantmentDescription : '';
    } else if (read && read.available) {
      const seq = ++descriptionSeq;
      read.read(formKey).then(function (value) {
        if (itemDescriptions.size >= 256) itemDescriptions.delete(itemDescriptions.keys().next().value);
        itemDescriptions.set(formKey, value);
        if (seq !== descriptionSeq || !description.isConnected) return;
        description.textContent = value.description || '';
        enchantment.textContent = value.enchantmentDescription && value.enchantmentDescription !== value.description ? value.enchantmentDescription : '';
      }).catch(function () {});
    }
  }

  function render(next) {
    model = next;
    title.textContent = next.title || 'Baú';
    kind.textContent = next.kind === 'body' ? 'SAQUE' : 'BAÚ';
    const w = next.weight;
    weight.textContent = w && w.capacity ? 'PESO ' + w.carried + ' / ' + w.capacity : '';
    weight.classList.toggle('bad', !!(w && w.capacity && w.carried > w.capacity));
    banner.hidden = !next.owned;
    banner.textContent = next.ownedMessage || '';
    takeAll.disabled = next.owned || !(next.container || []).length;
    fill('container', next.kind === 'body' ? 'Nada para levar.' : 'O baú está vazio.');
    fill('player', 'Seu inventário está vazio.');
    // Mantém a seleção; se o item saiu da lista (pegou tudo), vai para o vizinho do mesmo lado.
    if (selected && !findItem(selected)) {
      const items = itemsOf(selected.side);
      const index = Math.min(selected.index || 0, items.length - 1);
      selected = index >= 0 ? { side: selected.side, id: items[index].id, index: index } : null;
    }
    if (!selected) {
      const first = itemsOf('container')[0] || itemsOf('player')[0];
      selected = first ? { side: itemsOf('container').length ? 'container' : 'player', id: first.id, index: 0 } : null;
    }
    select(selected, false);
  }

  function rowSelection(node) {
    const side = node.dataset.side, id = Number(node.dataset.id);
    return { side: side, id: id, index: itemsOf(side).findIndex(function (item) { return item.id === id; }) };
  }
  Object.keys(lists).forEach(function (side) {
    lists[side].addEventListener('click', function (event) {
      const node = event.target.closest('.ct-row');
      if (node) select(rowSelection(node), false);
    });
    lists[side].addEventListener('dblclick', function (event) {
      const node = event.target.closest('.ct-row');
      if (!node) return;
      const sel = rowSelection(node);
      select(sel, false);
      move(sel.side, findItem(sel), event.shiftKey);
    });
  });

  takeAll.addEventListener('click', function () { request('takeAll'); });

  document.addEventListener('keydown', function (event) {
    if (!open) return;
    if (event.code === 'KeyR' && !event.repeat && model && !model.owned) { event.preventDefault(); request('takeAll'); return; }
    if ((event.code === 'KeyE' || event.code === 'Enter') && !event.repeat && selected) { event.preventDefault(); move(selected.side, findItem(selected), event.shiftKey); return; }
    if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
      const side = selected ? selected.side : 'container', items = itemsOf(side);
      if (!items.length) return;
      event.preventDefault();
      const current = selected ? items.findIndex(function (item) { return item.id === selected.id; }) : -1;
      const index = Math.max(0, Math.min(items.length - 1, current + (event.code === 'ArrowDown' ? 1 : -1)));
      select({ side: side, id: items[index].id, index: index }, true);
      return;
    }
    if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
      const side = event.code === 'ArrowLeft' ? 'container' : 'player', items = itemsOf(side);
      if (!items.length) return;
      event.preventDefault();
      const index = Math.min(selected && selected.index || 0, items.length - 1);
      select({ side: side, id: items[index].id, index: index }, true);
    }
  });

  window.AetheriusContainer = Object.freeze({
    setOpen: function (next, initialSnapshot) {
      const wasOpen = open;
      open = !!next;
      root.classList.toggle('is-open', open);
      root.inert = !open;
      root.setAttribute('aria-hidden', String(!open));
      if (open && !wasOpen) {
        model = null; selected = null; detailKey = ''; notice('');
        busy = false;
        if (initialSnapshot && initialSnapshot.ok) {
          render(initialSnapshot);
        } else {
          title.textContent = 'Baú'; kind.textContent = 'BAÚ'; weight.textContent = ''; banner.hidden = true;
          lists.container.replaceChildren(el('li', 'ct-empty', 'Carregando…'));
          lists.player.replaceChildren();
          detail.replaceChildren();
          request('snapshot');
        }
      }
      // Fechar libera o baú no servidor (segunda ativação do SkyMP) e esconde o modelo 3D.
      if (!open && wasOpen) {
        descriptionSeq++;
        hidePreview();
        if (preview) { preview.dispose(); preview = null; }
        detailKey = '';
        busy = false;
        window.AetheriusUI.request('container', 'close', {}).catch(function () {});
      }
    }
  });
  window.AetheriusContainer.setOpen(false);
}());
