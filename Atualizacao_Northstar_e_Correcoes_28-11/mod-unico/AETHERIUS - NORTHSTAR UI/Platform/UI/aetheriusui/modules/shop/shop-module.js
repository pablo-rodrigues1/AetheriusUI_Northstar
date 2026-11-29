(function () {

  'use strict';

  const ui = window.AetheriusUI;

  if (!ui) throw new Error('Loja exige Aetherius UI Core.');

  const routes = { support: '/shop', pass: '/shop/pass', cosmetics: '/shop/cosmetics' };

  const tiers = ['I', 'II', 'III', 'IV'];

  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

  const integer = value => Number.isSafeInteger(value) && value >= 0;

  const number = value => value.toLocaleString('pt-BR');

  const money = value => (value / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  // Catalog and commerce contracts are validated before rendering.

  function validate(snapshot) {

    if (!snapshot || ![1,2].includes(snapshot.schemaVersion) || !['catalog-only','commerce'].includes(snapshot.mode) ||

        snapshot.purchasesEnabled !== false || snapshot.wallet !== null || !integer(snapshot.revision) ||

        typeof snapshot.catalogVersion !== 'string' || snapshot.catalogVersion.length > 64) throw new Error('Incompatible shop snapshot');

    const catalog = snapshot.catalog;

    if (!catalog || !Array.isArray(catalog.supporters) || catalog.supporters.length !== 4 ||

        !Array.isArray(catalog.diademPackages) || catalog.diademPackages.length > 12 ||

        !catalog.battlePass || !integer(catalog.battlePass.price) || !integer(catalog.battlePass.rewards) ||

        catalog.battlePass.rewards > catalog.battlePass.price || catalog.battlePass.season !== null ||

        catalog.cosmeticsStatus !== 'coming-soon') throw new Error('Invalid shop catalog');

    if (!['beta','standard'].includes(catalog.storefrontMode) || !catalog.betaSupporter ||
        catalog.betaSupporter.id !== 'supporter-beta' || catalog.betaSupporter.price !== 800 || catalog.betaSupporter.scope !== 'account' || catalog.betaSupporter.available !== false ||
        !Array.isArray(catalog.betaSupporter.benefits) || catalog.betaSupporter.benefits.length !== 6 ||
        catalog.betaSupporter.benefits.some(b=>!b||typeof b.label!=='string'||typeof b.detail!=='string'||b.label.length>160||b.detail.length>240)) throw new Error('Invalid beta catalog');

    catalog.supporters.forEach((tier, index) => {

      if (!tier || tier.tier !== index + 1 || !integer(tier.price) || tier.price === 0 || tier.durationDays !== 30 ||

          !integer(tier.retainedXpPercent) || tier.retainedXpPercent > 100 ||

          ![null, 1].includes(tier.equippedItemsLost) || ![null, 2].includes(tier.residences)) throw new Error('Invalid supporter tier');

    });

    catalog.diademPackages.forEach(pack => {

      if (!pack || !integer(pack.base) || pack.base === 0 || !integer(pack.bonus) ||

          !integer(pack.base + pack.bonus) || !integer(pack.priceCents) || pack.priceCents === 0) throw new Error('Invalid currency package');

    });

    if(snapshot.schemaVersion===2){

      const c=snapshot.commerce;

      if(snapshot.mode!=='commerce'||!c||!/^[a-f0-9]{64}$/.test(c.offerVersion)||!/^[a-f0-9]{64}$/.test(c.identityKey)||!Number.isFinite(Date.parse(c.serverNow))||

        !c.offers?.supporter||!c.offers?.battlePass||typeof c.offers.supporter.available!=='boolean'||typeof c.offers.battlePass.available!=='boolean'||typeof c.canUseBenefits!=='boolean'||

        !c.supporter||typeof c.supporter.active!=='boolean'||!c.uses||!Array.isArray(c.passes)||c.passes.length>100||

        c.wallet!==null&&(!integer(c.wallet?.amount)||c.wallet.currency!=='diademas'))throw new Error('Invalid commerce state');

      if (c.offers.beta && (!['available','owned'].every(key => typeof c.offers.beta[key] === 'boolean') ||
          (c.offers.beta.owned && c.offers.beta.available))) throw new Error('Invalid Beta offer');
      if(c.offers.supporter.available&&(!integer(c.offers.supporter.durationDays)||c.offers.supporter.durationDays<1||!['account','character'].includes(c.offers.supporter.scope)))throw new Error('Invalid offer');

      if(!Array.isArray(c.offers.supporter.prices)||c.offers.supporter.prices.length!==4||c.offers.supporter.prices.some(v=>v!==null&&(!integer(v)||v<=0))||typeof c.supporter.appliesToCurrentCharacter!=='boolean')throw new Error('Invalid supporter binding or prices');

      if(!Array.isArray(c.characters)||c.characters.some(v=>!v||!/^[-a-f0-9]{36}$/i.test(v.id)||typeof v.name!=='string'||typeof v.isCurrent!=='boolean')||new Set(c.characters.map(v=>v.id)).size!==c.characters.length)throw new Error('Invalid character roster');

      if(c.supporter.active&&(![1,2,3,4].includes(c.supporter.tier)||!Number.isFinite(Date.parse(c.supporter.expiresAt))))throw new Error('Invalid entitlement');

      for(const use of Object.values(c.uses))if(typeof use.pending!=='boolean'||!Number.isFinite(Date.parse(use.nextAvailableAt)))throw new Error('Invalid cooldown');

      for(const pass of c.passes){if(typeof pass.seasonId!=='string'||pass.seasonId.length>48||typeof pass.claimsOpen!=='boolean'||pass.level!==null&&!integer(pass.level)||!Array.isArray(pass.rewards)||pass.rewards.length>100)throw new Error('Invalid pass');for(const r of pass.rewards)if(typeof r.id!=='string'||r.id.length>48||!integer(r.amount)||!integer(r.requiredLevel)||typeof r.claimed!=='boolean')throw new Error('Invalid reward');}

    }

    return snapshot;

  }

  ui.registerModule({

    id: 'shop', label: 'LOJA', version: '0.7.0', sdkMin: '1.0.0', sdkMaxExclusive: '2.0.0',

    rootRoute: routes.support, subroutes: [routes.pass, routes.cosmetics], radialSlot: 11,

    assets: ['modules/shop/shop-module.js', 'modules/shop/shop-module.css'],

    capabilities: ['shop.read','shop.purchase','shop.claim'],

    mount(container, context) {

      const shell = document.getElementById('aetherius-shell');

      const root = document.createElement('section');

      root.id = 'aetherius-shop';

      root.setAttribute('aria-label', 'Loja oficial do Aetherius');

      container.appendChild(root);

      shell?.classList.add('is-shop-workspace');

      let disposed = false, loading = false, failed = false, snapshot = null;

      let tab = Object.keys(routes).find(key => routes[key] === context.route) || 'support';

      let selected = null, packagesOpen = false, requestSequence = 0;

      let busy=false,pending=null,confirmation=null,notice='',noticeError=false,beneficiaryId='';

      const commerce=()=>snapshot?.commerce;

      const storageKey=()=>commerce()?'aetherius-shop-pending:'+commerce().identityKey:null;

      function remember(value){const key=storageKey();if(!key)throw Error('Sessão da loja indisponível.');if(value)localStorage.setItem(key,JSON.stringify(value));else localStorage.removeItem(key);pending=value;}

      function restorePending(){try{const saved=localStorage.getItem(storageKey());pending=saved?JSON.parse(saved):null;}catch(_){notice='Não foi possível recuperar a operação anterior. Reabra a loja antes de comprar.';noticeError=true;}}

      function beneficiary(){return commerce()?.characters.find(v=>v.id===beneficiaryId);}

      function summary(c){return c?.supporter.active?`Apoiador ${tiers[c.supporter.tier-1]} ativo até ${new Date(c.supporter.expiresAt).toLocaleString('pt-BR')}${c.supporter.appliesToCurrentCharacter?'':' · atribuído a outro personagem ou aguardando atribuição'}`:'Nenhum apoiador ativo';}

      function commerceHtml(){

        const c=commerce();if(!c)return '';

        const offer=c.offers.supporter;
        const isBeta = snapshot.catalog.storefrontMode === 'beta';
        const accountHeading = isBeta ? (c.offers.beta?.owned ? 'Apoiador Beta adquirido' : 'Apoiador Beta por conta') : summary(c);
        const accountDetail = isBeta ? 'Aquisição única por conta.' : offer.durationDays ? offer.durationDays+' dias por compra · Benefício por conta · um personagem por vez' : 'Condições de compra ainda indisponíveis';


        return `<section class="shop-account"><div class="shop-detail-top"><div><strong>${escape(accountHeading)}</strong><p>${escape(accountDetail)}</p></div>${button('Atualizar','refresh',busy?'disabled':'')}</div></section>

          <div class="shop-feedback ${noticeError?'is-error':''}" role="status" aria-live="polite">${escape(notice)}</div>

          ${pending?`<section class="shop-detail"><h2>Compra ou resgate aguardando confirmação</h2><p>Consulte o resultado. Reenviar usa a mesma solicitação e não cria uma nova compra.</p><div class="shop-detail-actions">${button('Consultar resultado','status',busy?'disabled':'')}${button('Reenviar solicitação','retry-operation',busy?'disabled':'')}</div></section>`:''}

          ${confirmation?`<section class="shop-detail" role="region" aria-label="Confirmação da compra"><h2>Confirmar ${escape(confirmation.label)}</h2><p>${confirmation.price} Diademas · Saldo após a compra: ${c.wallet?number(c.wallet.amount-confirmation.price):'—'} Diademas</p><p>${escape(confirmation.terms)}</p>${confirmation.beneficiaryName?`<p>Personagem beneficiário: <strong>${escape(confirmation.beneficiaryName)}</strong></p>`:''}<div class="shop-detail-actions">${button('Confirmar compra','confirm-purchase',busy||pending||!c.wallet||c.wallet.amount<confirmation.price?'disabled':'')}${button('Cancelar','cancel-purchase',busy?'disabled':'')}</div></section>`:''}`;

      }

      function button(text, action, extra = '') {

        return `<button type="button" class="shop-button" data-action="${action}" ${extra}>${text}</button>`;

      }

      function benefit(label, value) {

        return `<li><span class="shop-benefit-label">${label}</span><span class="shop-benefit-value">${value}</span></li>`;

      }


      function betaCard() {
        if(snapshot.catalog.storefrontMode!=='beta')return '';
        const beta=snapshot.catalog.betaSupporter;
        const c = commerce();
        const offer = c?.offers.beta;
        const affordable = c?.wallet && c.wallet.amount >= beta.price;
        const canBuy = offer?.available && affordable && !busy && !pending && !loading && !confirmation;
        const label = offer?.owned ? 'Adquirido nesta conta' : !offer?.available ? 'Compras em breve'
          : affordable ? 'Resgatar por 800 Diademas' : 'Saldo insuficiente';
        return `<article class="shop-beta" aria-label="Apoiador Beta"><div class="shop-beta-intro"><div class="shop-eyebrow">Apoie esta etapa</div><h2>Apoiador Beta</h2><p>Benefício vinculado à conta. Receba as recompensas desta edição.</p><strong class="shop-beta-price">${number(beta.price)}</strong><span class="shop-beta-currency">Diademas</span>${button(label, 'buy-beta', canBuy ? '' : 'disabled')}</div><ul class="shop-beta-benefits">${beta.benefits.map(b=>`<li><strong>${escape(b.label)}</strong><span>${escape(b.detail)}</span></li>`).join('')}</ul></article>`;
      }

      function supporterCard(tier, index) {

        return `<article class="shop-tier"><div class="shop-tier-top"><h3 class="shop-tier-label">Apoiador ${tiers[index]}<span class="shop-tier-mark" aria-hidden="true">${tiers[index]}</span></h3><div class="shop-price">${number(tier.price)}</div><div class="shop-currency"><span aria-hidden="true">✦</span> Diademas</div></div>

          <ul class="shop-benefits">${benefit('Troca de classe', `Retém <em>${tier.retainedXpPercent}% do XP</em>`)}${tier.equippedItemsLost === null ? '' : benefit('Itens ao morrer', 'Perde <em>1 item equipado</em>')}${tier.residences === null ? '' : benefit('Residências', 'Até <em>2 residências</em>')}</ul>

          <div class="shop-tier-action">${button(snapshot.catalog.storefrontMode==='beta'?'Indisponível no Beta':`Selecionar ${tiers[index]} <span aria-hidden="true">→</span>`, 'select', `${snapshot.catalog.storefrontMode==='beta'?'disabled':''} data-tier="${index}" aria-controls="shop-tier-detail" aria-expanded="${selected === index}"`)}</div></article>`;

      }

      function updateSelection() {

        const details = root.querySelector('#shop-tier-detail');

        if (!details || !snapshot) return;

        details.hidden = selected === null;

        root.querySelectorAll('[data-tier]').forEach(node => node.setAttribute('aria-expanded', String(Number(node.dataset.tier) === selected)));

        if (selected !== null) {

          root.querySelector('#shop-selected-title').textContent = `Apoiador ${tiers[selected]} · ${number(snapshot.catalog.supporters[selected].price)} Diademas`;

          const c=commerce();

          if(c){

            const offer=c.offers.supporter,price=offer.prices?.[selected],upgrade=c.supporter.active&&selected+1>c.supporter.tier;

            const allowed=snapshot.catalog.storefrontMode==='standard'&&offer.available&&integer(price)&&price>0&&!!beneficiary()&&(!c.supporter.active||beneficiaryId===c.supporter.beneficiaryCharacterId)&&!pending&&!busy&&!loading;

            details.querySelector('p').textContent='30 dias · vinculado à conta, um personagem por vez. Renovação e upgrade substituem o período anterior; dias restantes não são acumulados.'+(upgrade&&price===null?' Valor do upgrade ainda indisponível.':'');

            details.querySelector('.shop-beneficiary').innerHTML=`<label for="shop-beneficiary">Personagem que receberá o benefício</label><select id="shop-beneficiary" ${c.supporter.active||busy||pending||!c.characters.length?'disabled':''}>${c.characters.map(v=>`<option value="${escape(v.id)}" ${v.id===beneficiaryId?'selected':''}>${escape(v.name)}${v.isCurrent?' (em jogo)':''}</option>`).join('')}</select><small>${!c.characters.length?'Nenhum personagem elegível disponível para este perfil.':c.supporter.active?'Renovação e upgrade mantêm o personagem beneficiário. Transferência indisponível.':'Escolha o personagem antes de continuar para o pagamento com Diademas.'}</small>`;

            // No synthetic option: an empty value leaves the control unselected.
            details.querySelector('#shop-beneficiary').value=beneficiaryId;

            details.querySelector('.shop-detail-actions').innerHTML=button(upgrade?'Fazer upgrade':c.supporter.active?'Renovar apoiador':'Comprar apoiador','buy-supporter',allowed?'':'disabled')+button('Voltar à comparação','close-detail');

          }

        }

      }

      function updateNavigation() {

        root.querySelectorAll('[data-shop-tab]').forEach(node => {

          const active = node.dataset.shopTab === tab;

          node.setAttribute('aria-selected', String(active));

          node.tabIndex = active ? 0 : -1;

          root.querySelector('#shop-' + node.dataset.shopTab).hidden = !active;

        });

      }

      function render() {

        if (disposed) return;

        if (!snapshot) {

          root.innerHTML = `<div class="shop-main shop-wait" aria-live="polite" aria-busy="${loading}"><div class="shop-eyebrow">Loja oficial</div><h2>${loading ? 'Carregando a loja…' : 'Loja indisponível'}</h2><p class="shop-subtitle">${loading ? 'Consultando o catálogo do servidor.' : 'Não foi possível consultar o catálogo. Tente novamente.'}</p>${failed ? button('Tentar novamente', 'retry') : ''}</div>`;

          return;

        }

        const catalog = snapshot.catalog;
        const categories = [['support', 'Apoiador']];
        if (catalog.storefrontMode === 'standard') {
          categories.push(['pass', 'Passe de Batalha'], ['cosmetics', 'Cosméticos']);
        } else if (tab !== 'support') {
          tab = 'support';
          context.navigate(routes.support);
        }

        root.innerHTML = `<div class="shop-main">

          <header class="shop-heading"><div><h1>Loja oficial</h1><p class="shop-subtitle">Faça parte da história de Aetherius.</p></div><div class="shop-wallet"><div class="shop-balance">Seu saldo<strong>— Diademas</strong><small>Consulta em breve</small></div>${button('<span aria-hidden="true">✦</span> Pacotes de Diademas', 'packages', `id="shop-wallet-toggle" aria-expanded="${packagesOpen}" aria-controls="shop-packages"`)}</div></header>

          <section id="shop-packages" class="shop-packages" aria-label="Pacotes de Diademas" ${packagesOpen ? '' : 'hidden'}><div class="shop-detail-top"><h2>Pacotes de Diademas</h2>${button('Fechar', 'close-packages')}</div><div class="shop-package-grid">${catalog.diademPackages.map(pack => `<div class="shop-package"><strong>${number(pack.base + pack.bonus)}</strong><small>${pack.bonus ? `${number(pack.base)} + ${number(pack.bonus)} de bônus` : 'Diademas'}</small><span>${money(pack.priceCents)}</span></div>`).join('')}</div><p class="shop-note">Prévia dos pacotes. A compra está prevista para o site.</p></section>

          <nav class="shop-tabs" role="tablist" aria-label="Categorias da loja">${categories.map(([id, label]) => `<button type="button" role="tab" id="shop-tab-${id}" class="shop-tab" data-shop-tab="${id}" aria-controls="shop-${id}" aria-selected="${id === tab}" tabindex="${id === tab ? 0 : -1}">${label}</button>`).join('')}</nav>

          <section role="tabpanel" id="shop-support" aria-labelledby="shop-tab-support" ${tab === 'support' ? '' : 'hidden'}><div class="shop-section-head"><div><h2>Seu apoio. Uma nova jornada.</h2><p>${catalog.storefrontMode==='beta'?'Conheça o Apoiador Beta e suas recompensas.':'Escolha o nível de apoiador e compare os benefícios.'}</p></div><span class="shop-tag">${catalog.storefrontMode==='beta'?'Edição Beta':'4 níveis de apoiador'}</span></div>${betaCard()}<div class="shop-tiers" ${catalog.storefrontMode==='beta'?'hidden':''}>${catalog.supporters.map(supporterCard).join('')}</div><details class="shop-note" ${catalog.storefrontMode==='beta'?'hidden':''}><summary>Troca de classe e retenção de XP</summary><p>A troca de classe é gratuita até o nível 15. Acima disso, é necessário comprar um Ticket de Troca de Classe na loja. A troca zera o XP acumulado, exceto para apoiadores, que mantêm 25%, 50%, 75% ou 90% do XP total conforme o tier. O apoiador não dispensa o ticket.</p></details><details class="shop-note" ${catalog.storefrontMode==='beta'?'hidden':''}><summary>Casas: limite, acesso e IPTU</summary><p>Todos os jogadores podem ter 1 casa. Os Apoiadores III e IV aumentam esse limite em mais 1, permitindo ter até 2 casas enquanto o benefício estiver ativo. As casas são compradas separadamente.</p><p>Ao vencer o apoiador, você e seus convidados perdem acesso à casa extra. Você mantém o painel para pagar o IPTU e conservar a propriedade. A casa só entra em leilão por inadimplência, seguindo as regras das demais casas. Renovar o apoiador não paga o IPTU.</p></details><section id="shop-tier-detail" class="shop-detail" aria-live="polite" aria-label="Apoiador selecionado" hidden><div class="shop-eyebrow">Sua seleção</div><h2 id="shop-selected-title"></h2><p>Válido por 30 dias, vinculado à conta e utilizável em um personagem por vez. Renovação e upgrade reiniciam o período, sem acumular dias.</p><div class="shop-beneficiary"></div><div class="shop-detail-actions"><button type="button" class="shop-button" disabled>Vendas em breve</button>${button('Voltar à comparação', 'close-detail')}</div></section></section>

          <section role="tabpanel" id="shop-pass" aria-labelledby="shop-tab-pass" ${tab === 'pass' ? '' : 'hidden'}><div class="shop-pass"><div><div class="shop-eyebrow">Passe de Batalha</div><h2>Cada conquista faz a jornada avançar.</h2><p>Progrida pelo passe e desbloqueie recompensas ao longo da temporada.</p><div class="shop-pass-price"><strong>${number(catalog.battlePass.price)}</strong><span>Diademas</span></div><button type="button" class="shop-button" disabled>Temporada em breve</button></div><div class="shop-pass-reward"><span class="shop-reward-gem" aria-hidden="true">✦</span><span class="shop-eyebrow">Recupere ao progredir</span><strong>${number(catalog.battlePass.rewards)}</strong><p class="shop-reward-label">Diademas em recompensas</p><p>Guarde esse saldo para a compra do próximo passe.</p></div></div><div class="shop-pass-footer"><div>Uma jornada que continua.<p>Ao recuperar e guardar os ${number(catalog.battlePass.rewards)} Diademas, faltam mais ${number(catalog.battlePass.price - catalog.battlePass.rewards)} para um próximo passe de ${number(catalog.battlePass.price)}.</p></div></div><p class="shop-note">A temporada, os níveis e a trilha de recompensas serão anunciados.</p></section>

          <section role="tabpanel" id="shop-cosmetics" aria-labelledby="shop-tab-cosmetics" ${tab === 'cosmetics' ? '' : 'hidden'}><div class="shop-section-head"><div><h2>Uma identidade só sua.</h2><p>Personalize sua presença em Aetherius.</p></div></div><div class="shop-empty"><span class="shop-reward-gem" aria-hidden="true">✧</span><h2>Novas formas de se expressar</h2><p>A coleção de cosméticos está sendo preparada. Os itens disponíveis aparecerão aqui.</p><span class="shop-soon">Em breve</span></div></section>

        </div><footer class="shop-bottom"><span>Valores de referência · Vendas em breve</span><span>Catálogo ${escape(snapshot.catalogVersion)}</span></footer>`;

        updateSelection();

        const c=commerce();

        if(c){

          root.querySelector('.shop-heading').insertAdjacentHTML('afterend',commerceHtml());

          root.querySelector('.shop-balance strong').textContent=c.wallet?number(c.wallet.amount)+' Diademas':'— Diademas';

          root.querySelector('.shop-balance small').textContent=c.wallet?'Saldo oficial':'Consulta indisponível';

          const passButton=root.querySelector('.shop-pass .shop-button');

          passButton.textContent=c.offers.battlePass.available?'Comprar passe':'Temporada indisponível';

          passButton.disabled=catalog.storefrontMode!=='standard'||!c.offers.battlePass.available||busy||!!pending;

          passButton.dataset.action='buy-pass';

          if(c.passes.length)root.querySelector('#shop-pass').insertAdjacentHTML('beforeend',`<div class="shop-owned-passes">${c.passes.map(pass=>`<section class="shop-detail"><h2>Passe ${escape(pass.seasonId)}</h2><p>${pass.level===null?'Progresso indisponível':'Nível '+pass.level}</p><div class="shop-rewards">${pass.rewards.map(reward=>`<div><span>Nível ${reward.requiredLevel} · ${reward.amount} Diademas</span>${button(reward.claimed?'Resgatado':'Resgatar','claim',`data-season="${escape(pass.seasonId)}" data-reward="${escape(reward.id)}" ${reward.claimed||!pass.claimsOpen||pass.level===null||pass.level<reward.requiredLevel||busy||pending?'disabled':''}`)}</div>`).join('')}</div></section>`).join('')}</div>`);

          root.querySelector('.shop-bottom span').textContent=c.offers.beta?.available||c.offers.supporter.available||c.offers.battlePass.available?'Compras com Diademas':'Compras temporariamente indisponíveis';

          if(confirmation)root.querySelector('[aria-label="Confirmação da compra"]').scrollIntoView({block:'nearest'});

        }

      }

      async function load() {

        if (disposed || loading) return;

        const sequence = ++requestSequence;

        confirmation=null;

        loading = true; failed = false; render();

        try {

          const response = await context.request('shop', 'snapshot', {});

          if (disposed || context.signal.aborted || sequence !== requestSequence) return;

          snapshot = validate(response);

          if(commerce()){const c=commerce();beneficiaryId=c.supporter.active?(c.supporter.beneficiaryCharacterId||''):c.characters.length===1?c.characters[0].id:c.characters.some(v=>v.id===beneficiaryId)?beneficiaryId:'';restorePending();}

        } catch (_) {

          if (disposed || sequence !== requestSequence) return;

          snapshot = null; failed = true;

        } finally {

          if (!disposed && sequence === requestSequence) { loading = false; render(); }

        }

      }

      function complete(result){

        if(!pending||!result||result.requestId!==pending.payload.requestId||!integer(result.amount)||!integer(result.balance))throw Error('Resultado não confirmado. Consulte novamente.');

        remember(null);confirmation=null;notice=`${result.operation==='claim'?'Recompensa resgatada':'Compra confirmada'}: ${number(result.amount)} Diademas. Saldo: ${number(result.balance)}.`;noticeError=false;

      }

      async function sendPending(){

        if(disposed||busy||!pending)return;

        if(!['purchase','claim'].includes(pending.action)||!pending.payload?.requestId){notice='Solicitação anterior inválida. Contate a equipe antes de comprar.';noticeError=true;render();return;}

        busy=true;render();

        try{

          const response=await context.request('shop',pending.action,pending.payload);

          if(disposed)return;

          if(response?.ok===true)complete(response.data);

          else if(response?.ok===false){if(response.uncertain===false)remember(null);notice=String(response.error?.message||'Resultado não confirmado.');noticeError=true;}

          else throw Error('Resultado não confirmado.');

        }catch(_){if(!disposed){notice='Resultado ainda não confirmado. Consulte antes de comprar novamente.';noticeError=true;}}

        finally{busy=false;if(!disposed)await load();}

      }

      async function checkPending(){

        if(disposed||busy||!pending)return;busy=true;render();

        try{const response=await context.request('shop','status',{requestId:pending.payload.requestId});if(disposed)return;

          if(response?.ok&&response.data?.state==='committed')complete(response.data.result);

          else{notice='Ainda não há confirmação. Reenvie a mesma solicitação ou consulte novamente.';noticeError=true;}

        }catch(_){if(!disposed){notice='Consulta indisponível. A solicitação foi preservada.';noticeError=true;}}

        finally{busy=false;if(!disposed)await load();}

      }

      function start(action,payload){

        if(pending||busy)return;

        try{remember({action,payload:{requestId:crypto.randomUUID(),...payload}});confirmation=null;sendPending();}

        catch(_){notice='Não foi possível guardar a solicitação com segurança. Nenhum débito foi solicitado.';noticeError=true;render();}

      }


      function onClick(event) {

        if (disposed) return;

        const control = event.target.closest('button');

        if (!control || !root.contains(control) || control.disabled) return;

        if (control.dataset.shopTab) {

          tab = control.dataset.shopTab;

          context.navigate(routes[tab]);

          updateNavigation();

          return;

        }

        switch (control.dataset.action) {

          case 'refresh': if(!busy)load(); break;

          case 'status': checkPending(); break;

          case 'retry-operation': sendPending(); break;

          case 'buy-beta': {
            const beta = snapshot.catalog.betaSupporter;
            const c = commerce();
            if (snapshot.catalog.storefrontMode !== 'beta' || !c?.offers.beta?.available ||
                !c.wallet || c.wallet.amount < beta.price || busy || loading || pending || confirmation) return;
            confirmation = { productId: beta.id, label: beta.name, price: beta.price,
              terms: 'Aquisição única para esta conta. A mochila, o título, as comidas e as bebidas serão entregues após o lançamento.' };
            render();
            break;
          }
          case 'buy-supporter': {

            if(snapshot.catalog.storefrontMode!=='standard'||busy||loading||pending||selected===null)return;

            const offer=commerce().offers.supporter;

            const price=offer.prices?.[selected];if(!offer.available||!beneficiary()||!integer(price)||price<=0)return;

            confirmation={beneficiaryCharacterId:beneficiaryId,beneficiaryName:beneficiary().name,productId:'supporter:'+(selected+1),label:'Apoiador '+tiers[selected],price,

              terms:'30 dias a partir desta compra, por conta, um personagem por vez. O período anterior será substituído, sem acumular dias.'};

            render();break;

          }

          case 'buy-pass':
            if(snapshot.catalog.storefrontMode!=='standard')return;

            if(busy||loading||pending)return;

            confirmation={productId:'battle-pass',label:'Passe de Batalha',price:200,terms:'Válido para a temporada '+(commerce().offers.battlePass.season?.id||'')+'. Recompensas dependem da progressão.'};render();break;

          case 'cancel-purchase':confirmation=null;render();break;

          case 'confirm-purchase':if(confirmation&&!loading)start('purchase',{productId:confirmation.productId,offerVersion:commerce().offerVersion,...(confirmation.beneficiaryCharacterId?{beneficiaryCharacterId:confirmation.beneficiaryCharacterId}:{})});break;

          case 'claim':if(!loading)start('claim',{seasonId:control.dataset.season,rewardId:control.dataset.reward});break;


          case 'retry': load(); break;

          case 'packages':

          case 'close-packages': {

            packagesOpen = control.dataset.action === 'packages' ? !packagesOpen : false;

            root.querySelector('#shop-packages').hidden = !packagesOpen;

            root.querySelector('#shop-wallet-toggle').setAttribute('aria-expanded', String(packagesOpen));

            if (!packagesOpen) root.querySelector('#shop-wallet-toggle').focus();

            break;

          }

          case 'select':
            if(snapshot.catalog.storefrontMode!=='standard')return;

            selected = Number(control.dataset.tier);

            updateSelection();

            root.querySelector('#shop-tier-detail').scrollIntoView({ block: 'nearest' });

            root.querySelector('[data-action="close-detail"]').focus({ preventScroll: true });

            break;

          case 'close-detail': {

            const previous = selected;

            selected = null; updateSelection();

            root.querySelector(`[data-tier="${previous}"]`)?.focus();

            break;

          }

        }

      }

      function onChange(event){if(event.target.id!=='shop-beneficiary'||busy||pending||commerce()?.supporter.active)return;beneficiaryId=event.target.value;confirmation=null;render();root.querySelector('#shop-beneficiary')?.focus();}

      function onKey(event) {

        // TAB and ESC belong exclusively to the CORE/native input scope.

        const control = event.target.closest('[data-shop-tab]');

        if (!control || !root.contains(control)) return;

        const buttons = Array.from(root.querySelectorAll('[data-shop-tab]'));

        const index = buttons.indexOf(control);

        let next;

        if (event.key === 'ArrowRight') next = (index + 1) % buttons.length;

        if (event.key === 'ArrowLeft') next = (index + buttons.length - 1) % buttons.length;

        if (event.key === 'Home') next = 0;

        if (event.key === 'End') next = buttons.length - 1;

        if (next !== undefined) { event.preventDefault(); buttons[next].focus(); buttons[next].click(); }

      }

      function onRoute(event) {

        const next = Object.keys(routes).find(key => routes[key] === event.detail);

        if (disposed || !next) return;
        if (snapshot?.catalog.storefrontMode === 'beta' && next !== 'support') {
          context.navigate(routes.support);
          return;
        }
        tab = next;
        updateNavigation();

      }

      function dispose() {

        if (disposed) return;

        disposed = true; requestSequence += 1;

        root.removeEventListener('click', onClick);

        root.removeEventListener('change', onChange);

        root.removeEventListener('keydown', onKey);

        window.removeEventListener('aetherius-ui-route', onRoute);

        context.signal.removeEventListener('abort', dispose);

        shell?.classList.remove('is-shop-workspace');

        root.remove();

      }

      root.addEventListener('click', onClick);

      root.addEventListener('change', onChange);

      root.addEventListener('keydown', onKey);

      window.addEventListener('aetherius-ui-route', onRoute);

      context.signal.addEventListener('abort', dispose, { once: true });

      if (context.signal.aborted) dispose(); else load();

      return { unmount: dispose };

    }

  });

}());

