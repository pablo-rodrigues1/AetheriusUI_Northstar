// Dados de exemplo por módulo para o preview (não certificam comportamento no jogo).
// Cada entrada: title, route, styles, scripts (relativos a ui-core/), setup(window) e mount(window, raiz).

const context = (w, moduleId, route, respond) => {
  w.controller = new AbortController();
  return { moduleId, route, signal: w.controller.signal, subscribe: () => () => {}, request: async (_m, action, payload) => respond(action, payload) };
};

// Inventário, magias e favoritos são menus NATIVOS (SkyUI + Norden UI): não entram no preview CEF.
// Próximas entradas: class, party, house, shop, professions, supernatural, properties.

const setup = w => {
  w.AetheriusUI = { registerModule(module) { w.previewModule = module; return () => {}; }, nativeFocusChanged() {} };
};
const classMenu = {
  title: 'CLASSE', route: '/class', styles: ['modules/class/class-module.css'],
  scripts: ['modules/class/data.js', 'modules/class/class-module.js'], setup,
  mount: async (w, root) => {
    const player = {classId:null, className:null, playerName:'Aventureiro', level:1, hasWinterholdKeyword:true,
      unspentAttributePoints:0, currentXp:0, nextLevelXp:100, classManagedByStaff:false};
    w.previewModule.mount(root, context(w,'class','/class', () => ({player})));
    await new Promise(resolve => setTimeout(resolve, 100));
  }
};
export { classMenu as class };
export const supernatural = {
  title: 'SOBRENATURAL', route: '/supernatural', styles: ['modules/supernatural/supernatural-module.css'],
  scripts: ['modules/supernatural/supernatural-data.js','modules/supernatural/icons.js','modules/supernatural/supernatural-module.js'], setup,
  mount: async (w, root) => {
    const state = {curse:'vampire',revision:1,xpTotal:20000,since:'2026-11-01',disciplines:[],vertente:null,canChoose:true,grantId:'preview'};
    w.previewModule.mount(root, context(w,'supernatural','/supernatural', () => ({state})));
    await new Promise(resolve => setTimeout(resolve, 100));
  }
};

