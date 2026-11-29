/* Aetherius: tela de refino (amolador e bancada de armaduras). Quem decide tudo é o servidor
   (gamemode/refinement): itens, custo, molde, sequência, prazos e resultado. A página só desenha o
   desafio, move a peça e manda as teclas (moduleId 'refine'). Conceito em
   gameplay/core/modules/refinement-system/README.md. */
(function () {
  'use strict';
  const root = document.getElementById('aetherius-refine');
  if (!root || !window.AetheriusUI) return;

  const ROMAN = ['0', 'I', 'II', 'III'];
  const STATION = { weapon: 'AMOLADOR · ARMAS', armor: 'BANCADA · ARMADURAS', smelter: 'FUNDIÇÃO · MINERADOR' };
  const SHAPES = {
    weapon: 'M0 -46 L5 -30 L5 18 L14 18 L14 23 L5 23 L5 36 L-5 36 L-5 23 L-14 23 L-14 18 L-5 18 L-5 -30 Z',
    armor: 'M-20 -30 L-8 -24 Q0 -20 8 -24 L20 -30 L32 -20 L26 -4 L24 30 Q0 38 -24 30 L-26 -4 L-32 -20 Z'
  };
  const body = root.querySelector('.refine-body');
  const title = root.querySelector('.refine-station');
  const toast = root.querySelector('.refine-toast');
  let station = null, session = null, busy = false, timer = 0, piece = null, typed = [], escArmed = 0;

  const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };
  function notice(message, kind) { toast.textContent = message || ''; toast.className = 'refine-toast' + (message ? ' visible' : '') + (kind ? ' ' + kind : ''); }

  function request(action, payload) {
    if (busy) return Promise.resolve(null);
    busy = true;
    // A fundição (station 'smelter') fala com o módulo 'smelter' do servidor; o resto é refino.
    return window.AetheriusUI.request(station === 'smelter' ? 'smelter' : 'refine', action, payload || {}).then(function (result) {
      if (result && result.ok === false) notice(result.error && result.error.message || 'O refino não respondeu.', 'bad');
      return result;
    }).catch(function (error) { notice(error && error.message || 'O refino não respondeu.', 'bad'); return null; })
      .finally(function () { busy = false; });
  }

  // ── Lista ─────────────────────────────────────────────────────────────────
  function load() {
    clearInterval(timer);
    request('snapshot').then(function (result) {
      if (!result || result.ok === false) return;
      if (station === 'smelter') { renderSmelter(result); return; }
      station = result.station || station;
      if (result.session) { show(result.session); return; }
      renderList(result.items || [], result.station);
    });
  }

  function renderList(items, current) {
    session = null;
    title.textContent = STATION[current] || 'REFINO';
    const list = el('div', 'refine-list');
    if (!current) list.append(el('p', 'refine-empty', 'Afastou-se da estação. Volte ao amolador ou à bancada para refinar.'));
    else if (!items.length) list.append(el('p', 'refine-empty', current === 'weapon' ? 'Nenhuma arma refinável no inventário (desequipe para refinar).' : 'Nenhuma armadura refinável no inventário (desequipe para refinar).'));
    items.forEach(function (item) {
      const row = el('article', 'refine-item' + (item.ready ? '' : ' is-blocked'));
      const head = el('header');
      head.append(el('h3', '', item.name + (item.count > 1 ? ' (' + item.count + ')' : '')), el('span', 'refine-tier', item.tier ? 'TIER ' + ROMAN[item.tier] : 'SEM REFINO'));
      row.append(head);
      if (!item.targetTier) { row.append(el('p', 'refine-note', 'Refino máximo.')); list.append(row); return; }
      const cost = el('ul', 'refine-cost');
      item.cost.forEach(function (c) {
        const line = el('li', c.have >= c.count ? 'ok' : 'missing');
        line.append(el('span', '', c.name), el('b', '', c.have + ' / ' + c.count));
        cost.append(line);
      });
      const go = el('button', 'refine-go', 'REFINAR PARA TIER ' + ROMAN[item.targetTier]);
      go.type = 'button';
      go.disabled = !item.ready;
      go.addEventListener('click', function () {
        request('start', { key: item.key, targetTier: item.targetTier }).then(function (result) { if (result && result.ok) { notice(''); show(result.session); } });
      });
      row.append(cost, go);
      list.append(row);
    });
    const rules = el('p', 'refine-rules', 'Molde e materiais são gastos ao começar. Tier I: 5 ciclos, 3 falhas toleradas · Tier II: 10 ciclos, 2 falhas · Tier III: 15 ciclos, nenhuma falha. Falha total regride um tier. Fechar a tela no meio conta como falha.');
    body.replaceChildren(list, rules);
  }

  // ── Fundição (Minerador) ─────────────────────────────────────────────────
  function renderSmelter(result) {
    session = null;
    title.textContent = STATION.smelter;
    const list = el('div', 'refine-list');
    if (!result.station) list.append(el('p', 'refine-empty', 'Afastou-se da fundição. Volte a ela para fundir.'));
    (result.recipes || []).forEach(function (recipe) {
      const row = el('article', 'refine-item' + (recipe.max > 0 ? '' : ' is-blocked'));
      const head = el('header');
      head.append(el('h3', '', recipe.name), el('span', 'refine-tier', recipe.max > 0 ? 'ATÉ ' + recipe.max : 'SEM MINÉRIO'));
      const cost = el('ul', 'refine-cost');
      recipe.cost.forEach(function (c) {
        const line = el('li', c.have >= c.count ? 'ok' : 'missing');
        line.append(el('span', '', c.name), el('b', '', c.have + ' / ' + c.count));
        cost.append(line);
      });
      const actions = el('div', 'smelter-actions');
      [1, 5, recipe.max].filter(function (n, i, all) { return n > 0 && all.indexOf(n) === i; }).forEach(function (n) {
        const go = el('button', 'refine-go', n === recipe.max && n > 1 ? 'FUNDIR TUDO (' + n + ')' : 'FUNDIR ' + n);
        go.type = 'button';
        go.disabled = !result.station || recipe.max < n;
        go.addEventListener('click', function () {
          request('smelt', { recipeId: recipe.id, times: n }).then(function (next) { if (next && next.ok) { notice(next.message || '', 'good'); renderSmelter(next); } });
        });
        actions.append(go);
      });
      if (!actions.childNodes.length) {
        const go = el('button', 'refine-go', 'FUNDIR 1'); go.type = 'button'; go.disabled = true; actions.append(go);
      }
      row.append(head, cost, actions);
      list.append(row);
    });
    const rules = el('p', 'refine-rules', 'Cada lingote consome ' + (result.ratio || 3) + ' unidades de cada minério da receita. Minério e lingote ficam no inventário; nada é gasto se faltar material.');
    body.replaceChildren(list, rules);
  }

  // ── Tentativa ────────────────────────────────────────────────────────────
  function show(next) {
    session = next;
    clearInterval(timer);
    typed = [];
    const status = el('div', 'refine-status');
    status.append(el('h3', '', next.name), el('span', 'refine-tier', 'TIER ' + ROMAN[next.fromTier] + ' → ' + ROMAN[next.targetTier]),
      el('span', '', 'CICLO ' + next.cycle + ' / ' + next.cycles), el('span', next.failures ? 'bad' : '', 'FALHAS ' + next.failures + ' / ' + next.tolerated));
    const stage = el('div', 'refine-stage');
    const bar = el('div', 'refine-timer'); const fill = el('i'); bar.append(fill);
    body.replaceChildren(status, stage, bar);
    if (next.phase === 'align') renderAlign(next, stage, fill); else renderKeys(next, stage, fill);
  }

  function countdown(fill, totalMs, onEnd) {
    const until = Date.now() + totalMs;
    timer = setInterval(function () {
      const left = until - Date.now();
      fill.style.width = Math.max(0, left / totalMs * 100) + '%';
      if (left <= 0) { clearInterval(timer); onEnd(); }
    }, 50);
  }

  function renderAlign(s, stage, fill) {
    const a = s.align, shape = SHAPES[station] || SHAPES.weapon;
    piece = { x: a.piece.x, y: a.piece.y, rotation: a.piece.rotation };
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 400 400');
    svg.setAttribute('class', 'refine-board');
    svg.innerHTML = '<rect x="1" y="1" width="398" height="398" rx="6"/><path class="mold" d="' + shape + '"/><path class="piece" d="' + shape + '"/>';
    const mold = svg.querySelector('.mold'), part = svg.querySelector('.piece');
    mold.setAttribute('transform', 'translate(' + a.mold.x * 400 + ' ' + a.mold.y * 400 + ') rotate(' + a.mold.rotation + ')');
    const draw = function () { part.setAttribute('transform', 'translate(' + piece.x * 400 + ' ' + piece.y * 400 + ') rotate(' + piece.rotation + ')'); };
    draw();
    let drag = null;
    svg.addEventListener('pointerdown', function (event) { drag = { x: event.clientX, y: event.clientY, px: piece.x, py: piece.y }; svg.setPointerCapture(event.pointerId); });
    svg.addEventListener('pointermove', function (event) {
      if (!drag) return;
      const box = svg.getBoundingClientRect();
      piece.x = Math.min(1, Math.max(0, drag.px + (event.clientX - drag.x) / box.width));
      piece.y = Math.min(1, Math.max(0, drag.py + (event.clientY - drag.y) / box.height));
      draw();
    });
    svg.addEventListener('pointerup', function () { drag = null; });
    svg.addEventListener('wheel', function (event) { event.preventDefault(); piece.rotation = (piece.rotation + (event.deltaY > 0 ? 3 : -3) + 360) % 360; draw(); }, { passive: false });
    const confirm = el('button', 'refine-go', 'ENCAIXAR');
    confirm.type = 'button';
    confirm.addEventListener('click', submitAlign);
    stage.append(el('p', 'refine-hint', 'Arraste a peça até o molde · roda do mouse ou Q/E gira · Espaço encaixa'), svg, confirm);
    root.__rotate = function (delta) { piece.rotation = (piece.rotation + delta + 360) % 360; draw(); };
    countdown(fill, a.secondsLeft * 1000, submitAlign);
  }

  function submitAlign() {
    if (!session || session.phase !== 'align') return;
    clearInterval(timer);
    const s = session;
    request('align', { sessionId: s.id, x: piece.x, y: piece.y, rotation: piece.rotation }).then(handleStep);
  }

  function renderKeys(s, stage, fill) {
    const row = el('div', 'refine-keys');
    s.keys.sequence.forEach(function (key) { row.append(el('kbd', '', key)); });
    stage.append(el('p', 'refine-hint', 'Digite a sequência antes do tempo acabar'), row);
    countdown(fill, s.keys.msLeft, submitKeys);
  }

  function pressKey(key) {
    if (!session || session.phase !== 'keys') return;
    const expected = session.keys.sequence;
    typed.push(key);
    const caps = root.querySelectorAll('.refine-keys kbd');
    const i = typed.length - 1;
    if (caps[i]) caps[i].className = key === expected[i] ? 'ok' : 'bad';
    if (key !== expected[i] || typed.length === expected.length) submitKeys();
  }

  function submitKeys() {
    if (!session || session.phase !== 'keys') return;
    clearInterval(timer);
    const s = session;
    session = Object.assign({}, s, { phase: 'sent' });
    request('keys', { sessionId: s.id, keys: typed.slice() }).then(handleStep);
  }

  function handleStep(result) {
    if (!result || result.ok === false) { load(); return; }
    if (result.step === 'finished') { finished(result); return; }
    notice(result.step === 'align-failed' ? 'Encaixe fora do molde.' : result.step === 'keys-failed' ? 'Sequência errada ou fora do tempo.' : '', /failed/.test(result.step) ? 'bad' : '');
    show(result.session);
  }

  function finished(result) {
    session = null;
    clearInterval(timer);
    const box = el('div', 'refine-result ' + (result.outcome === 'succeeded' ? 'good' : 'bad'));
    box.append(el('h3', '', result.outcome === 'succeeded' ? 'REFINO CONCLUÍDO' : 'REFINO FALHOU'), el('p', '', result.message || ''));
    const again = el('button', 'refine-go', 'VOLTAR');
    again.type = 'button';
    again.addEventListener('click', load);
    box.append(again);
    body.replaceChildren(box);
    notice('');
  }

  function close() {
    if (session && session.phase !== 'sent') request('abort', { sessionId: session.id });
    session = null;
    clearInterval(timer);
  }

  document.addEventListener('keydown', function (event) {
    if (event.repeat || !root.classList.contains('is-open') || !session) return;
    if (session.phase === 'align') {
      if (event.code === 'KeyQ') { event.preventDefault(); root.__rotate(-4); }
      else if (event.code === 'KeyE') { event.preventDefault(); root.__rotate(4); }
      else if (event.code === 'Space' || event.code === 'Enter') { event.preventDefault(); submitAlign(); }
      return;
    }
    const key = /^Key([A-Z])$/.exec(event.code);
    if (session.phase === 'keys' && key) { event.preventDefault(); pressKey(key[1]); }
  });

  window.AetheriusRefine = Object.freeze({
    // ESC/TAB do shell: no meio da tentativa pede confirmação (fechar conta como falha).
    requestClose: function () {
      if (!session || session.phase === 'sent' || Date.now() - escArmed <= 2500) return true;
      escArmed = Date.now();
      notice('ESC de novo para abandonar (conta como falha).', 'bad');
      return false;
    },
    setOpen: function (open, nextStation) {
      const wasOpen = root.classList.contains('is-open');
      root.classList.toggle('is-open', open);
      root.inert = !open;
      root.setAttribute('aria-hidden', String(!open));
      if (open && !wasOpen) { station = nextStation || station; root.classList.toggle('is-smelter', station === 'smelter'); notice(''); title.textContent = STATION[station] || 'REFINO'; body.replaceChildren(el('p', 'refine-empty', 'Carregando…')); load(); }
      if (!open && wasOpen) close();
    }
  });
  window.AetheriusRefine.setOpen(false);
}());
