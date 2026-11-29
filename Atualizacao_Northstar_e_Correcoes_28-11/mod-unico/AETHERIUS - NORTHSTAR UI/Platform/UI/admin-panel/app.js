/* Standalone view. Only the transport knows about Skyrim Platform. No console executor. */
(() => {
  'use strict';
  if (window.AetheriusAdmin) return;
  console.info('Aetherius Sobrenatural F7 frontend: 20261115-r2');
  const assetBase = new URL('./assets/', document.currentScript.src);
  const root = document.createElement('section');
  root.id = 'aetherius-admin'; root.hidden = true; root.setAttribute('aria-label', 'Painel administrativo Aetherius');
  document.body.append(root);
  const state = { open: false, tab: 'moderation', target: null, actions: [], items: [], players: { rows: [], total: 0, page: 1 }, audit: { rows: [], total: 0, page: 1 }, filters: {}, notice: null, busy: false, operator: null, query: '', dialog: null };
  const pending = new Map();
  state.access = null; state.accessUser = null; state.accessHistory = null; state.accessQuery = '';
  state.mode = window.AetheriusAdminReadOnly ? 'official-readonly' : 'local';
  const isOfficial = () => ['official-readonly','official-api','official-game'].includes(state.mode);
  // The deployed game backend advertises its available actions in the open response.
  const isGameMode = () => state.mode === 'official-game';
  const apiAccess = () => state.mode==='official-api' || state.access?.mode==='official-api';
  state.accessSettings = null; state.accessPage = null; state.accessObserved = null;
  const newPurchases = () => ({filters:{},data:null,loading:false,error:null,cursors:[null],page:0});
  state.shopPurchases=false; state.purchases=newPurchases(); let purchaseTicket=0;
  const discarded = new Set();
  let generation = 0;
  let directoryTicket=0, managerTicket=0;
  state.directory=null; state.directoryFilters={query:'',role:'',ban:'',whitelist:''};
  state.registeredPlayers=null; state.registeredLoading=false; state.sidebarPage=1; state.sidebarQuery=''; state.sidebarError=''; state.accessSeen=false;
  let registeredTicket=0;
  function discard(id) { discarded.add(id); if (discarded.size > 256) discarded.delete(discarded.values().next().value); }
  const categories = [['moderation', 'Moderação', 'Atendimento e controle da sessão.'], ['administration', 'Administração', 'Inventário, economia e ferramentas de atendimento.'], ['resources', 'Catálogos', 'Inventários de jogadores: pesquise por item ou por jogador.'], ['audit', 'Auditoria', 'Consulte o resultado e o motivo de cada operação.'], ['staff', 'Staff', 'Acesso e responsabilidades da equipe.']];
  const resourceLabels = {items:'Itens',playerInventory:'Inventários de jogadores',animations:'Animações',destinations:'Destinos',npcs:'NPCs',zones:'Zonas de NPCs',jobs:'Trabalhos de transporte',factionRoles:'Cargos RP',professions:'Profissões',pets:'Acompanhantes',bans:'Contas banidas'};
  categories.push(['purchases','Registro de compras','Histórico da loja do jogo · valores pagos em Diademas.']);
  categories.push(['access', 'Acesso', 'Fila da whitelist: consulte, aprove ou revogue o acesso.']);
  // Aetherius: destinos e animações (categoria tools) ganham uma aba; a 0.3.3 não tinha onde mostrá-los.
  categories.splice(2, 0, ['tools', 'Ferramentas', 'Destinos salvos e animações.']);
  // Aetherius: mapa das áreas de spawn de inimigos (ADM e Superadmin, recurso spawnMap do servidor).
  categories.splice(4, 0, ['spawns', 'Spawns', 'Áreas de spawn de inimigos. Clique num ponto para ver quem nasce ali.']);
  categories.splice(2, 0, ['supernatural', 'Sobrenatural', 'Maldições, progressão e formas do jogador selecionado.']);
  // Clima/calendário: revisão ambiental atual e região do operador (preenchidas pelo diálogo de clima).
  state.environmentRevision = null; state.environmentRegion = null; state.environmentRegionName = null;
  state.staffModes=null; state.resources = []; state.resourceKind = 'playerInventory'; state.resourceData = null; state.inventorySearchBy='items'; state.inventoryOwner=null; state.inventoryInspection=false; state.inventoryBack=null; state.resourceLoading=false;
  let resourceRequest=0;
  // Aba Spawns: o mapa vem inteiro numa consulta; zoom, posição e seleção sobrevivem ao redesenho.
  const newSpawnMapState=()=>({data:null,loading:false,error:null,view:null,selected:null,query:'',show:{bandit:true,animal:true,prey:false,dungeon:true},pin:null});
  state.spawnMap=newSpawnMapState();
  let spawnMapRequest=0;
  const statusLabels = { succeeded: 'Concluída', accepted: 'Recebida', rejected: 'Recusada', failed: 'Falhou', unknown: 'A conferir' };
  const roleLabels = { moderator: 'M+ · Moderador', admin: 'A+ · Administrador', owner: 'Responsável', superadmin: 'S+ · Superadministrador', user: 'Jogador', observer: 'Somente leitura' };
  // Presentation restrictions are additional to every permission returned by the server.
  function staffScope(scope) {
    if(!isOfficial())return true;
    const levels={moderator:1,admin:2,superadmin:3},required={panel:1,audit:1,support:1,inspect:1,give:2,characters:2,basic:2,staff:2,organization:2,environment:2,spawns:2,gold:3,managePlayers:3,advanced:3};
    return Object.hasOwn(levels,state.operator?.role) && Object.hasOwn(required,scope) && levels[state.operator.role]>=required[scope];
  }
function scopeForRequest(type,data={}) {
  if(type==='shop.purchases.list')return 'basic';
  if(type==='residenceDoor'||type==='jarlAdmin')return 'advanced';
  // Aetherius: clima e calendário (AetheriusWeatherSystem) voltam, para ADM ou acima.
  if(type==='weather'||type==='time'||(type==='action'&&/^(weather|time)\./.test(String(data.action))))return 'environment';
  if(type==='action'&&['character.retire','character.delete'].includes(data.action))return 'unavailable';
  if(type==='audit'||(type==='access'&&data.operation==='audit'))return 'audit';
  if(type==='access'&&['ban','unban','vip'].includes(data.operation))return 'managePlayers';
  if(type==='resources')return data.kind==='playerDirectory'?'panel':data.kind==='items'?'give':data.kind==='playerInventory'?'inspect':data.kind==='factionRoles'?'organization':data.kind==='bans'?'managePlayers':data.kind==='spawnMap'?'spawns':['weathers','weatherRegions'].includes(data.kind)?'environment':'advanced';
  if(type!=='action')return 'panel';
  if(/^supernatural\./.test(String(data.action)))return 'characters';
  if(data.action==='staff.mode')return ['noclip','ghost','reset'].includes(data.params?.mode)?'support':'advanced';
  return ({'player.kick':'support','player.teleportTo':'support','player.bring':'support','inventory.grant':'give','identity.reveal':'basic','economy.setGold':'gold','economy.addGold':'gold','economy.addDiademas':'gold','staff.manage':'staff','class.set':'characters','class.level':'characters','profession.inspect':'characters','profession.assign':'characters','profession.progress.set':'characters','spawn.pin':'spawns','faction.membership':'organization','player.ban':'managePlayers','player.unban':'managePlayers'})[data.action] || 'advanced';
}
  function clearRestrictedStaffData() {
    if(!state.shopPurchases || !staffScope('basic')){
      purchaseTicket++;state.purchases=newPurchases();
      if(state.tab==='purchases')state.tab='moderation';
      if(state.dialog?.dataset.scope==='purchases'){state.dialog.remove();state.dialog=null;}
    }
    if(!staffScope('audit')){state.audit={rows:[],total:0,page:1};state.accessHistory=null;state.accessPage=null;if(state.tab==='audit')state.tab=isGameMode()?'moderation':'access';}
    if(!staffScope('give'))state.items=[];
  }
  function node(tag, text, className) { const element = document.createElement(tag); if (text !== undefined && text !== null) element.textContent = text; if (className) element.className = className; return element; }
  // Original pen-line drawings. Deliberate asymmetry and short hatch strokes,
  // without filters or external icon fonts, keep the drawings crisp in CEF.
  const drawings = {
    shield: ['M16 3.5 5.5 7l.8 11.3c.7 5 5.8 8.8 9.5 11 4.8-2.4 9.3-6.1 10-11.7l.6-10.2Z','M8.7 8.8l.6 9.1c.5 3.4 3.4 6.2 6.6 8.2M16 7v14M11 15l3.3 3.6 7-8.1'],
    tools: ['M7 3.5l4.7 4.3-3.6 3.7-4.5-4.6c-2.2 5.5 2.2 9.3 6.8 7.5l13.1 14 3.8-3.6-14-13.5C15.4 7 12 2.2 7 3.5Z','M24 4l4 3-9 9M15 21l-7 7-3-3 7-7M24 24l1.2 1.2'],
    bag: ['M11 9 8 3.5l6 1.3 4-1 5 .2-4.5 5.6M10 11c-2 4-7 8.3-5.2 13.5 1.6 5 19 5.2 21.9.4C30 19.6 23 14 21 11Z','M9.5 9.2l13 .2M12 14c-3 3-4.2 7-3.4 9.5M19 15.5c-7.2-2.5-7.3 4.3-2 4.7 5 .4 4.6 5.7-2.5 3.8M17.2 13.4l-.7 12.7'],
    ledger: ['M8 4.2 26 3l-1 25-17.8.8Z','M8 8 4 8M8 14H4M8 20H4M8 26H4M12 9l10-.7M12 14l9-.4M12 19l6-.3M12 24l9-.5M23 6l-.4 19'],
    crown: ['M4 9 10 15 16 4l6 11 6-7-3.2 17-18 .5Z','M8 22l16-.5M7 28l18-.6M15 20h2M4 5.5v1M28 4.5v1'],
    person: ['M16 4c-7 .1-7 10.6.1 10.7C23 14.2 23.6 4.2 16 4Z','M5 28l.7-4.5c1.3-8.5 19.4-8.2 20.5-.4l.5 4.4Z','M9 23l-.2 3M23 23v2.5'],
    arrow: ['M3 16.3 27 16M19 7.5l9 8.4-8.8 9','M20 10.7l5.5 5.2-5.1 5.7M5 19h7'],
    bring: ['M28 16.2 5 16M13 7.5 4 16l9 8.5','M11.5 11l-5.2 5 5.2 5M20 19l6-.2'],
    door: ['M5 28 6 5l14-2-.4 8M6 26l13 3 .4-9M12 17l.7-.1','M15 16l14 .2-5-5M29 16l-5 5M8 7l-.4 16'],
    residence: ['M2.8 15.7 15.6 4.4 29 15.3M6.2 14.5l-.2 13 19.6-.3-.2-12M19.8 7.7l.1-3.3 3.4.1v6.1','M12.4 27.4l.2-8.4 6.1-.2.1 8.5M4.8 16.7l11-9.6 10.5 8.8M9 29.4l13.5-.2'],
    ban: ['M16 3.5C-.4 3.4-.4 28.6 16.5 28.3 33 28 32 3.3 16 3.5Z','M7 7.4l18 17.5M8 10l14 13M7 21c1 3 3 4.4 5 5'],
    heart: ['M16 9C8-2-1 8.4 4.8 16.4L16 28l11.3-12C33 7.7 22.8-1.8 16 9Z','M5 16h7l2-5 3 10 2.5-5H28M8 22l4 4'],
    box: ['M4 10 16 4l12 6-1 16-11 4-12-5Z','M4 10l12 6 12-6M16 16v14M10 7l12 6-.2 5-4 1.5M7 21l4 1.5M7 24l3 1'],
    coins: ['M4 18c0-4 16-4 16 .2S4 22 4 18ZM4 18v7c0 4 16 4 16 0v-7M4 22c3 2.5 12 2.4 16 0','M13 7c0-4 16-4 16 0s-16 4-16 0ZM13 7v6M29 7v12c-.5 2-3 3-6 3M15 11c4 2 10 2 14-.4M23 15.6l6-1.3M7 24v1M11 25v1'],
    skull: ['M7 18C-2 3 27-4 27 11c.2 3.4-1.7 5.2-3.3 7.4L23 27l-14 .5Z','M10 20l-.1 6M14 23v4M18 23v4M21 21l-.1 6M14 19l2-4 2 4ZM7 12l5 1-1 3-3-1ZM21 12l-3 1 1 3 3-1Z'],
    eye: ['M2.5 16c8-12 18-13 27 0C20 27 10 27 2.5 16Z','M16 10c-8 0-7.3 13 .5 12.3C24 22 23 10 16 10ZM7 6l2 2M16 2v3M25 5l-2 3M14 13l-1.5 3'],
    flag: ['M8 30 9 3M10 5c6-6 9 7 17 .7l-1 15c-8 5-10-7-17-1','M12 7l-.5 8M5 29h8M18 10l5 2'],
    cloud: ['M7 22C-1 21 1 10 8.5 11 9 0 25 1 25 12c9-1 8 11 .5 11Z','M10 26l-2 4M17 25l-2 5M24 26l-2 4M11 8c2-3 6-3 8-.5'],
    spark: ['M16 3l3.2 9.7L29 16l-10 3.4L16 30l-3.2-10.4L3 16l9.8-3.5Z','M5 4l4 4M24 25l4 4M27 4l-3 4M5 27l3-3'],
    search: ['M14 4C1 3.8.4 23 13.7 23 27.7 23 27 4 14 4Z','M21 21l8 8M23 21l7 7M8 10c1-2 2-3 5-3'],
    close: ['M8 8l16 16M24 8 8 24'],
    refresh: ['M26 11C20-1 5 5 5 16c0 11 16 17 23 3M27 4l-.3 8-8-.3','M8 18c1 6 8 8 12 5'],
    lock: ['M8 14V9c0-10 16-10 16 0v5M5 14l22-.5-.6 15L5 28Z','M16 19v5M9 17l-.3 8'],
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 32 32'); svg.setAttribute('class', 'aap-icon');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    for (const d of drawings[name] || drawings.spark) {
      const stroke = document.createElementNS(svg.namespaceURI, 'path'); stroke.setAttribute('d', d); svg.append(stroke);
    }
    return svg;
  }
  const actionIcons = { 'player.teleportTo':'arrow', 'player.bring':'bring', 'player.kick':'door', 'player.ban':'ban', 'player.unban':'lock', 'player.recover':'heart', 'inventory.grant':'box', 'economy.setGold':'coins', 'economy.addGold':'coins', 'economy.addDiademas':'coins', 'identity.reveal':'eye', 'character.retire':'skull', 'character.reset':'skull','world.animation':'flag', 'world.probe':'search', 'staff.mode':'eye',  'npc.spawn':'person', 'staff.manage':'crown', 'whitelist.manage':'ledger' };
  function button(text, callback, className) {
    const element = node('button', null, className); element.type = 'button'; element.addEventListener('click', callback);
    const glyph = /^(Fechar|Cancelar)/.test(text) ? 'close' : /^(Buscar|Filtrar)/.test(text) ? 'search' : /^Atualizar/.test(text) ? 'refresh' : text === 'Anterior' ? 'bring' : text === 'Próxima' ? 'arrow' : null;
    if (glyph) { element.append(icon(glyph), node('span', text)); element.classList.add('aap-with-icon'); }
    else element.textContent = text;
    return element;
  }
  // Tilted UI paints CEF's PET_VIEW only. Native select popups use PET_POPUP,
  // so keep form values in the select but draw the entire menu in the page.
  const enhancedSelects = new WeakMap();
  let selectSequence = 0, activeSelect = null;
  function closeSelect(focus = false) {
    if (!activeSelect) return;
    const { trigger, menu } = activeSelect; activeSelect = null;
    menu.remove(); trigger.setAttribute('aria-expanded', 'false'); trigger.removeAttribute('aria-activedescendant');
    if (focus && trigger.isConnected) trigger.focus();
  }
  function enhanceSelects() {
    for (const select of root.querySelectorAll('select')) {
      if (enhancedSelects.has(select)) continue;
      const label = select.closest('label');
      const title = select.getAttribute('aria-label') || (label && [...label.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim()) || 'Selecionar opção';
      const id = `aap-select-${++selectSequence}`;
      const trigger = button('', () => { if (activeSelect?.trigger === trigger) closeSelect(); else show(); }, 'aap-select');
      trigger.id = id; trigger.setAttribute('role', 'combobox'); trigger.setAttribute('aria-label', title);
      trigger.setAttribute('aria-haspopup', 'listbox'); trigger.setAttribute('aria-expanded', 'false'); trigger.setAttribute('aria-controls', id + '-list');
      select.hidden = true; select.tabIndex = -1; select.setAttribute('aria-hidden', 'true'); select.after(trigger);
      const sync = () => {
        trigger.textContent = select.selectedOptions[0]?.textContent || 'Selecione…'; trigger.disabled = select.disabled;
        trigger.setAttribute('aria-required', String(select.required));
        if (activeSelect?.trigger === trigger) closeSelect();
      };
      enhancedSelects.set(select, trigger); sync();
      select.addEventListener('change', sync);
      select.addEventListener('invalid', event => { event.preventDefault(); trigger.setAttribute('aria-invalid', 'true'); trigger.focus(); show(); });
      new MutationObserver(sync).observe(select, { childList:true, subtree:true, characterData:true, attributes:true });
      let index = -1, options = [], rows = [], prefix = '', typedAt = 0;
      function highlight(next) {
        index = next;
        rows.forEach((row, i) => { row.classList.toggle('aap-active', i === index); });
        if (rows[index]) {
          trigger.setAttribute('aria-activedescendant', rows[index].id);
          const row = rows[index], menu = row.parentElement;
          if (row.offsetTop < menu.scrollTop) menu.scrollTop = row.offsetTop;
          else if (row.offsetTop + row.offsetHeight > menu.scrollTop + menu.clientHeight) menu.scrollTop = row.offsetTop + row.offsetHeight - menu.clientHeight;
        }
      }
      function choose() {
        if (!options[index] || select.disabled) return;
        select.value = options[index].value; trigger.removeAttribute('aria-invalid');
        closeSelect(true); select.dispatchEvent(new Event('input', {bubbles:true})); select.dispatchEvent(new Event('change', {bubbles:true}));
      }
      function show() {
        if (trigger.disabled || !trigger.isConnected) return;
        closeSelect(); options = [...select.options].filter(option => !option.disabled && !option.hidden);
        const menu = node('div', null, 'aap-select-menu'); menu.id = id + '-list'; menu.setAttribute('role', 'listbox'); menu.setAttribute('aria-label', title);
        rows = options.map((option, i) => {
          const row = node('div', option.textContent, 'aap-select-option'); row.id = `${id}-option-${i}`;
          row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(option.value === select.value));
          row.addEventListener('mousedown', e => e.preventDefault());
          row.addEventListener('mousemove', () => { if (index !== i) highlight(i); });
          row.addEventListener('click', () => { index = i; choose(); }); menu.append(row); return row;
        });
        if (!rows.length) menu.append(node('div', 'Nenhuma opção disponível', 'aap-select-empty'));
        function position() {
          const rect = trigger.getBoundingClientRect(), bounds = root.getBoundingClientRect();
          // The menu is a direct child of the translated panel. Position in its
          // padding-box coordinates, not viewport coordinates (which add the offset twice).
          const left = rect.left - bounds.left - root.clientLeft;
          const top = rect.top - bounds.top - root.clientTop;
          const width = Math.min(rect.width, root.clientWidth - 16);
          const below = Math.max(0, root.clientHeight - top - rect.height - 8), above = Math.max(0, top - 8);
          const upwards = below < 180 && above > below;
          menu.style.width = `${width}px`; menu.style.left = `${Math.max(8, Math.min(left, root.clientWidth - width - 8))}px`;
          menu.style.maxHeight = `${Math.min(280, upwards ? above : below)}px`;
          menu.style.top = `${upwards ? top - Math.min(menu.scrollHeight + 2, 280, above) - 4 : top + rect.height + 4}px`;
        }
        root.append(menu); activeSelect = {trigger, menu, position}; trigger.setAttribute('aria-expanded', 'true'); trigger.focus(); position();
        highlight(Math.max(0, options.findIndex(option => option.value === select.value)));
      }
      trigger.addEventListener('keydown', event => {
        const isOpen = activeSelect?.trigger === trigger;
        if (event.key === 'Escape' && isOpen) { event.preventDefault(); event.stopPropagation(); closeSelect(true); return; }
        if (event.key === 'Tab') { closeSelect(); return; }
        if (['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(event.key)) {
          event.preventDefault(); event.stopPropagation();
          if (!isOpen) { show(); return; }
          if (event.key === 'Enter' || event.key === ' ') choose();
          else highlight(event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : Math.max(0, Math.min(options.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))));
        } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          event.preventDefault(); if (!isOpen) show();
          prefix = Date.now() - typedAt > 700 ? event.key : prefix + event.key; typedAt = Date.now();
          const next = options.findIndex(option => option.textContent.toLocaleLowerCase().startsWith(prefix.toLocaleLowerCase()));
          if (next >= 0) highlight(next);
        }
      });
    }
  }
  document.addEventListener('mousedown', event => { if (activeSelect && !activeSelect.trigger.contains(event.target) && !activeSelect.menu.contains(event.target)) closeSelect(); });
  root.addEventListener('scroll', event => { if (activeSelect && !activeSelect.menu.contains(event.target)) activeSelect.position(); }, true);
  window.addEventListener('resize', () => closeSelect());
  function focusGame(value) { if (window.skyrimPlatform) window.skyrimPlatform.sendMessage('aetherius-admin:focus', value); }
  // Aetherius: com Alt+Tab o Skyrim pausa (bAlwaysActive=0) e para de levar pedidos e respostas,
  // mas os timers desta página continuam. O cliente chama __aetheriusGameTick a cada ~0,5 s
  // enquanto o jogo roda; o prazo dos pedidos só corre nesse tempo e a reautorização espera,
  // em vez de fechar o painel (ou abri-lo atrasado) por uma "falta de resposta" da pausa.
  let gameTickAt = 0;
  window.__aetheriusGameTick = () => { gameTickAt = Date.now(); };
  function gameRunning() { return !window.skyrimPlatform || gameTickAt === 0 || Date.now() - gameTickAt < 2000; }
  // Recovery never retains credentials, operator data or actionable forms.
  let recovery = null;
  function suspendPanel(code) {
    const previous = recovery;
    close();
    const explicitDenial = code === 'SESSION_EXPIRED' || code === 'FORBIDDEN';
    recovery = {code:explicitDenial?code:'UNAVAILABLE', attempts:previous?.attempts || 0, nextAt:Date.now()+5000};
    state.open = true; root.hidden = false; focusGame(true); renderRecovery();
  }
  function renderRecovery() {
    if(!recovery)return;
    root.replaceChildren();applyPanelGeometry();
    const header=node('header',null,'aap-header');
    const brand=node('div',null,'aap-brand');brand.append(node('h1','Painel Administrativo'));
    const controls=node('div',null,'aap-window-controls');
    const exit=button('',close);exit.append(icon('close'));exit.className='aap-close-panel';exit.setAttribute('aria-label','Fechar painel');controls.append(exit);header.append(brand,node('div'),controls);bindPanelDrag(header);
    const body=node('div',null,'aap-content');body.setAttribute('role','status');
    Object.assign(body.style,{padding:'24px',maxWidth:'720px',display:'flex',flexDirection:'column',gap:'16px'});
    const messages={
      SESSION_EXPIRED:'A sessão não pôde ser validada. Ela pode ter expirado ou o acesso ter mudado. Entre novamente pelo fluxo de login do jogo e tente reabrir o painel.',
      FORBIDDEN:'O servidor recusou a autorização. Confira suas permissões com a administração.',
      FOCUS_PAUSED:'O jogo deixou de direcionar os controles ao painel. Pressione F7 para retomar com uma nova validação de acesso.',
      UNAVAILABLE:'Não foi possível confirmar o acesso ao servidor. As ações estão bloqueadas até a reconexão.'
    };
    body.append(node('h3',recovery.code==='FOCUS_PAUSED'?'Painel em pausa':recovery.code==='UNAVAILABLE'?'Reconectando ao painel':'Acesso interrompido'),node('p',messages[recovery.code]),node('p','Nenhuma ação será repetida automaticamente. Se havia uma operação pendente, consulte a auditoria antes de repetir.','muted'));
    const retry=button(opening?'Verificando…':recovery.code==='FOCUS_PAUSED'?'Retomar painel':'Tentar novamente',()=>{recovery.attempts=0;open();});retry.disabled=opening;retry.style.alignSelf='flex-start';body.append(retry);
    if(recovery.code==='UNAVAILABLE' && recovery.attempts>=3)body.append(node('p','O servidor continua indisponível. Tente novamente quando a conexão retornar.','muted'));
    root.append(header,body);
  }
  setInterval(()=>{
    if(!recovery || recovery.code!=='UNAVAILABLE' || recovery.attempts>=3 || opening || !gameRunning() || Date.now()<recovery.nextAt)return;
    recovery.attempts++;
    // Only a fresh authorization query is retried, never an administrative action.
    open();
  },1000);

  function request(type, data = {}) {
    if (recovery && !['open','close'].includes(type)) return Promise.reject(new Error('Aguarde a revalidação do acesso.'));
    const scope=scopeForRequest(type,data);
    const controlled=!['open','close'].includes(type);
    if(controlled && !staffScope(scope))return Promise.reject(new Error('Seu nível de staff não permite esta operação.'));
    const requestId = crypto.randomUUID ? crypto.randomUUID() : `req_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const message = { version: 1, requestId, type, data };
    const promise = new Promise((resolve, reject) => {
      // 12 s de jogo rodando (o clearTimeout dos outros caminhos também cancela este intervalo).
      let waited = 0; const startedAt = Date.now();
      const timer = setInterval(() => { if (gameRunning()) waited += 1000; if (waited < 12000 && Date.now() - startedAt < 60000) return; clearInterval(timer); pending.delete(requestId); discard(requestId); reject(new Error(type === 'action' || (type === 'jarlAdmin' && data.command !== 'snapshot') || (type === 'access' && !['lookup', 'audit'].includes(data.operation)) ? 'Resultado não confirmado. Consulte o histórico antes de repetir a ação.' : 'Servidor sem resposta. Tente atualizar em alguns segundos.')); }, 1000);
      pending.set(requestId, { resolve:response=>controlled&&!staffScope(scope)?reject(new Error('A permissão mudou durante a consulta.')):resolve(response), reject, timer });
      try {
        if (window.AetheriusAdminReadOnly) window.AetheriusAdminReadOnly.send(message, receive);
        else if (window.AetheriusAdminDemo) window.AetheriusAdminDemo.send(message, receive);
        else if (window.skyrimPlatform) window.skyrimPlatform.sendMessage('cef::ui:event', 'admin:request', message);
        else throw new Error('Abra este painel pelo Skyrim. Para visualizar dados fictícios, utilize demo.html.');
      } catch (error) { clearTimeout(timer); pending.delete(requestId); reject(error); }
    });
    return promise;
  }
  function receive(response) {
    if (!response || response.version !== 1 || discarded.has(response.requestId)) return;
    const entry = pending.get(response.requestId);
    if (entry) { clearTimeout(entry.timer); pending.delete(response.requestId); entry.resolve(response); }
    // Only the pending open request may display the panel.
    else if (!recovery && response.type === 'action' && !entry) { state.notice = { message: response.message, kind: response.status === 'succeeded' ? '' : 'warning' }; if (state.open) render(); }
  }
  function applyOpen(response) {
    if (response.status !== 'succeeded') throw Object.assign(new Error(response.message || 'Acesso negado.'), {code:response.code});
    const data = response.data;
    recovery = null;
    state.notice = null;
    state.mode = data.mode || 'local';
    if (isOfficial() && !isGameMode()) state.tab = 'access';
    state.access = data.access || null;
    state.accessSeen=state.accessSeen || !!state.access;
    if(!state.access||state.access.available===false){directoryTicket++;managerTicket++;state.directory=null;state.accessUser=null;state.accessHistory=null;if(state.dialog?.dataset.scope==='access'){state.dialog.remove();state.dialog=null;}}
    if (!state.access) { state.accessUser = null; state.accessHistory = null; }
    state.operator = data.operator; state.actions = data.actions; state.items = data.items; state.players = data.players; state.staffModes=Array.isArray(data.staffModes)?data.staffModes:null; state.resources = data.resources || []; state.inventoryInspection=!!data.inventoryInspection; state.shopPurchases=!!data.shopPurchases; if(!state.resources.includes(state.resourceKind))state.resourceKind=state.resources[0] || 'items';
    if(!staffScope('panel')){close();return;}
    clearRestrictedStaffData();
    state.residenceRegistration=!!data.residenceRegistration;
    state.jarlAdmin=!!data.jarlAdmin;
    state.open = true; root.hidden = false; focusGame(true); render();
    if(data.residenceSelected && state.residenceRegistration && !state.dialog) showResidenceDoor();
    if(state.access?.directory && state.tab === 'access' && !state.directory) loadDirectory();
    if(isGameMode())refreshRegisteredPlayers();
  }
  // Aetherius: o painel só aparece depois que o servidor confirma a Staff. Recusa, erro
  // ou falta de resposta não mostram nada (jogador comum não vê o painel).
  let opening = false, openTicket = 0;
  async function open() {
    if (opening) return;
    opening = true;
    const ticket = ++openTicket;
    const epoch = generation;
    if(recovery)renderRecovery();
    try { const response = await request('open'); if (epoch !== generation) return; applyOpen(response); }
    catch(error) { if(epoch === generation) suspendPanel(error.code); }
    finally { if (ticket === openTicket) opening = false; }
  }
  function close(releaseFocus = true) {
    state.jarlAdmin=false;
    recovery = null;
    opening = false; openTicket++; stopPanelDrag(); closeWindowSettings(false);
    closeSelect();
    generation++; purchaseTicket++; state.purchases=newPurchases(); state.shopPurchases=false;
    registeredTicket++;state.registeredPlayers=null;state.registeredLoading=false;state.sidebarPage=1;state.sidebarQuery='';state.sidebarError='';state.accessSeen=false;
    directoryTicket++; managerTicket++; state.directory=null; state.directoryFilters={query:'',role:'',ban:'',whitelist:''};
    for (const [id, entry] of pending) { discard(id); clearTimeout(entry.timer); entry.reject(new Error('Painel fechado.')); }
    pending.clear(); state.busy = false; state.query = ''; state.filters = {}; state.tab = 'moderation'; state.inventoryOwner=null;state.inventorySearchBy='items';state.inventoryBack=null;state.inventoryInspection=false;state.resourceQuery='';state.resourceLoading=false;resourceRequest++;
    state.accessSettings = null; state.accessPage = null; state.accessObserved = null;
    state.access = null; state.accessUser = null; state.accessHistory = null; state.accessQuery = '';
    state.resources = []; state.resourceData = null; state.result = null; state.spawnMap = newSpawnMapState();
    state.open = false; state.target = null; state.dialog = null; state.notice = null; state.operator = null; state.players = { rows: [], total: 0, page: 1 }; state.audit = { rows: [], total: 0, page: 1 }; state.actions = []; state.items = [];
    root.replaceChildren(); root.hidden = true; if(releaseFocus)focusGame(false);
  }
  function ensure(response) {
    if (response.status !== 'succeeded') {
      if (response.code === 'FORBIDDEN' || response.code === 'SESSION_EXPIRED') { suspendPanel(response.code); }
      throw Object.assign(new Error(response.message || 'Solicitação recusada.'),{code:response.code});
    }
    return response.data;
  }
  async function refreshPlayers(page = 1) {
    const epoch = generation;
    try {
      const response = await request('players', { query: state.query, page });
      if (epoch !== generation) return;
      state.players = ensure(response);
      if (state.target && !state.target.registered && !state.players.rows.some(row => row.actorId === state.target.actorId && row.session === state.target.session)) state.target = null;
    } catch (error) { if (epoch !== generation) return; state.notice = { message: error.message, kind: 'error' }; }
    if (state.open && !state.dialog) render();
  }
  async function refreshAudit(page = 1) {
    const epoch = generation;
    try { const response = await request('audit', { ...state.filters, page }); if (epoch !== generation) return; state.audit = ensure(response); }
    catch (error) { if (epoch !== generation) return; state.notice = { message: error.message, kind: 'error' }; }
    if (state.open) render();
  }
  function paginate(data, callback) {
    const bar = node('div', null, 'aap-page'); const count = Math.max(1, Math.ceil(data.total / 20));
    const previous = button('Anterior', () => callback(data.page - 1)); previous.disabled = data.page <= 1;
    const next = button('Próxima', () => callback(data.page + 1)); next.disabled = data.page >= count;
    bar.append(previous, node('span', `${data.page} / ${count}`), next); return bar;
  }
  function renderSidebar() {
    if(isGameMode())return renderRegisteredSidebar();
    if (isOfficial() && !isGameMode()) {
      const sidebar = node('aside', null, 'aap-sidebar');
      sidebar.append(node('h3', 'Servidor oficial'), node('p', apiAccess()?'Contas e acesso pela API':'Consulta ao banco de dados', 'muted'));

      if (state.players.available) {
        sidebar.append(node('h3', 'Perfis vinculados online'), node('p', String(state.players.total) + ' conexões identificadas pelo login oficial', 'muted'));
        const list = node('ul', null, 'aap-player-list');
        for (const player of state.players.rows) {
          const item = node('li'), select = button('Perfil #' + player.profile_id, () => { state.target=player; state.notice=null; if(state.access?.directory) render(); else { state.accessQuery = String(player.profile_id); accessRequest({ operation: 'lookup', profile_id: player.profile_id }); } }, 'aap-player');
          select.disabled = state.busy; select.setAttribute('aria-pressed',String(state.target?.profile_id===player.profile_id)); item.append(select); list.append(item);
        }
        sidebar.append(list);
        if(state.access?.directory) sidebar.append(accountManagerButton());
        if (state.players.total > state.players.rows.length) sidebar.append(node('small', 'Exibindo os primeiros 100. Consulte outros perfis pela busca.'));
      } else sidebar.append(node('p', 'Os jogadores online ainda não estão vinculados a esta interface.', 'muted'));
      const refresh = button('Consultar WL global', () => accessRequest({ operation: 'settings' })); refresh.disabled = state.busy; sidebar.append(refresh);
      if (state.accessSettings) {
        const settings = state.accessSettings;
        sidebar.append(node('p', !settings.available ? 'WL global: configuração indisponível' : 'WL global: ' + (settings.whitelist_enabled === true ? 'exigida' : settings.whitelist_enabled === false ? 'não exigida' : 'não definida')));
        sidebar.append(node('small', 'Consulta: ' + new Date(settings.observed_at).toLocaleString('pt-BR')));
      }
      return sidebar;
    }
    const sidebar = node('aside', null, 'aap-sidebar'); const title = node('div', null, 'aap-line');
    title.append(node('h3', 'Jogadores online'), node('span', String(state.players.online || 0), 'aap-badge')); sidebar.append(title);

    const search = node('form', null, 'aap-search'); const input = node('input'); input.placeholder = 'Nome visível ou ID'; input.setAttribute('aria-label', 'Buscar jogador'); input.value = state.query;
    input.addEventListener('input', () => { state.query = input.value; });
    const submit = button('Buscar', () => refreshPlayers()); search.addEventListener('submit', event => { event.preventDefault(); refreshPlayers(); }); search.append(input, submit); sidebar.append(search);
    const list = node('ul', null, 'aap-player-list');
    for (const player of state.players.rows) {
      const item = node('li'); const select = button('', () => { state.target = player; state.notice = null; render(); }, 'aap-player');
      select.setAttribute('aria-pressed', String(state.target?.actorId === player.actorId));
      const identity = node('span', null, 'aap-player-copy');
      identity.append(node('span', `${player.label}${player.self ? ' · você' : ''}`), node('small', Number.isSafeInteger(player.profile_id) ? `#${player.profile_id} · online` : `0x${player.actorId.toString(16).toUpperCase()} · online`));
      select.append(icon('person'), identity); item.append(select); list.append(item);
    }
    if (!state.players.rows.length) list.append(node('li', state.operator ? 'Nenhum jogador encontrado.' : 'Acesso não autorizado.', 'aap-empty'));
    sidebar.append(list, paginate(state.players, refreshPlayers), button('Atualizar jogadores', () => refreshPlayers(state.players.page)));
    if(state.access?.directory) sidebar.append(accountManagerButton());
    return sidebar;
  }
  const hasPlayerDirectory=()=>state.resources.includes('playerDirectory');
  async function refreshRegisteredPlayers(page=state.sidebarPage, background=false) {
    const epoch=generation,ticket=++registeredTicket;
    const complete=hasPlayerDirectory();
    state.registeredLoading=true;state.sidebarPage=page;state.sidebarError='';
    if(!background && !state.dialog)render();
    try {
      const response=complete
        ? await request('resources',{kind:'playerDirectory',query:state.sidebarQuery,page})
        : await request('players',{query:state.sidebarQuery,page});
      if(epoch!==generation || ticket!==registeredTicket)return;
      const data=ensure(response);
      if(!Array.isArray(data?.rows))throw new Error('Resposta de jogadores inválida.');
      const rows=data.rows.map(row=>{
        const online=complete?row.online===true:true;
        const sessionValid=online&&Number.isSafeInteger(row.actorId)&&row.actorId>0&&typeof row.session==='string'&&!!row.session;
        return {id:row.id,profile_id:row.profile_id,label:row.label||row.username,online,registered:!sessionValid,...(sessionValid?{actorId:row.actorId,session:row.session,self:row.self===true,...(typeof row.characterId==='string'&&row.characterId?{characterId:row.characterId}:{})}:{})};
      });
      state.registeredPlayers={...data,rows};state.sidebarPage=data.page||page;
      // A session disappearing from the fresh page can no longer be used for native actions.
      if(state.target){const current=rows.find(row=>Number.isSafeInteger(row.profile_id)?row.profile_id===state.target.profile_id:row.actorId===state.target.actorId&&row.session===state.target.session);state.target=current||null;}
    } catch(error) {
      if(epoch===generation && ticket===registeredTicket){state.sidebarError=error.message;state.registeredPlayers=null;state.target=null;}
    } finally {
      if(epoch===generation && ticket===registeredTicket){state.registeredLoading=false;if(state.open&&!state.dialog)render();}
    }
  }
  function renderRegisteredSidebar() {
    const sidebar=node('aside',null,'aap-sidebar'),title=node('div',null,'aap-line');
    title.append(node('h3','Jogadores'),node('span',String(state.registeredPlayers?.online||0)+' online','aap-badge'));sidebar.append(title);
    const search=node('form',null,'aap-search'),input=node('input');input.placeholder='Nome ou profile_id';input.maxLength=80;input.setAttribute('aria-label','Buscar jogador');input.value=state.sidebarQuery;
    input.addEventListener('input',()=>state.sidebarQuery=input.value);
    const submit=node('button','Buscar');submit.type='submit';submit.disabled=state.registeredLoading;
    search.append(input,submit);search.addEventListener('submit',event=>{event.preventDefault();refreshRegisteredPlayers(1);});sidebar.append(search);
    if(state.registeredPlayers?.note)sidebar.append(node('small',state.registeredPlayers.note,'aap-directory-warning'));
    if(!hasPlayerDirectory())sidebar.append(node('small','Lista completa pendente no servidor. Exibindo somente jogadores online.','aap-directory-warning'));
    if(state.sidebarError)sidebar.append(node('p',state.sidebarError,'aap-directory-warning'));
    const list=node('ul',null,'aap-player-list');
    for(const player of state.registeredPlayers?.rows||[]) {
      const item=node('li'),select=button('',()=>{state.target=player;state.notice=null;render();},'aap-player');
      select.classList.toggle('aap-player-online',player.online===true);
      select.setAttribute('aria-pressed',String(Number.isSafeInteger(player.profile_id)?state.target?.profile_id===player.profile_id:state.target?.actorId===player.actorId&&state.target?.session===player.session));
      const identity=node('span',null,'aap-player-copy');
      identity.append(node('span',player.label+(player.self?' · você':'')),node('small',(Number.isSafeInteger(player.profile_id)?'#'+player.profile_id:'Sem profile_id')+' · '+(player.online?'online':'offline')));
      select.append(icon('person'),identity);item.append(select);list.append(item);
    }
    if(!state.registeredPlayers?.rows?.length)list.append(node('li',state.registeredLoading?'Consultando jogadores…':state.sidebarError?'Consulta indisponível.':'Nenhum jogador encontrado.','aap-empty'));
    sidebar.append(list);
    const data=state.registeredPlayers;
    if(data){const bar=node('div',null,'aap-page'),prev=button('Anterior',()=>refreshRegisteredPlayers(data.page-1)),next=button('Próxima',()=>refreshRegisteredPlayers(data.page+1));prev.disabled=state.registeredLoading||data.page<=1;next.disabled=state.registeredLoading||!(data.hasNext ?? data.page*(data.pageSize||20)<data.total);bar.append(prev,node('span','Página '+data.page),next);sidebar.append(bar);}
    const refresh=button('Atualizar jogadores',()=>refreshRegisteredPlayers());refresh.disabled=state.registeredLoading;sidebar.append(refresh);
    if(state.accessSeen||state.access?.directory)sidebar.append(accountManagerButton());
    return sidebar;
  }
  function accountManagerButton() {
    const profile=state.target?.profile_id;
    const manage=button('Gerenciar conta',()=>showAccount(profile));
    manage.disabled=!state.access?.directory || state.busy || !Number.isSafeInteger(profile) || profile<1;
    if(manage.disabled) manage.title=!state.access?.directory?'Consulta de contas indisponível nesta resposta do servidor.':state.target ? 'Conta ainda sem vínculo validado com o profile_id.' : 'Selecione um jogador ou uma conta cadastrada.';
    return manage;
  }
  function targetBar() {
    const box = node('div', null, 'aap-target'); const text = node('div');
    text.append(node('strong', state.target ? state.target.label : 'Nenhum jogador selecionado'), node('small', state.target ? (Number.isSafeInteger(state.target.profile_id) ? `Alvo da ação · #${state.target.profile_id}` : `Alvo da ação · 0x${state.target.actorId.toString(16).toUpperCase()}`) : 'Selecione um jogador na lista ao lado.'));
    box.classList.toggle('aap-target-selected', !!state.target);
    box.append(icon('person'), text); if (state.target) box.append(button('Limpar seleção', () => { state.target = null; render(); })); return box;
  }
  function actionBlockReason(action) {
    if(action.id==='economy.setGold')return 'Definir saldo foi desativado. O backend deve ser atualizado para Adicionar Septims.';
    if(action.id==='character.retire')return 'Exclusão definitiva ainda indisponível: o backend atual apenas aposenta o personagem. Necessária integração de personagem, itens e imóveis.';
    if(!staffScope(scopeForRequest('action',{action:action.id,params:action.id==='staff.mode'?{mode:'noclip'}:{}})))return 'Seu cargo não possui acesso a esta função. A execução também depende da autorização do servidor.';
    if(state.target?.registered && !action.targetKind)return 'Esta ação exige uma sessão de personagem validada. Use Gerenciar conta para WL e banimento, mesmo offline.';
    return '';
  }
  function renderActions(content) {
    content.append(targetBar()); const grid=node('div',null,'aap-grid aap-actions aap-actions-'+state.tab);
    const actions=state.actions.filter(entry=>entry.category===state.tab && !entry.panelHidden && (!/^(weather|time)\./.test(entry.id) || entry.id==='weather.save'));
    if (!actions.length) content.append(node('p', 'Nenhuma ação disponível nesta aba para a sua sessão. As funções dependem da integração e das permissões no servidor.', 'aap-empty'));
    for(const action of actions){
      const waiting=!action.targetKind && !state.target;
      const execute=button(action.label,()=>showAction(action),'aap-action'+(!action.enabled?' aap-action-denied':waiting?' aap-action-waiting':''));
      const blocked=actionBlockReason(action);
      execute.disabled=!action.enabled || waiting || state.busy || !!blocked;
      execute.setAttribute('aria-label',action.label);
      execute.replaceChildren(icon(action.id==='economy.addGold'?'coins':actionIcons[action.id] || 'tools'), node('span', action.label));
      if(!action.enabled)execute.title=action.unavailable || 'Sem acesso';
      if(blocked)execute.title=blocked;
      grid.append(execute);
    }
    content.append(grid);
    // Aetherius (13/11): atalho para o Remover item, que vive no inventário do personagem (Catálogos).
    const removal=state.actions.find(entry=>entry.id==='inventory.remove' && entry.enabled);
    if(state.tab==='administration' && removal && state.inventoryInspection){
      const characterId=state.target?.characterId;
      const remove=button('Remover item',()=>{
        state.tab='resources';state.notice=null;state.result=null;
        state.inventoryBack={searchBy:'players',query:'',page:1};state.inventoryOwner=characterId;
        state.inventorySearchBy='items';state.resourceQuery='';refreshResources();
      },'aap-action'+(characterId?'':' aap-action-waiting'));
      remove.replaceChildren(icon('box'),node('span','Remover item'));
      remove.disabled=!characterId || state.busy;
      if(!characterId)remove.title='Selecione um jogador online na lista ao lado.';
      grid.insertBefore(remove,grid.children[3]||null);
    }
    if(state.tab==='administration' && state.jarlAdmin && staffScope('advanced'))grid.append(button('Governos das cidades',showJarlAdmin,'aap-action'));
    if(state.tab==='administration' && state.residenceRegistration && staffScope('advanced')){
      const register=button('Cadastrar residência',showResidenceDoor,'aap-action');
      register.prepend(icon('door'));grid.append(register);
    }
    const summary=node('div',null,'aap-summary');summary.setAttribute('aria-label','Sumário das ações');
    for(const action of actions)summary.append(node('p',action.label+' - '+(actionBlockReason(action)||action.description)));
    content.append(summary);
  }
  function jarlIconButton(label,callback){
    const control=button(label,callback);control.querySelector('span')?.remove();control.setAttribute('aria-label',label);control.title=label;
    Object.assign(control.style,{width:'40px',height:'40px',minHeight:'40px',padding:'8px',margin:'0',flex:'0 0 40px',display:'inline-flex',alignItems:'center',justifyContent:'center'});return control;
  }
  async function showJarlAdmin(){
    if(!state.jarlAdmin||!staffScope('advanced'))return;
    const box=dialog('Governos das cidades','jarl');box.classList.add('jg-panel');box.parentElement.style.gridTemplateRows='minmax(0,1fr)';
    if(!document.getElementById('jg-style')){const style=node('style');style.id='jg-style';style.textContent=`
      #aetherius-admin .jg-panel{width:min(1120px,100%);height:100%;min-height:0;max-height:100%;padding:26px;display:flex;flex-direction:column;overflow:hidden;background:rgba(24,24,24,.94);color:#dedede;border:1px solid rgba(255,255,255,.16);border-radius:0;font-family:Sovngarde,serif}
      .jg-panel>h2{display:none}.jg-header{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;margin-bottom:22px}.jg-eyebrow{font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#a5a5a5;margin-bottom:7px}.jg-header h2{font:30px Sovngarde,serif!important;color:#dedede!important}.jg-subtitle{color:#a5a5a5;font-size:13px;margin-top:8px!important}.jg-body{flex:1;overflow:auto;min-height:0;padding:0 6px 8px 0}.jg-toolbar{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:20px}.jg-tabs{display:flex;gap:8px;margin-bottom:20px;border-bottom:1px solid #ffffff29;padding-bottom:10px}.jg-tabs button[aria-selected="true"]{color:#fff;border-color:#ffffff80;background:#ffffff12}.jg-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));column-gap:30px;row-gap:26px}.jg-card{display:flex;flex-direction:column;background:none;border:0;border-top:1px solid #ffffff29;border-radius:0;padding:14px 0 0;gap:12px;min-width:0}.jg-card-head{display:flex;justify-content:space-between;align-items:center;gap:8px}.jg-number{color:#8f8f8f;font-size:11px;letter-spacing:2px}.jg-badge{font-size:11px;padding:0;color:#a5a5a5;white-space:nowrap}.jg-badge.occupied{color:#dedede}.jg-card h3{font:26px Sovngarde,serif!important;color:#dedede!important}.jg-king{font-size:13px;min-height:20px;color:#c4c4c4}.jg-links{display:grid;gap:8px;font-size:12px;border-top:1px solid #ffffff12;padding-top:12px}.jg-link{display:flex;justify-content:space-between;gap:12px}.jg-link span:last-child{color:#a5a5a5;text-align:right}.jg-card button{margin-top:auto!important;width:100%}.jg-footer{display:flex;align-items:center;justify-content:space-between;gap:16px;border-top:1px solid #ffffff16;padding-top:12px;margin-top:16px;font-size:12px;color:#a5a5a5}.jg-status{flex:1}.jg-columns{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:30px}.jg-section{padding:0;border:0;border-radius:0;background:none}.jg-section h3{font:22px Sovngarde,serif!important;margin:18px 0 14px!important}.jg-section p{font-size:13px;color:#b8b8b8;line-height:1.6}.jg-section label{font-size:13px!important}.jg-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}.jg-history{border-top:1px solid #ffffff29;padding-top:12px;margin-top:12px}.jg-history small{font-size:11px!important}.jg-history p{overflow-wrap:anywhere}.jg-danger{border-color:#775044!important;color:#efb7a5!important}.jg-current{font:22px Sovngarde,serif;margin:16px 0}.jg-empty{padding:25px;text-align:center;color:#a5a5a5}.jg-confirm{border-top:1px solid #ffffff29;padding:14px 0 0;background:none;margin-top:18px}.jg-confirm p{margin-bottom:8px!important}
      @media(max-width:900px){.jg-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.jg-columns{grid-template-columns:1fr}.jg-panel{padding:18px!important}}@media(max-width:560px){.jg-grid{grid-template-columns:1fr}.jg-header{gap:8px}.jg-header h2{font-size:24px!important}.jg-footer{flex-wrap:wrap}}
    `;document.head.append(style);}
    const header=node('header',null,'jg-header'),heading=node('div');heading.append(node('div','Administração · Aetherius','jg-eyebrow'),node('h2','Governos das cidades'),node('p','Nove cidades. Um governo permanente para cada capital.','jg-subtitle'));
    const closeButton=jarlIconButton('Fechar',dismissDialog);header.append(heading,closeButton);
    const body=node('div',null,'jg-body'),footer=node('footer',null,'jg-footer'),status=node('span','Consultando governos…','jg-status');status.setAttribute('role','status');
    const refresh=jarlIconButton('Atualizar consulta',()=>call({command:'snapshot'}));footer.append(status,refresh);
    const tabs=node('nav',null,'jg-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Governos');
    body.id='jg-government-content';body.setAttribute('role','tabpanel');
    const tabButtons=['Reis','Lords','Domínios'].map(name=>{const b=button(name,()=>{activeTab=name;selected=null;paint();});b.setAttribute('role','tab');b.id='jg-tab-'+name.toLowerCase();b.setAttribute('aria-controls',body.id);tabs.append(b);return b;});
    tabs.addEventListener('keydown',event=>{if(busy||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const current=tabButtons.findIndex(b=>b.textContent===activeTab);const next=event.key==='Home'?0:event.key==='End'?tabButtons.length-1:(current+(event.key==='ArrowLeft'?-1:1)+tabButtons.length)%tabButtons.length;tabButtons[next].click();tabButtons[next].focus();});
    box.append(header,tabs,body,footer);
    let busy=false,data,selected=null,activeTab='Reis';
    const call=async(payload)=>{
      if(busy)return;busy=true;state.busy=true;body.inert=true;tabs.inert=true;closeButton.disabled=true;refresh.disabled=true;status.textContent='Consultando…';
      try{const response=await request('jarlAdmin',payload),result=ensure(response);if(box.isConnected){data=result;paint();body.scrollTop=0;status.textContent=response.message||'Dados atualizados · Acesso restrito a S+';}}
      catch(error){if(box.isConnected)status.textContent=error.message;}
      finally{busy=false;state.busy=false;body.inert=false;tabs.inert=false;closeButton.disabled=false;refresh.disabled=false;}
    };
    function links(parent,city){
      const rows=[['Banco / tesouro',city.links.bank?(city.links.bank.ready?'Configurado':'A validar no servidor'):'Não configurado'],['Residências',city.links.residences.connected?'Ponte conectada':'Integração pendente'],['Quadro de avisos','Vínculo pendente'],['Castelo',city.links.castle?city.links.castle.name+' · '+city.links.castle.ready+'/'+city.links.castle.total+' entradas prontas':'Vínculo pendente']];
      const list=node('div',null,'jg-links');for(const [label,value]of rows){const row=node('div',null,'jg-link');row.append(node('span',label),node('span',value));list.append(row);}parent.append(list);
    }
    function paint(){
      body.replaceChildren();for(const b of tabButtons){const current=b.textContent===activeTab;b.setAttribute('aria-selected',String(current));b.tabIndex=current?0:-1;}body.setAttribute('aria-labelledby','jg-tab-'+activeTab.toLowerCase());footer.style.display=activeTab==='Lords'?'none':'';
      if(activeTab==='Lords')return;
      if(activeTab==='Domínios'){political();return;}
      const city=data.cities.find(c=>c.id===selected);
      if(city){detail(city);return;}
      const toolbar=node('div',null,'jg-toolbar');toolbar.append(button('Banco de Cyrodiil',()=>{dismissDialog();showCyrodiilAdmin();}));body.append(toolbar);
      const grid=node('div',null,'jg-grid');body.append(grid);
      for(const [i,c]of data.cities.entries()){
        const card=node('article',null,'jg-card');card.setAttribute('aria-label','Governo de '+c.city);
        const top=node('div',null,'jg-card-head');top.append(node('span',String(i+1).padStart(2,'0')+' / GOVERNO','jg-number'),node('span',c.king?'Rei nomeado':'Trono vago','jg-badge '+(c.king?'occupied':'')));
        const territory=data.territories.find(t=>t.id===c.hold);
        card.append(top,node('h3',(territory?.name||c.hold)+' · '+c.city),node('div',c.king?c.king.name+' · Perfil '+c.king.profile:'Aguardando nomeação','jg-king'));links(card,c);
        card.append(button('Administrar '+c.city,()=>{selected=c.id;paint();body.scrollTop=0;},'aap-primary'));grid.append(card);
      }
    }
    function political(){
      const map=data.political;
      if(!map){body.append(node('p','Mapa político indisponível.'));return;}
      const writable=state.access?.readOnly===false;
      const capital=id=>data.territories.find(t=>t.id===id)?.capital||id;
      const form=node('section',null,'jg-section');
      body.append(form);
      form.append(node('h3','Domínios e guerras'));
      const ownerLabel=node('label','Reino dominante');
      const owner=node('select');ownerLabel.append(owner);form.append(ownerLabel);
      for(const hold of map.holds){const option=node('option',capital(hold.id));option.value=hold.id;owner.append(option);}
      const choices=[];
      for(const hold of map.holds){
        const row=node('div'),label=node('label'),choice=node('input');
        choice.type='checkbox';choice.value=hold.id;choice.disabled=!writable;
        label.append(choice,' '+capital(hold.id)+' · '+capital(hold.owner));row.append(label);form.append(row);choices.push(choice);
      }
      const reasonLabel=node('label','Motivo da alteração'),reason=node('textarea');
      reason.maxLength=300;reason.disabled=!writable;reasonLabel.append(reason);form.append(reasonLabel);
      const confirmation=node('div');
      const prepare=(command,label,fields)=>{
        if(reason.value.trim().length<8){status.textContent='Informe um motivo com pelo menos 8 caracteres.';reason.focus();return;}
        const payload={command,...fields,reason:reason.value.trim(),revision:data.revision};
        confirmation.className='jg-confirm';
        confirmation.replaceChildren(node('p',label+'?'),button('Confirmar',()=>call(payload),'aap-primary'),button('Cancelar',()=>{confirmation.replaceChildren();confirmation.className='';}));
        confirmation.scrollIntoView({block:'nearest'});
      };
      const selectedHolds=()=>choices.filter(choice=>choice.checked).map(choice=>choice.value);
      const annex=button('Anexar Holds',()=>{
        const holds=selectedHolds();
        if(!holds.length){status.textContent='Selecione as holds.';return;}
        prepare('dominion-annex','Anexar '+holds.map(capital).join(', ')+' ao reino de '+capital(owner.value),{holds,owner:owner.value});
      });
      const release=button('Desanexar Holds',()=>{
        const holds=selectedHolds();
        if(!holds.length){status.textContent='Selecione as holds.';return;}
        prepare('dominion-release','Restaurar os domínios originais de '+holds.map(capital).join(', '),{holds});
      });
      annex.disabled=release.disabled=!writable;
      const actions=node('div',null,'jg-actions');actions.append(annex,release);form.append(actions);
      form.append(node('h3','Guerras ativas'));
      if(!map.wars.length)form.append(node('p','Nenhuma guerra ativa.'));
      for(const war of map.wars){
        const description=capital(war.attacker)+' contra '+war.targets.map(capital).join(', ');
        const row=node('div',null,'jg-link'),end=button('Encerrar guerra',()=>prepare('war-end','Encerrar a guerra de '+description,{warId:war.id}));
        end.disabled=!writable;row.append(node('span',description),end);form.append(row);
      }
      form.append(confirmation);enhanceSelects();
    }
    function detail(city){
      body.append(button('Voltar às cidades',()=>{selected=null;paint();body.scrollTop=0;}));
      const columns=node('div',null,'jg-columns');columns.style.marginTop='16px';const government=node('section',null,'jg-section'),connections=node('section',null,'jg-section');columns.append(government,connections);body.append(columns);
      government.append(node('div','Governo permanente','jg-eyebrow'),node('h3',(data.territories.find(t=>t.id===city.hold)?.name||city.hold)+' · '+city.city),node('span',city.king?'Rei nomeado':'Trono vago','jg-badge '+(city.king?'occupied':'')),node('div',city.king?city.king.name+' · Perfil '+city.king.profile:'Nenhum Rei nomeado','jg-current'));
      if(city.king&&city.appointedAt)government.append(node('p','Último registro de nomeação: '+new Date(city.appointedAt).toLocaleString('pt-BR')));
      government.append(node('p','A nomeação concede o governo desta cidade pelo TAB → Casas. Os vínculos e o tesouro permanecem na cidade ao trocar o Rei.'));
      const label=node('label','Novo Rei · jogador conectado'),select=node('select');select.setAttribute('aria-label','Novo Rei · jogador conectado');const empty=node('option','Selecione um jogador');empty.value='';select.append(empty);
      for(const p of data.players){const option=node('option',p.name+' · Perfil '+p.profile+(p.occupied&&p.houseId!==city.houseId?' · Outra Casa/guarda':''));option.value=p.profile;option.disabled=(p.occupied&&p.houseId!==city.houseId)||p.profile===city.king?.profile;select.append(option);}label.append(select);government.append(label);
      const reasonLabel=node('label','Motivo da alteração'),reason=node('textarea');reason.setAttribute('aria-label','Motivo da alteração');reason.maxLength=300;reason.placeholder='Descreva o motivo, com pelo menos 8 caracteres.';reasonLabel.append(reason);government.append(reasonLabel);
      const actions=node('div',null,'jg-actions'),confirmation=node('div');
      const prepare=leader=>{
        if(reason.value.trim().length<8){status.textContent='Informe um motivo com pelo menos 8 caracteres.';reason.focus();return;}
        if(leader!==null&&(!Number.isSafeInteger(leader)||leader<=0)){status.textContent='Selecione o jogador que assumirá o governo.';return;}
        confirmation.replaceChildren();confirmation.className='jg-confirm';const player=data.players.find(p=>p.profile===leader);
        confirmation.append(node('p',leader===null?'Destituir '+city.king.name+' e deixar o trono de '+city.city+' vago?':'Confirmar '+player.name+' como Rei de '+city.city+'?'),node('p','A sucessão revoga a Mão e as autorizações delegadas de saque e edição da taxa. O antigo Rei permanece membro.'));
        const capturedReason=reason.value.trim();confirmation.append(button(leader===null?'Confirmar destituição':'Confirmar nomeação',()=>call({command:'king',cityId:city.id,leader,reason:capturedReason,revision:data.revision}),'aap-primary'),button('Cancelar',()=>{confirmation.replaceChildren();confirmation.className='';}));confirmation.scrollIntoView({block:'nearest'});
      };
      const appoint=button(city.king?'Substituir Rei':'Nomear Rei',()=>prepare(Number(select.value)),'aap-primary');appoint.disabled=state.access?.readOnly!==false;actions.append(appoint);
      if(city.king){const dismiss=button('Destituir Rei',()=>prepare(null),'jg-danger');dismiss.disabled=state.access?.readOnly!==false;actions.append(dismiss);}government.append(actions,confirmation);
      connections.append(node('h3','Vínculos da cidade'));links(connections,city);
      connections.append(node('p','O castelo acompanha o Rei nomeado. O controle das entradas fica em TAB → Casas → Castelo. Ao destituir sem sucessor, as entradas são destrancadas por este sistema. Quadro de avisos: integração pendente.'));
      connections.append(node('h3','Histórico do governo'));
      if(!city.history.length)connections.append(node('p','Nenhuma nomeação registrada.'));
      for(const record of city.history.slice(0,8)){const row=node('div',null,'jg-history');row.append(node('small',new Date(record.at).toLocaleString('pt-BR')+' · '+record.by.name),node('p',record.text));connections.append(row);}enhanceSelects();
    }
    await call({command:'snapshot'});
  }

  async function showCyrodiilAdmin(){
    if(!state.jarlAdmin||!staffScope('advanced'))return;
    const box=dialog('Banco de Cyrodiil','jarl');
    box.style.width='min(760px, 100%)';box.style.maxHeight='100%';box.style.overflow='hidden';box.style.display='flex';box.style.flexDirection='column';
    const body=node('div'),status=node('p',null,'muted');status.setAttribute('role','status');
    body.style.overflowY='auto';body.style.minHeight='0';body.style.paddingRight='8px';
    const header=node('header'),closeButton=jarlIconButton('Fechar',dismissDialog);
    Object.assign(header.style,{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'16px',marginBottom:'18px'});
    const title=box.querySelector('h2');title.style.margin='0';header.append(title,closeButton);box.append(header,body,status);
    let busy=false,revision;
    const call=async(data)=>{
      if(busy)return;busy=true;state.busy=true;body.inert=true;closeButton.disabled=true;status.textContent='Consultando…';
      try{
        const response=await request('jarlAdmin',data);
        const result=ensure(response);
        if(box.isConnected){paint(result);status.textContent=response.message||'Consulta atualizada.';}
      }catch(error){if(box.isConnected)status.textContent=error.message+' Atualize a consulta antes de tentar novamente.';}
      finally{busy=false;state.busy=false;body.inert=false;closeButton.disabled=false;}
    };
    function field(label,tag='input'){
      const wrap=node('label',label,'aap-field'),input=node(tag);input.setAttribute('aria-label',label);
      wrap.style.display='grid';wrap.style.gap='6px';wrap.style.marginBottom='12px';wrap.append(input);body.append(wrap);return input;
    }
    function options(input,rows,value){input.replaceChildren();for(const [id,label]of rows){const opt=node('option',label);opt.value=id;input.append(opt);}if(value!==undefined)input.value=value;}
    function paint(data){
      revision=data.revision;body.replaceChildren();
      body.append(node('h3','Taxa do Banco de Cyrodiil'));
      body.append(node('p','Valor fixo em Septims por 24 horas reais, debitado do tesouro do reino. Zero desativa a cobrança. A taxa das contas pessoais é administrada no painel do Rei.'));
      const feeHold=field('Reino tributado por Cyrodiil','select');options(feeHold,data.territories.map(t=>[t.id,t.name+' · '+t.capital]));
      const amount=field('Septims por dia para Cyrodiil');amount.type='number';amount.min='0';amount.max='2147483647';amount.step='1';
      const updateFee=()=>{amount.value=data.cyrodiil.find(c=>c.hold===feeHold.value)?.amount||0;};feeHold.addEventListener('change',updateFee);updateFee();
      const feeReason=field('Motivo da alteração em Cyrodiil');feeReason.maxLength=300;
      const actions=node('div');Object.assign(actions.style,{display:'flex',alignItems:'center',gap:'10px'});
      const save=button('Salvar',()=>{
        const value=Number(amount.value);
        if(amount.value===''||!Number.isSafeInteger(value)||value<0||value>2147483647||feeReason.value.trim().length<8){status.textContent='Informe uma taxa inteira válida e o motivo (mínimo de 8 caracteres).';return;}
        call({command:'cyrodiil',revision,reason:feeReason.value,hold:feeHold.value,amount:value});
      },'aap-primary');Object.assign(save.style,{margin:'0',height:'40px',minHeight:'40px',display:'inline-flex',alignItems:'center',justifyContent:'center'});
      actions.append(save,jarlIconButton('Atualizar consulta',()=>call({command:'snapshot'})));body.append(actions);
      // CEF does not paint native select popups; reuse the ADM's accessible custom menus.
      if(state.access?.readOnly!==false)for(const b of body.querySelectorAll('button.aap-primary'))b.disabled=true;
      enhanceSelects();
    }
    await call({command:'snapshot'});
  }

  async function showResidenceDoor(){
    const box=dialog('Cadastrar residência');
    box.classList.add('aap-residence-door');
    const closeButton=button('Fechar',dismissDialog,'aap-residence-close');
    closeButton.replaceChildren(icon('close'));closeButton.setAttribute('aria-label','Fechar');closeButton.title='Fechar';
    const header=node('header',null,'aap-residence-head');
    header.append(box.querySelector('h2'),closeButton);box.append(header);
    const body=node('div',null,'aap-residence-body'),status=node('p',null,'muted');
    status.setAttribute('role','status');box.append(body,status);
    let pending=false;
    const call=async(data,next)=>{
      if(pending)return;
      pending=true;body.inert=true;status.textContent='Consultando…';
      try{const result=ensure(await request('residenceDoor',data));if(box.isConnected){status.textContent='';next(result);}}
      catch(error){if(box.isConnected)status.textContent=error.message;}
      finally{pending=false;body.inert=false;}
    };
    const arm=()=>call({step:'arm'},result=>{
      if(result.selected){paint(result);return;}
      close();
    });
    function paint(review){
      body.replaceChildren();
      if(!review.selected){
        body.append(node('p','Selecione a porta, mire nela e pressione E. Abra o painel com F7 para conferir o interior.'),button('Selecionar porta',arm,'aap-primary'));
        return;
      }
      const location=node('section',null,'aap-residence-location'),hero=node('div',null,'aap-residence-hero');
      const emblem=node('span',null,'aap-residence-emblem');emblem.append(icon('residence'));
      const title=node('div',null,'aap-residence-title');
      title.append(node('small','Interior da porta selecionada'),node('h3',review.cellName));
      const change=button('Selecionar outra porta',arm,'aap-residence-change');
      hero.append(emblem,title,change);
      const details=node('details',null,'aap-residence-links'),summary=node('summary','Portas e identificadores');
      summary.append(node('span',review.pairs.length===1?'1 entrada':review.pairs.length+' entradas'));
      const facts=node('dl');
      for(const [label,value] of [['Porta de entrada',review.door],['Porta de destino',review.exit],['Célula do interior',review.cell]]){
        const row=node('div');row.append(node('dt',label),node('dd',value));facts.append(row);
      }
      details.append(summary,facts);
      if(review.pairs.length>1)for(const p of review.pairs){
        if(p.entry!==review.door || p.exit!==review.exit) details.append(node('p','Entrada adicional: '+p.entry+' → '+p.exit));
      }
      location.append(hero,details);body.append(location);
      const cityLabel=node('label','Cidade que recebe o IPTU'),city=node('select');
      city.append(new Option('Selecione a cidade',''));
      for(const option of review.cityOptions||[])city.append(new Option(option.city,option.id));
      city.value=review.cityId||'';cityLabel.append(city);
      if(review.registered){
        body.append(node('p','Residência já cadastrada: '+review.registered));
        if(review.cityId){body.append(node('p','Tesouro: '+(city.selectedOptions[0]?.textContent||review.cityId)));return;}
        city.required=true;
        body.append(cityLabel,button('Vincular ao tesouro',()=>{
          if(city.reportValidity())call({step:'assignCity',token:review.token,cityId:city.value},result=>{body.replaceChildren(node('p','IPTU de '+result.name+' vinculado ao tesouro de '+city.selectedOptions[0].textContent+'.'));});
        }));
        return;
      }
      for(const warning of review.warnings)body.append(node('p',warning,'aap-warning'));
      const form=node('form'), prices=node('div',null,'aap-residence-prices');
      form.append(node('h3','Condições de venda','aap-residence-section-title'));
      function input(title,type,value,parent){
        const label=node('label',title),field=node('input');field.type=type;field.value=value??'';
        if(type==='number'){field.min='1';field.max='2147483647';field.step='1';}else field.maxLength=100;
        label.append(field);parent.append(label);return field;
      }
      const name=input('Nome da residência','text',review.draft?.name ?? review.cellName,form);name.required=true;
      const gold=input('Preço em Septims','number',review.draft?.prices.septims,prices);gold.required=true;
      const cash=input('Diademas (opcional)','number',review.draft?.prices.diademas,prices);
      const tax=node('p',null,'muted');function updateTax(){tax.textContent=gold.valueAsNumber>0 && gold.validity.valid?'IPTU a cada 15 dias · '+Math.ceil(gold.valueAsNumber/10).toLocaleString('pt-BR')+' Septims':'';}
      gold.addEventListener('input',updateTax);updateTax();form.append(prices,tax,cityLabel);
      const label=node('label',null,'aap-residence-check'),checked=node('input');checked.type='checkbox';
      label.append(checked,document.createTextNode('Conferi os acessos e o uso deste interior para moradia.'));
      const send=publish=>{
        city.required=publish;
        if(!form.reportValidity())return;
        call({step:publish?'publish':'draft',token:review.token,revision:review.revision,name:name.value.trim(),septims:gold.valueAsNumber,
          diademas:cash.value?cash.valueAsNumber:null,cityId:city.value||null,reviewed:checked.checked},saved=>{
          body.replaceChildren(node('h3',saved.name),node('p',saved.published?'Residência disponível para compra.':'Rascunho salvo. Selecione a mesma porta para continuar.'));
          closeButton.focus();
        });
      };
      const actions=node('div',null,'aap-residence-actions'),publish=button('Colocar à venda',()=>send(true),'aap-primary');
      publish.disabled=true;checked.addEventListener('change',()=>{publish.disabled=!checked.checked || review.warnings.length>0;});
      form.addEventListener('submit',e=>e.preventDefault());
      actions.append(button('Salvar rascunho',()=>send(false)),publish);
      form.append(label,actions);body.append(form);
    }
    paint({selected:false});await call({step:'review'},paint);
  }
  async function accessRequest(data) {
    if (state.busy) return;
    const epoch = generation;
    state.busy = true; state.notice = null;
    if (data.operation === 'lookup') { state.accessUser = null; state.accessHistory = null; state.accessPage = null; state.accessObserved = null; }
    render();
    try {
      const response = await request('access', data);
      if (epoch !== generation || !state.open) return;
      ensure(response);
      if (response.data.user) state.accessUser = response.data.user;
      if (response.data.observed_at) state.accessObserved = response.data.observed_at;
      if (response.data.rows) { state.accessHistory = response.data.rows; state.accessPage = response.data; }
      if (response.data.settings) state.accessSettings = response.data.settings;
      if (response.message) state.notice = { message: response.message, kind: '' };
    } catch (error) {
      if (epoch !== generation) return;
      state.notice = { message: error.message, kind: 'warning' };
      // Force a fresh lookup after an unconfirmed action; do not offer a blind retry.
      if (!['lookup', 'audit', 'settings'].includes(data.operation)) state.accessUser = null;
    } finally {
      if (epoch === generation && state.open) { state.busy = false; render(); }
    }
  }
  function confirmAccess(operation, label, values = {}) {
    const user = state.accessUser;
    if (!user || state.busy || state.access?.readOnly) return;
    const box = dialog(label + ' · #' + user.profile_id, 'access');
    box.append(node('p', `${user.username} · #${user.profile_id}`));
    const form = node('form', null, 'aap-access-form');
    const reasonLabel = node('label', 'Motivo da alteração de acesso');
    const reason = node('textarea'); reason.required = true; reason.minLength = 5; reason.maxLength = 240; reasonLabel.append(reason); form.append(reasonLabel);
    let duration;
    if (operation === 'ban') {
      const [wrapper, input] = filterSelect('Duração do banimento', [['', 'Escolha a duração'], ['30m', '30 minutos'], ['12h', '12 horas'], ['3d', '3 dias'], ['7d', '7 dias'], ['14d', '14 dias'], ['30d', '30 dias'], ['perm', 'Permanente']], '');
      duration = input; duration.required = true; form.append(wrapper);
    }
    const confirm = node('button', isOfficial() ? 'Confirmar alteração' : 'Confirmar simulação'); confirm.type = 'submit';
    form.append(confirm, button('Cancelar', dismissDialog));
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!form.reportValidity() || state.busy) return;
      const data = { operation, profile_id: user.profile_id, target_id: user.id, reason: reason.value, ...values };
      if (duration) data.duration = duration.value;
      dismissDialog(); accessRequest(data);
    });
    box.append(form); enhanceSelects(); reason.focus();
  }
  async function loadDirectory(page=1) {
    const epoch=generation,ticket=++directoryTicket; state.busy=true;
    // Aetherius: com o formulário na tela, só desabilita o botão (redesenhar tudo recriava o campo de busca).
    const submit=root.querySelector('.aap-directory-filters button[type=submit]');
    if(submit && !state.notice) submit.disabled=true; else { state.notice=null; render(); }
    try { const result=await request('access',{operation:'list',...state.directoryFilters,page}); if(epoch!==generation || ticket!==directoryTicket)return; state.directory=ensure(result); }
    catch(error){if(epoch===generation && ticket===directoryTicket){state.directory=null;state.notice={message:error.message,kind:'error'};}}
    finally{if(epoch===generation && ticket===directoryTicket){state.busy=false;render();}}
  }
  function moderationActionLabel(row) {
    const action=String(row.action || '').toUpperCase();
    if(action==='WHITELIST_GRANT') return 'Whitelist aceita';
    if(action==='WHITELIST_REVOKE') return 'Whitelist negada';
    if(action==='WHITELIST') {
      // Use the result saved with this action, never today's account flag or its reason.
      if(row.after?.is_whitelisted===true) return 'Whitelist aceita';
      if(row.after?.is_whitelisted===false) return 'Whitelist negada';
      return 'Whitelist alterada (decisão não registrada)';
    }
    return {BAN:'Jogador banido',BAN_USER:'Jogador banido',UNBAN:'Banimento revogado',UNBAN_USER:'Banimento revogado',VIP:'VIP concedido'}[action] || row.action;
  }
  function stateBadge(text,tone) {return node('span',text,'aap-state aap-state-'+tone);}
  function renderDirectory(content) {
    const wlOnly=state.tab==='access';
    content.append(node('p',state.access.readOnly?'Somente leitura · alterações oficiais bloqueadas.':apiAccess()?'Servidor oficial · ações pela API.':state.access.transport==='game-http-fixture'?'Laboratório · API do jogo simulada · lista e contas fictícias.':state.access.transport==='http-fixture'?'Laboratório · API simulada local · contas e alterações fictícias.':'Laboratório · todas as contas e alterações são fictícias.','aap-notice'));
    const form=node('form',null,'aap-directory-filters'),search=node('input');search.placeholder='Pesquisar por profile_id ou login';search.setAttribute('aria-label','Pesquisar contas');search.value=state.directoryFilters.query;search.addEventListener('input',()=>state.directoryFilters.query=search.value);form.append(search);
    for(const [key,label,options] of [
      ['role','Cargo',[['','Todos os cargos'],['user','Jogador'],['admin',roleLabels.admin],['moderator',roleLabels.moderator],['superadmin',roleLabels.superadmin]]],
      ...(!wlOnly?[['ban','Banimento',[['','Todos os status'],['false','Ativo'],['true','Banido']]]]:[]),
      ['whitelist','Whitelist',[['','Todas as whitelists'],['true','Aprovado'],['false','Negado']]]
    ]) {const [wrap,input]=filterSelect(label,options,state.directoryFilters[key]);input.addEventListener('change',()=>state.directoryFilters[key]=input.value);form.append(wrap);}
    const filter=node('button','Filtrar','aap-primary');filter.type='submit';filter.disabled=state.busy;form.append(filter);form.addEventListener('submit',e=>{e.preventDefault();loadDirectory();});content.append(form);
    const wrap=node('div',null,'aap-table-wrap aap-directory-table'),table=node('table'),thead=node('thead'),head=node('tr');
    for(const name of ['Login','Profile ID','Cargo',...(!wlOnly?['Status']:[]),'Whitelist','Ações'])head.append(node('th',name));thead.append(head);table.append(thead);
    const tbody=node('tbody');
    for(const user of state.directory?.rows || []) {
      const row=node('tr');row.append(node('td',user.username),node('td','#'+user.profile_id,'aap-profile-id'));
      const role=node('td');role.append(stateBadge(roleLabels[user.role]||'Não definido',user.role==='superadmin'?'gold':user.role==='admin'?'red':'neutral'));row.append(role);
      if(!wlOnly){const status=node('td');status.append(stateBadge(user.is_banned===null?'Não definido':user.is_banned?'Banido':'Ativo',user.is_banned===null?'neutral':user.is_banned?'red':'green'));row.append(status);}
      const wl=node('td');wl.append(stateBadge(user.is_whitelisted===null?'Não definido':user.is_whitelisted?'Aprovado':'Negado',user.is_whitelisted?'blue':'gold'));row.append(wl);
      const actions=node('td'),manage=button(wlOnly?'Gerenciar WL':'Gerenciar',()=>showAccount(user.profile_id,wlOnly));manage.disabled=state.busy;actions.append(manage);row.append(actions);tbody.append(row);
    }
    table.append(tbody);wrap.append(table);content.append(wrap);
    if(!state.directory?.rows?.length)content.append(node('p',state.busy?'Carregando contas…':'Nenhuma conta encontrada.','aap-empty'));
    if(state.directory){const p=state.directory.page,bar=node('div',null,'aap-page'),prev=button('Anterior',()=>loadDirectory(p-1)),next=button('Próxima',()=>loadDirectory(p+1));prev.disabled=state.busy||p<=1;next.disabled=state.busy||!state.directory.hasNext||p>=100;bar.append(prev,node('span','Página '+p),next);content.append(bar);}
  }
  async function showAccount(profile,wlOnly=false) {
    const epoch=generation,ticket=++managerTicket; closeSelect();state.dialog?.remove();state.dialog=null;
    const box=dialog('Jogador · #'+profile, 'access');box.classList.add('aap-account-dialog');
    const closeButton=button('Fechar',()=>{managerTicket++;dismissDialog();});box.append(closeButton,node('p','Carregando ficha…'));closeButton.focus();
    try{const result=await request('access',{operation:'detail',profile_id:profile});if(epoch!==generation||ticket!==managerTicket||!box.isConnected)return;
      const detail=ensure(result);paintAccount(box,detail,wlOnly);
    }catch(error){if(epoch!==generation||ticket!==managerTicket||!box.isConnected)return;box.append(node('p',error.message,'aap-notice error'));}
  }
  function paintAccount(box,detail,wlOnly) {
    wlOnly=wlOnly || !staffScope('basic');
    const user=detail.user,info=detail.access||{};box.replaceChildren();
    const top=node('div',null,'aap-manager-top');top.append(node('h2',`Jogador: ${user.username} · #${user.profile_id}`),button('Fechar',()=>{managerTicket++;dismissDialog();}));box.append(top);
    function section(title){const s=node('section',null,'aap-manager-section');s.append(node('h3',title));box.append(s);return s;}
    const status=section('Status de acesso');
    status.append(node('p','Banimento: '+(user.is_banned===null?'Não definido':user.is_banned?'Banido':'Sem sanções ativas')));
    status.append(node('p','Whitelist: '+(user.is_whitelisted===null?'Não definida':user.is_whitelisted?'Aprovada':'Negada')));
    status.append(node('p','Primeiro login: '+(info.first_login_at ? new Date(info.first_login_at).toLocaleString('pt-BR') : 'Não disponível')));
    if(info.ban_expires_at)status.append(node('p','Expiração do banimento: '+new Date(info.ban_expires_at).toLocaleString('pt-BR')));
    if(!wlOnly){status.append(node('p','Máquina (hardware): '+(info.hardware_linked===true?'Vinculada':info.hardware_linked===false?'Não vinculada':'Não informado')),node('p','Cadastrado em: '+(info.created_at?new Date(info.created_at).toLocaleString('pt-BR'):'Não informado')));
      const chars=section('Personagens cadastrados');
      if(!detail.characters?.length)chars.append(node('p','Nenhum personagem cadastrado.'));
      else {const list=node('ul',null,'aap-character-list');for(const ch of detail.characters)list.append(node('li',`${ch.name} · ${ch.race || 'Raça não informada'} · Nível ${ch.level ?? 'não informado'}`));chars.append(list);if(detail.characters_truncated)chars.append(node('small','Exibindo os primeiros 100 personagens.'));}
    }
    const actions=section(wlOnly?'Ações de whitelist':'Ações de moderação e administração');
    if(state.access.readOnly)actions.append(node('p','Somente leitura. As ações oficiais ainda não estão habilitadas.','muted'));
    const controls=node('div',null,'aap-management-actions');
    const action=(label,operation,extra={},allowed=true)=>{const b=button(label,()=>manageConfirmation(box,detail,wlOnly,operation,label,extra));b.disabled=state.access.readOnly||!allowed;controls.append(b);return b;};
    action(user.is_whitelisted?'Revogar whitelist':'Aprovar whitelist','whitelist',{is_whitelisted:!user.is_whitelisted},user.is_whitelisted!==null).classList.add('aap-wl-action');
    if(!wlOnly){action('Banir jogador','ban',{},staffScope('managePlayers') && state.access.canBan && user.is_banned===false).classList.add('aap-ban-action');action('Revogar banimento','unban',{},staffScope('managePlayers') && state.access.canBan && user.is_banned===true).classList.add('aap-unban-action');}
    actions.append(controls);
    if(!wlOnly){const vip=node('div',null,'aap-vip-control'),[wrap,duration]=filterSelect('Duração do VIP',[['30','30 dias de VIP'],['60','60 dias de VIP'],['90','90 dias de VIP']],'30');
      const grant=button('Conceder VIP',()=>manageConfirmation(box,detail,wlOnly,'vip','Conceder VIP',{duration_days:Number(duration.value)}));grant.disabled=state.access.readOnly||!state.access.canVip||!staffScope('managePlayers');duration.disabled=grant.disabled;vip.append(wrap,grant);actions.append(vip);
      if(info.is_vip)actions.append(node('p','VIP ativo'+(info.vip_expires_at?' até '+new Date(info.vip_expires_at).toLocaleString('pt-BR'):''),'muted'));
    }
    if(wlOnly){const overview=node('div',null,'aap-access-overview');box.insertBefore(overview,status);overview.append(status,actions);}
    if(!staffScope('audit')){section('Histórico de moderação').append(node('p','Consulta de logs indisponível para este cargo.'));return;}
    const history=section('Histórico de moderação'),historyButton=button('Consultar histórico',async()=>{historyButton.disabled=true;const epoch=generation,ticket=managerTicket;try{const result=await request('access',state.access.readOnly?{operation:'audit',profile_id:user.profile_id,page:1}:{operation:'audit',profile_id:user.profile_id});if(epoch!==generation||ticket!==managerTicket||!box.isConnected)return;const data=ensure(result),list=node('ul',null,'aap-access-history');for(const r of data.rows.filter(r=>r.profile_id===user.profile_id && (!wlOnly || /whitelist|^wl(?:_|$)/i.test(r.action))))list.append(node('li',`${r.created_at?new Date(r.created_at).toLocaleString('pt-BR'):''} · ${moderationActionLabel(r)} · ${r.reason||'Sem motivo'}`));history.append(list);if(!list.children.length)history.append(node('p','Nenhum registro nesta página.'));}catch(e){if(box.isConnected)history.append(node('p',e.message));}});history.append(historyButton);
    enhanceSelects();box.querySelector('button').focus();
  }
  function manageConfirmation(box,detail,wlOnly,operation,label,extra) {
    if(state.access.readOnly)return;
    box.replaceChildren(node('h2',label),node('p',`${detail.user.username} · #${detail.user.profile_id}`));
    const form=node('form'),reasonLabel=node('label','Motivo da alteração'),reason=node('textarea');reason.required=true;reason.minLength=5;reason.maxLength=240;reasonLabel.append(reason);form.append(reasonLabel);
    let duration;if(operation==='ban'){const [wrap,input]=filterSelect('Duração do banimento',[['','Selecione a duração'],['30m','30 minutos'],['12h','12 horas'],['3d','3 dias'],['7d','7 dias'],['14d','14 dias'],['30d','30 dias'],['perm','Permanente']],'');duration=input;duration.required=true;form.append(wrap);}
    const confirm=node('button',isOfficial()?'Confirmar alteração':'Confirmar simulação','aap-primary');confirm.type='submit';const back=button('Voltar',()=>paintAccount(box,detail,wlOnly));form.append(confirm,back);box.append(form);enhanceSelects();reason.focus();
    form.addEventListener('submit',async e=>{e.preventDefault();if(state.busy||!form.reportValidity())return;state.busy=true;confirm.disabled=true;back.disabled=true;const epoch=generation,ticket=managerTicket;
      try{const data={operation,profile_id:detail.user.profile_id,target_id:detail.user.id,reason:reason.value,...extra};if(duration)data.duration=duration.value;
        const result=await request('access',data);if(epoch!==generation||ticket!==managerTicket||!box.isConnected)return;ensure(result);state.directory=null;await loadDirectory();if(epoch!==generation||ticket!==managerTicket||!box.isConnected)return;await showAccount(detail.user.profile_id,wlOnly);
      }catch(error){if(epoch===generation&&ticket===managerTicket&&box.isConnected){box.append(node('p',error.message,'aap-notice error'));back.disabled=false;}}
      finally{if(epoch===generation)state.busy=false;}
    });
  }
  function renderAccess(content) {
    content.classList.add('aap-access-content');
    const readOnly = state.access?.readOnly === true;
    content.append(node('p', readOnly ? 'Dados do servidor oficial · somente leitura. Consulta por conta, sem executar alterações ou ações no jogo.' : apiAccess() ? 'Servidor oficial · ações pela API.' : 'Laboratório de integração: somente contas fictícias. Nenhuma alteração no jogo ou no servidor oficial. Os dados desta simulação são descartados ao reiniciar.', 'aap-notice warning'));
    const form = node('form', null, 'aap-search aap-account-search');
    const input = node('input'); input.type = 'number'; input.min = '1'; input.max = '2147483647'; input.step = '1'; input.required = true; input.value = state.accessQuery; input.placeholder = readOnly ? 'profile_id do jogador' : '104 ou 105'; input.setAttribute('aria-label', 'profile_id da conta');
    input.addEventListener('input', () => { state.accessQuery = input.value; });
    const search = node('button', 'Consultar conta'); search.type = 'submit'; search.disabled = state.busy;
    const searchLabel = node('label', 'Buscar jogador por profile_id'); searchLabel.append(input);
    search.classList.add('aap-primary');
    form.append(searchLabel, search); form.addEventListener('submit', event => { event.preventDefault(); if (form.reportValidity()) accessRequest({ operation: 'lookup', profile_id: Number(input.value) }); }); content.append(form);
    if (state.accessUser) {
      const user = state.accessUser, card = node('article', null, 'aap-card aap-account-card');
      const wlText = user.is_whitelisted === null ? 'não definida' : user.is_whitelisted ? 'liberada' : 'revogada';
      const banText = user.is_banned === null ? 'não definido' : user.is_banned ? 'ativo' : 'inativo';
      const identity = node('div', null, 'aap-account-heading'), emblem = node('div', null, 'aap-account-emblem'); emblem.append(icon('shield')); emblem.setAttribute('aria-hidden', 'true');
      const identityCopy = node('div'); identityCopy.append(node('small', 'CONTA SELECIONADA', 'aap-eyebrow'), node('h3', `${user.username} · #${user.profile_id}`)); identity.append(emblem, identityCopy); card.append(identity);
      const status = node('p', null, 'aap-account-status');
      status.append(node('span', `Whitelist: ${wlText}`, 'aap-state ' + (user.is_whitelisted === null ? 'aap-state-neutral' : user.is_whitelisted ? 'aap-state-blue' : 'aap-state-neutral')), document.createTextNode(' · '), node('span', `Banimento: ${banText}`, 'aap-state ' + (user.is_banned === null ? 'aap-state-neutral' : user.is_banned ? 'aap-state-red' : 'aap-state-green'))); card.append(status);
      if (readOnly) {
        card.append(node('small', 'Cargo: ' + (roleLabels[user.role] || 'Não definido')));
        if (user.ban_expires_at) card.append(node('small', 'Expiração registrada: ' + new Date(user.ban_expires_at).toLocaleString('pt-BR')));
        card.append(node('small', 'Situação registrada no banco. Não confirma conexão ou desconexão no jogo.'));
        if (state.accessObserved) card.append(node('small', 'Última consulta: ' + new Date(state.accessObserved).toLocaleString('pt-BR')));
      }
      const wl = button(user.is_whitelisted ? 'Revogar whitelist' : 'Liberar whitelist', () => confirmAccess('whitelist', user.is_whitelisted ? 'Revogar whitelist' : 'Liberar whitelist', { is_whitelisted: !user.is_whitelisted }));
      const ban = button(user.is_banned ? 'Desbanir conta' : 'Banir conta', () => confirmAccess(user.is_banned ? 'unban' : 'ban', user.is_banned ? 'Desbanir conta' : 'Banir conta'));
      wl.disabled = state.busy || readOnly; ban.disabled = state.busy || readOnly || !state.access?.canBan || !staffScope('managePlayers');
      if (readOnly) { wl.title = ban.title = 'Alterações oficiais ainda não habilitadas.'; }
      const controls = node('div', null, 'aap-account-controls'); controls.append(wl, ban); card.append(controls); content.append(card);
    } else {
      const empty = node('div', null, 'aap-access-empty'); empty.append(icon('shield'), node('h3', 'Consulte uma conta para começar'), node('p', 'Informe o profile_id para visualizar a whitelist, os banimentos e o histórico de acesso.')); content.append(empty);
    }
    if(!staffScope('audit')){content.append(node('p','Consulta de logs indisponível para este cargo.'));return;}
    const history = button('Consultar histórico de acesso', () => accessRequest(readOnly ? { operation: 'audit', profile_id: state.accessUser.profile_id, page: 1 } : { operation: 'audit' })); history.disabled = state.busy || (readOnly && !state.accessUser); content.append(history);
    if (state.accessHistory) {
      content.append(node('h3', 'Histórico de acesso', 'aap-history-title'));
      const list = node('ul', null, 'aap-access-history');
      for (const row of state.accessHistory) {
        const item = node('li'), top = node('div', null, 'aap-line');
        top.append(node('strong', moderationActionLabel(row)), node('small', row.created_at ? new Date(row.created_at).toLocaleString('pt-BR') : 'Data não registrada'));
        item.append(top, node('p', row.reason || 'Sem motivo registrado'), node('small', `#${row.profile_id} · ${readOnly ? (row.actor_profile_id ? 'Staff #' + row.actor_profile_id : 'Staff não identificada') : statusLabels[row.status] || row.status}`)); list.append(item);
      }
      if (!state.accessHistory.length) list.append(node('li', readOnly ? 'Nenhum registro de moderação para esta conta nesta página.' : 'Nenhuma alteração de acesso nesta simulação.'));
      content.append(list);
      if (readOnly && state.accessPage) {
        const page = state.accessPage.page;
        const changePage = next => accessRequest({ operation: 'audit', profile_id: state.accessUser.profile_id, page: next });
        const bar = node('div', null, 'aap-page'), prev = button('Anterior', () => changePage(page - 1)), next = button('Próxima', () => changePage(page + 1));
        prev.disabled = state.busy || page <= 1; next.disabled = state.busy || !state.accessPage.hasNext || page >= 100;
        bar.append(prev, node('span', 'Página ' + page), next); content.append(bar);
      }
    }
  }
  function filterSelect(label, entries, value) {
    const wrapper = node('label', label); const select = node('select');
    for (const [key, title] of entries) { const option = node('option', title); option.value = key; select.append(option); }
    select.value = value || ''; wrapper.append(select); return [wrapper, select];
  }
  function showPlayerHistory() {
    const box = dialog('Histórico do jogador', 'audit');
    box.classList.add('aap-history-dialog');
    const epoch = generation;
    let ticket = 0, selected = null;
    const live = id => id === ticket && epoch === generation && state.open && box.isConnected;
    const profileLabel = node('label', 'Profile ID');
    const profile = node('input'); profile.type = 'number'; profile.min = '1'; profile.max = '2147483647';
    profile.value = Number.isSafeInteger(state.target?.profile_id) ? String(state.target.profile_id) : '';
    profileLabel.append(profile);
    const output = node('div'), message = node('p', '', 'aap-empty'); message.setAttribute('role', 'status');
    const controls = node('div', null, 'aap-filters');
    const [kindLabel, kind] = filterSelect('Histórico', [['gold', 'Septims'], ['items', 'Movimentações de itens'], ['deaths', 'Mortes registradas']], 'gold');
    const info = node('p', 'Consulta dos registros existentes. Baús e coleta ainda não possuem origem rastreável nesta integração.', 'aap-empty');
    async function loadCharacters(page = 1) {
      const id = ++ticket; selected = null; output.replaceChildren(); controls.replaceChildren();
      const profileId = Number(profile.value);
      if (!Number.isSafeInteger(profileId) || profileId < 1 || profileId > 2147483647) { message.textContent = 'Informe um Profile ID válido.'; return; }
      message.textContent = 'Consultando personagens…';
      try {
        const data = ensure(await request('audit', { history: 'characters', profileId, page }));
        if (!live(id)) return;
        message.textContent = data.rows.length ? 'Selecione o personagem para consultar os registros.' : 'Nenhum personagem encontrado neste perfil.';
        for (const row of data.rows) output.append(button(row.name + ' · ' + row.status, () => {
          selected = { profileId, characterId: row.id, name: row.name };
          controls.replaceChildren(kindLabel, button('Consultar', () => loadHistory()));
          enhanceSelects();
          loadHistory();
        }));
        output.append(paginate(data, loadCharacters));
      } catch (error) { if (live(id)) message.textContent = error.message; }
    }
    async function loadHistory(page = 1) {
      if (!selected) return;
      const id = ++ticket, target = { ...selected }, history = kind.value;
      output.replaceChildren(); message.textContent = 'Consultando registros…';
      try {
        const data = ensure(await request('audit', { history, profileId: target.profileId, characterId: target.characterId, page }));
        if (!live(id)) return;
        message.textContent = target.name + ' · ' + data.total + ' registro(s)' + (history === 'gold' ? ' · Septims; não inclui Diademas.' : '');
        const wrap = node('div', null, 'aap-table-wrap'), table = node('table'), head = node('thead'), tr = node('tr'), body = node('tbody');
        const headers = history === 'deaths' ? ['Data / hora', 'Contexto registrado', 'Autor identificado pelo servidor'] : ['Data / hora', ...(history === 'items' ? ['ID do item'] : []), 'Variação', 'Motivo', 'Origem', 'Estado'];
        for (const title of headers) tr.append(node('th', title)); head.append(tr); table.append(head);
        for (const entry of data.rows) {
          const row = node('tr'), date = new Date(entry.created_at).toLocaleString('pt-BR');
          const values = history === 'deaths' ? [date, entry.cause, entry.killer || 'Não registrado'] : [date, ...(history === 'items' ? [entry.base_id] : []), Number(entry.delta) > 0 ? '+' + entry.delta : entry.delta, entry.reason, entry.module, entry.status];
          for (const value of values) row.append(node('td', String(value ?? '—'))); body.append(row);
        }
        table.append(body); wrap.append(table); output.append(wrap);
        if (!data.rows.length) output.append(node('p', 'Nenhum registro disponível. Isso não comprova ausência de eventos.', 'aap-empty'));
        if (history === 'deaths') output.append(node('p', 'O contexto pode incluir sangramento; não comprova morte definitiva. Proximidade não é usada como autoria.', 'aap-empty'));
        output.append(paginate(data, loadHistory));
      } catch (error) { if (live(id)) message.textContent = error.message; }
    }
    profile.addEventListener('input', () => { ticket++; selected = null; output.replaceChildren(); controls.replaceChildren(); message.textContent = 'Clique em Buscar personagens para consultar este perfil.'; });
    kind.addEventListener('change', () => loadHistory());
    box.append(profileLabel, button('Buscar personagens', () => loadCharacters()), controls, message, output, info, button('Fechar histórico', dismissDialog));
    if (profile.value) loadCharacters(); else profile.focus();
  }


  const purchaseProducts=[['','Todos os produtos'],['supporter-beta','Apoiador Beta'],['supporter:1','Apoiador I'],['supporter:2','Apoiador II'],['supporter:3','Apoiador III'],['supporter:4','Apoiador IV'],['battle-pass','Passe de Batalha']];
  const purchaseDate=(value,part)=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',...(part==='date'?{day:'2-digit',month:'2-digit',year:'numeric'}:{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})}).format(new Date(value));
  async function refreshPurchases(page=0) {
    if(!state.shopPurchases || !staffScope('basic'))return;
    const p=state.purchases,epoch=generation,ticket=++purchaseTicket;
    p.loading=true;p.error=null;p.data=null;p.page=page;
    if(page===0)p.cursors=[null];
    render();
    try {
      const response=await request('shop.purchases.list',{...p.filters,limit:25,cursor:p.cursors[page]});
      if(epoch!==generation || ticket!==purchaseTicket || !state.open || state.tab!=='purchases')return;
      p.data=ensure(response);
      p.cursors=p.cursors.slice(0,page+1);
      if(p.data.nextCursor)p.cursors.push(p.data.nextCursor);
    }catch(error){if(epoch===generation && ticket===purchaseTicket){p.error=error.message;p.data=null;}}
    finally{if(epoch===generation && ticket===purchaseTicket){p.loading=false;if(state.open && state.tab==='purchases')render();}}
  }
  function showPurchase(entry) {
    const box=dialog('Detalhes da compra','purchases'),list=node('dl',null,'aap-details aap-purchase-details');
    const fields=[['Profile ID',entry.profileId===null?'Inconsistente':`#${entry.profileId}`],['Item comprado',entry.productLabel],['Data e horário',`${purchaseDate(entry.purchasedAt,'date')} · ${purchaseDate(entry.purchasedAt,'time')} (Brasília)`],['Valor gasto',entry.amount===null?'Valor inconsistente':`${entry.amount.toLocaleString('pt-BR')} Diademas`]];
    if(entry.betaLinked!==null)fields.push(['Direito Beta',entry.betaLinked?'Vinculado à compra':'Vínculo não encontrado']);
    if(entry.seasonId)fields.push(['Temporada',entry.seasonId]);
    fields.push(['Referência da compra',`${entry.accountId} / ${entry.requestId}`],['Transação de Diademas',entry.walletTransactionId||'Não informada']);
    for(const [label,value] of fields)list.append(node('dt',label),node('dd',value));
    box.append(list);
    if(entry.issues?.length){const note=node('div',null,'aap-purchase-warning');note.append(node('strong','Registro a conferir'));for(const issue of entry.issues)note.append(node('p',issue));box.append(note);}
    box.append(button('Voltar aos registros',dismissDialog));
  }
  function renderPurchases(content) {
    if(!state.shopPurchases || !staffScope('basic')){content.append(node('p','Consulta de compras indisponível para este acesso.','aap-empty'));return;}
    const p=state.purchases,draft=p.draft||(p.draft={...p.filters});
    const form=node('form',null,'aap-purchase-filters');
    const profileLabel=node('label','Profile ID'),profile=node('input');
    profile.type='text';profile.inputMode='numeric';profile.pattern='[0-9]+';profile.maxLength=16;profile.placeholder='Ex.: 123';profile.value=draft.profileId||'';
    profile.addEventListener('input',()=>{draft.profileId=profile.value;});profileLabel.append(profile);
    const [productLabel,product]=filterSelect('Item comprado',purchaseProducts,draft.productId||'');
    product.addEventListener('change',()=>{draft.productId=product.value;});
    const dateInput=(title,key)=>{const label=node('label',title),input=node('input');input.type='date';input.min='1900-01-01';input.max='9998-12-31';input.value=draft[key]||'';input.addEventListener('input',()=>{draft[key]=input.value;});label.append(input);return [label,input];};
    const [fromLabel,from]=dateInput('De','dateFrom'),[toLabel,to]=dateInput('Até','dateTo');
    const apply=button('Filtrar',()=>{});apply.type='submit';apply.disabled=p.loading;
    const clear=button('Limpar',()=>{p.filters={};p.draft={};refreshPurchases();});clear.disabled=p.loading;
    form.addEventListener('submit',e=>{e.preventDefault();if(p.loading)return;const filters={};
      if(profile.value){const n=Number(profile.value);if(!Number.isSafeInteger(n)||n<1){profile.setCustomValidity('Informe um Profile ID inteiro positivo.');profile.reportValidity();profile.setCustomValidity('');return;}filters.profileId=n;}
      if(product.value)filters.productId=product.value;
      if(from.value)filters.dateFrom=from.value;if(to.value)filters.dateTo=to.value;
      if(from.value && to.value && from.value>to.value){to.setCustomValidity('A data final deve ser igual ou posterior à inicial.');to.reportValidity();to.setCustomValidity('');return;}
      p.filters=filters;p.draft={...filters};refreshPurchases();
    });
    form.append(profileLabel,productLabel,fromLabel,toLabel,apply,clear);content.append(form);
    const toolbar=node('div',null,'aap-purchase-toolbar'),info=node('span',p.data?`Horário de Brasília · Consulta às ${purchaseDate(p.data.queriedAt,'time')}`:'Horário de Brasília');
    const update=button('Atualizar',()=>refreshPurchases());update.replaceChildren(icon('refresh'),node('span','Atualizar'));update.disabled=p.loading;
    toolbar.append(info,update);content.append(toolbar);
    if(p.loading){const loading=node('p','Consultando registros de compras…','aap-empty');loading.setAttribute('role','status');content.append(loading);return;}
    if(p.error){const error=node('div',null,'aap-purchase-warning');error.setAttribute('role','alert');error.append(node('strong','Não foi possível carregar as compras'),node('p',p.error),button('Tentar novamente',()=>refreshPurchases()));content.append(error);return;}
    if(!p.data)return;
    if(!p.data.items.length){content.append(node('p','Nenhuma compra encontrada para estes filtros.','aap-empty'));}
    else {
      const wrap=node('div',null,'aap-table-wrap aap-purchase-table'),table=node('table'),head=node('thead'),tr=node('tr');
      for(const label of ['Profile ID','Item comprado','Data','Horário','Valor gasto','']){const th=node('th',label);th.scope='col';tr.append(th);}head.append(tr);table.append(head);
      const body=node('tbody');
      for(const entry of p.data.items){const row=node('tr');row.dataset.purchase=`${entry.accountId}/${entry.requestId}`;
        row.append(node('td',entry.profileId===null?'A conferir':`#${entry.profileId}`));
        const productCell=node('td');productCell.append(node('span',entry.productLabel));if(entry.issues?.length)productCell.append(node('small','A conferir','aap-purchase-flag'));row.append(productCell);
        row.append(node('td',purchaseDate(entry.purchasedAt,'date')),node('td',purchaseDate(entry.purchasedAt,'time')),node('td',entry.amount===null?'Inconsistente':`${entry.amount.toLocaleString('pt-BR')} Diademas`));
        const detail=node('td');detail.append(button('Detalhes',()=>showPurchase(entry)));row.append(detail);body.append(row);
      }
      table.append(body);wrap.append(table);content.append(wrap);
    }
    const pager=node('div',null,'aap-purchase-pagination');
    const previous=button('Anterior',()=>refreshPurchases(p.page-1));previous.disabled=p.page===0;
    const next=button('Próxima',()=>refreshPurchases(p.page+1));next.disabled=!p.data.nextCursor;
    pager.append(previous,node('span',`Página ${p.page+1} · ${p.data.items.length} registros`),next);content.append(pager);
  }

  function renderAudit(content) {
    if(state.audit.personalHistory) content.append(button("Logs do jogador", showPlayerHistory));
    const filters = node('form', null, 'aap-filters');
    const [actionLabel, actionInput] = filterSelect('Ação', [['', 'Todas as ações'], ...state.actions.filter(a => !a.unavailable).map(a => [a.id, a.label])], state.filters.action);
    const [statusLabel, statusInput] = filterSelect('Resultado', [['', 'Todos'], ...Object.entries(statusLabels)], state.filters.status);
    const queryLabel = node('label', 'Personagem ou solicitação'); const query = node('input'); query.placeholder = 'Identificador exato'; query.value = state.filters.query || ''; queryLabel.append(query);
    const search = button('Filtrar', () => { state.filters = { action: actionInput.value, status: statusInput.value, query: query.value }; refreshAudit(); });
    filters.addEventListener('submit', event => { event.preventDefault(); search.click(); }); filters.append(actionLabel, statusLabel, queryLabel, search); content.append(filters);
    const wrap = node('div', null, 'aap-table-wrap'); const table = node('table'); const head = node('thead'); const header = node('tr');
    for (const title of ['Data / hora', 'Ação', 'Staff', 'Personagem', 'Resultado', '']) header.append(node('th', title)); head.append(header); table.append(head);
    const body = node('tbody');
    for (const entry of state.audit.rows) {
      const row = node('tr'); const label = state.actions.find(a => a.id === entry.action)?.label || entry.action;
      [new Date(entry.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }), label, entry.operator_label || `Conta ${entry.account_id}`, entry.target_label || (entry.target_character_id ? `#${entry.target_character_id}` : '—'), statusLabels[entry.status] || entry.status].forEach(text => row.append(node('td', text)));
      const details = node('td'); details.append(button('Detalhes', () => showDetails(entry))); row.append(details); body.append(row);
    }
    table.append(body); wrap.append(table); content.append(wrap);
    if (!state.audit.rows.length) content.append(node('p', 'Nenhuma operação neste filtro.', 'aap-empty'));
    content.append(paginate(state.audit, refreshAudit));
  }
  function showDetails(entry) {
    const box = dialog('Detalhes da operação', 'audit'); const list = node('dl', null, 'aap-details');
    const values = [['Ação', state.actions.find(a => a.id === entry.action)?.label || entry.action], ['Resultado', statusLabels[entry.status]], ['Staff', entry.operator_label || `Conta ${entry.account_id}`], ['Personagem', entry.target_label || entry.target_character_id || '—'], ['Motivo', entry.reason], ['Solicitação', entry.request_id]];
    const details = entry.details || {};
    if(entry.action === 'inventory.remove'){
      values.push(['Item',details.item || 'Não registrado'],['Quantidade solicitada',details.quantity ?? '—'],['ID do item',details.baseId ?? '—']);
      if(details.unequipped)values.push(['Equipamento','Desequipado antes da remoção']);
      for(const [key,label] of [['before','Pilha antes'],['after','Pilha após conferência'],['databaseBefore','Registro anterior no banco'],['databaseAfter','Registro final no banco'],['goldBefore','Saldo anterior em Septims'],['goldAfter','Saldo final em Septims']])
        if(Number.isSafeInteger(details[key]))values.push([label,details[key]]);
    }
    if(entry.action === 'inventory.grant') {
      values.push(['Item', details.item || 'Não registrado'], ['Quantidade registrada', details.quantity ?? 'Não registrada'], ['ID do item', details.baseId ?? 'Não registrado']);
      if(Number.isSafeInteger(details.tier)&&details.tier>0)values.push(['Tier de refino',['','I','II','III'][details.tier]||String(details.tier)]);
      values.push(['Conferência da entrega', entry.status === 'succeeded' ? 'Concluída segundo o registro da operação' : 'Entrega não confirmada']);
    }
    if(entry.action === 'economy.addGold') {
      for(const [key,label] of [['amount','Septims solicitados'],['before','Inventário antes'],['after','Inventário após conferência'],['databaseBefore','Saldo persistido antes'],['databaseAfter','Saldo persistido após']]) {
        if(Number.isSafeInteger(details[key])) values.push([label, String(details[key])]);
      }
    }
    if(entry.action.startsWith('supernatural.')) {
      for(const [key,label] of [['curse','Maldição solicitada'],['amount','Delta de XP solicitado'],['id','Escolha solicitada']]) if(details.parameters?.[key] !== undefined) values.push([label, details.parameters[key]]);
      for(const [key,label] of [['xpBefore','XP anterior'],['xpAfter','XP final'],['revision','Revisão'],['formStatus','Resultado da forma']]) if(details[key] !== undefined) values.push([label,details[key]]);
      if(details.effectsDeferred) values.push(['Efeitos','Adiados para o próximo login']);
    }
    for (const [name, value] of values) list.append(node('dt', name), node('dd', String(value ?? '—'))); box.append(list, button('Fechar detalhes', dismissDialog)); box.querySelector('button').focus();
  }
  function dialog(title, scope = 'game') {
    closeWindowSettings(false);
    const overlay = node('div', null, 'aap-dialog'); const box = node('div', null, 'aap-dialog-box');
    overlay.dataset.scope = scope;
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title); box.append(node('h2', title)); overlay.append(box); root.append(overlay); state.dialog = overlay; return box;
  }
  function dismissDialog() { if (state.busy) return; closeSelect(); state.dialog?.remove(); state.dialog = null; render(); root.querySelector('.aap-nav button[aria-selected="true"]')?.focus(); }
  // Aetherius: busca local (sem acento, no nome, categoria e id), no mesmo formato de página da busca no servidor.
  const fold = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function localResources(rows, query, page) {
    const terms = fold(query).split(/\s+/).filter(Boolean);
    const found = rows.filter(row => { const text = fold(`${row.label} ${row.category || ''} ${row.id}`); return terms.every(term => text.includes(term)); });
    return { rows: found.slice((page - 1) * 20, page * 20), total: found.length, page };
  }
  function resourceInput(source, initial, localRows = null, defaultRow = null) {
    const wrapper = node('div', null, 'aap-resource-picker'); const search = node('input'); search.value=initial === undefined ? '' : String(initial); search.placeholder = 'Buscar nome, categoria ou identificador'; search.setAttribute('aria-label', `Buscar em ${resourceLabels[source] || source}`);
    if(defaultRow && initial===undefined)initial=defaultRow.id;
    const input = node('select'); input.required = true; const status = node('small'); let page = 1, total = 0, serial = 0;
    const load = async (next = 1) => {
      const ticket = ++serial, epoch = generation; status.textContent = 'Consultando…';
      try {
        const data = localRows ? localResources(localRows, search.value, next) : ensure(await request('resources', {kind:source,query:search.value,page:next}));
        if (ticket !== serial || epoch !== generation || !state.open) return;
        page=data.page; total=data.total; input.replaceChildren();
        const empty=node('option','Selecione…'); empty.value=''; input.append(empty);
        if(defaultRow && !data.rows.some(row=>row.id===defaultRow.id)){const option=node('option',defaultRow.label+' · sua região atual');option.value=defaultRow.id;input.append(option);}
        for (const row of data.rows) { const origin=source==='items' && row.descriptor ? ' · '+row.descriptor : ''; const option=node('option',`${row.label || row.id}${row.category ? ' · '+row.category : ''}${origin}`); option.value=row.id; input.append(option); }
        if (initial !== undefined && (data.rows.some(row=>row.id===String(initial)) || defaultRow?.id===String(initial))) { input.value=String(initial); initial=undefined; }
        status.textContent=`${total} resultados · página ${page}`+(localRows ? ' · Busca limitada à lista recebida; catálogo completo não disponibilizado pelo servidor.' : '');
        prev.disabled=page<=1; nextButton.disabled=page*20>=total;
      } catch(error) { status.textContent=error.message; }
    };
    const prev=button('Anterior',()=>load(page-1)), nextButton=button('Próxima',()=>load(page+1)); prev.disabled=true; nextButton.disabled=true;
    const searchButton=button('Buscar',()=>load(1)); search.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();load(1);}});
    if (localRows) search.addEventListener('input',()=>load(1)); // local: filtra enquanto digita
    const controls=node('div',null,'aap-picker-controls'); controls.append(searchButton,prev,nextButton);
    wrapper.append(search,controls,input,status); load(); return {wrapper,input};
  }
  function showModes(action) {
    const box=dialog('Modo de atendimento'), grid=node('div',null,'aap-mode-grid');
    box.append(node('p','Todos os modos afetam somente você. Ao ativar a câmera livre, o painel fecha para liberar os controles. F7 reabre o painel para desativá-la.','muted'));
    const status=node('p','Consultando estado no servidor…','muted');status.setAttribute('role','status');
    const speedLabel=node('label','Velocidade (%)'), speed=node('input');speed.type='number';speed.required=true;speed.min='25';speed.max='500';speed.step='1';speed.value='100';speedLabel.append(speed);
    const controls=new Map();let values={},expires=0,loading=true,pendingMode=false,revision=0;
    const overlay=state.dialog,epoch=generation;
    function current(){return state.open && state.dialog===overlay && generation===epoch;}
    function paint(){
      for(const [key,control] of controls){const active=!!values[key] && Date.now()<expires;control.className='aap-mode '+(loading?'aap-mode-unknown':active?'aap-mode-on':'aap-mode-off');control.setAttribute('aria-pressed',String(active));control.disabled=loading || pendingMode;control.textContent=control.dataset.label+' · '+(loading?'Consultando':active?'Ativo':'Desativado');}
      reset.disabled=loading || pendingMode; speed.disabled=pendingMode;applySpeed.disabled=loading || pendingMode || !values.speed;
    }
    function apply(data){values=data.values || {};expires=Date.now()+(data.leaseRemainingMs || 0);loading=false;if(values.speed && document.activeElement!==speed)speed.value=String(values.speed);paint();}
    async function refresh(){if(!current() || pendingMode)return;const observed=revision;try{const data=ensure(await request('modes'));if(current() && observed===revision && !pendingMode){apply(data);status.textContent='Verde: ativo. Cinza: desativado.';}}catch(error){if(current() && observed===revision && !pendingMode){loading=true;paint();status.textContent=error.message;}}}
    async function change(mode,enabled){
      if(loading || pendingMode || !staffScope(scopeForRequest('action',{action:'staff.mode',params:{mode}})))return;
      if(mode==='speed' && !speed.reportValidity())return;
      pendingMode=true;revision++;state.busy=true;paint();status.textContent='Aguardando confirmação…';
      try{
        const response=await request('action',{action:action.id,target:null,params:{mode,enabled:String(enabled),speed:mode==='speed'?Number(speed.value):100}});
        if(!current())return;
        const data=ensure(response);apply(data);status.textContent=response.message;
        if(mode==='freecam' && enabled && data.values?.freecam){close();return;}
      }catch(error){if(current()){loading=true;status.textContent=error.message+' Atualizando estado…';}}
      finally{pendingMode=false;if(generation===epoch)state.busy=false;if(current()){paint();if(loading)refresh();}else if(state.open && generation===epoch)render();}
    }
    for(const [key,title] of [['god','Invulnerabilidade'],['noclip','NC · Atravessar colisões'],['ghost','Semi-invisível · Fantasma'],['invisible','Invisível'],['speed','Velocidade'],['freecam','Câmera livre'],['tags','Identificar jogadores']]){
      if(state.staffModes && !state.staffModes.includes(key))continue;
      if(!staffScope(scopeForRequest('action',{action:'staff.mode',params:{mode:key}})))continue;
      const control=button(title,()=>change(key,!(values[key] && Date.now()<expires)));control.dataset.label=title;controls.set(key,control);grid.append(control);
    }
    const reset=button('Desativar todos',()=>change('reset',false)),applySpeed=button('Aplicar velocidade',()=>change('speed',true));
    box.append(grid);if(staffScope('advanced')&&(!state.staffModes||state.staffModes.includes('speed')))box.append(speedLabel,applySpeed);box.append(status,reset,button('Fechar',dismissDialog));paint();refresh();
    const poll=setInterval(()=>{if(!current()){clearInterval(poll);return;}if(!gameRunning())return;paint();refresh();},5000);
  }
  // Aetherius: diálogo de clima/calendário do AetheriusWeatherSystem (AndreSoldera, f00dcdf), refeito
  // sobre a interface 0.3.3 (que tinha removido o clima).
  function environmentCalendarText(data) {
    const clock=data?.clock || data,c=clock?.calendar;
    if(!c)return 'Calendário do servidor: indisponível';
    const month=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'][c.month] || String(c.month+1);
    return 'Calendário do servidor: '+c.day+' de '+month+' de '+c.year+' · '+String(c.hour).padStart(2,'0')+':'+String(c.minute).padStart(2,'0')+' · '+(clock.paused||clock.timeScale===0?'Pausado':clock.timeScale+'×');
  }
  function rememberEnvironment(data) {
    state.environmentClock=data?.clock || data;
    state.environmentCalendarText=environmentCalendarText(data);
    state.environmentRevision=data.revision;
    if(Array.isArray(data.regions)) {
      state.environmentWeather=data;
      const here=data.regions.find(row=>row.here);
      state.environmentRegionName=here?.name || null;
      state.environmentRegion=here?.key?{id:here.key,label:here.name}:null;
    }
  }
  function environmentDeadline(override) {
    const expiry=override?.expiresAtUtcMs;
    if(expiry===0)return 'Até liberação';
    if(typeof expiry==='number'&&Number.isFinite(expiry)&&expiry>0)return 'Até '+new Date(expiry).toLocaleString('pt-BR')+' (horário real)';
    return 'Prazo não informado';
  }
  function environmentContext(loading=false) {
    const summary=node('div',null,'aap-environment-context');
    const region=node('p',null,'aap-environment-location');
    const clock=node('p',null,'aap-environment-clock');
    region.setAttribute('role','status');clock.setAttribute('role','status');summary.append(region,clock);
    const effective=node('p',null,'aap-environment-effective'),expiry=node('p',null,'aap-environment-expiry');
    effective.setAttribute('role','status');summary.append(effective,expiry);
    function paint(){
      region.textContent=state.environmentRegionName?'Sua região atual: '+state.environmentRegionName:'Sua região atual: não identificada neste local.';
      clock.textContent=state.environmentCalendarText || 'Calendário do servidor: indisponível';
      const data=state.environmentWeather?.revision===state.environmentRevision?state.environmentWeather:null;
      const here=data?.regions.find(row=>row.here),weather=here?.effective;
      const layer={automatic:'Automático',region:'Regional',global:'Global'}[weather?.layer];
      effective.replaceChildren(node('span','Clima efetivo: '+(weather?.weather || weather?.weatherDesc || 'não informado')));
      if(layer)effective.append(node('span',layer,'aap-environment-layer'));
      // Para imposições, o prazo pertence ao override, não ao ciclo automático de effective.endsAt.
      const override=weather?.layer==='global'?(here.globalOverride || data.global):weather?.layer==='region'?here.regionalOverride:null;
      expiry.textContent=weather?.layer==='global'||weather?.layer==='region'?environmentDeadline(override):'';
      expiry.hidden=!expiry.textContent;
    }
    if(loading){region.textContent='Sua região atual: consultando…';clock.textContent='Calendário do servidor: consultando…';effective.hidden=expiry.hidden=true;}
    else paint();
    return {summary,paint:()=>{effective.hidden=false;paint();}};
  }
  function showWeather(action, view='home') {
    if(state.busy)return;
    closeSelect();state.dialog?.remove();
    const title=view==='global'?'Clima Global':view==='calendar'?'Calendário':'Clima, calendário e hora';
    const box=dialog(title),overlay=state.dialog,epoch=generation;
    box.classList.add('aap-environment-dialog');
    let revision=null,saving=false;
    const current=()=>state.open && state.dialog===overlay && generation===epoch;
    const context=environmentContext(true);box.append(context.summary);
    const status=node('p','Consultando…','aap-environment-status');status.setAttribute('role','status');box.append(status);
    const navigation=[];
    const go=(id,returnView)=>{const found=state.actions.find(row=>row.id===id&&row.enabled);if(!found)return;state.environmentReturnView=returnView;showAction(found);};
    function card(label,symbol,callback,enabled=true) {
      const control=button('',callback,'aap-environment-card');control.append(icon(symbol),node('span',label));control.disabled=!enabled;navigation.push({control,enabled});return control;
    }
    let form,picker,reason,feedback,apply,reset;
    if(view==='home') {
      const grid=node('div',null,'aap-environment-menu');
      grid.append(card('Clima Global','cloud',()=>showWeather(action,'global')),
        card('Clima Regional','flag',()=>go('weather.region.set','home'),state.actions.some(row=>row.id==='weather.region.set'&&row.enabled)),
        card('Calendário','ledger',()=>showWeather(action,'calendar')));
      box.append(grid);
    } else if(view==='calendar') {
      const grid=node('div',null,'aap-environment-calendar-actions');
      for(const [id,label,symbol] of [['time.setHour','Definir hora','ledger'],['time.scale','Alterar velocidade','arrow'],['time.pause','Pausar calendário','lock'],['time.resume','Retomar calendário','refresh'],['weather.region.clear','Liberar região','flag'],['time.default','Restaurar 12×','refresh']]) {
        const found=state.actions.find(row=>row.id===id&&row.enabled);if(found)grid.append(card(label,symbol,()=>go(id,'calendar')));
      }
      // Preserva a ação opcional quando o próprio servidor a disponibiliza.
      if(state.actions.some(row=>row.id==='time.set'&&row.enabled))grid.append(card('Definir data e hora','ledger',()=>go('time.set','calendar')));
      box.append(grid);
    } else {
      const reasonLabel=node('label','Motivo da ação');reason=node('textarea');reason.required=true;reason.minLength=5;reason.maxLength=240;reason.placeholder='Descreva o atendimento ou evento.';reasonLabel.append(reason);
      form=node('form');const weatherLabel=node('label','Selecionar clima global');picker=resourceInput('weathers');picker.input.required=true;weatherLabel.append(picker.wrapper);form.append(weatherLabel,reasonLabel);
      feedback=node('p','','aap-unavailable');feedback.setAttribute('role','alert');form.append(feedback);
      const controls=node('div',null,'aap-dialog-buttons');apply=button('Impor global',()=>change(true),'aap-primary');reset=button('Liberar imposição global',()=>change(false));apply.disabled=reset.disabled=true;controls.append(apply,reset);form.append(controls);box.append(form);
      form.addEventListener('submit',event=>{event.preventDefault();change(true);});
    }
    const footer=node('div',null,'aap-dialog-buttons aap-environment-footer');
    if(view!=='home')footer.append(button('Voltar',()=>showWeather(action)));
    footer.append(button('Fechar',dismissDialog));box.append(footer);
    function paint(data){
      revision=data.revision;rememberEnvironment(data);context.paint();
      const global=data.global;
      status.textContent=data.health&&data.health!=='ready'?'Estado ambiental: '+data.health:view==='global'&&global?.active?'Imposição global: '+(data.catalog?.find(row=>row.desc===global.weatherDesc)?.edid || global.weatherDesc)+' · '+environmentDeadline(global):'';
      status.hidden=!status.textContent;
      if(apply)apply.disabled=reset.disabled=saving;
      for(const item of navigation)item.control.disabled=!item.enabled;
    }
    async function refresh(){
      try{const data=ensure(await request('weather'));if(!current())return;paint(data);}
      catch(error){if(current()){revision=null;state.environmentRevision=null;status.hidden=false;status.textContent=error.message;if(apply)apply.disabled=reset.disabled=true;for(const item of navigation)item.control.disabled=true;}}
    }
    async function change(enabled){
      if(saving||revision===null)return;
      if(reason.value.trim().length<5||!reason.reportValidity()){feedback.textContent='Informe um motivo com pelo menos 5 caracteres.';return;}
      if(enabled&&!picker.input.value){feedback.textContent='Escolha o clima.';return;}
      saving=true;state.busy=true;apply.disabled=reset.disabled=true;feedback.textContent='Salvando e publicando a revisão…';
      try{const response=await request('action',{action:action.id,target:null,reason:reason.value.trim(),params:{revision,enabled:String(enabled),weather:enabled?picker.input.value:'natural'}});if(!current())return;ensure(response);feedback.textContent=response.message;state.environmentRevision=null;revision=null;await refresh();}
      catch(error){if(current()){feedback.textContent=error.message;state.environmentRevision=null;await refresh();}}
      finally{saving=false;state.busy=false;if(current()){apply.disabled=reset.disabled=revision===null;}}
    }
    enhanceSelects();refresh();
  }
  function showPd(action) {
    const box = dialog(action.label);
    const epoch = generation;
    const current = () => epoch === generation && box.isConnected;
    const search = node('form', null, 'aap-search');
    const term = node('input'); term.placeholder = 'Nome do personagem ou ID do perfil'; term.maxLength = 80;
    term.setAttribute('aria-label',term.placeholder);
    term.value = Number.isInteger(state.target?.profile_id) ? String(state.target.profile_id) : '';
    const find = node('button','Buscar'); find.type = 'submit'; search.append(term,find);
    box.classList.add('aap-pd-dialog');
    const title = box.querySelector('h2');
    const header = node('div', null, 'aap-pd-header');
    const closeDialog = button('Fechar', dismissDialog);
    title.replaceWith(header);
    header.append(title, closeDialog);
    const picker = node('div'), rows = node('div', null, 'aap-pd-rows');
    const details = node('div', null, 'aap-pd-details'), notice = node('p');
    const navigation = node('nav', null, 'aap-pd-navigation');
    navigation.setAttribute('aria-label','Páginas de personagens');
    const previous = button('Anterior', () => load(pageNumber - 1));
    const next = button('Próxima', () => load(pageNumber + 1));
    const pageLabel = node('span');
    navigation.append(previous, pageLabel, next);
    let selected = null, pageNumber = 1;
    const proceed = button('Confirmar', () => {
      if (!selected || state.busy) return;
      picker.hidden = true;
      notice.textContent = '';
      review(selected);
    }, 'aap-primary');
    const footer = node('div', null, 'aap-pd-footer');
    footer.append(proceed);
    notice.setAttribute('role','status');
    let ticket = 0;
    function clear() {
      ticket++; selected = null; proceed.disabled = true;
      previous.disabled = next.disabled = true;
      pageLabel.textContent = ''; rows.replaceChildren(); details.replaceChildren(); notice.textContent = '';
    }
    term.addEventListener('input',clear);
    function review(row) {
      details.replaceChildren();
      const label = row.name + ' · perfil #' + row.profile_id;
      const back = button('Voltar à lista', () => {
        if (state.busy) return;
        details.replaceChildren(); picker.hidden = false;
        load(pageNumber); term.focus();
      });
      // Aetherius (09/11): com o jogador online, o servidor expulsa e aplica o PD em seguida.
      if (row.online !== false && row.online !== true) {
        details.append(node('strong',label),node('p','Aguarde a confirmação de que o jogador está offline.'),back);
        back.focus();
        return;
      }
      const reason = node('input'); reason.maxLength = 240; reason.placeholder = 'Motivo do PD'; reason.setAttribute('aria-label',reason.placeholder);
      const confirm = button('Confirmar PD',async () => {
        if (state.busy || !current() || !confirm.isConnected) return;
        if (reason.value.trim().length < 5) { notice.textContent = 'Informe um motivo com pelo menos 5 caracteres.'; reason.focus(); return; }
        state.busy = true; closeDialog.disabled = back.disabled = reason.disabled = confirm.disabled = true;
        try {
          const response = await request('action',{action:action.id,target:null,reason:reason.value.trim(),params:{profileId:row.profile_id,characterId:row.id}});
          if (current()) { if (response.status === 'rejected') ensure(response); notice.textContent = response.message; }
        } catch (error) { if (current()) notice.textContent = error.message; }
        finally {
          if (current()) {
            closeDialog.disabled = false;
            const returnToList = button('Voltar à lista', () => { picker.hidden = false; load(pageNumber); term.focus(); });
            details.replaceChildren(returnToList);
            returnToList.focus();
          }
          if (generation === epoch) state.busy = false;
        }
      },'aap-danger');
      const actions = node('div',null,'aap-pd-footer'); actions.append(back,confirm);
      details.append(node('strong',label),node('p','O PD apaga a ficha, os itens e os Septims e libera as residências do perfil. No próximo login o jogador cria um personagem novo.'
        + (row.online === true ? ' O jogador está online: ele será expulso do servidor e o PD é aplicado logo depois.' : '')),reason,actions);
      reason.focus();
    }
    async function load(page) {
      if (state.busy) return;
      clear(); const id = ticket; pageNumber = page;
      notice.textContent = 'Buscando personagens…';
      try {
        const data = ensure(await request('resources',{kind:'pdCharacters',query:term.value.trim(),page}));
        if (!current() || id !== ticket) return;
        notice.textContent = data.rows.length ? 'Selecione um personagem.' : 'Nenhum personagem encontrado.';
        for (const row of data.rows) {
          const presence = row.online === true ? 'online' : row.online === false ? 'offline' : 'presença não confirmada';
          const choice = button(row.name + ' · #' + row.profile_id + ' · ' + presence, () => {
            selected = row;
            for (const other of rows.children) other.setAttribute('aria-pressed',String(other === choice));
            proceed.disabled = false;
          });
          choice.setAttribute('aria-pressed','false'); rows.append(choice);
        }
        rows.scrollTop = 0; pageLabel.textContent = 'Página ' + page;
        previous.disabled = page <= 1; next.disabled = !data.hasNext;
      } catch (error) { if (current() && id === ticket) notice.textContent = error.message; }
    }
    search.addEventListener('submit',event => { event.preventDefault(); load(1); });
    picker.append(search,rows,navigation,footer);
    box.append(notice,picker,details);
    load(1); term.focus();
  }
  function showAction(action, initial = {}, environmentLoaded = false) {
    if ((!state.target && !action.targetKind) || !action.enabled || actionBlockReason(action)) return;
    if(action.id==='character.reset'){showPd(action);return;}
    if(action.id==='staff.mode'){showModes(action);return;}
    if(action.id==='weather.save'){showWeather(action);return;}
    // Clima/calendário: a revisão ambiental (e a região do operador) vêm do servidor antes do formulário.
    if(action.environmental && !environmentLoaded){
      const type=action.id.startsWith('time.')?'time':'weather';
      const epoch=generation;
      request(type).then(response=>{if(epoch!==generation || !state.open)return;const data=ensure(response);rememberEnvironment(data);showAction(action,initial,true);}).catch(error=>{if(epoch!==generation || !state.open)return;state.notice={message:error.message,kind:'error'};render();});
      return;
    }
    // Aetherius: conta digitada (reset de personagem); vem preenchida com o jogador selecionado na lista.
    if(action.targetKind==='lookup' && initial.account===undefined && Number.isSafeInteger(state.target?.profile_id)) initial={...initial,account:'#'+state.target.profile_id};
    const target = action.targetKind ? null : { ...state.target };
    if(action.environmental){closeSelect();state.dialog?.remove();}
    const box=dialog(action.id==='weather.region.set'?'Clima Regional':action.label);
    state.dialog.dataset.action = action.id;
    const backToEnvironment=()=>{if(state.busy)return;const home=state.actions.find(row=>row.id==='weather.save'&&row.enabled);if(home)showWeather(home,state.environmentReturnView||'home');else dismissDialog();};
    if(action.environmental){
      box.classList.add('aap-environment-dialog');box.append(environmentContext().summary);
      if(action.id.startsWith('weather.region.')&&state.environmentWeather?.global?.active){
        const priority=node('p',action.id==='weather.region.clear'?'Imposição global ativa: liberar a região mantém o clima global.':'Imposição global ativa: a alteração regional só terá efeito após sua liberação, se o prazo regional ainda estiver vigente.','aap-environment-priority');
        priority.setAttribute('role','status');box.append(priority);
      }
    } else {
      box.append(node('p',action.description));
      const summary=node('div',null,'aap-target');summary.append(node('strong',target?target.label:action.targetKind==='self'?'Sua sessão / posição atual':action.targetKind==='lookup'?'Conta informada abaixo':'Conta banida'),node('small',target?`0x${target.actorId.toString(16).toUpperCase()}`:'Acesso validado no servidor'));box.append(summary);
    }
    const form = node('form'); const inputs = {};
    let accountInput;
    if (action.targetKind === 'account') { const label=node('label','Conta'); const picker=resourceInput('bans'); accountInput=picker.input; label.append(picker.wrapper); form.append(label); }
    for (const field of action.fields) {
      if(action.environmental && field==='revision'){
        const input=node('input');input.type='hidden';input.value=String(state.environmentRevision);inputs[field]=input;form.append(input);continue;
      }
      const spec=action.inputs?.[field]; const label = node('label', spec?.label || { item: 'Item autorizado', quantity: 'Quantidade (1–100)', amount: 'Novo saldo RP (Septims)' }[field]); let input,wrapper;
      // Older backends may supply only an opening snapshot. Never claim it is the full catalogue.
      if (spec?.source || field==='item') { const picker=resourceInput(spec?.source || 'items', initial[field], field==='item' && !state.resources.includes('items') ? state.items : null, action.id.startsWith('weather.region.') && field==='regionKey' && initial[field]===undefined ? state.environmentRegion : null); input=picker.input; wrapper=picker.wrapper; }
      else if (spec?.choices) { input=node('select'); for (const [key,text] of spec.choices) { const option=node('option',text); option.value=key; input.append(option); } }
      else if (field === 'item') { input = node('select'); for (const item of state.items) { const option = node('option', item.label); option.value = item.id; input.append(option); } }
      else { input = node('input'); input.type = 'text'; if(spec?.type !== 'text'){ /* Aetherius: number vira texto numérico; preserva o teclado numérico no CEF */ input.inputMode='numeric'; input.pattern=spec?.min < 0 ? '-?[0-9]{1,7}' : '[0-9]{1,7}'; input.maxLength=spec?.min < 0 ? 8 : 7; input.dataset.min=String(spec?.min ?? (field==='quantity'?1:0)); input.dataset.max=String(spec?.max ?? (field==='quantity'?100:1000000)); input.title=`Número inteiro de ${input.dataset.min} a ${input.dataset.max}`; } else {input.maxLength=spec?.maxLength || 80; if(spec?.pattern) input.pattern=spec.pattern;} input.value=spec?.value ?? (field==='quantity'?'1':''); }
      if (!wrapper && initial[field] !== undefined) input.value=String(initial[field]);
      input.required = true; inputs[field] = input; label.append(wrapper || input); form.append(label);
    }
    // Aetherius: entrega em lote. O staff marca vários itens (cada um com a sua quantidade) e entrega a
    // lista de uma vez; cada item continua sendo uma ação inventory.grant auditada no servidor.
    const grantBox=action.id==='inventory.grant'&&inputs.item&&inputs.quantity?node('div',null,'aap-grant-list'):null;
    if(grantBox)form.append(grantBox);
    if(action.id==='time.setHour'&&inputs.hour&&inputs.minute){
      const preview=node('p',null,'aap-environment-time-preview');preview.setAttribute('role','status');form.append(preview);
      const paintTime=()=>{
        const hour=Number(inputs.hour.value),minute=Number(inputs.minute.value),clock=state.environmentClock,c=clock?.calendar;
        if(!/^\d+$/.test(inputs.hour.value)||!/^\d+$/.test(inputs.minute.value)||!Number.isInteger(hour)||hour<0||hour>23||!Number.isInteger(minute)||minute<0||minute>59){preview.textContent='Informe uma hora válida.';return;}
        if(!c){preview.textContent='Dia de aplicação indisponível: calendário não informado.';return;}
        const at=hour*60+minute,now=Number.isFinite(clock.gameMinutes)?clock.gameMinutes%1440:c.hour*60+c.minute;
        const label=String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
        preview.textContent='Aplicar '+(at<now?'amanhã':'hoje')+' às '+label+' · conforme a última consulta.';
        if(at===c.hour*60+c.minute&&!clock.paused&&clock.timeScale!==0)preview.textContent='Horário atual selecionado: poderá avançar para amanhã. O servidor confirma o dia ao executar.';
      };
      inputs.hour.addEventListener('input',paintTime);inputs.minute.addEventListener('input',paintTime);paintTime();
    }
    let reason;
      if(!['world.probe','npc.spawn'].includes(action.id)) { const label = node('label', 'Motivo da ação'); reason = node('textarea'); reason.required = true; reason.minLength = 5; reason.maxLength = 240; reason.placeholder = 'Descreva o atendimento ou a justificativa.'; label.append(reason); form.append(label); }
    const message = node('p', action.danger ? 'Confira o alvo. Esta ação interrompe ou altera o acesso do jogador.' : 'A operação será registrada com a sua conta.', 'muted'); if(!action.environmental)form.append(message);
    const error = node('p', '', 'aap-unavailable'); error.setAttribute('role', 'alert'); form.append(error);
      const controls = node('div', null, 'aap-dialog-buttons'); const cancel = button(action.environmental?'Voltar':'Cancelar', action.environmental?backToEnvironment:dismissDialog); const confirm = button(action.id==='npc.spawn'?'Spawnar NPC':'Confirmar ação', () => {} , action.danger ? 'aap-danger' : 'aap-primary'); confirm.type = 'submit'; controls.append(cancel, confirm); form.append(controls);
    const grantList=[],grantTitle=node('strong'),grantRows=node('ul');
    const grantLabel=()=>grantList.length?`Entregar ${grantList.length} ${grantList.length===1?'item':'itens'}`:'Confirmar ação';
    function paintGrantList(){
      grantRows.replaceChildren();
      for(const row of grantList){const item=node('li');item.append(node('span',`${row.quantity}× ${row.label}${row.tier>0?` (Tier ${['','I','II','III'][row.tier]})`:''}`),button('Remover',()=>{if(state.busy)return;grantList.splice(grantList.indexOf(row),1);paintGrantList();}));grantRows.append(item);}
      grantTitle.textContent=grantList.length?`Itens marcados (${grantList.length})`:'Nenhum item marcado: "Confirmar ação" entrega só o item selecionado acima.';
      inputs.item.required=!grantList.length;
      if(!state.busy)confirm.textContent=grantLabel();
    }
    if(grantBox){
      const max=Number(inputs.quantity.dataset.max||100);
      const add=button('Adicionar à lista',()=>{
        // Aetherius (26/11): tier de refino opcional; o mesmo item em tiers diferentes fica em linhas separadas.
        const option=inputs.item.selectedOptions[0],quantity=Number(inputs.quantity.value),tier=inputs.tier?Number(inputs.tier.value)||0:0;
        if(!inputs.item.value||!option){error.textContent='Selecione um item para adicionar.';return;}
        if(!/^[0-9]+$/.test(inputs.quantity.value)||quantity<1||quantity>max){error.textContent=inputs.quantity.title+'.';inputs.quantity.focus();return;}
        const same=grantList.find(row=>row.item===inputs.item.value&&row.tier===tier);
        if(same&&same.quantity+quantity>max){error.textContent=`Máximo de ${max} por item.`;return;}
        if(same)same.quantity+=quantity;else grantList.push({item:inputs.item.value,label:option.textContent,quantity,tier});
        error.textContent='';paintGrantList();
      },'aap-primary');
      grantBox.append(add,grantTitle,grantRows);paintGrantList();
    }
    async function deliverGrantList(){
      state.busy=true;confirm.disabled=true;cancel.disabled=true;error.textContent='';
      const epoch=generation,total=grantList.length,failed=[];let delivered=0,done=0,stop=false;
      for(const row of [...grantList]){
        done++;confirm.textContent=`Entregando ${done}/${total}…`;
        let response;
        // O servidor aceita 20 ações a cada 10 s por operador: ao bater no limite, espera e tenta de novo.
        for(let attempt=0;;attempt++){
          try{response=await request('action',{action:action.id,target:{actorId:target.actorId,session:target.session},reason:reason.value.trim(),params:{item:row.item,quantity:row.quantity,...(inputs.tier?{tier:String(row.tier||0)}:{})}});}
          catch(err){response={status:'unknown',message:err.message};}
          if(epoch!==generation)return;
          if(response.code!=='RATE_LIMIT'||attempt>=3)break;
          confirm.textContent=`Aguardando o limite do servidor… (${done}/${total})`;
          await new Promise(resolve=>setTimeout(resolve,10500));
          if(epoch!==generation)return;
        }
        if(response.status==='succeeded'){delivered++;grantList.splice(grantList.indexOf(row),1);continue;}
        // Sem confirmação: sai da lista para não entregar em dobro; a auditoria diz se entrou.
        if(response.status==='unknown'){grantList.splice(grantList.indexOf(row),1);failed.push(`${row.label}: sem confirmação, confira a auditoria`);}
        else failed.push(`${row.label}: ${response.message||'recusado'}`);
        if(response.code==='FORBIDDEN'||response.code==='SESSION_EXPIRED'){stop=true;break;}
      }
      state.busy=false;
      state.notice={message:`${delivered} de ${total} ${total===1?'item entregue':'itens entregues'}.`+(failed.length?' Falhas: '+failed.join(' · '):''),kind:failed.length?'warning':''};
      if(stop){state.dialog=null;close();state.operator=null;state.actions=[];state.players={rows:[],total:0,page:1};state.target=null;state.audit={rows:[],total:0,page:1};state.resources=[];state.resourceData=null;state.result=null;return;}
      if(grantList.length){confirm.disabled=false;cancel.disabled=false;error.textContent='Não entregues: '+failed.join(' · ');paintGrantList();return;}
      state.dialog=null;if(state.open)render();
    }
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if(grantList.length){if(state.busy)return;if(reason.value.trim().length<5){error.textContent='Informe um motivo com pelo menos 5 caracteres.';return;}await deliverGrantList();return;}
      if (state.busy || !form.reportValidity()) return;
      if (reason && reason.value.trim().length < 5) { error.textContent = 'Informe um motivo com pelo menos 5 caracteres.'; return; }
      const outOfRange = Object.values(inputs).find(input => input.dataset.min !== undefined && (!(Number(input.dataset.min) < 0 ? /^-?[0-9]+$/ : /^[0-9]+$/).test(input.value) || Number(input.value) < Number(input.dataset.min) || Number(input.value) > Number(input.dataset.max)));
      if (outOfRange) { error.textContent = outOfRange.title + '.'; outOfRange.focus(); return; }
      state.busy = true; confirm.disabled = true; cancel.disabled = true; confirm.textContent = 'Aguardando servidor…';
      const epoch = generation; let keepDialog=false;
      // Aetherius: teleporte do próprio operador fecha o painel; a tela de carregamento tira o foco
      // e, sem isto, o painel ficava em "Painel em pausa".
      const selfTeleport = action.id==='player.teleportTo' || (action.id==='destination.teleport' && !!target?.self);
      if(selfTeleport)teleportCloseUntil=Date.now()+20000;
      const params = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.type==='number' || input.dataset.min !== undefined || (action.environmental && key==='revision') ? Number(input.value) : input.value]));
      try {
        const response = await request('action', { action: action.id, target: action.targetKind==='self' || action.targetKind==='lookup' ? null : action.targetKind==='account' ? {accountId:Number(accountInput.value)} : { actorId: target.actorId, session: target.session }, ...(reason?{reason:reason.value.trim()}:{}), params });
        if (epoch !== generation) return;
        state.notice = { message: response.message + (response.data?.identity ? ` ${response.data.identity}` : ''), kind: response.status === 'succeeded' ? (response.data?.balanceMismatch?'warning':'') : response.status === 'unknown' ? 'warning' : 'error', requestId: response.requestId };
        if(action.environmental && response.status!=='succeeded' && !['FORBIDDEN','SESSION_EXPIRED'].includes(response.code)){
          keepDialog=true;error.textContent=response.message || 'A alteração não foi confirmada.';
          if(response.code==='CONFLICT'){
            try{const fresh=ensure(await request(action.id.startsWith('time.')?'time':'weather'));if(epoch!==generation)return;state.environmentRevision=fresh.revision;inputs.revision.value=String(fresh.revision);error.textContent+=' Revisão atualizada. Confira os dados e confirme novamente.';}catch(refreshError){error.textContent+=' '+refreshError.message;}
          }
        }
        if(action.environmental && response.status==='succeeded')state.environmentRevision=null;
        if(action.id==='character.appearance.edit' && response.status==='succeeded' && target.self){close();return;}
        if(selfTeleport){teleportCloseUntil=0;if(response.status==='succeeded'){if(state.open)close();return;}}
        state.result = response.status==='succeeded' && response.data && !response.data.identity ? response.data : null;
        if (response.code === 'FORBIDDEN' || response.code === 'SESSION_EXPIRED') { suspendPanel(response.code); }
      } catch (err) { if (epoch === generation) { state.notice = { message: err.message, kind: 'warning' }; if(action.environmental){ state.environmentRevision=null; keepDialog=true; error.textContent=err.message+' Consulte a auditoria antes de repetir.'; } } }
      finally { if (epoch === generation) { state.busy = false; if(keepDialog){ confirm.disabled=false; cancel.disabled=false; confirm.textContent='Confirmar ação'; } else { state.dialog = null; if (state.open) render(); } } }
    }); box.append(form); enhanceSelects(); const firstInput = Object.values(inputs).find(input=>input.type!=='hidden') || accountInput || reason || confirm; const firstText = form.querySelector('input:not([type]), input[type=text], input[type=search], textarea'); (firstText || enhancedSelects.get(firstInput) || firstInput).focus();
  }
  function confirmInventoryRemoval(row,page) {
    const box=dialog('Remover item'),epoch=generation,owner=state.inventoryOwner;
    box.append(node('h3',row.label),node('p',row.ownerLabel+' · '+row.count+' no inventário'),node('small',row.descriptor));
    if(row.removalEquipped)box.append(node('p','Esta peça será desequipada antes da remoção. As unidades restantes ficarão na mochila.'));
    if(row.removalCurrency)box.append(node('p','A quantidade de Septims será descontada do inventário e do saldo do personagem.'));
    const form=node('form'),field=(text,control)=>{const label=node('label',text);label.append(control);form.append(label);return control;};
    const quantity=field('Quantidade a remover',node('input'));Object.assign(quantity,{type:'number',min:'1',max:String(row.count),step:'1',value:'1',required:true});
    const reason=field('Motivo da remoção',node('input'));Object.assign(reason,{required:true,minLength:5,maxLength:240});
    const status=node('p');status.setAttribute('role','status');
    const controls=node('div',null,'aap-dialog-buttons'),cancel=button('Cancelar',dismissDialog),submit=node('button','Confirmar remoção','aap-danger');
    submit.type='submit';controls.append(cancel,submit);form.append(controls);box.append(form,status);quantity.focus();
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(submit.disabled||!form.reportValidity()||state.inventoryOwner!==owner)return;
      if(reason.value.trim().length<5){status.textContent='Informe um motivo com pelo menos 5 caracteres.';reason.focus();return;}
      submit.disabled=true;cancel.disabled=true;quantity.disabled=true;reason.disabled=true;status.textContent='Conferindo inventário…';
      try{
        const res=await request('action',{action:'inventory.remove',target:null,params:{ticket:row.removalTicket,quantity:Number(quantity.value)},reason:reason.value.trim()});
        if(epoch!==generation||!box.isConnected)return;
        ensure(res);status.textContent=res.message+' Restante nesta pilha: '+res.data.after+'.';
      }catch(e){if(epoch===generation && box.isConnected)status.textContent=e.message;}
      if(epoch!==generation||!box.isConnected)return;
      form.remove();box.append(button('Voltar ao inventário',()=>{dismissDialog();if(state.inventoryOwner===owner)refreshResources(page);}));
      box.lastChild.focus();
    });
  }
  async function refreshResources(page=1) {
    state.inventorySelection = null;
    const epoch=generation, ticket=++resourceRequest;
    const data={kind:'playerInventory',query:state.resourceQuery || '',page,searchBy:state.inventorySearchBy,...(state.inventoryOwner?{ownerId:state.inventoryOwner}:{})};
    state.resourceLoading=true;state.resourceData=null;state.notice=null;render();
    try { const response=await request('resources',data); if(epoch!==generation || ticket!==resourceRequest)return; state.resourceData=ensure(response); }
    catch(error){if(epoch===generation && ticket===resourceRequest)state.notice={message:error.message,kind:'error'};}
    finally{if(epoch===generation && ticket===resourceRequest){state.resourceLoading=false;if(state.open)render();}}
  }
  function renderResources(content) {
    if(isGameMode() && !state.resources.includes('playerInventory')){content.append(node('p','A consulta de inventários ainda não está disponível nesta conexão com o servidor.','aap-empty'));return;}
    if(!state.inventoryInspection){content.append(node('p','Seu cargo não possui permissão para consultar inventários.','aap-empty'));return;}
    const query=node('input');query.placeholder=state.inventoryOwner || state.inventorySearchBy==='items'?'Nome do item ou identificador':'Nome do jogador ou ID';query.value=state.resourceQuery || '';query.maxLength=80;query.setAttribute('aria-label','Buscar nos inventários');
    const filters=node('form',null,'aap-filters aap-inventory-filters'+(state.inventoryOwner?' aap-owner-filters':''));
    if(!state.inventoryOwner){
      const [label,kind]=filterSelect('Buscar por',[['items','Item'],['players','Jogador']],state.inventorySearchBy);filters.append(label);
      kind.addEventListener('change',()=>{state.inventorySearchBy=kind.value;state.resourceQuery='';state.resourceData=null;refreshResources();});
    }
    filters.append(query);
    const search=button('Buscar',()=>{state.resourceQuery=query.value;refreshResources();});search.disabled=state.resourceLoading;
    filters.addEventListener('submit',event=>{event.preventDefault();search.click();});filters.append(search);content.append(filters);
    if(state.inventoryOwner)content.append(button('Voltar à pesquisa',()=>{
      const back=state.inventoryBack || {searchBy:'players',query:'',page:1};state.inventoryOwner=null;state.inventorySearchBy=back.searchBy;state.resourceQuery=back.query;state.inventoryBack=null;refreshResources(back.page);
    },'aap-back-search'));
    if(state.resourceLoading){const loading=node('p','Consultando inventários…','muted');loading.setAttribute('role','status');content.append(loading);return;}
    if(!state.resourceData){content.append(node('p','Pesquise por item para ver o total e quem possui, ou escolha Jogador para abrir um inventário.','aap-empty'));return;}
    const data=state.resourceData;
    function openInventory(ownerId){
      state.inventoryBack={searchBy:state.inventorySearchBy,query:state.resourceQuery || '',page:data.page};
      state.inventoryOwner=ownerId;state.resourceQuery='';state.inventorySearchBy='items';refreshResources();
    }
    const canSelect = data.view === 'inventory' && state.inventoryOwner != null &&
      state.actions.some(action => action.id === 'inventory.remove' && action.enabled);
    const selectedRow = () => canSelect && data.rows.includes(state.inventorySelection) &&
      state.inventorySelection.ownerId === state.inventoryOwner ? state.inventorySelection : null;
    const heading = node('div',null,'aap-inventory-heading');
    if(data.ownerLabel)heading.append(node('h3','Inventário de '+data.ownerLabel));
    let remove;
    if(canSelect){
      remove = button('Remover item', () => {
        const row = selectedRow();
        if(row?.removalTicket)confirmInventoryRemoval(row,data.page);
      },'aap-danger');
      remove.disabled = !selectedRow()?.removalTicket;
      heading.append(remove);
    }
    if(heading.childElementCount)content.append(heading);
    if(data.note && data.view!=='inventory')content.append(node('p',data.note,'muted aap-inventory-note'));
    const list=node('div',null,data.view==='inventory'?'aap-inventory-items':data.view==='itemOwners'?'aap-item-results':'aap-grid');
    for(const row of data.rows){
      const selectable = canSelect && row.ownerId === state.inventoryOwner;
      const card=node(selectable?'button':'article',null,'aap-card');
      card.append(node(selectable?'strong':'h3',row.label || row.id));
      if(selectable){
        card.type='button';
        card.setAttribute('aria-pressed',String(selectedRow()===row));
        card.addEventListener('click',()=>{
          list.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
          state.inventorySelection=row;
          card.setAttribute('aria-pressed','true');
          remove.disabled=!row.removalTicket;
        });
      }
      if(data.view==='owners'){
        card.append(node('p',(row.online?'Online':'Offline')+' · Personagem #'+row.ownerId));
        card.append(button('Ver inventário',()=>openInventory(row.ownerId)));
      }else if(data.view==='itemOwners'){
        card.append(node('p','Total entre jogadores: '+row.totalCount+' · '+row.owners.length+' personagem(ns)','aap-inventory-total'),node('small',row.descriptor));
        const holders=node('div',null,'aap-inventory-holders');
        for(const owner of row.owners){
          const holder=node('div',null,'aap-inventory-holder'),details=node('div');
          details.append(node('strong',owner.ownerLabel+' · Quantidade: '+owner.count),node('small','Personagem #'+owner.ownerId+' · '+owner.source));
          const open=button('Ver inventário',()=>openInventory(owner.ownerId));open.setAttribute('aria-label','Ver inventário de '+owner.ownerLabel+' (personagem '+owner.ownerId+')');holder.append(details,open);holders.append(holder);
        }
        card.append(holders);
      }else{
        card.append(node(selectable?'span':'p','Quantidade: '+row.count));
        if(row.descriptor)card.append(node('small',row.descriptor));
        if(selectable && row.removalEquipped)card.append(node('small','Equipado'));
        if(selectable && row.removalBlocked)card.append(node('small',row.removalBlocked,'muted'));
      }
      list.append(card);
    }
    content.append(list);
    if(!data.rows.length)content.append(node('p','Nenhum resultado encontrado.','aap-empty'));
    content.append(paginate(data,refreshResources));
  }
  async function refreshSpawnMap() {
    const epoch=generation, ticket=++spawnMapRequest, map=state.spawnMap;
    map.loading=true;map.error=null;state.notice=null;render();
    try { const response=await request('resources',{kind:'spawnMap'}); if(epoch!==generation || ticket!==spawnMapRequest)return; map.data=ensure(response); }
    catch(error){if(epoch===generation && ticket===spawnMapRequest)map.error=error.message;}
    finally{if(epoch===generation && ticket===spawnMapRequest){map.loading=false;if(state.open)render();}}
  }
  // assets/spawn-map.webp: mapa plano do Flat World Map Framework recortado (textures/terrain/tamriel/skyrim.dds,
  // px 324..3904 x 836..3266 de 4096). A malha do mod estica a textura em ±262000 unidades: estes são os limites
  // do recorte em coordenadas do mundo Tamriel.
  const SPAWN_MAP_BOUNDS={minX:-220551,maxX:237437,maxY:155051,minY:-155818,aspect:2048/1390};
  const dungeonStatusLabels={DORMANT:'Dormente (ninguém entrou desde o reset)',ACTIVE:'Ativa',CLEARED:'Limpa, aguardando reset'};
  const tierLabels={EASY:'fácil',MEDIUM:'média',HARD:'difícil',VERY_HARD:'muito difícil'};
  // Categorias do catálogo de XP (enemy-catalog.json); "prey" é a caça sem categoria de XP.
  const enemyLabels={bandit:'Bandidos',riekling:'Rieklings',silver_hand:'Mão de Prata',reaver:'Saqueadores',forsworn:'Renegados',warlock:'Magos hostis',cultist:'Cultistas',falmer:'Falmer',vampire:'Vampiros',thalmor:'Thalmor',
    skeleton:'Esqueletos',draugr:'Draugr',ghost:'Fantasmas',corrupted_shade:'Sombras corrompidas',boneman:'Mortos-vivos (Soul Cairn)',mistman:'Homens da névoa',wrathman:'Homens da ira',dragon_priest:'Sacerdote dragão',
    ice_wraith:'Espectros de gelo',chaurus:'Chaurus',troll:'Trolls',chaurus_hunter:'Chaurus caçadores',spriggan:'Spriggans',ash_spawn:'Crias de cinzas',giant:'Gigantes',hagraven:'Corvas-bruxas',wispmother:'Mães-fogo-fátuo',wisp:'Fogos-fátuos',gargoyle:'Gárgulas',ash_guardian:'Guardiões de cinzas',lurker:'Espreitadores',seeker:'Buscadores',
    mudcrab:'Caranguejos-da-lama',skeever:'Skeevers',slaughterfish:'Peixes-carniceiros',wolf:'Lobos',horker:'Horkers',frostbite_spider:'Aranhas',sabre_cat:'Tigres-dentes-de-sabre',bear:'Ursos',death_hound:'Cães da morte',netch:'Netches',mammoth:'Mamutes',
    dwarven_spider:'Aranhas dwemer',dwarven_sphere:'Esferas dwemer',dwarven_ballista:'Balistas dwemer',dwarven_centurion:'Centuriões dwemer',flame_atronach:'Atronachs de fogo',frost_atronach:'Atronachs de gelo',storm_atronach:'Atronachs de tempestade',dremora:'Dremoras',dragon:'Dragões',
    prey:'Caça (não hostil)'};
  const enemyLabel=category=>enemyLabels[String(category).toLowerCase()] || String(category).toLowerCase().replace(/_/g,' ');
  const areaKind=area=>area.enemies.some(enemy=>enemy.group==='humanoides')?'bandit':area.enemies.some(enemy=>enemy.category!=='prey')?'animal':'prey';
  // Marcador personalizado do Skyrim no ponto (ação spawn.pin): só no cliente do operador.
  function pinButton(side,point){
    const map=state.spawnMap,action=state.actions.find(entry=>entry.id==='spawn.pin');
    if(!action)return;
    const pin=map.pin?.id===point.id?map.pin:null;
    const go=button(pin?.busy?'Marcando…':'Marcar no mapa do jogo',async()=>{
      const epoch=generation;map.pin={id:point.id,busy:true};render();
      try{const response=await request('action',{action:'spawn.pin',target:null,params:{x:Math.round(point.x),y:Math.round(point.y),z:Math.round(point.z||0)}});if(epoch!==generation)return;ensure(response);map.pin={id:point.id,message:response.message};}
      catch(error){if(epoch===generation)map.pin={id:point.id,error:error.message};}
      if(state.open)render();
    },'aap-spawn-pin');
    go.disabled=!action.enabled || !!pin?.busy;if(!action.enabled)go.title=action.unavailable||'';
    side.append(go);
    if(pin?.message)side.append(node('p',pin.message,'aap-spawn-state'));
    if(pin?.error)side.append(node('p',pin.error,'aap-spawn-error'));
  }
  function renderSpawnMap(content) {
    const map=state.spawnMap;
    if(!map.data){
      if(map.error)content.append(node('p',map.error,'aap-empty'),button('Atualizar',refreshSpawnMap));
      else{const loading=node('p','Carregando o mapa de spawns…','muted');loading.setAttribute('role','status');content.append(loading);if(!map.loading)refreshSpawnMap();}
      return;
    }
    const data=map.data, onMap=row=>row && row.map==='Tamriel';
    const areas=data.exterior.filter(onMap), dungeons=data.dungeons.filter(row=>onMap(row.entrance));
    const offMap=data.exterior.length-areas.length, unplaced=data.dungeons.length-dungeons.length;
    const words=fold(map.query).split(/\s+/).filter(Boolean);
    const matches=text=>!words.length || words.every(word=>fold(text).includes(word));
    const areaText=area=>area.enemies.map(enemy=>`${enemyLabel(enemy.category)} ${enemy.category} ${enemy.group||''} ${enemy.names.join(' ')}`).join(' ');
    const dungeonText=dungeon=>`${dungeon.name} ${dungeon.allowed.map(f=>f+' '+enemyLabel(f)).join(' ')} ${dungeon.bosses.map(boss=>boss.name).join(' ')}`;
    // Barra: filtros e busca.
    const bar=node('form',null,'aap-spawn-bar');bar.addEventListener('submit',event=>event.preventDefault());
    const toggle=(key,label)=>{const box=node('label',null,'aap-spawn-toggle aap-spawn-'+key);const input=node('input');input.type='checkbox';input.checked=map.show[key];
      input.addEventListener('change',()=>{map.show[key]=input.checked;render();});box.append(input,node('i'),node('span',label));return box;};
    const query=node('input');query.placeholder='Buscar inimigo ou masmorra (ex.: lobo, bandido, draugr)';query.value=map.query;query.maxLength=60;query.setAttribute('aria-label','Buscar no mapa de spawns');
    query.addEventListener('input',()=>{map.query=query.value;render();});
    const kinds={bandit:0,animal:0,prey:0};for(const area of areas)kinds[areaKind(area)]++;
    bar.append(toggle('bandit',`Bandidos · ${kinds.bandit}`),toggle('animal',`Animais · ${kinds.animal}`),toggle('prey',`Caça · ${kinds.prey}`),toggle('dungeon',`Masmorras · ${dungeons.length}`),query,button('Atualizar',refreshSpawnMap));
    content.append(bar);
    const info=[];
    if(!data.enabled)info.push('Spawn de inimigos desligado neste servidor (ENABLE_ENEMY_SPAWNS).');
    if(data.timers)info.push(`Volta do externo: ${data.timers[0]} min após a morte · masmorra limpa reseta em ${data.timers[1]} min e não limpa em ${data.timers[2]} min, sempre vazia.`);
    if(offMap||unplaced)info.push(`Fora deste mapa (Solstheim, grutas com mundo próprio etc.): ${offMap} áreas externas e ${unplaced} masmorras.`);
    if(info.length)content.append(node('p',info.join(' '),'muted aap-spawn-info'));
    // Mapa com zoom (roda) e arraste; os marcadores ficam do mesmo tamanho em qualquer zoom.
    const wrap=node('div',null,'aap-spawn-layout'), viewport=node('div',null,'aap-spawn-map'), stage=node('div',null,'aap-spawn-stage');
    viewport.setAttribute('aria-label','Mapa de spawns');
    const image=node('img');image.src=new URL('spawn-map.webp',assetBase).href;image.alt='';image.draggable=false;stage.append(image);
    const place=(x,y)=>[(x-SPAWN_MAP_BOUNDS.minX)/(SPAWN_MAP_BOUNDS.maxX-SPAWN_MAP_BOUNDS.minX)*100,(SPAWN_MAP_BOUNDS.maxY-y)/(SPAWN_MAP_BOUNDS.maxY-SPAWN_MAP_BOUNDS.minY)*100];
    const marker=(kind,id,x,y,className,title,size)=>{
      const [left,top]=place(x,y),dot=node('button',null,`aap-spawn-dot ${className}`);dot.type='button';
      dot.style.left=left+'%';dot.style.top=top+'%';if(size)dot.style.setProperty('--size',size+'px');dot.title=title;dot.setAttribute('aria-label',title);
      if(map.selected?.kind===kind && map.selected.id===id)dot.classList.add('aap-selected');
      dot.addEventListener('click',event=>{event.stopPropagation();if(moved)return;map.selected={kind,id};render();});
      stage.append(dot);
    };
    for(const area of areas){
      const kind=areaKind(area);if(!map.show[kind])continue;
      marker('exterior',area.id,area.x,area.y,'aap-spawn-'+kind+(matches(areaText(area))?'':' aap-dim'),
        area.enemies.map(enemy=>`${enemyLabel(enemy.category)} ×${enemy.count}`).join(', '),Math.min(16,6+area.count));
    }
    if(map.show.dungeon)for(const dungeon of dungeons){
      const live=data.dungeonState?.[dungeon.id];
      marker('dungeon',dungeon.id,dungeon.entrance.x,dungeon.entrance.y,'aap-spawn-dungeon'+(live?' aap-spawn-'+live.status.toLowerCase():'')+(matches(dungeonText(dungeon))?'':' aap-dim'),
        `${dungeon.name} · ${tierLabels[dungeon.tier]||dungeon.tier}`,0);
    }
    viewport.append(stage);
    // Escala 1 = largura do quadro; a menor mostra o mapa inteiro quando ele é mais alto que o quadro.
    const view=map.view || (map.view={scale:0,x:0,y:0});
    let moved=false;
    const fit=()=>Math.min(1,viewport.clientHeight/(viewport.clientWidth/SPAWN_MAP_BOUNDS.aspect) || 1);
    function clamp() {
      if(!view.scale)view.scale=fit();
      const width=viewport.clientWidth, height=viewport.clientHeight, w=width*view.scale, h=width/SPAWN_MAP_BOUNDS.aspect*view.scale;
      view.x=w<=width?(width-w)/2:Math.min(0,Math.max(width-w,view.x));
      view.y=h<=height?(height-h)/2:Math.min(0,Math.max(height-h,view.y));
    }
    function apply() { if(viewport.isConnected)clamp(); stage.style.transform=`translate(${view.x}px,${view.y}px) scale(${view.scale})`; stage.style.setProperty('--zoom',view.scale); }
    function zoom(factor,cx,cy) {
      const next=Math.min(12,Math.max(fit(),view.scale*factor));
      view.x=cx-(cx-view.x)*next/view.scale;view.y=cy-(cy-view.y)*next/view.scale;view.scale=next;apply();
    }
    viewport.addEventListener('wheel',event=>{event.preventDefault();const rect=viewport.getBoundingClientRect();zoom(event.deltaY<0?1.25:0.8,event.clientX-rect.left,event.clientY-rect.top);},{passive:false});
    viewport.addEventListener('pointerdown',event=>{
      if(event.button!==0)return;
      const start={x:event.clientX,y:event.clientY,vx:view.x,vy:view.y};moved=false;
      const move=e=>{const dx=e.clientX-start.x,dy=e.clientY-start.y;if(!moved && Math.hypot(dx,dy)<4)return;moved=true;viewport.classList.add('aap-dragging');view.x=start.vx+dx;view.y=start.vy+dy;apply();};
      const up=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);viewport.classList.remove('aap-dragging');setTimeout(()=>{moved=false;},0);};
      window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);
    });
    const zoomBar=node('div',null,'aap-spawn-zoom');
    const center=()=>[viewport.clientWidth/2,viewport.clientHeight/2];
    zoomBar.append(button('+',()=>zoom(1.5,...center())),button('−',()=>zoom(1/1.5,...center())),button('Tudo',()=>{view.scale=fit();apply();}));
    viewport.append(zoomBar);
    // Detalhe do ponto escolhido.
    const side=node('aside',null,'aap-spawn-detail');
    const selected=map.selected?.kind==='exterior'?data.exterior.find(row=>row.id===map.selected.id):map.selected?.kind==='dungeon'?data.dungeons.find(row=>row.id===map.selected.id):null;
    const levels=level=>level?(level[0]===level[1]?` · nível ${level[0]}`:` · nível ${level[0]}–${level[1]}`):'';
    if(!selected){
      side.append(node('h3','Escolha um ponto'),node('p','Círculos são áreas de spawn externo, agrupadas por célula do mapa: vermelho, bandidos e outros humanoides; laranja, animais hostis; bege, só caça. Quanto maior, mais pontos. Losangos são entradas de masmorra: verde, dormente; amarelo, com inimigos vivos; cinza, limpa. Roda do mouse aproxima, arrastar move.','muted'));
    }else if(map.selected.kind==='exterior'){
      side.append(node('h3','Spawn externo'),node('small',`${selected.world==='Tamriel'?'Skyrim':selected.world} · célula ${selected.cell.join(', ')} · ${selected.count} ponto(s)`));
      const list=node('ul',null,'aap-spawn-list');
      for(const enemy of selected.enemies){const item=node('li');item.append(node('strong',`${enemyLabel(enemy.category)} ×${enemy.count}`),node('small',`${enemy.names.join(', ')}${levels(enemy.level)}`));list.append(item);}
      side.append(list,node('p','Cada ponto volta no mesmo lugar depois da morte; o NPC é o do mundo original (vanilla e mods da load order).','muted'));
      pinButton(side,selected);
    }else{
      const live=data.dungeonState?.[selected.id];
      side.append(node('h3',selected.name),node('small',`Masmorra ${tierLabels[selected.tier]||selected.tier} · inimigos nível ${selected.level[0]}–${selected.level[2]} (alvo ${selected.level[1]}) · ${selected.refs} pontos`));
      side.append(node('p',live?`${dungeonStatusLabels[live.status]||live.status}${live.total?` · ${live.alive}/${live.total} vivos`:''}${live.players?` · ${live.players} jogador(es) dentro`:''} · geração ${live.generation}`:'Dormente: os inimigos só nascem quando alguém entra.','aap-spawn-state'));
      const list=node('ul',null,'aap-spawn-list');
      for(const family of selected.families){const item=node('li');item.append(node('strong',`${enemyLabel(family.family)} ×${family.count}`),node('small','sorteado por lista nivelada a cada geração'));list.append(item);}
      for(const boss of selected.bosses){const item=node('li');item.append(node('strong',boss.name),node('small','chefe único'+(boss.family?' · '+enemyLabel(boss.family):'')));list.append(item);}
      side.append(list);
      if(selected.allowed.length)side.append(node('p','Famílias permitidas: '+selected.allowed.map(enemyLabel).join(', '),'muted'));
      if(selected.entrance)pinButton(side,{id:selected.id,...selected.entrance});
    }
    wrap.append(viewport,side);content.append(wrap);
    // O tamanho do mapa só existe depois de entrar na página.
    requestAnimationFrame(apply);
  }
  function render() {
    if(recovery){renderRecovery();return;}
    if (!state.open || state.dialog) return;
    closeSelect();
    // Aetherius: o redesenho recria os campos; devolve foco e cursor ao campo em que se digitava.
    const typing = root.contains(document.activeElement) && document.activeElement.matches('input,textarea') ? document.activeElement : null;
    const typingKey = typing && (typing.getAttribute('aria-label') || typing.placeholder);
    const caret = typing ? [typing.selectionStart, typing.selectionEnd] : null;
    renderPanel();
    if (typingKey) {
      const again = [...root.querySelectorAll('input,textarea')].find(el => (el.getAttribute('aria-label') || el.placeholder) === typingKey);
      if (again) { again.focus(); try { again.setSelectionRange(caret[0], caret[1]); } catch { /* campo sem cursor */ } }
    }
  }
  const windowSizes={compact:{label:'Compacto',width:900,height:680},standard:{label:'Padrão',width:1160,height:780},large:{label:'Amplo',width:1440,height:900}};
  const geometryKey='aetherius.admin.window.v1';
  const defaultGeometry=()=>({size:'standard',position:'center',text:'normal',x:null,y:null});
  let panelGeometry=defaultGeometry(),panelDrag=null,windowMenu=null,snapPreview=null;
  try {
    const saved=JSON.parse(localStorage.getItem(geometryKey));
    if(saved&&Object.hasOwn(windowSizes,saved.size)&&[saved.x,saved.y].every(n=>n===null||Number.isFinite(n)))panelGeometry={size:saved.size,x:saved.x,y:saved.y,position:['left','center','right','free'].includes(saved.position)?saved.position:saved.x===null&&saved.y===null?'center':'free',text:saved.text==='large'?'large':'normal'};
  } catch {}
  function savePanelGeometry(){try{localStorage.setItem(geometryKey,JSON.stringify(panelGeometry));}catch{}}
  function applyPanelGeometry(){
    const preset=windowSizes[panelGeometry.size],margin=12;
    const width=Math.min(preset.width,Math.max(1,innerWidth-margin*2)),height=Math.min(preset.height,Math.max(1,innerHeight-margin*2));
    const alignedX=panelGeometry.position==='left'?margin:panelGeometry.position==='right'?innerWidth-width-margin:panelGeometry.position==='center'?(innerWidth-width)/2:panelGeometry.x;
    const alignedY=panelGeometry.position==='free'?panelGeometry.y:null;
    const x=Math.round(Math.max(margin,Math.min(alignedX??(innerWidth-width)/2,innerWidth-width-margin)));
    const y=Math.round(Math.max(margin,Math.min(alignedY??(innerHeight-height)/2,innerHeight-height-margin)));
    Object.assign(root.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px',transform:'none',maxWidth:'none',maxHeight:'none'});
    root.style.setProperty('--aap-text-extra',panelGeometry.text==='large'?'2px':'0px');
    root.classList.toggle('aap-window-compact',width<1050);root.classList.toggle('aap-window-narrow',width<700);
    updateWindowSettings();positionWindowSettings();return {x,y,width,height};
  }
  function placePanel(position){panelGeometry.position=position;panelGeometry.x=null;panelGeometry.y=null;applyPanelGeometry();savePanelGeometry();}
  function removeSnapPreview(){snapPreview?.remove();snapPreview=null;}
  function stopPanelDrag(commit=false){
    if(!panelDrag){removeSnapPreview();return;}
    const {handle,pointer,snap}=panelDrag;panelDrag=null;
    if(handle.hasPointerCapture?.(pointer))handle.releasePointerCapture(pointer);
    root.classList.remove('aap-dragging');removeSnapPreview();
    if(commit&&snap)placePanel(snap);else savePanelGeometry();
  }
  function showSnapPreview(side){
    if(!side){removeSnapPreview();return;}
    if(!snapPreview){snapPreview=node('div',null,'aap-snap-preview');snapPreview.setAttribute('aria-hidden','true');root.append(snapPreview);}
    const preset=windowSizes[panelGeometry.size],w=Math.min(preset.width,innerWidth-24),h=Math.min(preset.height,innerHeight-24);
    Object.assign(snapPreview.style,{left:(side==='left'?12:innerWidth-w-12)+'px',top:Math.max(12,Math.round((innerHeight-h)/2))+'px',width:w+'px',height:h+'px'});
    snapPreview.replaceChildren(node('span',side==='left'?'Solte para encaixar à esquerda':'Solte para encaixar à direita'));
  }
  function bindPanelDrag(handle){
    handle.title='Arraste pelo título; aproxime o mouse de uma lateral para encaixar';
    handle.addEventListener('pointerdown',event=>{
      if(event.button!==0||state.dialog||event.target.closest('button,input,select,textarea,a'))return;
      closeWindowSettings(false);const rect=applyPanelGeometry();
      panelDrag={handle,pointer:event.pointerId,dx:event.clientX-rect.x,dy:event.clientY-rect.y,snap:null};
      handle.setPointerCapture(event.pointerId);root.classList.add('aap-dragging');event.preventDefault();
    });
    handle.addEventListener('pointermove',event=>{
      if(!panelDrag||panelDrag.pointer!==event.pointerId)return;
      panelGeometry.position='free';panelGeometry.x=event.clientX-panelDrag.dx;panelGeometry.y=event.clientY-panelDrag.dy;
      const rect=applyPanelGeometry();panelGeometry.x=rect.x;panelGeometry.y=rect.y;
      panelDrag.snap=event.clientX<=32?'left':event.clientX>=innerWidth-32?'right':null;showSnapPreview(panelDrag.snap);
    });
    handle.addEventListener('pointerup',()=>stopPanelDrag(true));
    for(const event of ['pointercancel','lostpointercapture'])handle.addEventListener(event,()=>stopPanelDrag(false));
  }
  function closeWindowSettings(focus=true){
    if(!windowMenu)return;windowMenu.remove();windowMenu=null;
    const trigger=root.querySelector('[data-window-settings]');trigger?.setAttribute('aria-expanded','false');if(focus)trigger?.focus();
  }
  function positionWindowSettings(){
    if(!windowMenu?.isConnected)return;
    const trigger=root.querySelector('[data-window-settings]');if(!trigger)return;
    const anchor=trigger.getBoundingClientRect();windowMenu.style.maxHeight=Math.max(1,innerHeight-24)+'px';
    const menu=windowMenu.getBoundingClientRect();
    Object.assign(windowMenu.style,{left:Math.round(Math.max(12,Math.min(anchor.right-menu.width,innerWidth-menu.width-12)))+'px',top:Math.round(Math.max(12,Math.min(anchor.bottom+8,innerHeight-menu.height-12)))+'px'});
  }
  function updateWindowSettings(){
    if(!windowMenu)return;
    for(const b of windowMenu.querySelectorAll('[data-setting]'))b.setAttribute('aria-pressed',String(panelGeometry[b.dataset.setting]===b.dataset.value));
    const size=windowSizes[panelGeometry.size];windowMenu.querySelector('.aap-window-hint').textContent=(panelGeometry.position==='free'?'Posição livre · ':'')+Math.min(size.width,Math.max(1,innerWidth-24))+' × '+Math.min(size.height,Math.max(1,innerHeight-24))+' px nesta tela';
  }
  function restoreWindowSettings(){if(windowMenu){root.append(windowMenu);positionWindowSettings();}}
  function showWindowSettings(){
    if(windowMenu){closeWindowSettings();return;}closeSelect();
    const box=node('section',null,'aap-window-menu');windowMenu=box;
    box.setAttribute('role','dialog');box.setAttribute('aria-modal','false');box.setAttribute('aria-label','Ajustar janela');box.id='aap-window-settings';
    box.append(node('h2','Ajustar janela'),node('p','Ajustes aplicados na hora.','muted'));
    function group(title,key,choices){
      const section=node('div',null,'aap-window-group');section.append(node('h3',title));
      const options=node('div',null,'aap-window-options');options.setAttribute('role','group');options.setAttribute('aria-label',title);
      for(const [value,label,detail] of choices){
        const option=button(label,()=>{if(key==='position')placePanel(value);else{panelGeometry[key]=value;applyPanelGeometry();savePanelGeometry();}});
        option.dataset.setting=key;option.dataset.value=value;option.setAttribute('aria-label',label);
        if(detail)option.append(node('small',detail));options.append(option);
      }
      section.append(options);box.append(section);
    }
    group('Tamanho','size',Object.entries(windowSizes).map(([id,s])=>[id,s.label,s.width+' × '+s.height]));
    group('Texto','text',[['normal','Normal'],['large','Maior']]);
    box.append(node('p','','aap-window-hint'));
    const footer=node('div',null,'aap-window-footer');footer.append(button('Restaurar padrão',()=>{panelGeometry=defaultGeometry();applyPanelGeometry();savePanelGeometry();}),button('Concluir',()=>closeWindowSettings()));box.append(footer);
    root.append(box);root.querySelector('[data-window-settings]')?.setAttribute('aria-expanded','true');updateWindowSettings();positionWindowSettings();box.querySelector('button')?.focus();
  }
  document.addEventListener('pointerdown',event=>{if(windowMenu&&!windowMenu.contains(event.target)&&!event.target.closest('[data-window-settings]'))closeWindowSettings(false);});
  window.addEventListener('resize',()=>{stopPanelDrag();applyPanelGeometry();});

  function renderPanel() {
    const windowFocus=windowMenu?.contains(document.activeElement)?document.activeElement:null;
    root.replaceChildren();
    root.classList.toggle('aap-directory-view', !!state.access?.directory && state.tab === 'access');
    const header = node('header', null, 'aap-header'); const brand = node('div', null, 'aap-brand');
    const logo = node('img', null, 'aap-logo'); logo.src = new URL('logo-branco.webp', assetBase).href; logo.alt = 'Aetherius Roleplay';
    brand.append(logo); const titles = node('div'); titles.append(node('h1', 'Painel Administrativo')); brand.append(titles); header.append(brand);
    const account = node('div', null, 'aap-header-actions');


    const roleTag={moderator:'M+',admin:'A+',superadmin:'S+'}[state.operator?.role] || roleLabels[state.operator?.role] || state.operator?.role;
    account.append(node('span','Operador: '+(roleTag?roleTag+' · ':'')+(state.operator?.label || 'Não identificado'),'aap-operator-label'));
    const controls=node('div',null,'aap-window-controls');
    const windowButton=button('Janela',showWindowSettings);windowButton.dataset.windowSettings='';windowButton.setAttribute('aria-haspopup','dialog');windowButton.setAttribute('aria-controls','aap-window-settings');windowButton.setAttribute('aria-expanded',String(!!windowMenu));controls.append(windowButton);
    bindPanelDrag(header); applyPanelGeometry();
    const closeButton=button('',close);closeButton.replaceChildren(icon('close'));closeButton.classList.add('aap-close-panel');closeButton.setAttribute('aria-label','Fechar painel');controls.append(closeButton);header.append(account,controls);root.append(header);
    const layout = node('div', null, 'aap-layout'); layout.append(renderSidebar()); const main = node('main', null, 'aap-main'); const nav = node('nav', null, 'aap-nav'); nav.setAttribute('aria-label', 'Áreas administrativas'); nav.setAttribute('role', 'tablist');
    const categoryIcons = { moderation:'shield', administration:'tools', supernatural:'skull', tools:'flag', resources:'bag', spawns:'skull', audit:'ledger', staff:'crown', purchases:'ledger' };
    for (const [id, label] of categories.filter(([id]) => id!=='purchases' || (state.shopPurchases && staffScope('basic'))).filter(([id]) => id !== 'supernatural' || state.actions.some(entry => entry.category === 'supernatural')).filter(([id]) => isGameMode() ? id !== 'staff' && (id !== 'resources' || state.inventoryInspection) && (id !== 'access' || state.access || state.accessSeen) && (id !== 'tools' || state.actions.some(entry => entry.category === 'tools' && entry.enabled)) && (id !== 'spawns' || state.resources.includes('spawnMap')) : id === 'tools' || id === 'spawns' ? false : isOfficial() && !state.access?.directory ? id === 'access' : id !== 'access' || state.access)) { const tab = button(label, () => { state.tab = id; state.notice = null; state.result=null; if (state.access?.directory && id === 'access') { state.directory=null; state.directoryFilters={query:'',role:'',ban:'',whitelist:id==='access'?'false':''}; loadDirectory(); } else if (id === 'purchases') refreshPurchases(); else if (id === 'audit') refreshAudit(); else if (id === 'spawns' && !state.spawnMap.data) refreshSpawnMap(); else render(); }); tab.disabled=(isOfficial() && !isGameMode() && id !== 'access') || (id==='audit' && !staffScope('audit'));if(id==='audit' && !staffScope('audit'))tab.title='Logs disponíveis para Moderador, ADM e Super Administrador.'; if(tab.disabled)tab.title='Funções de jogo ainda não habilitadas nesta conexão.'; tab.replaceChildren(icon(id === 'access' ? 'lock' : categoryIcons[id]), node('span', label)); tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(state.tab === id)); nav.append(tab); }
    main.append(nav); const content = node('div', null, 'aap-content');
    if (state.notice) { const notice = node('div', state.notice.message, `aap-notice ${state.notice.kind}`); notice.setAttribute('role', 'status'); if (state.notice.requestId) notice.append(node('div', `Solicitação: ${state.notice.requestId}`, 'muted')); content.append(notice); }
    if(state.result?.kind==='septims'){
      const result=node('div',null,'aap-result');result.setAttribute('role','status');
      result.append(node('strong','Entrega de Septims confirmada'),node('p',`Inventário anterior: ${state.result.before} · Adicionados: ${state.result.amount} · Inventário conferido: ${state.result.after}`));
      if(state.result.balanceMismatch)result.append(node('p','Já existia diferença entre o inventário e o saldo registrado. A entrega foi somada aos dois; a diferença anterior precisa de revisão administrativa.','aap-unavailable'));
      content.append(result);
    }else if(state.result)content.append(node('pre',JSON.stringify(state.result,null,2),'aap-result'));
    const [, label, description] = categories.find(category => category[0] === state.tab); const title = node('div', null, 'aap-title'); title.append(node('h2', label), node('p', description)); content.append(title);
    if (!state.operator) content.append(node('p', 'Acesso restrito à Staff autorizada.', 'aap-empty'), button('Tentar conectar', open));
    else if(state.tab==='access'&&(!state.access||state.access.available===false)){content.append(node('p','Consulta de contas indisponível nesta resposta do servidor. Aguardando reconexão; nenhuma autorização anterior foi mantida.','aap-empty'));} else if (state.access?.directory && state.tab === 'access') renderDirectory(content); else if (state.tab === 'access') renderAccess(content); else if (state.tab === 'purchases') renderPurchases(content); else if (state.tab === 'audit') renderAudit(content); else if(state.tab==='resources')renderResources(content); else if(state.tab==='spawns')renderSpawnMap(content); else renderActions(content);
    main.append(content); layout.append(main); root.append(layout);
    const footer = node('footer', null, 'aap-status'); footer.append(node('span', isGameMode() && state.tab !== 'access' ? 'Sessão do jogo validada · ações de staff no servidor' : isOfficial() ? (window.AetheriusAdminReadOnly ? 'Consulta local ao oficial · alterações bloqueadas' : (state.operator ? (state.access?.readOnly?'Sessão oficial validada · alterações bloqueadas':'Sessão oficial validada · ações pela API') : 'Sem sessão administrativa · alterações bloqueadas')) : window.AetheriusAdminDemo ? 'Ambiente de demonstração — nenhuma alteração no servidor' : state.operator ? 'Acesso validado pelo servidor' : 'Sem sessão administrativa'), node('span', state.busy ? 'Operação em andamento' : window.AetheriusAdminReadOnly ? 'Esc fecha · Recarregue a página para abrir' : 'F7 abre / fecha · Esc fecha')); root.append(footer);
    enhanceSelects();restoreWindowSettings();windowFocus?.focus();
  }
  // Tecla do painel remapeável no launcher (browserService injeta __aetheriusKeyCodes).
  const adminPanelKeyCode=()=>(window.__aetheriusKeyCodes&&window.__aetheriusKeyCodes.adminPanel)||'F7';
  document.addEventListener('keydown', event => {
    if(event.code===adminPanelKeyCode() && !event.defaultPrevented){event.preventDefault();if(!event.repeat)handleF7(true);return;}
    if (!state.open || event.defaultPrevented || event.repeat) return;
    if (event.key === 'Escape') { event.preventDefault(); windowMenu ? closeWindowSettings() : state.dialog ? dismissDialog() : close(); }
    // Aetherius: com o navegador focado a tecla física não chega ao BrowserService.

    if (event.key === 'Tab' && state.dialog) {
      const focusable = [...state.dialog.querySelectorAll('button:not(:disabled),input,select,textarea')].filter(el => !el.hidden && !el.disabled); const first = focusable[0]; const last = focusable.at(-1);
      if (!state.dialog.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first)?.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  });
  let teleportCloseUntil=0;
  function pauseForFocus() {
    if(!state.open || recovery)return;
    if(Date.now()<teleportCloseUntil){teleportCloseUntil=0;close(false);return;}
    close(false);
    recovery={code:'FOCUS_PAUSED',attempts:0,nextAt:Infinity};
    state.open=true;root.hidden=false;renderRecovery();
  }
  function togglePanel() {
    if(recovery?.code==='FOCUS_PAUSED' && !opening)return open();
    return state.open || opening ? close() : open();
  }
  let f7Held=false;
  function handleF7(pressed) {
    if(!pressed){f7Held=false;return;}
    if(f7Held)return;
    f7Held=true;togglePanel();
  }
  document.addEventListener('keyup',event=>{if(event.code===adminPanelKeyCode())handleF7(false);});
  window.addEventListener('skymp5-client:browserUnfocused',pauseForFocus);
  window.addEventListener('skymp5-client:browserFocused',()=>{if(recovery?.code==='FOCUS_PAUSED')open();});
  // Aetherius (19/11): estado para o diagnóstico do F7 (logs/diagnostico/painel-adm/), sem dados de jogadores.
  function diagState() { return { open: !!state.open, opening: !!opening, hidden: !!root.hidden, recovery: recovery?.code || null, mode: state.mode, role: state.operator?.role || null, f7Held, pending: pending.size, notice: typeof state.notice?.text === 'string' ? state.notice.text.slice(0, 120) : (typeof state.notice === 'string' ? state.notice.slice(0, 120) : null) }; }
  window.AetheriusAdmin = { receive, close, toggle: togglePanel, handleF7, diag: diagState };
  function permissionSnapshot() {
    return JSON.stringify([state.mode,state.operator?.role,state.actions,state.resources,state.inventoryInspection,state.staffModes,state.shopPurchases]);
  }
  // Reauthorize while open. Sensitive information is cleared if the session is revoked.
  let heartbeatPending = false;
  setInterval(async () => {
    if (heartbeatPending || !state.open || !state.operator || state.busy || !gameRunning()) return;
    const epoch = generation;
    heartbeatPending = true;
    try { const response = await request('open'); if (!state.open || epoch !== generation) return; ensure(response);
      const before = JSON.stringify([state.mode,state.operator,state.actions,state.items,state.resources,state.inventoryInspection,state.access,state.jarlAdmin,state.shopPurchases]);
      const permissionBefore = permissionSnapshot();
      const accessBefore = JSON.stringify(state.access);
      const hadPlayerDirectory=hasPlayerDirectory();
      const data = response.data;
      state.mode=data.mode || 'local'; state.operator=data.operator; state.actions=data.actions;
      state.jarlAdmin=!!data.jarlAdmin;
      if((!state.jarlAdmin||!staffScope('advanced'))&&state.dialog?.dataset.scope==='jarl'){state.dialog.remove();state.dialog=null;}
      if(!staffScope('panel')){close();return;}
      state.staffModes=Array.isArray(data.staffModes)?data.staffModes:null; state.items=data.items || []; state.resources=data.resources || []; state.inventoryInspection=!!data.inventoryInspection; state.shopPurchases=!!data.shopPurchases;
      if(hadPlayerDirectory!==hasPlayerDirectory()){registeredTicket++;state.registeredLoading=false;state.registeredPlayers=null;state.target=null;}
      const playersChanged = isOfficial() && !isGameMode() && JSON.stringify(state.players) !== JSON.stringify(response.data.players);
      if (isOfficial() && !isGameMode()) state.players = response.data.players;
      state.access = data.access || null;
      state.accessSeen=state.accessSeen || !!state.access;
    if(!state.access||state.access.available===false){directoryTicket++;managerTicket++;state.directory=null;state.accessUser=null;state.accessHistory=null;if(state.dialog?.dataset.scope==='access'){state.dialog.remove();state.dialog=null;}}
      clearRestrictedStaffData();
      const changed = playersChanged || before !== JSON.stringify([state.mode,state.operator,state.actions,state.items,state.resources,state.inventoryInspection,state.access,state.jarlAdmin,state.shopPurchases]);
      if (!state.access) { state.accessUser = null; state.accessHistory = null; }
      if(isGameMode()) {if(!hasPlayerDirectory()){state.registeredPlayers=null;if(state.target?.registered)state.target=null;} if(!state.registeredLoading)refreshRegisteredPlayers(state.sidebarPage,true);}
      if (changed) {
        managerTicket++; resourceRequest++; state.resourceData=null; state.inventoryOwner=null; state.resourceLoading=false; state.spawnMap=newSpawnMapState();
        if(state.tab==='spawns' && !state.resources.includes('spawnMap')) state.tab='moderation';
        if (permissionBefore !== permissionSnapshot() || (state.dialog?.dataset.scope==='access' && accessBefore !== JSON.stringify(state.access))) {
          state.dialog?.remove(); state.dialog=null;
          state.notice={message:'As permissões ou ferramentas disponíveis mudaram. Confira novamente a ação.',kind:'warning'};
        }
        if(isOfficial() && !isGameMode()) state.tab='access';
        render();
      }
    }
    catch (error) { if (state.open && epoch === generation) suspendPanel(error.code); }
    finally { heartbeatPending = false; }
  }, 15000);
  if (window.AetheriusAdminDemo || window.AetheriusAdminReadOnly) open();
  else if (!window.skyrimPlatform) { state.open = true; root.hidden = false; state.notice = { message: 'Interface de jogo. Abra demo.html para uma prévia com dados fictícios.', kind: 'warning' }; render(); }
})();
