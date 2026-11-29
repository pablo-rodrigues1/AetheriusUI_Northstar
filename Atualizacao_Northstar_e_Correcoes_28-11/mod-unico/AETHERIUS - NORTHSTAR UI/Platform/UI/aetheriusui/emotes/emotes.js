/* Roda de gestos (tecla K). Interface de NaoTemJuju/Aetherius_Roda_Animacoes ui/emotes.js
   (GPL-3.0-or-later), ligada ao UI CORE: a página não toca o gesto, só pede ao cliente
   (moduleId 'emotes', client/src/services/services/emoteControl.ts), que valida e executa. */
(function () {
  'use strict';
  const root = document.getElementById('aetherius-emotes');
  const art = window.AetheriusEmoteArt;
  if (!root || !art || !window.AetheriusUI) return;

  // [evento, nome] por categoria, na ordem dos desenhos de AetheriusEmoteArt.artByGroup.
  // Sem 'Cruzar braços' (OffsetArmsCrossedStart): no servidor ele vira a rendição do roubo.
  const groups = [
    ['Cumprimentos', [['IdleWave', 'Acenar'], ['IdleCivilWarCheer', 'Grito de guerra'], ['IdleSalute', 'Saudar'], ['IdleSilentBow', 'Reverência'], ['IdleGetAttention', 'Chamar atenção'], ['IdleLookFar', 'Olhar ao longe'], ['IdleMT_DoorBang', 'Bater à porta']]],
    ['Reações', [['IdleApplaud2', 'Bater palmas'], ['IdleApplaud4', 'Aplaudir'], ['IdleApplaud5', 'Aplauso alto'], ['IdleLaugh', 'Rir'], ['IdleSurrender', 'Render-se'], ['IdleCowerEnter', 'Medo'], ['IdleWipeBrow', 'Enxugar o suor'], ['IdleWounded_02', 'Ferido']]],
    ['Posturas', [['IdleLayDown', 'Deitar'], ['IdleWarmHandsStanding', 'Aquecer mãos'], ['IdleWarmHandsCrouched', 'Aquecer sentado'], ['IdleGrave_01', 'Orar'], ['IdlePray', 'Venerar'], ['IdleSitCrossLeggedEnter', 'Sentar no chão'], ['IdleKneelingEnter', 'Ajoelhar'], ['IdleWounded_03', 'Relaxar sentado']]],
    ['Diálogo', [['IdleGrave_02', 'Postura formal'], ['IdleHandsBehindBack', 'Mãos para trás'], ['IdleExamine', 'Examinar'], ['IdleStudy', 'Estudar'], ['IdleDialogueHandOnChinGesture', 'Refletir'], ['IdlePointFar_01', 'Apontar']]],
    ['Atividades', [['IdleDrink', 'Beber'], ['IdleEatingStandingStart', 'Comer'], ['IdleLooseSweepingStart', 'Varrer'], ['IdleHoe', 'Usar enxada'], ['IdleRitualStart', 'Ritual'], ['IdleNoteRead', 'Ler bilhete'], ['IdleBook_PageTurn', 'Ler livro']]],
    ['Diversão', [['IdleCiceroDance1', 'Dança I'], ['IdleCiceroDance2', 'Dança II'], ['IdleCiceroDance3', 'Dança III'], ['IdleDrumStart', 'Tocar tambor'], ['IdleFluteStart', 'Tocar flauta'], ['IdleLuteStart', 'Tocar alaúde'], ['IdleBlowHornImperial', 'Trompa imperial'], ['IdleBlowHornStormcloak', 'Trompa nórdica']]]
  ];
  // O desenho de 'Cruzar braços' era o primeiro do Diálogo.
  const drawings = art.artByGroup.map(function (list, index) { return index === 3 ? list.slice(1) : list; });

  const nodes = root.querySelector('.emote-nodes');
  const categories = root.querySelector('.emote-categories');
  const previewName = root.querySelector('.emote-preview-name');
  const previewGroup = root.querySelector('.emote-preview-group');
  const previewArt = root.querySelector('.emote-preview-art');
  const toast = root.querySelector('.emote-toast');
  let groupIndex = 0;
  let selected = 0;
  let busy = false;

  function notice(message) {
    toast.textContent = message;
    toast.classList.add('visible');
  }

  function preview(index) {
    const group = groups[groupIndex];
    previewName.textContent = group[1][index][1];
    previewGroup.textContent = group[0].toUpperCase();
    previewArt.innerHTML = art.sketch(drawings[groupIndex][index], index);
  }

  function send(action, payload) {
    if (busy) return;
    busy = true;
    window.AetheriusUI.request('emotes', action, payload).then(function (result) {
      if (result && result.ok === false) notice(result.error && result.error.message || 'Gesto indisponível.');
      else window.AetheriusUI.closeEmotes();
    }).catch(function (error) {
      notice(error && error.message || 'Gesto indisponível.');
    }).finally(function () { busy = false; });
  }

  function render() {
    categories.querySelectorAll('button').forEach(function (button, i) {
      button.classList.toggle('active', i === groupIndex);
      button.setAttribute('aria-pressed', String(i === groupIndex));
    });
    nodes.replaceChildren();
    const items = groups[groupIndex][1];
    items.forEach(function (item, i) {
      const angle = -Math.PI / 2 + (i / items.length) * Math.PI * 2;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'emote-node' + (i === selected ? ' is-selected' : '');
      button.style.left = (50 + 40 * Math.cos(angle)) + '%';
      button.style.top = (50 + 40 * Math.sin(angle)) + '%';
      button.setAttribute('aria-label', item[1]);
      button.innerHTML = art.sketch(drawings[groupIndex][i], i) + '<span class="emote-node-label"></span>';
      button.querySelector('.emote-node-label').textContent = item[1];
      button.addEventListener('mouseenter', function () { preview(i); });
      button.addEventListener('focus', function () { preview(i); });
      button.addEventListener('click', function () {
        selected = i;
        nodes.querySelectorAll('.emote-node').forEach(function (node, j) { node.classList.toggle('is-selected', j === i); });
        send('play', { id: item[0] });
      });
      nodes.append(button);
    });
    preview(Math.min(selected, items.length - 1));
  }

  groups.forEach(function (group, i) {
    const angle = -Math.PI / 2 + i * Math.PI / 3;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'emote-category';
    button.style.left = (50 + 24 * Math.cos(angle)) + '%';
    button.style.top = (50 + 24 * Math.sin(angle)) + '%';
    button.innerHTML = art.sketch(art.categoryArt[i], i) + '<span class="emote-category-label"></span>';
    button.querySelector('span').textContent = group[0];
    button.setAttribute('aria-label', 'Categoria ' + group[0]);
    button.addEventListener('click', function () { groupIndex = i; selected = 0; render(); });
    categories.append(button);
  });

  root.querySelector('.emote-center').addEventListener('click', function () { send('stop', {}); });
  root.addEventListener('contextmenu', function (event) { event.preventDefault(); window.AetheriusUI.closeEmotes(); });
  document.addEventListener('keydown', function (event) {
    if (event.repeat || !root.classList.contains('is-open')) return;
    if (event.code === (window.__aetheriusEmoteCloseCode || 'KeyK')) { event.preventDefault(); window.AetheriusUI.closeEmotes(); }
  });
  // Roda de gestos num botão do mouse (launcher): MouseEvent.button 1/3/4 = scancodes 258/259/260.
  document.addEventListener('mousedown', function (event) {
    if (!root.classList.contains('is-open')) return;
    const code = { 1: 'Mouse258', 3: 'Mouse259', 4: 'Mouse260' }[event.button];
    if (code && code === window.__aetheriusEmoteCloseCode) { event.preventDefault(); window.AetheriusUI.closeEmotes(); }
  });

  window.AetheriusEmotes = Object.freeze({
    setOpen: function (open) {
      root.classList.toggle('is-open', open);
      root.inert = !open;
      root.setAttribute('aria-hidden', String(!open));
      if (open) { toast.classList.remove('visible'); render(); }
    }
  });
  window.AetheriusEmotes.setOpen(false);
}());