export const class_detail = {
  ...classMenu,
  mount: async (w, root) => {
    const player = {classId:'berserker',className:'Berserker',playerName:'Aventureiro',level:20,
      hasWinterholdKeyword:true,unspentAttributePoints:15,currentXp:200,nextLevelXp:500,
      dailyXpGained:0,dailyXpCap:1000,classManagedByStaff:false,
      baseAttributes:{health:100,magicka:100,stamina:100},allocatedHealth:0,allocatedMagicka:0,allocatedStamina:0};
    w.previewModule.mount(root, context(w,'class','/class', () => ({player})));
    await new Promise(resolve => setTimeout(resolve, 100));
  }
};
// Proposta visual: as fontes atuais não fornecem mídias; os cartões não simulam animações reais.
export const class_proposta = {
  title:'CLASSE · PROPOSTA', route:'/class', styles:[], scripts:['modules/class/data.js'], setup,
  mount: async (w, root) => {
    const cls=w.AETHERIUS_CLASSES.berserker;
    const safe=value=>String(value??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    root.innerHTML=`<style>.proposal{color:#dedede;font-family:Sovngarde,serif;padding:16px}.proposal-grid{display:grid;grid-template-columns:minmax(250px,28%) 1fr;gap:28px}.proposal-aside,.proposal-stage{border:1px solid #ffffff29;background:#ffffff08;padding:16px}.proposal h2{font-size:28px}.proposal-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.proposal-stage{min-height:135px}.proposal-stage h3{margin:0 0 8px}.proposal-stage p{margin:5px 0;color:#a5a5a5}.proposal-slot{border:1px solid #ffffff29;padding:7px;color:#a5a5a5;font-size:12px}.proposal-note{color:#c9a45a}</style><div class="proposal"><div class="proposal-grid"><aside class="proposal-aside"><small>PROPOSTA · NÃO IMPLEMENTADA</small><h2>${safe(cls.name)}</h2><p>${safe(cls.description)}</p><p>INFORMAÇÕES E PROGRESSÃO</p><p>Os dados e ações continuam no servidor.</p><p class="proposal-note">O pacote analisado não contém vídeos ou GIFs de habilidades.</p></aside><main><h2>MARCOS E PRÉVIAS</h2><p>Uma grade na mesma tela · mídia a confirmar</p><div class="proposal-list">${cls.stages.map(stage=>`<article class="proposal-stage"><h3>NÍVEL ${safe(stage.level)}</h3><div class="proposal-slot">ÁREA DE MÍDIA · SEM FONTE NO OFICIAL</div><p>${safe(stage.skills || 'Mantém os patamares anteriores.')}</p></article>`).join('')}</div></main></div></div>`;
  }
};

// Tela única da classe com dados realistas: grimório cheio, pontos a distribuir e cansaço parcial.
export const class_limpo = {
  ...classMenu,
  mount: async (w, root) => {
    const player = {classId:'invocador',className:'Invocador',playerName:'Aventureiro',level:22,
      hasWinterholdKeyword:true,unspentAttributePoints:30,currentXp:3480,nextLevelXp:5200,
      dailyXpGained:640,dailyXpCap:1000,isFatigued:false,classManagedByStaff:false,
      baseAttributes:{health:100,magicka:100,stamina:100},allocatedHealth:60,allocatedMagicka:150,allocatedStamina:45};
    w.previewModule.mount(root, context(w,'class','/class', () => ({player})));
    await new Promise(resolve => setTimeout(resolve, 100));
    root.querySelector('[data-action="step"][data-key="magicka"][data-delta="5"]')?.click();
    root.querySelector('.class-spells button')?.click();
  }
};

// Bruxa no primeiro estágio com a vertente ainda por escolher (canChoose).
export const supernatural_vertente = {
  ...supernatural,
  mount: async (w, root) => {
    const state = {curse:'witch',revision:1,xpTotal:12000,since:'2026-11-10',disciplines:[],vertente:null,canChoose:true,grantId:'preview'};
    w.previewModule.mount(root, context(w,'supernatural','/supernatural', () => ({state})));
    await new Promise(resolve => setTimeout(resolve, 100));
  }
};

// Inspeção de outra classe (modo de escolha): fatos com ícones e marco com cinco benefícios.
export const class_inspecao = {
  ...classMenu,
  mount: async (w, root) => {
    const player = {classId:null,className:null,playerName:'Aventureiro',level:1,hasWinterholdKeyword:true,
      unspentAttributePoints:0,currentXp:0,nextLevelXp:100,classManagedByStaff:false};
    w.previewModule.mount(root, context(w,'class','/class', () => ({player})));
    await new Promise(resolve => setTimeout(resolve, 100));
    root.querySelector('[data-select="anti_mago"]')?.click();
  }
};

// Casas (28/11): sem Casa e como Rei de uma Casa Maior.
const houseFixture = model => ({
  title: 'CASAS', route: '/house', styles: ['modules/house/house-module.css'],
  scripts: ['modules/house/house-render.js', 'modules/house/house-module.js'], setup,
  mount: async (w, root) => {
    w.document.getElementById('aetherius-shell')?.classList.add('is-workspace');
    // No jogo a .module-content ocupa a moldura; no preview ela precisa de altura explícita.
    root.closest('.module-content').style.height = '100%';
    w.previewModule.mount(root, context(w, 'house', '/house', () => ({ ok: true, model })));
    await new Promise(resolve => setTimeout(resolve, 300));
  }
});
const territories = ['haafingar','hjaalmarch','pale','winterhold','reach','whiterun','eastmarch','falkreath','rift']
  .map((id, i) => ({ id, name: id, capital: ['Solitude','Morthal','Dawnstar','Winterhold','Markarth','Whiterun','Windhelm','Falkreath','Riften'][i], towns: [] }));
export const house = houseFixture({ open: true, self: 900001, house: null, territories, memberNames: {} });
const perms = new Proxy({}, { get: () => true });
export const house_rei = houseFixture({ open: true, self: 900001, territories,
  memberNames: { 900001: 'Balgruuf', 900002: 'Proventus', 900003: 'Irileth', 900004: 'Hrongar' },
  house: { id: 'h1', name: 'Casa Balgruuf', kind: 'major', hold: 'whiterun', city: 'Whiterun', leader: 900001, hand: 900002,
    commander: 900003, taxCollector: null, membership: 'member', permissions: perms, dailyFee: 1, treasuryBalance: 12500,
    guardPayroll: 0, collectorCanWithdraw: false, collectorCanSetBankFee: false, floor: 0,
    members: [{ profile: 900001, role: null }, { profile: 900002, role: null }, { profile: 900004, role: 'r1' }],
    roles: [{ id: 'r1', name: 'Conselheiro' }], guards: [{ profile: 900003, role: null, salary: 0 }], guardRoles: [], territoryHouses: [], recordLog: [] } });

// Sobrenatural sem maldição (28/11): paleta Norden.
export const supernatural_neutro = {
  ...supernatural,
  mount: async (w, root) => {
    const state = {curse:null,revision:1,xpTotal:0,since:'',disciplines:[],vertente:null,canChoose:false,grantId:null};
    w.previewModule.mount(root, context(w,'supernatural','/supernatural', () => ({state})));
    await new Promise(resolve => setTimeout(resolve, 100));
  }
};

// Painel real com transporte fictício: nove governos e histórico para inspeção visual.
const governments = detail => ({
  title:'GOVERNOS', route:'/admin', styles:['/client/admin-panel/admin.css'], scripts:['/client/admin-panel/app.js'],
  setup(w) {
    const names=['Haafingar','Whiterun','Eastmarch','The Rift','The Reach','Hjaalmarch','The Pale','Winterhold','Falkreath'];
    const cities=['Solitude','Whiterun','Windhelm','Riften','Markarth','Morthal','Dawnstar','Winterhold','Falkreath'];
    const territories=names.map((name,i)=>({id:'hold'+i,name,capital:cities[i]}));
    const data={revision:1,territories,players:[{name:'Aventureiro',profile:900001}],cities:cities.map((city,i)=>({id:'city'+i,city,hold:'hold'+i,houseId:'house'+i,king:i===0?{name:'Rei Exemplo',profile:900002}:null,history:i===0?[{at:'2026-11-01T12:00:00Z',by:{name:'Staff'},text:'Nomeação registrada para demonstração.'}]:[],links:{bank:null,residences:{connected:true},castle:null}})),political:{holds:territories.map(t=>({id:t.id,owner:t.id})),wars:[]}};
    w.AetheriusAdminDemo={send(message,receive){const result=message.type==='open'?{operator:{name:'Staff',role:'superadmin'},actions:[],items:[],players:{rows:[],total:0,page:1},resources:[],jarlAdmin:true,access:{readOnly:false}}:data;setTimeout(()=>receive({version:1,requestId:message.requestId,status:'succeeded',data:result}),0);}};
  },
  async mount(w) {
    const delay=()=>new Promise(r=>setTimeout(r,150)); await delay();
    [...w.document.querySelectorAll('button')].find(b=>b.textContent.includes('Administração'))?.click(); await delay();
    [...w.document.querySelectorAll('button')].find(b=>b.textContent.includes('Governos das cidades'))?.click(); await delay();
    if(detail==='detail') [...w.document.querySelectorAll('button')].find(b=>b.textContent.includes('Administrar Solitude'))?.click();
    if(detail==='domains') [...w.document.querySelectorAll('button')].find(b=>b.textContent==='Domínios')?.click();
    await delay();
  }
});
export const governos = governments('list');
export const governos_rei = governments('detail');
export const governos_dominios = governments('domains');

// Prévia da oficina aberta a partir de uma escolha no menu nativo.
export const profissao_receita = {
  title: 'PROFISSÕES', route: '/professions/blacksmith-workshop',
  styles: ['modules/professions/professions-module.css'],
  scripts: ['modules/professions/professions-module.js'], setup,
  mount: async (w, root) => {
    w.__aetheriusWorkshopPendingRecipe = 'preview.iron-sword';
    w.previewModule.mount(root, context(w, 'professions', '/professions/blacksmith-workshop', () => ({
      ok: true, workshopId: 'preview', profession: {rank:'novice', xp: 120}, forge: null,
      recipes: [{id:'preview.iron-sword', name:'Espada de Ferro', description:'Uma lâmina simples e resistente.', requiredRank:'novice', hasIngredients:true,
        materials:[{name:'Lingote de Ferro', count:3, owned:8}, {name:'Tiras de Couro', count:1, owned:4}], output:{name:'Espada de Ferro',count:1}}]
    })));
    await new Promise(resolve => setTimeout(resolve, 100));
  }
};

// Receitas fictícias por profissão, para conferir a apresentação sem lista.
const singleRecipePreview = (profession, name, materials) => ({
  title:'PROFISSÕES', route:'/professions/'+profession+'-workshop',
  styles:['modules/professions/professions-module.css'], scripts:['modules/professions/professions-module.js'], setup,
  async mount(w, root) {
    const id='preview.'+profession; w.__aetheriusWorkshopPendingRecipe=id;
    w.previewModule.mount(root, context(w,'professions','/professions/'+profession+'-workshop', () => ({
      ok:true, workshopId:'preview', profession:{rank:'novice',xp:120}, forge:null, workflow:null, equipmentRecipes:[],
      recipes:[{id,name,requiredRank:'novice',hasIngredients:true,materials:materials.map(name=>({name,count:1,owned:4})),output:{name,count:1}}]
    })));
    await new Promise(resolve => setTimeout(resolve,100));
  }
});
export const receita_artifice=singleRecipePreview('artificer','Anel de Prata',['Lingote de Prata']);
export const receita_curtidor=singleRecipePreview('tanner','Couro',['Pele']);
export const receita_alfaiate=singleRecipePreview('tailor','Traje Simples',['Linho']);
export const receita_cozinheiro=singleRecipePreview('cook','Ensopado',['Carne','Sal']);
