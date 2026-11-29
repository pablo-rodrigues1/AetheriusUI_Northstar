(function () {
  'use strict';
  const ui = window.AetheriusUI;
  if (!ui) throw new Error('Inventory requires Aetherius UI Core 1.x');
  const categories = [['favorite','FAVORITOS'],['all','TODOS'],['weapons','ARMAS'],['apparel','VESTUÁRIO'],['potions','POÇÕES'],['scrolls','PERGAMINHOS'],['food','COMIDA'],['ingredients','INGREDIENTES'],['books','LIVROS'],['keys','CHAVES'],['misc','DIVERSOS']];
  const magicCategories=[['all','TODOS'],['alteration','ALTERAÇÃO'],['conjuration','CONJURAÇÃO'],['destruction','DESTRUIÇÃO'],['illusion','ILUSÃO'],['restoration','RESTAURAÇÃO'],['powers','PODERES'],['shouts','GRITOS'],['activeEffects','EFEITOS ATIVOS']];
  const armorCategories=[['all','Todos'],['heavy','Armadura Pesada'],['light','Armadura Leve'],['clothing','Roupa']];
  const armorTypeName=r=>r.category==='apparel'?armorCategories.find(([key])=>key===r.armorType)?.[1]||'':'';
  const schoolName=r=>magicCategories.find(([key])=>key===(r.school||r.category))?.[1]||'MAGIA';
  const labels = {equip:'EQUIPAR',unequip:'DESEQUIPAR',setFavorite:'FAVORITAR',consume:'CONSUMIR',read:'LER',learnTome:'APRENDER MAGIA',equipScroll:'PREPARAR',applyPoison:'APLICAR VENENO',openAlchemyKit:'ABRIR KIT',recharge:'RECARREGAR',drop:'LARGAR',destroy:'DESTRUIR',equipAbility:'EQUIPAR',unequipAbility:'DESEQUIPAR',setAbilityFavorite:'REMOVER FAVORITO',transfer:'TRANSFERIR / VENDER'};
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const rowTitle = r => String(r?.customName || r?.name || '');
  const num = v => Number.isFinite(v) ? v.toLocaleString('pt-BR',{maximumFractionDigits:2}) : '—';
  const id = () => { if (!window.crypto?.getRandomValues) throw new Error('Gerador seguro indisponível.'); const v=new Uint8Array(16); window.crypto.getRandomValues(v); return Array.from(v,x=>x.toString(16).padStart(2,'0')).join(''); };
  const icon = key => window.AetheriusSketchIcons.icon(key);
  // Aetherius: tier do refino (servidor: refineTier pelo extra health do item).
  const refineMark = r => r.refineTier ? ` <span class="inv-refine" title="Refino Tier ${['I','II','III'][r.refineTier-1]}">${['I','II','III'][r.refineTier-1]}</span>` : '';
  // Aetherius: ícone pelo tipo exato (equip.weapon: espada, adaga, machado…; equip.slots[0]: elmo,
  // peitoral, luvas, botas…); o soco usa a manopla.
  const itemIcon = r => {const e=r.equip||{},has=window.AetheriusSketchIcons.has;if(r.abilityId)return r.school||r.category;if(e.kind==='scroll')return 'scrolls';const weapon=e.weapon==='fist'?'hands':e.weapon;if(has(weapon))return weapon;if(e.kind==='oneHand'||e.kind==='twoHand')return 'sword';if(has(e.slots?.[0]))return e.slots[0];return has(e.kind)?e.kind:r.category;};
  const handMark = r => ['left','right'].filter(hand=>r.equipped.includes(hand)).map(hand=>hand==='left'?'L':'R').join(' ');
  // Aetherius (14/11): arma na mão usa a mesma marca da magia ("L R"); a "R›" com letter-spacing -3px sobrepunha as letras.
  const equippedMark = r => !r.equipped.length?'':handMark(r)||'›';
  const favoriteCategories=[['all','FAVORITOS'],['weapons','ARMAS'],['apparel','VESTUÁRIO'],['potions','POÇÕES'],['spells','MAGIAS'],['powers','PODERES'],['shouts','GRITOS']];
  const favoriteRoute='/inventory/favorites';
  // Aetherius (perf): último estado completo de cada vista (itens, favoritos, feitiços) entre
  // aberturas. O menu abre com ele na hora e revalida em segundo plano; com knownRevision a mesma
  // revisão volta sem itens (notModified). Mudança no inventário marca a vista como suja (epochs);
  // sessão nova apaga tudo. O radial aberto pré-carrega os itens, então a 1ª abertura também é local.
  const viewCache=new Map(),epochs=new Map(),prefetching=new Map(),collator=new Intl.Collator('pt-BR'),lowerNames=new WeakMap();
  const lowerName=r=>{let v=lowerNames.get(r);if(v===undefined){v=rowTitle(r).toLocaleLowerCase('pt-BR');lowerNames.set(r,v);}return v;};
  const CANCELLED=new Error('cancelado'),PAGE_CONCURRENCY=12;
  let cacheGeneration=0;
  const remember=(view,fresh,epoch,generation)=>{if(generation===cacheGeneration)viewCache.set(view,{state:fresh,dirty:!!fresh.readOnlyReason||(epochs.get(view)||0)!==epoch});};
  async function fetchView(view,send,known,alive=()=>true,onFirst=null){
    const action=view==='favorites'?'favoritesSnapshot':'snapshot';
    const first=await send(action,known&&known.conditional===true&&!known.readOnlyReason?{knownRevision:known.revision}:{});
    if(first.notModified===true&&known){const {notModified:_n,items:_i,offset:_o,nextOffset:_x,...header}=first;return {...header,items:known.items,offset:0,nextOffset:null,unchanged:true};}
    const extra=view==='spells'?{asOf:first.asOf}:{};
    const page=offset=>{if(!alive())throw CANCELLED;return send(action,{offset,expectedRevision:first.revision,...extra}).then(p=>{if(p.revision!==first.revision||p.offset!==offset)throw new Error('Página de inventário inconsistente.');return p;});};
    const pages=[first];
    // 1ª abertura sem cache: a 1ª página já aparece enquanto as demais chegam (ações seguem travadas).
    if(onFirst&&first.nextOffset!==null)onFirst(first);
    if(first.nextOffset!==null&&Array.isArray(first.pageOffsets)&&first.pageOffsets[0]===first.nextOffset&&first.pageOffsets.length<=64){
      // Fronteiras já conhecidas: as páginas seguintes vão juntas (até PAGE_CONCURRENCY por vez).
      const offsets=first.pageOffsets,results=new Array(offsets.length);let next=0;
      await Promise.all(Array.from({length:Math.min(PAGE_CONCURRENCY,offsets.length)},async()=>{while(next<offsets.length){const i=next++;results[i]=await page(offsets[i]);}}));
      pages.push(...results);
    }else for(let next=first.nextOffset;next!==null;){const p=await page(next);if(p.nextOffset!==null&&p.nextOffset<=next)throw new Error('Página de inventário inconsistente.');pages.push(p);next=p.nextOffset;}
    for(let i=0;i<pages.length;i++)if(pages[i].nextOffset!==(i+1<pages.length?pages[i+1].offset:null))throw new Error('Página de inventário inconsistente.');
    const {pageOffsets:_p,...base}=first;
    return {...base,items:pages.flatMap(p=>p.items)};
  }
  function prefetch(view){
    const moduleId=view==='spells'?'spells':'inventory',cached=viewCache.get(view),st=ui.getState();
    if(prefetching.has(view)||cached&&!cached.dirty||st.kind==='workspace'&&['inventory','spells'].includes(st.moduleId))return;
    const epoch=epochs.get(view)||0,generation=cacheGeneration;
    prefetching.set(view,fetchView(view,(action,payload)=>ui.request(moduleId,action,payload).then(r=>{if(r?.ok===false)throw new Error(r.error?.message||'');return r;}),cached?.state)
      .then(fresh=>{const {unchanged:_u,...clean}=fresh;remember(view,clean,epoch,generation);}).catch(()=>{}).finally(()=>prefetching.delete(view)));
  }
  const invalidate=envelope=>{if(['snapshot','patch'].includes(envelope.kind)||envelope.kind==='event'&&envelope.action==='changed')for(const view of ['items','favorites','spells']){epochs.set(view,(epochs.get(view)||0)+1);const c=viewCache.get(view);if(c)c.dirty=true;}};
  if(typeof ui.subscribe==='function'){ui.subscribe('inventory',invalidate);ui.subscribe('spells',invalidate);}
  let sessionPrefetch=0;
  window.addEventListener('aetherius-ui-session',e=>{viewCache.clear();cacheGeneration++;clearTimeout(sessionPrefetch);if(e.detail?.active)sessionPrefetch=setTimeout(()=>prefetch('items'),6000);});
  // Radial aberto: itens e feitiços já ficam prontos para o clique (1ª abertura também é local).
  window.addEventListener('aetherius-ui-state',e=>{if(e.detail?.kind==='radial'){prefetch('items');prefetch('spells');}});
  window.AetheriusInventory=Object.freeze({
    openFavorites(){if(ui.getState().kind==='gameplay')ui.nativeFocusChanged(true);return ui.openModule('inventory',favoriteRoute);},
    activateHotkey:async slot=>{if(!Number.isInteger(slot)||slot<1||slot>9)throw new Error('Atalho inválido.');const snapshot=await ui.request('inventory','favoritesSnapshot',{});if(snapshot.ok===false)throw new Error(snapshot.error.message);return ui.request('inventory','activateHotkey',{operationId:id(),expectedRevision:snapshot.revision,slot});}
  });
  // DOM input proves the browser behavior only. Unfocused game input requires
  // integrations/favorites-input-adapter.cjs bound by a native exclusive sink.
  window.addEventListener('keydown',e=>{if(e.defaultPrevented||e.repeat||e.ctrlKey||e.altKey||e.metaKey||/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName))return;if(e.key.toLowerCase()==='q'&&!['inventory','spells'].includes(ui.getState().moduleId)){e.preventDefault();window.AetheriusInventory.openFavorites();}
    // Aetherius: I abre o inventário (como no jogo) e, com ele aberto, fecha a UI.
    else if(e.key.toLowerCase()==='i'){const st=ui.getState();if(st.kind==='gameplay')return;e.preventDefault();if(st.kind==='workspace'&&st.moduleId==='inventory'&&st.route==='/inventory')window.aetheriusUiSetFocus?.('false');else (ui.openDirect||ui.openModule)('inventory','/inventory');}
    // Aetherius: P abre os FEITIÇOS (como no jogo) e, com eles abertos, fecha a UI.
    else if(e.key.toLowerCase()==='p'){const st=ui.getState();if(st.kind==='gameplay')return;e.preventDefault();if(st.kind==='workspace'&&st.moduleId==='spells')window.aetheriusUiSetFocus?.('false');else (ui.openDirect||ui.openModule)('spells','/spells');}});
  const typeName = r => ({sword:'Espada',dagger:'Adaga',axe:'Machado',mace:'Maça',greatsword:'Espada grande',battleaxe:'Machado de batalha',warhammer:'Martelo de guerra',fist:'Manopla'}[r.equip?.weapon])||({spell:'Magia',power:'Poder',shout:'Grito',activeEffect:'Efeito ativo',oneHand:'Arma',twoHand:'Duas mãos',bow:'Arco',crossbow:'Besta',staff:'Cajado',shield:'Escudo',ammo:'Flecha',scroll:'Pergaminho'}[r.equip?.kind]||({body:'Armadura',ring:'Anel',head:'Elmo',feet:'Botas',hands:'Luvas',amulet:'Amuleto',circlet:'Tiara'}[r.equip?.slots?.[0]])||({apparel:'Vestuário',potions:'Poção',food:'Comida',ingredients:'Ingrediente',books:'Livro',keys:'Chave',misc:'Diversos'}[r.category])||'Item');
  const inventoryTypeCell=r=>`<span class="inv-cell-type" title="${esc([typeName(r),armorTypeName(r)].filter(Boolean).join(' · '))}">${esc(typeName(r))}${armorTypeName(r)?`<small class="inv-armor-kind">${esc(armorTypeName(r))}</small>`:''}</span>`;
  const inventoryDefinition={
    id:'inventory',label:'INVENTÁRIO',version:'0.3.0',sdkMin:'1.0.0',sdkMaxExclusive:'2.0.0',rootRoute:'/inventory',subroutes:[favoriteRoute],radialSlot:4,
    assets:['modules/inventory/sketch-icons.js','modules/inventory/momentum-scroll.js','modules/inventory/inventory-module.css','modules/inventory/inventory-module.js','modules/inventory/preview-controller.js'],
    capabilities:['inventory.read','inventory.write'],
    mount(container,context) {
      const spellsMode=context.moduleId==='spells',moduleId=spellsMode?'spells':'inventory';
      const shell=document.getElementById('aetherius-shell');shell.classList.add('is-inventory-workspace');container.classList.add('aetherius-inventory');
      let state=null,selected=null,detail=null,category='all',armorFilter='all',search='',sort='name',sortDirection=1,filter='all',searchOpen=false,settingsOpen=false,loading=true,busy=false,disposed=false,message='',error=false,modal=null,pending=null,sequence=0,loadSequence=0,refreshing=false;
      let favoritesMode=context.route===favoriteRoute,routeReload=false,revalidating=false,again=false,base=null,partial=false;
      const viewKey=()=>spellsMode?'spells':favoritesMode?'favorites':'items';
      const headerKey=s=>JSON.stringify([s.revision,s.summary,s.hotkeys,s.readOnlyReason||null]);
      // Estado guardado da última abertura: a tela já nasce com ele e revalida em segundo plano.
      function seed(){const c=viewCache.get(viewKey());if(!c)return false;state=c.state;base=c.state;loading=false;revalidating=true;selected=items()[0]?.id||null;return true;}
      const momentum=window.AetheriusMomentumScroll.attach(container);
      const preview=new window.AetheriusInventoryPreviewController();
      const button=(text,action,attrs='')=>`<button type="button" data-action="${action}" ${attrs}>${esc(text)}</button>`;
      const current=()=>state?.items.find(r=>r.id===selected);
      async function request(action,payload={},allowRejected=false) {const response=await context.request(moduleId,action,payload);if(!allowRejected&&response?.ok===false&&response.error){const e=new Error(response.error.message);e.code=response.error.code;throw e;}return response;}
      const matchesCategory=r=>spellsMode?(category==='all'?r.category!=='activeEffects':category===r.school||category===r.category):(category==='all'||category==='favorite'&&r.favorite||category==='scrolls'&&r.equip?.kind==='scroll'||r.category===category)&&(category!=='apparel'||armorFilter==='all'||r.armorType===armorFilter);
      const duration=r=>{if(r.expiresAt===null)return 'Permanente';const s=Math.max(0,Math.ceil((r.expiresAt-Date.now())/1000));return s>=60?`${Math.floor(s/60)} min ${String(s%60).padStart(2,'0')} s`:`${s} s`;};
      // Aetherius: EFEITOS ATIVOS vêm do próprio jogo (bridge), não do servidor — buffs e debuffs.
      const effectKind=r=>r.detrimental?'Prejudicial':'Benéfico';
      const magicType=r=>r.category==='activeEffects'?effectKind(r):schoolName(r);
      const effectRow=(e,now)=>({id:`effect:${e.key}`,key:e.key,name:String(e.name||'').slice(0,180),source:String(e.source||'').slice(0,180),description:String(e.description||'').slice(0,600),category:'activeEffects',count:1,equipped:[],favorite:false,effects:[],actions:[],equip:{kind:'activeEffect'},detrimental:e.detrimental===true,magnitude:Number.isFinite(e.magnitude)?e.magnitude:null,remaining:Number.isFinite(e.remaining)?e.remaining:Infinity,expiresAt:Number.isFinite(e.remaining)?now+e.remaining*1000:null});
      async function loadEffects(){if(!spellsMode||!window.AetheriusActiveEffects?.available)return [];try{const now=Date.now();return (await window.AetheriusActiveEffects.list()).filter(e=>e&&typeof e.key==='string'&&e.name).map(e=>effectRow(e,now));}catch(_){return [];}}
      const withEffects=(base,effects)=>({...base,items:[...base.items.filter(r=>r.category!=='activeEffects'),...effects],summary:{...base.summary,activeEffects:effects.length}});
      const magicValue=(r,key)=>key==='type'?magicType(r):key==='remaining'?(r.expiresAt===null?Infinity:r.expiresAt):r[key]||0;
      const magicCells=r=>category==='activeEffects'?`<span class="inv-cell-type ${r.detrimental?'inv-effect-bad':'inv-effect-good'}">${effectKind(r)}</span><span>${num(r.magnitude)}</span><span data-expires="${r.expiresAt??''}">${esc(duration(r))}</span>`:`<span class="inv-cell-type">${esc(schoolName(r))}</span><span>${num(r.magickaCost??r.cooldown)}</span><span>${num(r.level??r.unlockedWords)}</span>`;
      const magicDetails=r=>`<div class="inv-preview-stage"><div class="inv-magic-glyph" aria-hidden="true">${icon(itemIcon(r))}</div></div><section class="inv-item-card"><h3>${esc(r.name)}</h3><dl class="inv-stats">${r.category==='activeEffects'?`<div><dt>FORÇA</dt><dd>${num(r.magnitude)}</dd></div><div><dt>RESTANTE</dt><dd data-expires="${r.expiresAt??''}">${esc(duration(r))}</dd></div>`:`<div><dt>${r.category==='shouts'?'RECARGA':'CUSTO'}</dt><dd>${num(r.magickaCost??r.cooldown)}</dd></div><div><dt>${r.category==='shouts'?'PALAVRAS':'NÍVEL'}</dt><dd>${num(r.level??r.unlockedWords)}</dd></div>`}</dl><p class="inv-description">${esc(detail?.description||r.description||'')}</p>${r.effects.length?`<ul class="inv-effects">${r.effects.map(e=>`<li>${esc(e.name)}</li>`).join('')}</ul>`:''}${r.words?.length?`<p class="inv-description">${r.words.map(esc).join(' · ')}</p>`:''}${r.category==='activeEffects'&&r.source&&r.source!==r.name?`<p class="inv-description">Origem: ${esc(r.source)}</p>`:''}<p class="inv-item-state">${esc(magicType(r))}${r.powerType?' · '+(r.powerType==='greater'?'PODER MAIOR':'PODER MENOR'):''}${r.equipped.length?' · EQUIPADO'+(handNames(r)?' · '+esc(handNames(r)):''):''}${r.favorite?' · FAVORITO':''}${r.category==='activeEffects'?' · SOMENTE CONSULTA':''}</p></section>`;
      // Aetherius (perf): Intl.Collator reaproveitado e nome em minúsculas memorizado por linha;
      // localeCompare(…,'pt-BR') e toLocaleLowerCase por item custavam a cada render/tecla.
      // Lista filtrada/ordenada memorizada por estado + filtros (setas e hover não refazem filter+sort).
      // Feitiços ficam fora: efeitos ativos expiram com o relógio.
      let itemsMemo=null;
      function items() {
        const memoKey=spellsMode?null:[category,armorFilter,search,filter,sort,sortDirection].join('|');
        if(memoKey!==null&&itemsMemo&&itemsMemo.state===state&&itemsMemo.key===memoKey)return itemsMemo.list;
        const list=computeItems();
        if(memoKey!==null)itemsMemo={state,key:memoKey,list};
        return list;
      }
      function computeItems() {
        const q=search?search.toLocaleLowerCase('pt-BR'):'',now=Date.now(),cmp=collator.compare;
        return (state?.items||[]).filter(r=>(r.category!=='activeEffects'||r.expiresAt===null||r.expiresAt>now)&&matchesCategory(r)&&(!q||lowerName(r).includes(q))&&(filter==='all'||filter==='favorite'&&r.favorite||filter==='equipped'&&r.equipped.length))
          .sort((a,b)=>(sort==='name'?cmp(rowTitle(a),rowTitle(b)):sort==='type'?(spellsMode?cmp(magicType(a),magicType(b)):cmp(typeName(a),typeName(b))):spellsMode?magicValue(a,sort)-magicValue(b,sort):((a[sort]||0)-(b[sort]||0)))*sortDirection||cmp(rowTitle(a),rowTitle(b)));
      }
      function feedback(text,isError=false){message=text;error=isError;render();}
      // Aetherius: armadura/escudo vêm como "worn" (não ficam em mão nenhuma).
      const handNames=r=>r.equipped.filter(h=>h==='right'||h==='left').map(h=>h==='right'?'mão direita':'mão esquerda').join(' e ');
      // Aetherius: botões e painel da seleção como funções — o hover troca só isto, sem
      // redesenhar a lista inteira nem remontar a prévia 3D a cada linha que o mouse cruza.
      function actionsHtml(r){return r?r.actions.map(a=>button(['setFavorite','setAbilityFavorite'].includes(a)?(r.favorite?'REMOVER FAVORITO':'FAVORITAR'):labels[a]||a,'itemAction',`data-command="${a}" ${busy||loading||revalidating?'disabled':''}`)).join(''):'';}
      // Aetherius (17/11): fome, sede e calor que o item devolve na NOSSA sobrevivência (o servidor manda em
      // row.survival, pela mesma regra do consumo). Substitui a etiqueta [SURV=...] do Survival Mode.
      const survivalLine=r=>{const v=r?.survival;if(!v||typeof v!=='object')return '';const parts=[['hunger','Fome'],['thirst','Sede'],['cold','Calor']].filter(([k])=>Number.isFinite(v[k])&&v[k]>0).map(([k,n])=>`${n} +${num(v[k])}`);return parts.length?`<p class="inv-description inv-survival">${esc(parts.join(' · '))}</p>`:'';};
      function detailsHtml(r){return r?(spellsMode?magicDetails(r):`<div class="inv-preview-stage"><div class="inv-preview" data-preview aria-label="Visualização do item"><span data-preview-status></span></div><div class="inv-preview-controls">${button('↺','rotateLeft','aria-label="Girar para esquerda"')}${button('↻','rotateRight','aria-label="Girar para direita"')}${button('−','zoomOut','aria-label="Afastar modelo"')}${button('+','zoomIn','aria-label="Aproximar modelo"')}</div></div><section class="inv-item-card"><h3>${esc(rowTitle(r))}${refineMark(r)}</h3>${armorTypeName(r)?`<p class="inv-item-type">${esc(typeName(r))} · ${esc(armorTypeName(r))}</p>`:''}<dl class="inv-stats">${r.damage!==undefined?`<div><dt>DANO</dt><dd>${num(r.damage)}</dd></div>`:''}${r.category==='apparel'?`<div><dt>ARMADURA</dt><dd>${num(r.armor)}</dd></div>`:''}<div><dt>PESO</dt><dd>${num(r.weight)}</dd></div><div><dt>VALOR</dt><dd>${num(r.value)}</dd></div></dl>${r.maxCharge?`<div class="inv-charge"><progress max="${esc(r.maxCharge)}" value="${esc(r.charge||0)}" aria-label="Carga do encantamento"></progress><span>Carga ${num(r.charge)} / ${num(r.maxCharge)}</span></div>`:''}<p class="inv-description">${esc(detail?.description||'')}</p>${survivalLine(r)}${r.effects.length?`<ul class="inv-effects">${r.effects.map(e=>`<li>${esc(e.name)}</li>`).join('')}</ul>`:''}${detail?.enchantmentDescription&&detail.enchantmentDescription!==detail.description?`<p class="inv-description inv-enchantment-description">${esc(detail.enchantmentDescription)}</p>`:''}${r.poison?`<p class="inv-description">VENENO · ${esc(r.poison.key)} · ${num(r.poison.remaining)} aplicações</p>`:''}<p class="inv-item-state">${num(r.count)} ${r.count===1?'UNIDADE':'UNIDADES'}${r.equipped.length?' · EQUIPADO'+(handNames(r)?' · '+esc(handNames(r)):''):''}${r.favorite?' · FAVORITO':''}${r.questItem?' · ITEM DE MISSÃO':''}${r.stolen?' · ROUBADO':''}</p></section>`):'<p class="inv-select-empty">Selecione um item para conhecer seus detalhes.</p>';}
      let previewTimer=0;
      function schedulePreview(delay=150){
        clearTimeout(previewTimer);preview.hide();
        previewTimer=setTimeout(()=>{
          if(disposed)return;
          const area=container.querySelector('[data-preview]');
          if(!spellsMode&&!favoritesMode&&area&&detail?.previewToken&&!modal)preview.mount(area,detail.previewToken);
          container.querySelectorAll('.inv-preview-controls button').forEach(b=>{b.disabled=!preview.available;});
        },delay);
      }
      function renderSelection(){
        if(disposed||!state)return;
        const r=current();
        // Aetherius (perf): só desmarca a linha anterior e marca a nova (antes varria a lista inteira a cada hover).
        container.querySelectorAll('.inv-row.is-selected,.inv-row[aria-selected="true"]').forEach(el=>{if(el.dataset.select!==selected){el.classList.remove('is-selected');el.setAttribute('aria-selected','false');}});
        const on=selected===null?null:container.querySelector(`.inv-row[data-select="${CSS.escape(selected)}"]`);if(on){on.classList.add('is-selected');on.setAttribute('aria-selected','true');}
        const actions=container.querySelector('.inv-actions');if(actions)actions.innerHTML=actionsHtml(r);
        const aside=container.querySelector('.inv-details');if(aside)aside.innerHTML=detailsHtml(r);
        schedulePreview();
      }
      function render() {
        if(disposed)return;momentum.stop();preview.hide();
        container.classList.toggle('is-favorites',favoritesMode);shell.classList.toggle('is-favorites-workspace',favoritesMode);
        container.classList.toggle('is-spells',spellsMode);
        const active=document.activeElement,focusKey=container.contains(active)?active?.dataset?.focus:null,start=active?.selectionStart,end=active?.selectionEnd;
        const focusedItem=container.contains(active)?active?.dataset?.select:null,scrollTop=container.querySelector('.inv-rows')?.scrollTop||0;
        const summary=state?.summary;
        if(!state)container.innerHTML=`<div class="inv-wait"><span class="inv-kicker">AETHERIUS · PERTENCES</span><h2>${loading?(spellsMode?'CARREGANDO FEITIÇOS':'CARREGANDO INVENTÁRIO'):(spellsMode?'FEITIÇOS INDISPONÍVEIS':'INVENTÁRIO INDISPONÍVEL')}</h2><p role="status">${esc(message||'Aguardando estado do servidor.')}</p>${loading?'':button('TENTAR NOVAMENTE','refresh')}</div>`;
        else {
          const list=items(),r=current(),metric=spellsMode?null:category==='weapons'?'damage':category==='apparel'?'armor':null;
          const menuCategories=spellsMode?magicCategories:favoritesMode?favoriteCategories:categories;
          const heading=menuCategories.find(c=>c[0]===category)?.[1]||'TODOS';
          const sortHeader=(key,label)=>`<button type="button" data-action="sortColumn" data-sort="${key}" aria-label="Ordenar por ${label}" class="${sort===key?'is-sorted':''}">${label}${sort===key?`<span class="inv-sort-arrow">${sortDirection===1?'▴':'▾'}</span>`:''}</button>`;
          container.innerHTML=`<section class="inv-browser" aria-label="${spellsMode?'Feitiços':'Inventário'}">
            <header class="inv-heading"><h2>${heading}</h2><div class="inv-tools"><span>FILTRO</span><button type="button" data-action="toggleSearch" aria-label="Buscar itens" aria-expanded="${searchOpen}" title="Buscar itens · Espaço">${icon('search')}</button><button type="button" data-action="toggleSettings" aria-label="Opções de exibição" aria-expanded="${settingsOpen}" title="Opções de exibição">${icon('settings')}</button></div></header>
            <nav class="inv-categories" aria-label="Categorias de itens">${menuCategories.map(([k,t])=>`<button type="button" data-action="category" data-category="${k}" aria-label="${t}" aria-pressed="${category===k}" title="${t}">${icon(favoritesMode&&k==='all'?'favorite':k)}${category===k?'<span class="inv-category-marker" aria-hidden="true"><svg viewBox="0 0 36 18"><path d="M2 16 18 2l16 14"/></svg></span>':''}<span class="inv-category-label">${t}</span></button>`).join('')}</nav>
            ${!spellsMode&&!favoritesMode&&category==='apparel'?`<nav class="inv-armor-categories" aria-label="Tipos de vestuário">${armorCategories.map(([key,label])=>button(label,'armorCategory',`data-armor-type="${key}" aria-pressed="${armorFilter===key}"`)).join('')}</nav>`:''}
            ${searchOpen||search?`<div class="inv-search"><input type="search" data-focus="search" aria-label="Nome do item" placeholder="${spellsMode?'Buscar feitiço ou efeito…':'Buscar no inventário…'}" value="${esc(search)}">${button('×','clearSearch','aria-label="Limpar busca"')}</div>`:''}
            ${settingsOpen?`<div class="inv-settings"><label>EXIBIR<select data-focus="filter" aria-label="Filtrar itens"><option value="all" ${filter==='all'?'selected':''}>Todos os itens</option><option value="equipped" ${filter==='equipped'?'selected':''}>Equipados</option><option value="favorite" ${filter==='favorite'?'selected':''}>Favoritos</option></select></label><label>ORDENAR<select data-focus="sort" aria-label="Ordenar itens">${(spellsMode?[['name','Nome'],['type','Escola / Tipo'],['magickaCost','Custo'],['level','Nível'],['cooldown','Recarga'],['magnitude','Força'],['remaining','Tempo']]:[['name','Nome'],['type','Tipo'],['weight','Peso'],['value','Valor'],['damage','Dano'],['armor','Proteção'],['count','Quantidade']]).map(([k,t])=>`<option value="${k}" ${sort===k?'selected':''}>${t}</option>`).join('')}</select></label>${button('↻','refresh','aria-label="Atualizar inventário" '+(busy?'disabled':''))}</div>`:''}
            <section class="inv-list ${metric?'has-metric':''}" aria-label="Itens"><div class="inv-list-head">${sortHeader('name','NOME')}${spellsMode?(category==='activeEffects'?sortHeader('type','TIPO')+sortHeader('magnitude','FORÇA')+sortHeader('remaining','TEMPO'):sortHeader('type','ESCOLA')+sortHeader(category==='shouts'?'cooldown':'magickaCost',category==='shouts'?'RECARGA':'CUSTO')+sortHeader(category==='shouts'?'unlockedWords':'level',category==='shouts'?'PALAVRAS':'NÍVEL')):sortHeader('type','TIPO')+(metric?sortHeader(metric,metric==='damage'?'DANO':'ARM.'):'')+sortHeader('weight','PESO')+sortHeader('value','VALOR')}</div>
              <div class="inv-rows" role="listbox" aria-label="Selecionar item">${list.length?list.map(row=>`<button type="button" class="inv-row ${row.id===selected?'is-selected':''} ${row.equipped.length?'is-equipped':''}" role="option" aria-selected="${row.id===selected}" data-select="${esc(row.id)}" title="${esc(rowTitle(row))}"><span class="inv-item-name"><span class="inv-equipped-mark ${handMark(row)?'is-spell':''}" aria-label="${row.equipped.length?'Equipado'+(handNames(row)?' na '+esc(handNames(row)):''):''}">${equippedMark(row)}</span><span class="inv-item-icon inv-icon-${row.category}">${icon(itemIcon(row))}</span><span class="inv-item-text">${esc(rowTitle(row))}${refineMark(row)}${row.count>1?` <span class="inv-quantity">(${num(row.count)})</span>`:''}</span><span class="inv-item-flags">${favoritesMode?Object.entries(state.hotkeys||{}).filter(([,target])=>target===row.favoriteId).map(([slot])=>`<kbd class="inv-hotkey" aria-label="Atalho ${slot}">${slot}</kbd>`).join(''):''}${row.favorite?'<span title="Favorito" aria-label="Favorito">◆</span>':''}${row.enchanted?'<span class="inv-enchanted" title="Encantado" aria-label="Encantado">ϟ</span>':''}${row.questItem?'<span title="Item de missão" aria-label="Item de missão">◉</span>':''}${row.stolen?'<span class="inv-stolen" title="Roubado" aria-label="Roubado">!</span>':''}</span></span>${spellsMode?magicCells(row):`${inventoryTypeCell(row)}${metric?`<span>${num(row[metric])}</span>`:''}<span>${num(row.weight)}</span><span>${num(row.value)}</span>`}</button>`).join(''):'<p class="inv-empty">Nenhum item nesta seleção.</p>'}</div>
            </section>
            <footer class="inv-bottom">${!spellsMode?`<div class="inv-armor-total" aria-label="Armadura total do equipamento"><span>Armadura total</span><strong>${num(summary.armorTotal)}</strong></div>`:''}<div class="inv-bottom-top"><div class="inv-actions" aria-label="Ações do item">${actionsHtml(r)}</div><div class="inv-gold">${spellsMode?`<span>Conhecidos</span> ${num(summary.known)}`:`<span>Septims</span> ${num(summary.gold)}${Number.isFinite(summary.diademas)?` <span class="inv-diademas" title="Diademas da conta (cash)"><span>Diademas</span> ${num(summary.diademas)}</span>`:''}`}</div></div><div class="inv-bottom-meta"><div class="inv-shortcuts">${button('ESC  VOLTAR','back')}${button('ESPAÇO  BUSCAR','toggleSearch')}${spellsMode?(!state.readOnlyReason?button('Q  FAVORITOS','openFavorites'):'')+button('INVENTÁRIO','openInventory'):''}${!spellsMode&&!favoritesMode?button('FEITIÇOS','openSpells'):''}<span>${state.readOnlyReason?'SOMENTE CONSULTA':`<kbd>E</kbd> Equipar <kbd>F</kbd> Favorito ${spellsMode?'':'<kbd>R</kbd> Destruir <kbd>T</kbd> Recarga'}`}</span></div>${spellsMode?`<div class="inv-carry"><span>Efeitos ativos</span> ${num(summary.activeEffects)}</div>`:`<div class="inv-carry ${summary.weight>summary.carryWeight?'inv-overweight':''}"><span>Capacidade</span> ${num(summary.weight)}<span>/</span>${num(summary.carryWeight)}</div>`}</div>${favoritesMode?'<p class="inv-favorite-hints">Clique esq.: mão direita · dir.: mão esquerda · E: equipar<br>1–9: mapear selecionado · Q: fechar</p>':''}<span class="inv-operation-state"></span></footer>
          </section>
          <aside class="inv-details" aria-label="Detalhes da seleção">${detailsHtml(r)}</aside>`;
        }
        if(message)container.insertAdjacentHTML('beforeend',`<p class="inv-feedback ${error?'is-error':''}" role="status" aria-live="polite">${esc(message)}</p>`);
        if(modal)container.insertAdjacentHTML('beforeend',renderModal());
        if(modal)(container.querySelector('[data-default-cancel]')||container.querySelector('.inv-modal input,.inv-modal button'))?.focus();
        else if(focusKey){const el=container.querySelector(`[data-focus="${focusKey}"]`);el?.focus();if(typeof start==='number'&&el?.setSelectionRange){try{el.setSelectionRange(start,end);}catch(_){}}}
        else if(focusedItem)container.querySelector(`[data-select="${focusedItem}"]`)?.focus({preventScroll:true});
        const rows=container.querySelector('.inv-rows');if(rows)rows.scrollTop=scrollTop;
        schedulePreview(0);
      }
      function renderModal() {
        const r=modal.kind==='destroy'?modal.item:current();let content='';
        if(modal.kind==='destroy')content=`<p class="inv-destroy-warning">Você tem certeza que deseja descartar este item? Ele será destruído e não poderá ser obtido novamente.</p><p>${esc(rowTitle(r))}</p><label>QUANTIDADE<input data-focus="quantity" type="number" value="1" min="1" max="${r.count}" step="1"></label><div class="inv-confirm-buttons">${button('Sim','confirmDestroy')}${button('Não','cancelModal','data-default-cancel')}</div>`;
        else if(modal.kind==='book')content=`<pre class="inv-book">${esc(modal.text)}</pre>${modal.next!==null?button('CARREGAR MAIS','moreBook'):''}`;
        else if(modal.kind==='hand')content=`<p>Escolha a mão para ${esc(rowTitle(r))}.</p><div class="inv-modal-actions">${button('MÃO ESQUERDA','chooseHand','data-hand="left"')}${button('MÃO DIREITA','chooseHand','data-hand="right"')}</div>`;
        else if(modal.kind==='target') {
          const options=state.items.filter(i=>modal.command==='applyPoison'?i.equipped.length&&['oneHand','twoHand'].includes(i.equip?.kind):i.enchanted&&i.maxCharge&&i.charge<i.maxCharge);
          content=`<p>Escolha a arma que receberá ${modal.command==='applyPoison'?'o veneno':'a recarga'}.</p><div class="inv-targets">${options.length?options.map(i=>button(rowTitle(i),'chooseTarget',`data-target="${esc(i.id)}"`)).join(''):'<p>Nenhuma arma elegível.</p>'}</div>`;
        }else content=`<p>${esc(rowTitle(r))} · disponível ${num(r?.count)}</p><label>QUANTIDADE<input data-focus="quantity" type="number" value="1" min="1" max="${esc(r?.count||1)}" step="1" inputmode="numeric"></label>${modal.command==='transfer'?'<p>Use uma interação de comércio ou contêiner autorizada pelo servidor.</p>':''}${button('CONFIRMAR','confirmQuantity','class="inv-primary"')}`;
        return `<div class="inv-modal-backdrop"><section class="inv-modal" role="dialog" aria-modal="true" aria-label="${modal.kind==='book'?'Leitura':'Ação de inventário'}"><header><h3>${modal.kind==='book'?'LEITURA':'CONFIRMAR AÇÃO'}</h3>${button('×','cancelModal','aria-label="Fechar diálogo"')}</header>${content}</section></div>`;
      }
      async function refresh(quiet=false) {
        if(disposed||modal)return;
        // Aviso que chega durante uma leitura não se perde: roda de novo ao terminar.
        if(refreshing){again=true;return;}
        refreshing=true;again=false;const token=++loadSequence,view=viewKey(),epoch=epochs.get(view)||0,generation=cacheGeneration;
        if(!quiet){loading=true;render();}
        try {
          // Abriu enquanto o radial ainda pré-carregava: espera a mesma leitura em vez de repeti-la.
          const inflight=!base&&prefetching.get(view);
          if(inflight){await inflight;if(disposed||token!==loadSequence)return;const c=viewCache.get(view);
            if(c&&!c.dirty){const effects=await loadEffects();if(disposed||token!==loadSequence)return;base=c.state;state=withEffects(c.state,effects);loading=false;revalidating=false;error=false;if(!pending)message=c.state.readOnlyReason||'';selected=items()[0]?.id||null;detail=null;render();if(selected)select(selected,false);return;}}
          const next=await fetchView(view,request,base,()=>!disposed&&token===loadSequence,first=>{
            if(disposed||token!==loadSequence||state)return;
            const {pageOffsets:_p,...firstPage}=first;state=firstPage;partial=true;loading=false;revalidating=true;selected=items()[0]?.id||null;detail=null;render();if(selected)select(selected,false);
          });
          if(disposed||token!==loadSequence)return;
          const effects=await loadEffects();
          if(disposed||token!==loadSequence)return;
          const {unchanged,...fresh}=next,wasRevalidating=revalidating;
          base=fresh;revalidating=false;partial=false;remember(view,fresh,epoch,generation);
          const nextMessage=pending?message:(fresh.readOnlyReason||'');
          // Nada mudou: não refaz a lista (mantém hover, rolagem e a prévia 3D); só reabilita as ações.
          if(unchanged&&state&&!loading&&!error&&nextMessage===message&&headerKey(state)===headerKey(fresh)&&(!spellsMode||effectSignature(effects)===effectSignature(state.items))){if(wasRevalidating)renderSelection();return;}
          if(!state||wasRevalidating||fresh.revision>=state.revision){state=withEffects(fresh,effects);const visible=items();if(!visible.some(i=>i.id===selected)){selected=visible[0]?.id||null;detail=null;}}
          error=false;message=nextMessage;loading=false;render();if(selected)select(selected,false);
        }catch(e){if(disposed||e===CANCELLED)return;loading=false;
          // Lista parcial (só a 1ª página) nunca libera ações; estado completo do cache volta a ser usável.
          if(revalidating&&!partial){revalidating=false;renderSelection();}message=e.message;error=true;render();}
        finally{refreshing=false;if((routeReload||again)&&!disposed){const full=routeReload;routeReload=false;again=false;queueMicrotask(()=>refresh(!full||!!state));}}
      }
      // Aetherius: selecionar não chama mais o servidor (itemDetails a cada item era o que
      // deixava o menu lento); o snapshot já traz os dados e o previewToken.
      // Aetherius (17/11): "[SURV=Reduz 18 pontos de Fome.]" é a etiqueta do Survival Mode do Creation Club (escala até 1000).
      // O Aetherius usa a própria fome/sede/frio, então esse número só confundia: sai da descrição.
      const cleanDescription=t=>String(t||'').replace(/\s*\[SURV=[^\]]*\]/g,'').trim();
      const spellDescriptions=new Map(), itemDescriptions=new Map();
      let descriptionSequence=0;
      function select(value,scroll=true) {
        selected=value;const r=current();
        detail=r?{previewToken:r.previewToken??null,description:cleanDescription(r.description)}:null;
        const sequence=++descriptionSequence;
        if(spellsMode&&['spell','power'].includes(r?.equip?.kind)&&window.AetheriusSpellDescription?.available){
          const key=r.key;
          if(spellDescriptions.has(key))detail.description=spellDescriptions.get(key);
          else window.AetheriusSpellDescription.read(key).then(text=>{
            if(disposed)return;
            if(spellDescriptions.size>=256)spellDescriptions.delete(spellDescriptions.keys().next().value);
            spellDescriptions.set(key,text);
            if(sequence!==descriptionSequence||selected!==value)return;
            detail.description=text||r.description||'';renderSelection();
          }).catch(()=>{});
        }
        // Aetherius (16/11): poção, veneno, comida e pergaminho também (efeitos do jogo); ingrediente não,
        // para não revelar efeito que o personagem ainda não descobriu.
        if(r?.customAlchemy&&r?.description){
          detail.description=r.description;
          detail.enchantmentDescription='';
        }else if(!spellsMode&&['weapons','apparel','potions','food','scrolls'].includes(r?.category)&&window.AetheriusItemDescription?.available){
          // Include the instance enchantment and snapshot revision. Two copies of
          // the same base can have different effects, and refresh can change them.
          const cacheKey=JSON.stringify([state.revision,r.key,r.enchantmentKey||null]);
          const apply=value=>{detail.description=cleanDescription(value.description||r.description);detail.enchantmentDescription=cleanDescription(value.enchantmentDescription);};
          if(itemDescriptions.has(cacheKey))apply(itemDescriptions.get(cacheKey));
          else window.AetheriusItemDescription.read(r.key,r.enchantmentKey).then(value=>{
            if(disposed)return;
            if(itemDescriptions.size>=256)itemDescriptions.delete(itemDescriptions.keys().next().value);
            itemDescriptions.set(cacheKey,value);
            if(sequence!==descriptionSequence||selected!==r.id)return;
            apply(value);renderSelection();
          }).catch(()=>{});
        }
        renderSelection();
        if(scroll)container.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'});
      }
      // Clique: a ação principal, como no inventário do jogo — consome, aprende o tomo ou
      // equipa/desequipa. Botão direito equipa na mão esquerda.
      function primaryAction(hand){
        const r=current();if(!r||busy||modal)return;
        if(r.actions.includes('consume'))return mutate('consume');
        if(r.actions.includes('learnTome'))return mutate('learnTome');
        if(r.actions.includes('read'))return mutate('read');
        if(r.actions.includes('openAlchemyKit'))return mutate('openAlchemyKit');
        return equipSelected(hand,true);
      }
      async function recover() {
        if(!pending||disposed)return;
        try{const outcome=await request('operationStatus',{operationId:pending.id},true);if(disposed)return;if(outcome.status==='unknown'){feedback('');return;}if(outcome.status==='pending'){feedback('');return;}if(!outcome.status){feedback(outcome.error?.message||'Falha ao consultar operação.',true);return;}await finish(outcome);}
        catch(e){if(!disposed)feedback('Não foi possível consultar a operação: '+e.message,true);}
      }
      async function finish(outcome) {
        const was=pending;pending=null;busy=false;modal=null;
        await refresh(true);
        if(disposed)return;
        if(outcome.ok===false){feedback(outcome.error?.message||'Operação recusada.',true);return;}
        if(outcome.itemId&&state?.items.some(i=>i.id===outcome.itemId))select(outcome.itemId,false);
        feedback(typeof outcome.message==='string'?outcome.message:'');
        if(was?.command==='read'){
          let bookText=outcome.text??detail?.text,nextOffset=outcome.text!==undefined?(outcome.nextTextOffset??null):(detail?.nextTextOffset??null);
          if(!bookText&&current()?.customAlchemy){try{const d=await request('itemDetails',{itemId:selected,expectedRevision:state.revision,textOffset:0});if(disposed)return;bookText=d?.text;nextOffset=d?.nextTextOffset??null;}catch(_){}}
          if(bookText){modal={kind:'book',text:plainBook(bookText),next:nextOffset,itemId:selected};render();}
        }
      }
      async function mutate(action,args={}) {
        if(busy||!state||!current()||revalidating)return;
        const identity=['setHotkey','activateHotkey'].includes(action)?{}:current().abilityId?{abilityId:current().abilityId}:{itemId:current().id};
        // Aetherius: equipar/desequipar é imediato no jogo; sem aviso de envio na tela.
        const quiet=['equip','unequip','equipScroll','equipAbility','unequipAbility'].includes(action);
        const r=current(),operationId=id();pending={id:operationId,command:action};busy=true;modal=null;feedback('');
        try {const result=await request(action,{operationId,expectedRevision:state.revision,...identity,...args},true);if(disposed)return;if(result.status==='pending'){feedback('');return;}await finish(result);}
        catch(e){if(disposed)return;feedback('Resultado pendente: '+e.message+' Consulte a operação antes de executar outra ação.',true);}
      }
      function action(name) {
        const r=current();if(!r||busy||!r.actions.includes(name))return;
        if(['setFavorite','setAbilityFavorite'].includes(name))return mutate(name,{favorite:!r.favorite});
        if(['equip','equipScroll','equipAbility'].includes(name)){if(!r.equip?.twoHanded&&['oneHand','staff','scroll','spell'].includes(r.equip?.kind)){modal={kind:'hand',command:name};render();}else mutate(name,{hand:'auto'});return;}
        if(['unequip','unequipAbility'].includes(name))return mutate(name,{hand:'auto'});
        if(name==='destroy'){modal={kind:'destroy',item:{...r},revision:state.revision};render();return;}
        if(name==='transfer'){modal={kind:'quantity',command:name};render();return;}
        if(name==='recharge'){modal={kind:'target',command:name};render();return;}
        // Aetherius: largar pede a quantidade; o veneno o próprio jogo pergunta em qual arma.
        if(name==='drop'){if(r.count>1){modal={kind:'quantity',command:name};render();}else mutate('drop',{quantity:1});return;}
        return mutate(name);
      }
      function equipSelected(hand='auto',toggle=false){
        const r=current();if(!r||busy||modal)return;
        const usesHand=!r.equip?.twoHanded&&['oneHand','staff','scroll','spell'].includes(r.equip?.kind);
        const occupied=usesHand?r.equipped.includes(hand==='auto'?'right':hand):r.equipped.length>0;
        const unequip=r.abilityId?'unequipAbility':'unequip';
        if(toggle&&occupied&&r.actions.includes(unequip))return mutate(unequip,{hand:usesHand?hand:'auto'});
        const action=r.actions.find(a=>['equip','equipScroll','equipAbility'].includes(a));if(action)mutate(action,{hand});
      }
      function contextMenu(e){const row=e.target.closest('[data-select]');if(!row)return;e.preventDefault();if(busy||modal)return;if(row.dataset.select!==selected)select(row.dataset.select,false);equipSelected('left',true);}
      let hoverFrame=0,hoverId=null;
      function hover(e){if(modal||momentum.moving)return;const row=e.target.closest('[data-select]');if(!row||row.dataset.select===selected)return;hoverId=row.dataset.select;if(!hoverFrame)hoverFrame=requestAnimationFrame(()=>{hoverFrame=0;if(!disposed&&hoverId&&hoverId!==selected)select(hoverId,false);});}
      function route(e){if(spellsMode||!['/inventory',favoriteRoute].includes(e.detail)||busy)return;favoritesMode=e.detail===favoriteRoute;category='all';armorFilter='all';search='';filter='all';modal=null;state=null;base=null;partial=false;selected=null;detail=null;revalidating=false;loading=true;sequence++;loadSequence++;seed();routeReload=refreshing;render();if(selected)select(selected,false);refresh(!!state);}
      async function click(event) {
        const el=event.target.closest('button');if(!el||el.disabled)return;
        if(el.dataset.select){if(busy||modal)return;if(el.dataset.select!==selected)select(el.dataset.select,false);primaryAction('right');return;}
        const name=el.dataset.action;
        if(name==='category'||name==='armorCategory'){if(name==='category'){category=el.dataset.category;armorFilter='all';}else armorFilter=el.dataset.armorType;const list=items();if(!list.some(r=>r.id===selected)){selected=null;detail=null;}render();if(!selected&&list.length)select(list[0].id);}
        else if(name==='toggleSearch'){searchOpen=!searchOpen;render();if(searchOpen)container.querySelector('[data-focus="search"]')?.focus();}
        else if(name==='clearSearch'){search='';searchOpen=false;render();}
        else if(name==='toggleSettings'){settingsOpen=!settingsOpen;render();}
        else if(name==='sortColumn'){const next=el.dataset.sort;sortDirection=sort===next?-sortDirection:1;sort=next;render();}
        else if(name==='back')document.getElementById('back-to-radial')?.click();
        else if(name==='openFavorites'&&!busy&&!modal)window.AetheriusInventory.openFavorites();
        else if(name==='openSpells'&&!busy&&!modal)ui.openModule('spells','/spells');
        else if(name==='openInventory'&&!busy&&!modal)ui.openModule('inventory','/inventory');
        else if(name==='refresh')pending?recover():refresh();
        else if(name==='itemAction')action(el.dataset.command);
        else if(name==='cancelModal'){modal=null;render();}
        else if(name==='confirmDestroy'){const quantity=Number(container.querySelector('[data-focus="quantity"]').value),frozen=modal;if(!Number.isSafeInteger(quantity)||quantity<1||quantity>frozen.item.count)return feedback('Quantidade inválida.',true);mutate('destroy',{itemId:frozen.item.id,expectedRevision:frozen.revision,quantity,confirmed:true});}
        else if(name==='chooseHand'){if(!modal||!current()){modal=null;render();return;}mutate(modal.command,{hand:el.dataset.hand});}
        else if(name==='chooseTarget'){if(!modal||!current()){modal=null;render();return;}mutate(modal.command,{targetItemId:el.dataset.target});}
        else if(name==='confirmQuantity'){
          const r=current();if(!modal||!r){modal=null;render();return;}const quantity=Number(container.querySelector('[data-focus="quantity"]').value);if(!Number.isSafeInteger(quantity)||quantity<1||quantity>r.count)return feedback('Quantidade inválida.',true);
          if(modal.command==='drop')return mutate('drop',{quantity});
          const interactionId=window.AetheriusInventoryInteraction?.current?.(modal.command);
          if(!interactionId)return feedback('Abra uma interação autorizada pelo servidor para esta ação.',true);
          mutate(modal.command,{quantity,interactionId});
        }else if(name==='moreBook'){
          const old=modal;try{const d=await request('itemDetails',{itemId:old.itemId,expectedRevision:state.revision,textOffset:old.next});if(modal===old){old.text+=plainBook(d.text);old.next=d.nextTextOffset;render();}}catch(e){feedback(e.message,true);}
        }else if(name==='rotateLeft')preview.rotate(-15,0);else if(name==='rotateRight')preview.rotate(15,0);else if(name==='zoomIn')preview.zoom(-.15);else if(name==='zoomOut')preview.zoom(.15);
      }
      function input(e){
        if(e.target.dataset.focus==='search')search=e.target.value;
        else if(e.target.dataset.focus==='filter')filter=e.target.value;
        else if(e.target.dataset.focus==='sort'){sort=e.target.value;sortDirection=sort==='name'||sort==='type'?1:-1;}
        else return;
        const list=items();if(!list.some(r=>r.id===selected)){selected=null;detail=null;}render();if(!selected&&list.length)select(list[0].id);
      }
      function key(e){
        if(e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
        if(state?.readOnlyReason&&!/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)&&['e','f','r','t','q','1','2','3','4','5','6','7','8','9'].includes(e.key.toLowerCase())){e.preventDefault();feedback(state.readOnlyReason);return;}
        if(modal){if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();modal=null;render();}else if(e.key==='Tab'){const focusables=[...container.querySelectorAll('.inv-modal button,.inv-modal input')].filter(el=>!el.disabled);if(focusables.length){const index=focusables.indexOf(document.activeElement);const next=e.shiftKey?(index<=0?focusables.length-1:index-1):(index+1)%focusables.length;e.preventDefault();e.stopImmediatePropagation();focusables[next].focus();}}else if(e.key==='Backspace'&&/^(INPUT|TEXTAREA)$/.test(e.target.tagName)){e.stopImmediatePropagation();}return;}
        if(e.key==='Backspace'&&/^(INPUT|TEXTAREA)$/.test(e.target.tagName)){e.stopImmediatePropagation();return;}
        if(e.key==='Escape'&&(searchOpen||search||settingsOpen)){e.preventDefault();e.stopImmediatePropagation();searchOpen=false;search='';settingsOpen=false;render();return;}
        if(/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)||busy)return;
        const list=items(),index=list.findIndex(r=>r.id===selected);
        if(e.key===' '||e.key==='/'){e.preventDefault();searchOpen=true;render();container.querySelector('[data-focus="search"]')?.focus();}
        else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const r=list[Math.max(0,Math.min(list.length-1,index+(e.key==='ArrowDown'?1:-1)))];if(r)select(r.id);}
        else if(e.key.toLowerCase()==='f'){e.preventDefault();action(current()?.abilityId?'setAbilityFavorite':'setFavorite');}
        else if(e.key.toLowerCase()==='r'){e.preventDefault();action('destroy');}
        else if(e.key.toLowerCase()==='e'){e.preventDefault();equipSelected('auto');}
        else if(e.key.toLowerCase()==='t'&&!spellsMode){e.preventDefault();const r=current();if(!r?.enchanted)return feedback('Selecione um item encantado.');const adapter=window.AetheriusInventoryRecharge;if(typeof adapter?.open==='function')adapter.open(Object.freeze({itemId:r.id,key:r.key,revision:state.revision}));else feedback('Recarga por T aguarda o adaptador de encantamentos.');}
        else if(e.key.toLowerCase()==='q'){e.preventDefault();e.stopImmediatePropagation();if(favoritesMode)window.aetheriusUiSetFocus?.('false');else if(spellsMode)window.AetheriusInventory.openFavorites();else ui.navigate(favoriteRoute);}
        else if(favoritesMode&&/^[1-9]$/.test(e.key)){e.preventDefault();const r=current();if(r?.favorite)mutate('setHotkey',{favoriteId:r.favoriteId,slot:Number(e.key)});}
      }
      container.addEventListener('contextmenu',contextMenu);container.addEventListener('mouseover',hover);window.addEventListener('aetherius-ui-route',route);container.addEventListener('click',click);container.addEventListener('input',input);container.addEventListener('change',input);window.addEventListener('keydown',key,true);
      // Aetherius: atualiza quando o servidor manda estado ou quando o cliente avisa que o
      // inventário do jogador mudou (event "changed"); o timer só recupera operação pendente.
      context.subscribe(envelope=>{if((['snapshot','patch'].includes(envelope.kind)||(envelope.kind==='event'&&envelope.action==='changed'))&&!pending)refresh(true);});
      const interval=setInterval(()=>{if(pending)recover();},6000);
      // Aetherius: efeitos ativos — contagem regressiva a cada 1 s e releitura do jogo a cada 3 s
      // (ou quando um expira); só redesenha a lista se o conjunto de efeitos mudou.
      let effectTicks=0,effectsLoading=false;
      const effectSignature=rows=>rows.filter(r=>r.category==='activeEffects').map(r=>`${r.key}|${r.magnitude}|${r.expiresAt===null}`).sort().join(',');
      const effectTimer=spellsMode?setInterval(async()=>{
        if(disposed||!state)return;
        let expired=false;
        container.querySelectorAll('[data-expires]').forEach(el=>{const at=Number(el.dataset.expires);if(!el.dataset.expires||!Number.isFinite(at))return;if(at<=Date.now())expired=true;el.textContent=duration({expiresAt:at});});
        if((++effectTicks%3&&!expired)||effectsLoading||refreshing||busy||modal)return;
        effectsLoading=true;
        try{const effects=await loadEffects();if(disposed||!state||refreshing)return;if(!expired&&effectSignature(effects)===effectSignature(state.items))return;state=withEffects(state,effects);const visible=items();if(!visible.some(i=>i.id===selected)){selected=visible[0]?.id||null;detail=null;}render();if(selected)select(selected,false);}
        finally{effectsLoading=false;}
      },1000):0;
      seed();render();if(selected)select(selected,false);refresh(!!state);
      const cleanup=()=>{if(disposed)return;disposed=true;sequence++;loadSequence++;clearInterval(interval);clearInterval(effectTimer);momentum.dispose();preview.dispose();container.removeEventListener('contextmenu',contextMenu);container.removeEventListener('mouseover',hover);window.removeEventListener('aetherius-ui-route',route);container.removeEventListener('click',click);container.removeEventListener('input',input);container.removeEventListener('change',input);window.removeEventListener('keydown',key,true);shell.classList.remove('is-inventory-workspace','is-favorites-workspace');container.classList.remove('aetherius-inventory','is-favorites','is-spells');};
      context.signal.addEventListener('abort',cleanup,{once:true});return {unmount:cleanup};
    }
  };
  window.AetheriusInventoryViews=Object.freeze({mount:inventoryDefinition.mount});
  window.unregisterAetheriusInventory=ui.registerModule(inventoryDefinition);
  function plainBook(text){return String(text||'').replace(/<br\s*\/?\s*>/gi,'\n').replace(/<\/p>/gi,'\n\n').replace(/<[^>]*>/g,'');}
})();
