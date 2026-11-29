(() => {
  'use strict';
  const root = document.getElementById('aetherius-creator');
  const $ = selector => root.querySelector(selector);
  const $$ = selector => [...root.querySelectorAll(selector)];
  const state = { races: [], categories: [], sliders: [], category: null, name: '', sex: 'male', hidden: false };
  const defaults = new Map();
  let nameEdited = false;
  let drag = null;
  let editingSlider = false;
  let renderedCategory = null;

  function send(command) {
    if (typeof window.aetheriusChargen === 'function') {
      window.aetheriusChargen(JSON.stringify(command));
      return true;
    } else {
      message('Aguardando conexão com o Skyrim…');
      return false;
    }
  }

  const finish = window.AetheriusChargenFinish.createFinish(send, busy => {
    $('#mc-finish').disabled = busy;
    $('#mc-confirm-finish').disabled = busy;
  }, message, setTimeout, clearTimeout);
  window.addEventListener('aetherius-chargen-finish', event => finish.result(event.detail));

  function message(value) {
    const toast = $('#mc-toast');
    toast.textContent = value;
    toast.classList.add('is-visible');
    clearTimeout(message.timer);
    message.timer = setTimeout(() => toast.classList.remove('is-visible'), 2600);
  }

  function raceIcon(name) {
    const n = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (/nord/.test(n)) return 'nord';
    if (/imperial/.test(n)) return 'imperial';
    if (/breton|bretao/.test(n)) return 'breton';
    if (/redguard/.test(n)) return 'redguard';
    if (/high elf|alto elfo|elfo alto|altmer/.test(n)) return 'altmer';
    if (/dark elf|elfo negro|elfo sombrio|dunmer/.test(n)) return 'dunmer';
    if (/wood elf|elfo da floresta|bosmer/.test(n)) return 'bosmer';
    if (/orc/.test(n)) return 'orc';
    if (/khajiit/.test(n)) return 'khajiit';
    if (/argonian|argoniano/.test(n)) return 'argonian';
    return 'head';
  }

  function categoryIcon(name) {
    const n = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (/body|corpo/.test(n)) return 'body';
    if (/eye|olho/.test(n)) return 'eye';
    if (/brow|sobrancelha/.test(n)) return 'brow';
    if (/mouth|boca/.test(n)) return 'mouth';
    if (/hair|cabelo/.test(n)) return 'hair';
    if (/paint|mark|marca/.test(n)) return 'mark';
    if (/face|rosto/.test(n)) return 'face';
    return 'head';
  }

  function translatedRace(race) {
    const key = raceIcon(race.name);
    return races.find(item => item.id === key) || { name: race.name, copy: race.description || '' };
  }

  function renderRaces() {
    const target = $('#mc-races');
    target.replaceChildren(...state.races.map(race => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mc-race';
      button.dataset.race = race.index;
      button.setAttribute('aria-pressed', String(race.selected));
      button.innerHTML = icon(raceIcon(race.name));
      const label = document.createElement('span');
      label.textContent = translatedRace(race).name;
      button.append(label);
      return button;
    }));
    const selected = state.races.find(r => r.selected) || state.races[0];
    if (selected) {
      const translated = translatedRace(selected);
      $('#mc-race-name').textContent = translated.name;
      $('#mc-race-copy').textContent = translated.copy;
    }
  }

  function visibleCategories() {
    return state.categories.filter(c => c.index !== 0 && state.sliders.some(s => (s.flag & c.flag) !== 0 && !s.isSex));
  }

  function renderCategories() {
    const categories = visibleCategories();
    if (!categories.some(c => c.index === state.category)) state.category = categories[0]?.index ?? null;
    $('#mc-categories').replaceChildren(...categories.map(category => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mc-category';
      button.dataset.category = category.index;
      button.setAttribute('aria-pressed', String(state.category === category.index));
      button.innerHTML = icon(categoryIcon(category.name));
      const label = document.createElement('span');
      label.textContent = category.name;
      button.append(label);
      return button;
    }));
    renderSliders();
  }

  function activeSliders() {
    const category = state.categories.find(c => c.index === state.category);
    return category ? state.sliders.filter(s => (s.flag & category.flag) !== 0 && !s.isSex) : [];
  }

  function format(value, step) {
    const decimals = String(step).split('.')[1]?.length || 0;
    return Number(value).toFixed(Math.min(decimals, 3));
  }

  function renderSliders() {
    const category = state.categories.find(c => c.index === state.category);
    const sliders = activeSliders();
    const list = $('#mc-sliders');
    const previousScroll = renderedCategory === state.category ? list.scrollTop : 0;
    renderedCategory = state.category;
    $('#mc-category-name').textContent = category?.name || 'Aparência';
    $('#mc-category-count').textContent = `${sliders.length} ajustes`;
    $('#mc-category-help').textContent = 'Valores fornecidos pelo editor vanilla.';
    list.replaceChildren(...sliders.map(slider => {
      const row = document.createElement('div');
      row.className = 'mc-slider';
      row.dataset.setting = slider.index;
      const heading = document.createElement('div');
      heading.className = 'mc-slider-heading';
      const label = document.createElement('label');
      label.htmlFor = `mc-setting-${slider.index}`;
      label.textContent = slider.name;
      const number = document.createElement('span');
      number.className = 'mc-slider-number';
      number.textContent = `${format(slider.value, slider.step)} / ${format(slider.max, slider.step)}`;
      heading.append(label, number);
      const controls = document.createElement('div');
      controls.className = 'mc-slider-controls';
      const minus = document.createElement('button');
      minus.type = 'button'; minus.dataset.step = '-1'; minus.textContent = '−';
      const plus = document.createElement('button');
      plus.type = 'button'; plus.dataset.step = '1'; plus.textContent = '+';
      const input = document.createElement('input');
      input.id = label.htmlFor; input.type = 'range';
      input.min = slider.min; input.max = slider.max;
      // Aetherius (24/11): o passo vem do jogo em float (ex.: peso 0.05000000075): o range do navegador
      // não alcançava o máximo (parava um passo antes). O passo é aplicado em setSlider.
      input.step = 'any'; input.value = slider.value;
      controls.append(minus, input, plus);
      row.append(heading, controls);
      return row;
    }));
    list.scrollTop = previousScroll;
    updateScrollCue();
  }

  function updateScrollCue() {
    const list = $('#mc-sliders');
    const moreBelow = list.scrollHeight - list.clientHeight - list.scrollTop > 4;
    $('#mc-scroll-cue').classList.toggle('is-visible', moreBelow);
  }

  function setSlider(slider, raw) {
    let value = Math.max(slider.min, Math.min(slider.max, Number(raw)));
    if (!Number.isFinite(value)) return;
    if (slider.step > 0) {
      value = slider.min + Math.round((value - slider.min) / slider.step) * slider.step;
      if (slider.max - value < slider.step / 2) value = slider.max;
      value = Math.max(slider.min, Math.min(slider.max, Number(value.toFixed(6))));
    }
    slider.value = value;
    const row = $(`[data-setting="${slider.index}"]`);
    if (row) {
      row.querySelector('input').value = value;
      row.querySelector('.mc-slider-number').textContent = `${format(value, slider.step)} / ${format(slider.max, slider.step)}`;
    }
    send({ type: 'slider', index: slider.index, value });
  }

  function applySnapshot(data) {
    if (!Array.isArray(data.races) || !Array.isArray(data.sliders)) return;
    if (editingSlider) return;
    if (!data.races.length || !data.sliders.length) return;
    state.races = data.races;
    state.categories = data.categories || [];
    state.sliders = data.sliders;
    state.sex = data.sex || 'male';
    // Aetherius: com personagem do site o nome é o de lá (o servidor troca o digitado).
    state.fixedName = typeof data.fixedName === 'string' ? data.fixedName : '';
    if (state.fixedName) state.name = state.fixedName;
    else if (!nameEdited) state.name = data.name || state.name;
    // Reset de aparência (17/11): só com aparência anterior no servidor dá para cancelar (o nativo decide).
    $('#mc-cancel').hidden = data.cancelable !== true;
    const nameInput = $('#mc-name');
    nameInput.readOnly = !!state.fixedName;
    nameInput.title = state.fixedName ? 'Nome do personagem definido no site' : '';
    for (const slider of state.sliders) {
      if (!defaults.has(slider.index)) defaults.set(slider.index, slider.value);
    }
    if (document.activeElement !== $('#mc-name')) $('#mc-name').value = state.name;
    $$('[data-sex]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.sex === state.sex)));
    renderRaces();
    renderCategories();
  }

  window.addEventListener('aetherius-chargen-state', event => {
    try { const bytes = Uint8Array.from(atob(event.detail), c => c.charCodeAt(0)); applySnapshot(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))); } catch (error) { console.error('Chargen state', error); }
  });
  window.addEventListener('aetherius-chargen-open', () => {
    finish.reset();
    nameEdited = false;
    defaults.clear();
    state.category = null;
    renderedCategory = null;
    editingSlider = false;
    drag = null;
    $('#mc-finish').disabled = false;
    $('#mc-confirm-finish').disabled = false;
    if ($('#mc-confirm').open) $('#mc-confirm').close();
  });

  $('#mc-sliders').addEventListener('scroll', updateScrollCue);
  window.addEventListener('resize', updateScrollCue);

  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.race !== undefined) {
      defaults.clear();
      const index = Number(button.dataset.race);
      state.races.forEach(race => { race.selected = race.index === index; });
      renderRaces();
      send({ type: 'race', index });
      setTimeout(() => send({ type: 'snapshot' }), 350);
    } else if (button.dataset.sex) {
      defaults.clear();
      const sexSlider = state.sliders.find(s => s.isSex);
      if (sexSlider) setSlider(sexSlider, button.dataset.sex === 'female' ? sexSlider.max : sexSlider.min);
      setTimeout(() => send({ type: 'snapshot' }), 350);
    } else if (button.dataset.category !== undefined) {
      state.category = Number(button.dataset.category);
      renderCategories();
    } else if (button.dataset.step) {
      const slider = state.sliders.find(s => s.index === Number(button.closest('[data-setting]')?.dataset.setting));
      if (slider) setSlider(slider, slider.value + Number(button.dataset.step) * (slider.step || 1));
    }
  });

  $('#mc-sliders').addEventListener('input', event => {
    if (event.target.type !== 'range') return;
    editingSlider = true;
    const slider = state.sliders.find(s => s.index === Number(event.target.closest('[data-setting]').dataset.setting));
    if (slider) setSlider(slider, event.target.value);
  });
  $('#mc-sliders').addEventListener('change', () => { editingSlider = false; setTimeout(() => send({ type: 'snapshot' }), 250); });
  $('#mc-name').addEventListener('input', event => {
    nameEdited = true;
    state.name = event.target.value;
  });

  function restore(sliders) {
    sliders.forEach((slider, index) => {
      const value = defaults.get(slider.index);
      if (value !== undefined) setTimeout(() => setSlider(slider, value), index * 45);
    });
  }
  $('#mc-reset-category').addEventListener('click', () => { restore(activeSliders().filter(s => !s.isPreset)); message('Categoria restaurada'); });
  $('#mc-reset-all').addEventListener('click', () => { restore(state.sliders.filter(s => !s.isSex && !s.isPreset)); message('Aparência restaurada'); });
  function randomize(sliders, notice) {
    sliders.filter(s => !s.isSex && !s.isPreset).forEach((slider, index) => {
      const step = slider.step > 0 ? slider.step : 1;
      const steps = Math.floor((slider.max - slider.min) / step);
      const value = slider.min + Math.floor(Math.random() * (steps + 1)) * step;
      setTimeout(() => setSlider(slider, value), index * 45);
    });
    message(notice);
  }
  // Cancelar o reset: volta a aparência de antes (o cliente manda a antiga ao servidor) e fecha o editor.
  $('#mc-cancel').addEventListener('click', () => {
    if ($('#mc-cancel').hidden) return;
    $('#mc-cancel').disabled = true;
    $('#mc-finish').disabled = true;
    if (send({ type: 'cancel' })) message('Cancelando… a aparência anterior será mantida.');
    else { $('#mc-cancel').disabled = false; $('#mc-finish').disabled = false; }
  });
  $('#mc-randomize-category').addEventListener('click', () => randomize(activeSliders(), 'Categoria sorteada'));
  $('#mc-randomize').addEventListener('click', () => randomize(state.sliders, 'Aparência sorteada'));

  const stage = $('#mc-character');
  stage.addEventListener('mousedown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    drag = { x: event.clientX, y: event.clientY };
  });
  window.addEventListener('mousemove', event => {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag = { x: event.clientX, y: event.clientY };
    send({ type: 'camera', rotate: dx * 0.13, height: dy * 0.13, zoom: 0 });
  });
  window.addEventListener('mouseup', () => { drag = null; });
  window.addEventListener('blur', () => { drag = null; });
  // Aetherius (17/11): a roda volta a dar zoom, mas com alcance curto (o zoom livre de antes de 12/11
  // levava a câmera para dentro do personagem ou para longe demais, e ele sumia). O limite fica aqui
  // porque o nativo aceita de -1,1 a 0,6; a cada abertura do menu os dois começam em 0.
  const ZOOM_STEP = 2, ZOOM_UNIT = 0.07, ZOOM_MIN = -0.56, ZOOM_MAX = 0.42;
  let zoomNow = 0;
  // (18/11) Barra de zoom (− barra +) no palco: o mesmo comando da roda, para quem não tem roda ou
  // prefere ajustar arrastando. Direita aproxima. Roda, barra e botões mostram o mesmo valor.
  const zoomBar = $('#mc-zoom');
  zoomBar.min = String(ZOOM_MIN);
  zoomBar.max = String(ZOOM_MAX);
  zoomBar.step = String(ZOOM_UNIT);
  zoomBar.value = '0';
  function setZoom(target) {
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(target / ZOOM_UNIT) * ZOOM_UNIT));
    const delta = Math.round((next - zoomNow) / ZOOM_UNIT * 1000) / 1000;
    zoomBar.value = String(next);
    $('#mc-zoom-out').disabled = next <= ZOOM_MIN + 1e-6;
    $('#mc-zoom-in').disabled = next >= ZOOM_MAX - 1e-6;
    if (!delta) return;
    if (send({ type: 'camera', rotate: 0, height: 0, zoom: delta })) zoomNow = next;
    else zoomBar.value = String(zoomNow);
  }
  function resetZoom() {
    zoomNow = 0;
    zoomBar.value = '0';
    $('#mc-zoom-out').disabled = false;
    $('#mc-zoom-in').disabled = false;
  }
  zoomBar.addEventListener('input', () => setZoom(Number(zoomBar.value)));
  $('#mc-zoom-out').addEventListener('click', () => setZoom(zoomNow - ZOOM_STEP * ZOOM_UNIT));
  $('#mc-zoom-in').addEventListener('click', () => setZoom(zoomNow + ZOOM_STEP * ZOOM_UNIT));
  // Na própria barra, a roda também ajusta (em vez de rolar a página).
  $('#mc-zoom-camera').addEventListener('wheel', event => {
    event.preventDefault();
    if (event.deltaY) setZoom(zoomNow + (event.deltaY < 0 ? 1 : -1) * ZOOM_UNIT);
  }, { passive: false });

  // (18/11) Tamanho dos menus (painéis, textos e confirmação). Multiplica a escala automática por
  // resolução (--mc-ui-scale das @media do chargen.css), que continua valendo como base; a escolha
  // fica salva. A barra de zoom usa só a base (--mc-bar-scale) para não fugir do mouse ao arrastar.
  const UI_KEY = 'aetherius.chargen.uiScale', UI_MIN = 0.7, UI_MAX = 1.6, UI_STEP = 0.05;
  const uiBar = $('#mc-ui-scale');
  uiBar.min = String(UI_MIN);
  uiBar.max = String(UI_MAX);
  uiBar.step = String(UI_STEP);
  let uiUser = 1;
  try {
    const saved = Number(localStorage.getItem(UI_KEY));
    if (saved >= UI_MIN && saved <= UI_MAX) uiUser = saved;
  } catch { /* sem armazenamento: começa em 100% */ }
  function applyUiScale() {
    root.style.removeProperty('--mc-ui-scale');
    const base = parseFloat(getComputedStyle(root).getPropertyValue('--mc-ui-scale')) || 1;
    root.style.setProperty('--mc-bar-scale', String(base));
    root.style.setProperty('--mc-ui-scale', String(Math.round(base * uiUser * 1000) / 1000));
    uiBar.value = String(uiUser);
    $('#mc-ui-value').textContent = Math.round(uiUser * 100) + '%';
    $('#mc-ui-smaller').disabled = uiUser <= UI_MIN + 1e-6;
    $('#mc-ui-bigger').disabled = uiUser >= UI_MAX - 1e-6;
  }
  function setUiScale(value) {
    uiUser = Math.min(UI_MAX, Math.max(UI_MIN, Math.round(value / UI_STEP) * UI_STEP));
    uiUser = Math.round(uiUser * 100) / 100;
    applyUiScale();
    try { localStorage.setItem(UI_KEY, String(uiUser)); } catch { /* sem armazenamento */ }
  }
  uiBar.addEventListener('input', () => setUiScale(Number(uiBar.value)));
  $('#mc-ui-smaller').addEventListener('click', () => setUiScale(uiUser - UI_STEP));
  $('#mc-ui-bigger').addEventListener('click', () => setUiScale(uiUser + UI_STEP));
  $('#mc-ui-value').addEventListener('dblclick', () => setUiScale(1));
  $('#mc-zoom-ui').addEventListener('wheel', event => {
    event.preventDefault();
    if (event.deltaY) setUiScale(uiUser + (event.deltaY < 0 ? 1 : -1) * UI_STEP);
  }, { passive: false });
  window.addEventListener('resize', applyUiScale);
  applyUiScale();
  window.addEventListener('aetherius-chargen-open', resetZoom);
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    if (!event.deltaY) return;
    setZoom(zoomNow + (event.deltaY < 0 ? 1 : -1) * ZOOM_STEP * ZOOM_UNIT);
  }, { passive: false });
  // Ctrl+roda / Ctrl+(+,-,0) é o zoom da própria página (CEF): ampliado, o menu saía da tela.
  window.addEventListener('wheel', event => { if (event.ctrlKey) event.preventDefault(); }, { passive: false, capture: true });
  window.addEventListener('keydown', event => {
    if (event.ctrlKey && ['+', '-', '=', '_', '0'].includes(event.key)) event.preventDefault();
  }, true);

  $('#mc-finish').addEventListener('click', () => {
    const name = $('#mc-name').value.trim();
    if (!name) { $('#mc-name').focus(); message('Dê um nome ao personagem'); return; }
    $('#mc-confirm-name').textContent = `Concluir a criação de ${name}?`;
    $('#mc-confirm').showModal();
  });
  $('.mc-dialog-close').addEventListener('click', () => $('#mc-confirm').close());
  $('#mc-confirm-finish').addEventListener('click', () => {
    const name = $('#mc-name').value.trim();
    if (!name) { $('#mc-confirm').close(); $('#mc-name').focus(); message('Dê um nome ao personagem'); return; }
    $('#mc-confirm').close();
    finish.start(name);
  });
  root.addEventListener('keydown', event => {
    if (event.target.matches('input')) return;
    if (event.key.toLowerCase() === 'h') {
      state.hidden = !state.hidden;
      root.classList.toggle('mc-panels-hidden', state.hidden);
    }
  });
  setInterval(() => { if (!editingSlider) send({ type: 'snapshot' }); }, 1500);
  send({ type: 'snapshot' });
})();
