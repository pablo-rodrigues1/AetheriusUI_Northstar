(function () {
  'use strict';
  const ui = window.AetheriusUI, data = window.AETHERIUS_SUPERNATURAL_DATA;
  if (!ui || !data) throw new Error('Sobrenatural requer Aetherius UI Core 1.x e seus dados.');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = n => Number(n).toLocaleString('pt-BR');
  const artwork = window.AETHERIUS_SUPERNATURAL_ICONS;
  if (!artwork) throw new Error('Sobrenatural requer sua biblioteca icons.js.');
  const icon = artwork.render;
  function medallion(curse) { return `<div class="sn-medallion" aria-hidden="true">${icon(curse ? 'frame' : 'frame_empty', 'sn-frame')}${curse ? icon(curse, 'sn-main-icon') : ''}</div>`; }
  const ornament = icon('ornament', 'sn-ornament');
  function stageOf(xp) { return data.xp.reduce((i, threshold, n) => xp >= threshold ? n : i, 0); }
  function safeState(input) {
    const invalid = () => { throw new Error('Estado sobrenatural inconsistente. Atualize para tentar novamente.'); };
    if (!input || ![null,'vampire','werewolf','witch'].includes(input.curse) ||
        !Number.isSafeInteger(input.revision) || input.revision < 0 ||
        !Number.isSafeInteger(input.xpTotal) || input.xpTotal < 0 ||
        typeof input.since !== 'string' || !Array.isArray(input.disciplines) ||
        typeof input.canChoose !== 'boolean' ||
        !(input.vertente === null || typeof input.vertente === 'string') ||
        !(input.grantId === null || (typeof input.grantId === 'string' && input.grantId.length > 0))) invalid();
    const allowedDisciplines = new Set(data.disciplines.map(item => item[0]));
    const allowedBranches = new Set(data.branches.map(item => item[0]));
    if (input.disciplines.some(id => !allowedDisciplines.has(id)) ||
        new Set(input.disciplines).size !== input.disciplines.length ||
        (input.vertente !== null && !allowedBranches.has(input.vertente))) invalid();
    const stage = stageOf(input.xpTotal);
    const limit = stage === 5 ? 2 : stage >= 1 ? 1 : 0;
    if (input.curse === null) {
      if (input.grantId !== null || input.disciplines.length || input.vertente !== null || input.canChoose || input.xpTotal !== 0) invalid();
    } else {
      if (!input.grantId) invalid();
      if (input.curse === 'vampire') {
        if (input.vertente !== null || input.disciplines.length > limit || (input.canChoose && input.disciplines.length >= limit)) invalid();
      } else if (input.curse === 'witch') {
        if (input.disciplines.length || (input.canChoose && input.vertente !== null)) invalid();
      } else if (input.disciplines.length || input.vertente !== null || input.canChoose) invalid();
    }
    return {curse:input.curse, since:input.since, xpTotal:input.xpTotal, disciplines:input.disciplines.slice(), vertente:input.vertente, canChoose:input.canChoose, revision:input.revision, grantId:input.grantId, lordGranted:input.curse === 'vampire' && input.lord?.granted === true};
  }
  function date(value) { const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value); return match ? `${match[3]}/${match[2]}/${match[1]}` : 'DATA INDISPONÍVEL'; }
  window.unregisterAetheriusSupernatural = ui.registerModule({
    id:'supernatural', label:'SOBRENATURAL', version:'1.0.0', sdkMin:'1.0.0', sdkMaxExclusive:'2.0.0', rootRoute:'/supernatural', radialSlot:8,
    assets:['modules/supernatural/supernatural-module.css','modules/supernatural/supernatural-data.js','modules/supernatural/icons.js'], capabilities:['supernatural.read','supernatural.choose'],
    mount(container, context) {
      const shell = document.getElementById('aetherius-shell');
      let state = null, busy = false, disposed = false, message = '', stateRevision = -1, invalidState = false;
      let unsubscribe = null, timer = null, listenerAttached = false, mounted = false;
      let ritual = null, beastView = null, beastMessage = '';
      let beastTimer = null;
      const ownsShellTheme = !!shell && !shell.classList.contains('is-supernatural-workspace');
      // O tema global altera as cores do módulo; suspenda-o só enquanto este estiver aberto.
      const northstarTheme = Array.from(document.querySelectorAll('link[rel=stylesheet]')).find(link => /(?:^|\/)theme\.css(?:[?#]|$)/.test(link.getAttribute('href') || ''));
      const themeWasDisabled = northstarTheme?.disabled === true;
      if (northstarTheme) northstarTheme.disabled = true;
      const send = (action, payload) => context.request('supernatural', action, payload);
      // Fecha a UI só pela API pública do shell: o mesmo caminho da perda de foco nativo,
      // com a limpeza do próprio módulo antes (o unmount do shell depois é idempotente).
      function closeShell() {
        cleanup();
        ui.nativeFocusChanged(false);
        if (typeof window.aetheriusUiSetFocus === 'function') window.aetheriusUiSetFocus(JSON.stringify(false));
      }
      function closeRitual() {
        if (!ritual) return;
        const current = ritual;
        ritual = null;
        clearInterval(current.timer);
        current.screen.destroy();
      }
      function openRitual() {
        if (ritual || invalidState || state?.curse !== 'witch' || !window.createRitualScreen) return;
        const current = { grantId: state.grantId, busy: false, screen: null, timer: null };
        const ask = async (action, payload = {}) => {
          if (current.busy || ritual !== current) return;
          current.busy = true;
          try {
            const response = await send(action, payload);
            if (ritual !== current || disposed) return;
            if (response?.ritual) current.screen.setView(response.ritual);
            if (action === 'ritual.start' && response?.ok === true && response.ritual?.active?.id) {
              closeShell();
              return;
            }
            if (response?.ok === false) current.screen.setError(response.error?.message || 'Ritual indisponível.');
          } catch (error) {
            if (ritual === current && !disposed) current.screen.setError(error?.message || 'Ritual indisponível.');
          } finally { current.busy = false; }
        };
        container.replaceChildren();
        current.screen = window.createRitualScreen(container, {
          onStart: payload => ask('ritual.start', payload),
          onBack: () => { closeRitual(); render(); container.querySelector('[data-ritual]')?.focus(); }
        });
        ritual = current;
        current.timer = setInterval(() => ask('ritual.status'), 1000);
        void ask('ritual.status');
      }
      const formKey = snapshot => snapshot?.curse === 'werewolf' ? 'beastForm' :
        snapshot?.curse === 'vampire' && snapshot.lordGranted ? 'lordForm' : null;
      function receive(payload) {
        const raw = payload && (payload.state || payload);
        if (!Number.isSafeInteger(raw?.revision) || raw.revision < 0) throw new Error('Estado sobrenatural inconsistente. Atualize para tentar novamente.');
        if (raw.revision < stateRevision) return false;
        if (raw.revision === stateRevision) {
          // A repetição nunca substitui o estado; um snapshot idêntico pode restabelecer a confiança após erro.
          if (invalidState) {
            const repeated = safeState(raw);
            if (JSON.stringify(repeated) === JSON.stringify(state)) { invalidState = false; message = ''; return true; }
          }
          return false;
        }
        const next = safeState(raw);
        if (state?.grantId !== next.grantId || formKey(state) !== formKey(next)) {
          beastView = null;
          beastMessage = '';
        }
        state = next;
        stateRevision = state.revision;
        invalidState = false;
        return true;
      }
      function fail(error) { invalidState = true; message = error?.message || 'Não foi possível consultar o servidor.'; }
      function receiveBeast(response) {
        if (response?.state?.grantId !== state?.grantId) return;
        const key = formKey(state);
        if (!key || !Object.prototype.hasOwnProperty.call(response, key)) return;
        const view = response[key];
        if (!view || !['available', 'active', 'cooldown'].includes(view.status) ||
            (view.remainingMs !== null && (!Number.isSafeInteger(view.remainingMs) || view.remainingMs < 0))) {
          beastView = null;
          return;
        }
        beastView = { ...view, deadline: view.remainingMs === null ? null : performance.now() + view.remainingMs };
        if (view.status === 'active' || (view.status === 'available' && view.canStart === true)) beastMessage = '';
      }
      function updateBeast() {
        const button = container.querySelector('[data-beast]');
        if (!button) return;
        const view = invalidState ? null : beastView;
        let label = 'Indisponível agora';
        let remaining = '';
        if (view?.status === 'available' && view.canStart === true) label = 'Disponível';
        if (view?.status === 'active' || view?.status === 'cooldown') {
          label = view.status === 'cooldown' ? 'Em recarga' : view.phase === 'preparing' ? 'Transformação em andamento' : 'Em uso';
          const seconds = Math.max(0, Math.ceil((view.deadline - performance.now()) / 1000));
          const minutes = Math.floor(seconds / 60);
          const pad = value => String(value).padStart(2, '0');
          remaining = view.deadline === null ? '' : minutes >= 60
            ? [Math.floor(minutes / 60), pad(minutes % 60), pad(seconds % 60)].join(':')
            : [pad(minutes), pad(seconds % 60)].join(':');
        }
        button.disabled = view?.status !== 'available' || view.canStart !== true;
        const setText = (selector, text) => {
          const node = container.querySelector(selector);
          if (node.textContent !== text) node.textContent = text;
        };
        setText('[data-beast-status]', label);
        setText('[data-beast-time]', remaining);
        setText('[data-beast-message]', beastMessage);
      }
      function setPending(value) {
        container.setAttribute('aria-busy', String(value));
        for (const button of container.querySelectorAll('button')) {
          if (value && !button.disabled) button.setAttribute('aria-disabled', 'true');
          else button.removeAttribute('aria-disabled');
        }
      }
      function focusKey(element) {
        if (!element || !container.contains(element)) return null;
        if (element.hasAttribute('data-refresh')) return {refresh:true};
        if (element.hasAttribute('data-beast')) return {beast:true};
        const {kind, id} = element.dataset || {};
        return kind && id ? {kind, id} : null;
      }
      function render() {
        if (disposed) return;
        if (ritual && !invalidState && state?.curse === 'witch' && state.grantId === ritual.grantId) return;
        closeRitual();
        const focused = focusKey(document.activeElement), scroll = [];
        for (let node = container; node; node = node.parentElement) {
          if (typeof node.scrollTop === 'number') scroll.push([node, node.scrollTop, node.scrollLeft]);
        }
        try {
        const curse = state?.curse, theme = data.themes[curse];
        container.dataset.theme = curse || 'neutral';
        const head = `<div class="sn-breadcrumb"><span><small>AETHERIUS · SISTEMAS</small>SOBRENATURAL</span>${curse === 'witch' ? '<button type="button" data-ritual>RITUAL</button>' : ''}<button type="button" data-refresh>ATUALIZAR</button></div>`;
        if (!state) { container.innerHTML = `${head}<p class="sn-feedback" role="status">${esc(message || 'Carregando estado sobrenatural…')}</p>`; return; }
        if (!curse) { container.innerHTML = `${head}<header class="sn-hero sn-empty">${medallion(null)}<div><span class="sn-kicker">NENHUMA MARCA</span><h2>SOBRENATURAL</h2>${ornament}<p>Você não é portador de nenhuma praga.</p><p class="sn-motto">Seu sangue ainda pertence apenas a você.</p></div></header><p class="sn-feedback" role="status" aria-live="polite">${esc(message)}</p>`; return; }
        const i = stageOf(state.xpTotal), next = data.xp[i+1], current = state.xpTotal-data.xp[i], span = next === undefined ? 0 : next-data.xp[i], pct = span ? Math.max(0,Math.min(100,current/span*100)) : 100;
        const symbols = Array.from({length:6}, (_, n) => `${curse}_${n+1}`);
        const cards = data.stages[curse].map((s,n) => `<article class="sn-stage ${n===i?'is-current':n<i?'is-earned':'is-locked'}"><div class="sn-stage-icon"><span>${String(n+1).padStart(2,'0')} / 06</span>${icon(symbols[n])}</div><div class="sn-stage-copy"><small>${n===i?'ESTÁGIO ATUAL':n<i?'CONCLUÍDO':'A DESBLOQUEAR'}</small><h3>${esc(s[0])}</h3><p>${esc(s[1])}</p><p class="sn-quote">${esc(s[2])}</p></div><footer>${fmt(data.xp[n])} XP <span>${n===i?'◆':'◇'}</span></footer></article>`).join('');
        let choices = '';
        if (curse === 'vampire' || curse === 'witch') {
          const vamp = curse === 'vampire', items = vamp ? data.disciplines : data.branches, selected = vamp ? state.disciplines : [state.vertente], limit = vamp ? (i===5?2:i>=1?1:0) : 1;
          const canChoose = !invalidState && state.canChoose && selected.filter(Boolean).length < limit;
          choices = `<section class="sn-choices"><div class="sn-section-head"><div><span class="sn-kicker">${vamp?'DONS DO SANGUE':'CAMINHOS PROIBIDOS'}</span><h2>${vamp?'DISCIPLINAS':'VERTENTES'}</h2></div><small>${vamp?'UMA EM VAMPIRO PLENO · OUTRA EM APOTEÓTICO':'UMA ESCOLHA · SEM TROCA'}</small></div><p>${vamp?`${state.disciplines.length} de ${limit} disciplina(s) registrada(s) pelo servidor.`:state.vertente?'Vertente registrada pelo servidor.':'Uma vertente pode ser escolhida no primeiro estágio.'}</p><div class="sn-choice-grid ${vamp?'five':'three'}">${items.map((item,n) => {const chosen=selected.includes(item[0]), enabled=canChoose&&!chosen; return `<button type="button" class="sn-choice ${chosen?'is-selected':''}" data-kind="${vamp?'discipline':'vertente'}" data-id="${esc(item[0])}" ${enabled?'':'disabled'}><span class="sn-choice-top">${icon(item[0])}<small>${chosen?'ESCOLHIDA':enabled?'ESCOLHER':''}</small></span><strong>${esc(item[1])}</strong><span>${esc(item[2])}</span><em>${esc(item[3])}</em>${vamp?`<b>${i?`+${item[4][i-1]}`:'BLOQUEADA'} <small>${i?'NO ESTÁGIO':''}</small></b>`:''}</button>`;}).join('')}</div><p class="sn-note">${vamp?'Magnitudes de referência por estágio. A escolha e a aplicação dos efeitos dependem do servidor.':'A escolha é definitiva e depende da validação do servidor.'}</p></section>`;
        } else {
          const {lifeHuman, lifeBeastBonus, armor, resist} = data.werewolfStats;
          choices = `<section class="sn-choices"><span class="sn-kicker">DONS DA CAÇADA</span><h2>UIVOS E INSTINTOS</h2><p>Uivos disponíveis por estágio:</p><div class="sn-howls"><span>${icon('howl_hunt')}Caçada</span><span>${icon('howl_terror')}${i>=1?'Terror':'Terror (Ômega)'}</span><span>${icon('howl_fury')}${i>=5?'Fúria':'Fúria (Alfa)'}</span></div><div class="sn-facts"><div class="sn-life-facts">${icon('instinct_life')}<small>VIDA E VIGOR</small><strong class="sn-life-value">+${lifeHuman[i]} <small>FORMA HUMANA</small></strong><strong class="sn-life-value">+${lifeHuman[i]+lifeBeastBonus[i]} <small>FORMA DA FERA (${lifeHuman[i]} + ${lifeBeastBonus[i]})</small></strong></div><div>${icon('instinct_armor')}<small>ARMADURA · FORMA DA FERA</small><strong>+${armor[i]}</strong></div><div>${icon('instinct_resist')}<small>RESISTÊNCIA MÁGICA · FORMA DA FERA</small><strong>+${resist[i]}%</strong></div></div><p class="sn-note">Valores de referência; poderes e efeitos dependem de suporte do servidor.</p></section>`;
        }
        const timeline = `<ol class="sn-timeline" style="--sn-step:${i}" aria-label="Seis marcos da maldição">${data.stages[curse].map((s,n) => `<li class="${n===i?'is-current':n<i?'is-earned':'is-locked'}" ${n===i?'aria-current="step"':''} title="${esc(s[0])} · ${fmt(data.xp[n])} XP">${icon(symbols[n])}<span>${String(n+1).padStart(2,'0')}</span></li>`).join('')}</ol>`;
        const progress = `<section class="sn-progress" aria-label="Seu progresso">${icon(symbols[i], 'sn-progress-sigil')}<span class="sn-kicker">ESTÁGIO ${String(i+1).padStart(2,'0')} / 06</span><h2>${esc(data.stages[curse][i][0])}</h2>${timeline}<div class="sn-progress-value"><small>XP NESTE ESTÁGIO</small><strong>${span?fmt(current)+' / '+fmt(span)+' XP':'ESTÁGIO MÁXIMO'}</strong></div><progress max="100" value="${pct}" aria-label="Experiência neste estágio"></progress><footer><span>XP TOTAL <b>${fmt(state.xpTotal)} / 2.000.000</b></span><span>${next===undefined?'PROGRESSÃO COMPLETA':'PRÓXIMO · '+esc(data.stages[curse][i+1][0])}</span></footer></section>`;
        const beast = curse === 'werewolf' || state.lordGranted ? `<section class="sn-beast"><button type="button" data-beast aria-describedby="sn-beast-status sn-beast-time" disabled>${icon(curse)}<strong>${state.lordGranted ? 'Transformar em Lorde Vampiro' : 'Forma da Besta'}</strong></button><div><span id="sn-beast-status" data-beast-status aria-live="polite"></span><span id="sn-beast-time" data-beast-time role="timer"></span><p data-beast-message role="status"></p></div></section>` : '';
        container.innerHTML = `${head}${beast}<div class="sn-workspace"><aside class="sn-identity" aria-label="Sua maldição"><header class="sn-hero">${medallion(curse)}<div><span class="sn-kicker">${esc(theme[0])}</span><h2>${esc(theme[1])}</h2><p class="sn-motto">${esc(theme[2])}</p>${ornament}<p class="sn-date">PORTADOR DESDE ${date(state.since)}</p></div></header>${progress}</aside><main class="sn-content"><section class="sn-journey" aria-label="Marcos da maldição"><div class="sn-section-head"><div><h2>MARCOS DA MALDIÇÃO</h2></div><small>SUA ASCENSÃO · 06 MARCOS</small></div><div class="sn-stage-grid">${cards}</div><p class="sn-note">Marcos previstos para esta maldição. Poderes e efeitos dependem de suporte do servidor.</p></section>${choices}<p class="sn-feedback" role="status" aria-live="polite">${esc(message)}</p></main></div>`;
        } finally {
          updateBeast();
          setPending(busy);
          if (focused) {
            const target = Array.from(container.querySelectorAll('button')).find(button => focused.refresh
              ? button.hasAttribute('data-refresh')
              : focused.beast ? button.hasAttribute('data-beast')
              : button.dataset.kind === focused.kind && button.dataset.id === focused.id);
            // Uma escolha agora bloqueada não é destino válido para restaurar o foco.
            if (target && !target.disabled) target.focus({preventScroll:true});
          }
          for (const [node, top, left] of scroll) { node.scrollTop = top; node.scrollLeft = left; }
        }
      }
      async function request(action, payload={}, {silent=false}={}) {
        if (busy || disposed) return;
        const previousMessage = message, previousInvalid = invalidState;
        const activatingBeast = action === 'beast.start' || action === 'lord.start';
        const refusedForm = action === 'lord.start' ? 'Não foi possível iniciar a Forma de Lorde.' : 'Não foi possível iniciar a Forma da Besta.';
        let changed = false;
        busy=true;
        if (!silent) {
          message = '';
          beastMessage = '';
          updateBeast();
        }
        // aria-disabled mantém os controles no DOM e o foco; busy serializa as ações.
        setPending(true);
        try {
          const result=await send(action,payload);
          if (disposed) return;
          changed=receive(result);
          receiveBeast(result);
          if (activatingBeast && state?.grantId === payload.grantId) {
            if (result.ok === true && beastView?.status === 'active') {
              if (typeof context.close === 'function') await context.close();
              else if (typeof ui.nativeFocusChanged === 'function') {
                cleanup();
                ui.nativeFocusChanged(false);
                window.aetheriusUiSetFocus?.(JSON.stringify(false));
              }
            } else beastMessage = result.error?.message || refusedForm;
          }
          if (changed) message=typeof result?.result?.message==='string'?result.result.message:'';
        } catch(e) {
          if (!disposed && activatingBeast) {
            beastView = null;
            beastMessage = e?.message || refusedForm;
          } else if (!disposed) fail(e);
        }
        finally {
          busy=false;
          if (!disposed) {
            if (changed || message !== previousMessage || invalidState !== previousInvalid) render();
            else { updateBeast(); setPending(false); }
          }
        }
      }
      function click(event) {
        const button=event.target.closest('button');
        if (!button || button.disabled || !container.contains(button)) return;
        if (button.hasAttribute('data-refresh')) { request('snapshot'); return; }
        if (button.hasAttribute('data-ritual')) { openRitual(); return; }
        if (button.hasAttribute('data-beast')) {
          if (!invalidState && (state?.curse === 'werewolf' || state?.lordGranted) && beastView?.canStart === true)
            request(state.lordGranted ? 'lord.start' : 'beast.start', {grantId:state.grantId});
          return;
        }
        if (!invalidState && state && button.dataset.kind && button.dataset.id)
          request('choose',{kind:button.dataset.kind,id:button.dataset.id,grantId:state.grantId,revision:state.revision});
      }
      function cleanup() {
        if (disposed) return;
        disposed=true;
        if (northstarTheme) northstarTheme.disabled = themeWasDisabled;
        try {
          closeRitual();
          if (timer !== null) { clearInterval(timer); timer=null; }
          if (beastTimer !== null) { clearInterval(beastTimer); beastTimer=null; }
        } finally {
          try {
            const stop = unsubscribe; unsubscribe=null;
            if (typeof stop === 'function') stop();
          } finally {
            try {
              if (listenerAttached) container.removeEventListener('click',click);
              container.removeAttribute('aria-busy');
              container.classList.remove('aetherius-supernatural');
              delete container.dataset.theme;
              container.replaceChildren();
            } finally {
              if (ownsShellTheme) shell.classList.remove('is-supernatural-workspace');
            }
          }
        }
      }
      try {
        if (ownsShellTheme) shell.classList.add('is-supernatural-workspace');
        container.classList.add('aetherius-supernatural');
        listenerAttached=true;
        container.addEventListener('click',click);
        unsubscribe = context.subscribe(envelope => {
          if (disposed || !['snapshot','event'].includes(envelope?.kind)) return;
          try { if (receive(envelope.payload)) { message=''; render(); } }
          catch (error) { fail(error); render(); }
        });
        render();
        timer = setInterval(() => { if (!busy && !disposed) request('snapshot', {}, {silent:true}); }, 10000);
        beastTimer = setInterval(() => { if (state?.curse === 'werewolf' || state?.lordGranted) updateBeast(); }, 1000);
        request('snapshot');
        mounted=true;
        return {unmount:cleanup};
      } finally {
        // O loader pode falhar antes de receber unmount: reverta também esse caminho.
        if (!mounted) cleanup();
      }

    }
  });
}());

