// Gerado de ui-core/frontend/ui-sounds.js (mesmo texto; o teste ui-sounds confere).
// O UiSoundService injeta no navegador do SkyMP (chat, login, painel da Staff, residências).
export const UI_SOUND_SCRIPT = String.raw`/* Aetherius: sons nas telas (pedido do Meleky, 19/11/2026). Só sons do próprio Skyrim.
   A página avisa o tipo de som e o cliente (UiSoundService) toca o SOUN correspondente:
     ok      clique comum                       UIMenuOK
     cancel  fechar, cancelar, voltar           UIMenuCancel
     tab     abas                               UIMenuPrevNext
     next    próxima página                     ITMBookPageTurnForward
     prev    página anterior                    ITMBookPageTurnBackward
     gold    comprar, vender, pagar             ITMGoldUp
     confirm confirmar, aceitar, criar, forjar  UISkillsPerkSelectA
     on/off  liga/desliga (caixas, chaves)      UIItemGenericUp / UIItemGenericDown
     focus   mouse em cima de botão ou aba,     UISkillsFocus
             setas que andam em listas
     take    pegar/guardar no baú, duplo clique ITMGenericUp
             que passa item, pegar a peça
     place   soltar a peça arrastada            ITMGenericDown
     slide   barra deslizante, girar peça       UIInventorySlide
   Além do clique: duplo clique, botão direito, troca em lista de seleção, barras deslizantes,
   arrastar (refino, molde), roda do mouse que gira peça, envio de formulário e atalhos de
   teclado que a tela usou (ESC, TAB, setas, Enter, letras: só toca se a tela tratou a tecla).
   Vale para a UI Core (aetheriusUiSend), a criação de personagem (aetheriusChargen) e o
   navegador do SkyMP (skyrimPlatform.sendMessage).
   Para escolher o som de um elemento: data-sound="<tipo>" (ou "none" para nenhum).
   O mesmo texto vive em client/src/services/services/uiSoundScript.ts (o teste confere). */
(function () {
  'use strict';
  if (window.__aetheriusUiSounds) return;
  window.__aetheriusUiSounds = true;

  var KINDS = ['ok', 'cancel', 'tab', 'next', 'prev', 'gold', 'confirm', 'on', 'off', 'focus', 'take', 'place', 'slide', 'none'];
  var CLICKABLE = 'button,[role="button"],[role="tab"],[role="menuitem"],[role="option"],[role="switch"],' +
    '[role="checkbox"],[role="radio"],a[href],summary,select,input[type="checkbox"],input[type="radio"],' +
    'input[type="button"],input[type="submit"],input[type="reset"]';
  // Hover só em controles de verdade (botão, aba, link), não em linhas de lista: senão vira metralhadora.
  var HOVERABLE = 'button,[role="button"],[role="tab"],[role="menuitem"],a[href],input[type="button"],input[type="submit"]';
  // Arrastar: pegar toca ao apertar e soltar ao largar. Desenhar o molde só "desliza" no começo do traço.
  var DRAG = [['.refine-board,[data-sound-drag]', 'take', 'place'], ['[data-mold-canvas]', 'slide', null]];
  // Roda do mouse que a tela usa (girar a peça do refino).
  var WHEEL = '.refine-board,[data-sound-wheel]';
  // Duplo clique que a tela usa (passar o item no baú).
  var DBLCLICK = '.ct-row,[data-sound-dblclick]';
  // Botão direito que fecha (roda de gestos).
  var CONTEXT_CANCEL = '#aetherius-emotes,[data-sound-context="cancel"]';
  var EDITABLE = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]),' +
    'textarea,select,[contenteditable=""],[contenteditable="true"]';
  var SHORT = 32;
  var RULES = [
    ['cancel', /(^|[-_])(close|closer|cancel|back|dismiss|exit|fechar|cancelar|voltar)([-_]|$)/i,
      /^(x|×|✕|✖|fechar|cancelar|voltar|sair|n[ãa]o|close|cancel|back|exit|no)$/i],
    ['gold', /(^|[-_])(buy|sell|purchase|pay|gold|comprar|vender|pagar)([-_]|$)/i,
      /^(comprar|vender|pagar|confirmar compra|confirmar venda|buy|sell|purchase)\b/i],
    ['confirm', /(^|[-_])(confirm|accept|finish|learn|craft|forge|refine|primary|confirmar|aceitar|finalizar|forjar)([-_]|$)/i,
      /^(confirmar|aceitar|concluir|finalizar|aprender|criar|forjar|fabricar|refinar|melhorar|salvar|encaixar|confirm|accept|finish|craft)\b/i],
    ['take', /(^|[-_])(take|store|pegar|guardar)([-_]|$)/i, /^(pegar|guardar|pegar tudo|guardar tudo|todos|take|store|take all)$/i],
    ['prev', /(^|[-_])(prev|previous|anterior)([-_]|$)/i, /^(‹|«|<|◀|anterior|prev|previous)$/i],
    ['next', /(^|[-_])(next|proxima|próxima)([-_]|$)/i, /^(›|»|>|▶|pr[óo]xim[ao]|next)$/i],
    ['tab', /(^|[-_])(tab|tabs|page|pager|pagination)([-_]|$)/i, null]
  ];
  var MAX_DEPTH = 8;
  var lastAt = 0;
  var lastHover = null;
  var lastHoverAt = 0;
  var lastSlideAt = 0;
  var dragging = null;

  function isDisabled(el) {
    return !!(el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('[inert],fieldset[disabled]'));
  }

  function pointerCursor(el) {
    try { return window.getComputedStyle(el).cursor === 'pointer'; } catch (e) { return false; }
  }

  // Sobe a partir do alvo até achar o elemento clicável: um controle (button, aba, link...) ou
  // um bloco com cursor de mãozinha (cartas, itens, linhas de lista feitas com div).
  function findClickable(start, selector, usePointer) {
    var el = start && start.nodeType === 1 ? start : start && start.parentElement;
    for (var depth = 0; el && el !== document.body && el !== document.documentElement && depth < MAX_DEPTH; depth += 1) {
      if (el.matches(selector) || (usePointer && pointerCursor(el))) return el;
      el = el.parentElement;
    }
    return null;
  }

  function tokens(el) {
    var cls = typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '');
    return (cls + ' ' + (el.id || '')).split(/\s+/).filter(Boolean);
  }

  function label(el) {
    var text = el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.value || '';
    return String(text).replace(/\s+/g, ' ').trim();
  }

  function toggleKind(el) {
    var role = el.getAttribute('role');
    if (el.matches('input[type="checkbox"],input[type="radio"]')) return el.checked ? 'on' : 'off';
    if (role === 'switch' || role === 'checkbox') return el.getAttribute('aria-checked') === 'true' ? 'off' : 'on';
    if (el.hasAttribute('aria-pressed')) return el.getAttribute('aria-pressed') === 'true' ? 'off' : 'on';
    return null;
  }

  function classify(el) {
    var forced = el.closest('[data-sound]');
    if (forced && KINDS.indexOf(forced.getAttribute('data-sound')) >= 0) return forced.getAttribute('data-sound');
    if (el.type === 'reset') return 'cancel';
    var toggle = toggleKind(el);
    if (toggle) return toggle;
    var list = tokens(el);
    var text = label(el);
    for (var i = 0; i < RULES.length; i += 1) {
      var rule = RULES[i];
      if (list.some(function (t) { return rule[1].test(t); })) return rule[0];
      if (rule[2] && text.length <= SHORT && rule[2].test(text)) return rule[0];
    }
    if (el.getAttribute('role') === 'tab' || el.closest('[role="tablist"]')) return 'tab';
    return 'ok';
  }

  function send(kind) {
    try {
      if (typeof window.aetheriusUiSend === 'function') {
        // Sem sessionId: o cliente não repassa ao servidor; só o UiSoundService lê.
        window.aetheriusUiSend(JSON.stringify({ protocolVersion: 1, kind: 'request', messageId: 'som', correlationId: 'som', moduleId: 'presentation', action: 'sound', payload: { sound: kind } }));
      } else if (typeof window.aetheriusChargen === 'function') {
        // Criação de personagem: o DLL toca o som (comando "sound"). Só o DLL novo marca
        // __aetheriusChargenSound; o antigo responderia a cada som reenviando o estado da tela.
        if (window.__aetheriusChargenSound === true) window.aetheriusChargen(JSON.stringify({ type: 'sound', sound: kind }));
      } else if (window.skyrimPlatform && typeof window.skyrimPlatform.sendMessage === 'function') {
        window.skyrimPlatform.sendMessage('aetherius-ui:som', kind);
      }
    } catch (e) { /* som é opcional */ }
  }

  function target(event) {
    var t = event.target;
    return t && t.nodeType === 1 ? t : t && t.parentElement;
  }

  function muted(el) {
    var forced = el && el.closest('[data-sound]');
    return !!(forced && forced.getAttribute('data-sound') === 'none');
  }

  // Som de uma ação: no máximo um a cada 25 ms (clique + tecla + envio do mesmo gesto viram um só;
  // tudo isso chega em menos de 5 ms; ninguém clica duas vezes em 25 ms).
  function action(kind, force) {
    var now = Date.now();
    if (!force && now - lastAt < 25) return;
    lastAt = now;
    send(kind);
  }

  // Sons contínuos (barra deslizante, girar peça): um "tique" a cada 90 ms.
  function slide() {
    var now = Date.now();
    if (now - lastSlideAt < 90) return;
    lastSlideAt = now;
    send('slide');
  }

  document.addEventListener('click', function (event) {
    if (event.button !== undefined && event.button !== 0) return;
    var el = findClickable(event.target, CLICKABLE, true);
    if (!el || isDisabled(el)) return;
    var kind = classify(el);
    if (kind === 'none') return;
    lastHover = el;
    action(kind);
  }, true);

  // Duplo clique: o baú passa o item de lado (o primeiro clique já tocou o "ok").
  document.addEventListener('dblclick', function (event) {
    var el = target(event);
    if (!el || muted(el) || el.closest('button') || !el.closest(DBLCLICK)) return;
    action('take', true);
  }, true);

  // Botão direito: no inventário equipa na mão esquerda; na roda de gestos fecha.
  document.addEventListener('contextmenu', function (event) {
    var el = target(event);
    if (!el || muted(el)) return;
    if (el.closest(CONTEXT_CANCEL)) { action('cancel'); return; }
    var hit = findClickable(el, CLICKABLE, true);
    if (hit && !isDisabled(hit)) action('ok');
  }, true);

  // Escolher a opção numa lista de seleção (o clique que abre a lista já tocou).
  document.addEventListener('change', function (event) {
    var el = target(event);
    if (el && !muted(el) && el.matches('select')) action('ok', true);
  }, true);

  // Barra deslizante (aparência da criação de personagem, configurações).
  document.addEventListener('input', function (event) {
    var el = target(event);
    if (el && !muted(el) && el.matches('input[type="range"]')) slide();
  }, true);

  // Arrastar a peça (refino) e desenhar o molde (curtume).
  document.addEventListener('pointerdown', function (event) {
    if (event.button !== 0) return;
    var el = target(event);
    if (!el || muted(el)) return;
    for (var i = 0; i < DRAG.length; i += 1) {
      if (el.closest(DRAG[i][0])) { dragging = DRAG[i]; action(DRAG[i][1]); return; }
    }
  }, true);
  document.addEventListener('pointerup', function () {
    var drop = dragging && dragging[2];
    dragging = null;
    if (drop) action(drop, true);
  }, true);

  // Roda do mouse que gira a peça. Só conta se a tela usou a roda (preventDefault).
  window.addEventListener('wheel', function (event) {
    var el = target(event);
    if (event.defaultPrevented && el && el.closest(WHEEL) && !muted(el)) slide();
  }, { passive: true });

  // Formulário enviado com Enter, sem clique no botão (buscas do painel da Staff).
  document.addEventListener('submit', function (event) {
    var el = target(event);
    if (el && !muted(el)) action('confirm');
  }, true);

  // Atalhos de teclado. Fica no fim da propagação (window, sem captura) e só toca quando a tela
  // tratou a tecla (preventDefault): ESC/Backspace voltam, TAB troca, setas andam, o resto age.
  // Letras só nas nossas telas (UI Core, criação): no navegador do SkyMP o chat pode segurar
  // teclas e não queremos barulho a cada letra.
  window.addEventListener('keydown', function (event) {
    if (!event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    var el = target(event);
    if (el && muted(el)) return;
    var key = event.key || '';
    var typing = !!(el && el.closest(EDITABLE));
    if (key === 'Escape') { action('cancel'); return; }
    if (key === 'Backspace') { if (!typing) action('cancel'); return; }
    if (key === 'Tab') { action('tab'); return; }
    if (/^Arrow/.test(key)) { action('focus', true); return; }
    if (key === 'Enter') { action('ok'); return; }
    var ownPage = typeof window.aetheriusUiSend === 'function' || typeof window.aetheriusChargen === 'function';
    if (key.length === 1 && !typing && ownPage) action('ok');
  });

  document.addEventListener('mouseover', function (event) {
    var el = findClickable(event.target, HOVERABLE, false);
    if (el === lastHover) return;
    lastHover = el;
    if (!el || isDisabled(el) || muted(el)) return;
    var now = Date.now();
    if (now - lastHoverAt < 90 || now - lastAt < 150) return;
    lastHoverAt = now;
    send('focus');
  }, true);

  window.AetheriusUiSounds = { classify: classify, findClickable: findClickable };
})();
`;
