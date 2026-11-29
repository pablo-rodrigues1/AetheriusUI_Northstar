(function () {
  'use strict';
  const ui = window.AetheriusUI;
  if (!ui) throw new Error('PROFISSÕES requer Aetherius UI Core 1.x.');
  // Northstar: receita escolhida no menu de criação nativo (shell → __aetheriusWorkshopPendingRecipe).
  function takePendingRecipe() {
    const id = window.__aetheriusWorkshopPendingRecipe;
    window.__aetheriusWorkshopPendingRecipe = null;
    return typeof id === 'string' && id ? id : null;
  }

  const professions = [
    ['alchemist', 'Alquimista', 'Poções e preparados', 'Estuda ingredientes e combina suas propriedades para criar poções, venenos e preparados úteis em viagem ou combate.', ['Poções de cura', 'Resistências', 'Venenos']],
    ['blacksmith', 'Ferreiro', 'Metal e armaduras', 'Trabalha metais na forja para produzir e aprimorar armas, armaduras e ferramentas.', ['Armas de ferro', 'Armaduras', 'Picaretas']],
    ['cook', 'Cozinheiro', 'Refeições e provisões', 'Transforma carnes, peixes e colheitas em refeições e provisões para a jornada.', ['Carnes assadas', 'Pratos de peixe', 'Pães e refeições']],
    ['enchanter', 'Encantador', 'Encantamentos', 'Usa gemas de alma e conhecimento arcano para imbuir armas e vestimentas com efeitos mágicos.', ['Armas encantadas', 'Vestimentas mágicas', 'Gemas de alma']],
    ['tanner', 'Curtidor', 'Couro e peles', 'Prepara peles e couro e transforma esses materiais em peças de vestuário e equipamento.', ['Couro', 'Tiras de couro', 'Armaduras de couro']],
    ['tailor', 'Alfaiate', 'Tecidos e vestimentas', 'Costura roupas e vestimentas a partir de tecidos e materiais têxteis.', ['Roupas', 'Botas', 'Capuzes e túnicas']],
    ['artificer', 'Artífice', 'Artefatos e mecanismos', 'Reúne componentes raros e mecanismos para montar joias, dispositivos e artefatos.', ['Joias', 'Peças dwemer', 'Dispositivos']],
    ['miner', 'Minerador', 'Minérios e pedras', 'Extrai recursos de veios catalogados. Cada ponto tem estoque e recuperação controlados pelo servidor.', ['Minério de ferro', 'Coríndon', 'Prata e ouro']],
    ['herbalist', 'Herbalista', 'Ervas e plantas', 'Coleta plantas e fungos; sua experiência no ofício pode render ingredientes adicionais durante a colheita.', ['Fly Amanita', 'Swamp Fungal Pod', 'Ervas e flores']],
    ['farmer', 'Fazendeiro', 'Cultivo e colheita', 'Cuida das plantações e colhe recursos agrícolas usando as Ferramentas de Fazendeiro.', ['Trigo', 'Colheitas', 'Provisões']],
    ['hunter', 'Caçador', 'Rastros e caça', 'Rastreia espécies catalogadas e processa suas carcaças para aproveitar recursos liberados pelo seu grau.', ['Carne', 'Peles', 'Chifres e outros recursos']]
  ];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  function disposable(fn) {
    let done = false;
    const dispose = () => { if (done) return; done = true; fn(); };
    dispose.unmount = dispose;
    return dispose;
  }
  const errors = {
    FEATURE_NOT_WRITABLE: 'A seleção está em modo somente leitura neste servidor.',
    CANARY_INELIGIBLE: 'Este personagem ainda não está incluído no teste local.',
    SPECIALIZATION_ALREADY_CHOSEN: 'Use Trocar de profissão para substituir a especialização atual.',
    CAREER_NOT_ACTIVE: 'Sua profissão está suspensa pela staff; a troca não está disponível.',
    CAREER_NOT_SELECTED: 'Escolha uma profissão antes de solicitar a troca.',
    PROFESSION_UNCHANGED: 'Escolha uma profissão diferente da atual.',
    OPERATION_PENDING: 'Aguarde a conclusão da atividade pendente antes de trocar de profissão.',
    REVISION_CONFLICT: 'O estado mudou. Atualize a tela e tente novamente.',
    CATALOG_NOT_READY: 'O catálogo desta versão ainda não foi liberado.',
    PROFESSION_DISABLED: 'Essa especialização está desativada nesta versão.',
    PROFESSION_NOT_IN_RELEASE: 'Essa especialização ainda não tem atividades disponíveis nesta versão.',
    IDENTITY_MISMATCH: 'Não foi possível confirmar o vínculo deste personagem.',
    INVALID_REQUEST: 'A solicitação não passou pela validação do servidor.',
    LEGACY_WRITER_ENABLED: 'A escrita anterior de profissões ainda está habilitada.',
    INTERNAL_ERROR: 'O servidor não conseguiu carregar as profissões.'
  };
  function requestId() {
    const value = window.crypto?.randomUUID?.();
    return 'profession-' + (value || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
  }

  // Presentation copy for the profession hall. Rules mirror integration/executors/PROFESSION_MATRIX.md;
  // the server remains the authority for availability, rank, XP and Vigor.
  const defaultRankThresholds = { novice: 0, apprentice: 500, adept: 1500, expert: 3500, master: 6000 };
  const professionGroups = [
    ['coleta', 'COLETA', 'I', 'O que a terra oferece'],
    ['oficio', 'FORJA E OFÍCIO', 'II', 'Matéria-prima transformada'],
    ['artes', 'ARTES SUTIS', 'III', 'Sabores, essências e magia']
  ];
  const noviceGather = ['Coleta universal', 'Qualquer personagem coleta no grau Novato; só quem segue o ofício ganha XP.'];
  const professionLore = {
    miner: { group: 'coleta', motto: 'O que a montanha guarda', specialties: 'Picareta · Veios · Minérios e gemas', tool: 'Picareta', factIcon: 'blacksmith', masterBlocked: true,
      release: 'No teste local: veios de Ferro, Coríndon, Prata e Ouro.',
      activities: [['Minerar um veio', 'Cada veio tem estoque próprio, compartilhado por quem minera ali, e se recupera com o tempo.'], ['Ciclos de extração', 'Cada ciclo consome Vigor e entrega minério conforme o grau.']],
      ranks: [[noviceGather, ['Ferro', '1 minério e 1 carvão por ciclo.']], [['Gemas comuns', '1% de chance de gema comum por ciclo.']], [['Coríndon e Prata', 'Novos veios liberados.'], ['Gemas comuns', 'Chance sobe para 2%.']], [['Ouro', 'Veios de ouro liberados.'], ['Gemas comuns', 'Chance sobe para 3%.']], [['Maestria', 'Grau Mestre bloqueado nesta versão.']]] },
    herbalist: { group: 'coleta', motto: 'O saber das raízes', specialties: 'Satchel · Plantas · Fungos e flores', tool: 'Bolsa de herbalista (Satchel)', factIcon: 'alchemist', masterBlocked: false,
      release: 'No teste local: 19 plantas mapeadas, ciclo confirmado no jogo.',
      activities: [['Colher uma planta', 'Sessões de 60 segundos; cada ponto de coleta tem capacidade e recuperação de 72 horas.'], ['Colheita guiada', 'Substitui a colheita comum do jogo, sem duplicar ingredientes.']],
      ranks: [[noviceGather, ['Colheita simples', '1 ingrediente-base por ciclo.']], [['Mãos treinadas', '2 ingredientes-base por ciclo.']], [['Olhar alquímico', '10% de chance de ingrediente alquímico adicional.']], [['Colheita rica', 'A chance de ingrediente adicional sobe para 20%.']], [['Abundância', '20% de chance de duplicar a colheita.']]] },
    farmer: { group: 'coleta', motto: 'O ciclo das estações', specialties: 'Ferramentas · Plantações · Colheitas', tool: 'Ferramentas de Fazendeiro', factIcon: 'cook', masterBlocked: false,
      release: 'No teste local: 12 pontos de trigo em Loreius e Battle-Born.',
      activities: [['Colher uma plantação', 'Exige as Ferramentas de Fazendeiro no inventário; não precisa equipar.'], ['Estoque por fazenda', 'Cada local tem capacidade, rotação e recuperação próprias.']],
      ranks: [[noviceGather, ['Uma rolagem', '1 rolagem de colheita por ciclo.']], [['Duas rolagens', '2 rolagens por ciclo.']], [['Três rolagens', '3 rolagens por ciclo.']], [['Fartura', '10% de chance de duplicar cada rolagem.']], [['Celeiro cheio', '20% de chance de duplicar cada rolagem.']]] },
    hunter: { group: 'coleta', motto: 'O rastro na neve', specialties: 'Rastros · Carcaças · Carne, peles e troféus', tool: 'Nenhuma', factIcon: 'tanner', masterBlocked: false,
      release: 'No teste local: 18 grupos e 50 formas de animais mapeados.',
      activities: [['Processar uma carcaça', 'Cada abate é processado uma única vez, por qualquer caçador.'], ['Saque do ofício', 'Substitui o saque comum nas espécies mapeadas, entregando só o que o grau libera.']],
      ranks: [[noviceGather, ['Carne', 'Recolhe a carne do animal.']], [['Peles', 'Passa a recolher a pele.']], [['Partes raras', 'Ingredientes próprios de cada espécie.']], [['Aproveitamento total', 'Dobra as categorias já liberadas.']], [['Mestre caçador', '20% de chance de duplicar o processamento.']]] },
    blacksmith: { group: 'oficio', motto: 'O aço que não se curva', specialties: 'Forja · Armas · Armaduras e ferramentas', tool: 'Forja', factIcon: 'miner', masterBlocked: true,
      release: 'No teste local: 27 receitas revisadas na forja.',
      activities: [['Forjar uma peça', 'Aquecer, derreter, moldar e resfriar, com acertos de tempo em cada etapa.'], ['Receitas do ofício', 'Os graus liberam materiais; nada vem de perks comuns do jogo.']],
      ranks: [[['Ferro e couro', 'Receitas básicas da forja.']], [['Preservação', '10% de chance de preservar material em receitas elegíveis.'], ['Aço', 'Novas receitas de aço.']], [['Ligas élficas', 'Receitas de grau Adepto.']], [['Obras de guilda', 'Receitas de Especialista; algumas exigem associação.']], [['Maestria', 'Grau Mestre bloqueado nesta versão.']]] },
    tanner: { group: 'oficio', motto: 'O couro que protege', specialties: 'Peles · Couro · Armaduras leves', tool: 'Mesa de curtimento', factIcon: 'hunter', masterBlocked: true,
      release: 'No teste local: 33 receitas, de processamento e de equipamento.',
      activities: [['Curtir peles', '3 peles viram 1 couro; tiras de couro a partir do couro.'], ['Montar equipamento', 'Preparar a mesa, traçar o molde, costurar e dar acabamento.']],
      ranks: [[['Processamento', 'Converter peles em couro e tiras.'], ['Peças de pele', 'Conjunto de pele pura: 15 couros e 5 peles brutas.']], [['Preservação', '10% de chance de preservar material.'], ['Couro comum', 'Conjuntos de couro: 30 couros.']], [['Couro refinado', 'Receitas de grau Adepto.']], [['Peças élficas', 'Aguardam orçamento aprovado.']], [['Maestria', 'Grau Mestre bloqueado nesta versão.']]] },
    tailor: { group: 'oficio', motto: 'O fio e a forma', specialties: 'Tecidos · Roupas · Túnicas e capuzes', tool: 'Mesa de curtimento (Tanning Rack)', factIcon: 'tanner', masterBlocked: false,
      release: 'Catálogo integrado: vestimentas, capas e acessórios.',
      activities: [['Costurar uma peça', 'Usa o Tanning Rack (compartilhado com o Curtidor); a lista é filtrada pelo ofício.'], ['Custos próprios', 'Os materiais seguem o catálogo do ofício.']],
      ranks: [[['Roupas simples', 'Vestimentas comuns e botas.']], [['Peças finas', 'Receitas de grau Aprendiz.']], [['Vestes de mago', 'Túnicas e capuzes de grau Adepto.']], [['Alta costura', 'Receitas de Especialista.']], [['Mestre alfaiate', '20% de chance de preservar material.']]] },
    artificer: { group: 'oficio', motto: 'Engrenagem e joia', specialties: 'Joias · Peças dwemer · Dispositivos', tool: 'Bancadas variadas', factIcon: 'miner', masterBlocked: false,
      release: 'No teste local: 25 receitas.',
      activities: [['Montar um artefato', 'A receita indica a bancada; a lista é filtrada pelo ofício e pela bancada usada.'], ['Componentes raros', 'Metais nobres, gemas e sucata dwemer.']],
      ranks: [[['Joias simples', 'Anéis e colares básicos.']], [['Gemas engastadas', 'Joias com pedras preciosas.']], [['Mecanismos', 'Peças e dispositivos dwemer.']], [['Artefatos', 'Receitas de Especialista.']], [['Mestre artífice', '20% de chance de preservar ingrediente.']]] },
    alchemist: { group: 'artes', motto: 'A essência das coisas', specialties: 'Ingredientes · Poções · Pesquisas', tool: 'Laboratório ou Kit Portátil', factIcon: 'herbalist', masterBlocked: false,
      release: 'Integrado ao sistema de profissões: poções, venenos, toxicidade, pesquisa alquímica e perks do ofício.',
      activities: [['Preparar misturas', 'Combinar ingredientes na bancada ou Kit Portátil, equilibrar solventes e frascos cristalizados.'], ['Pesquisa alquímica', 'Analisar amostras no aparato de pesquisa para revelar novos efeitos e redigir manuscritos.']],
      ranks: [[['Base de alquimia', 'Preparo de poções e venenos de 1º grau no laboratório.']], [['Estabilizar', 'Mistura controlada de dois efeitos, restaurações mais fortes e controle básico de toxicidade.']], [['Misturas avançadas', 'Poções e venenos mais potentes; pesquisa básica até o Tier 3.']], [['Especialização', 'Purificar, Concentrar, assinatura autoral em frascos e melhor rendimento de ingredientes.']], [['Maestria', 'Produção dobrada sem gastar frascos extras e fórmulas de grau Mestre.']]] },
    enchanter: { group: 'artes', motto: 'A alma presa na pedra', specialties: 'Gemas de alma · Armas · Vestes mágicas', tool: 'Altar de encantamento', factIcon: 'artificer', masterBlocked: false,
      release: 'Bloqueada nesta versão: a integração de encantamentos ainda será definida.',
      activities: [['Encantar itens', 'Imbuir armas e vestimentas com gemas de alma.'], ['Em definição', 'O papel dos perks comuns do jogo ainda será decidido.']],
      ranks: [[['Em definição', 'Desbloqueios por grau ainda não aprovados.']], [['Em definição', 'Desbloqueios por grau ainda não aprovados.']], [['Em definição', 'Desbloqueios por grau ainda não aprovados.']], [['Em definição', 'Desbloqueios por grau ainda não aprovados.']], [['Em definição', 'Desbloqueios por grau ainda não aprovados.']]] },
    cook: { group: 'artes', motto: 'O fogo que alimenta', specialties: 'Carnes · Peixes · Pães e bebidas', tool: 'Panela ou forno', factIcon: 'farmer', masterBlocked: false,
      release: 'No teste local: 109 receitas culinárias.',
      activities: [['Preparar uma receita', 'Selecionar a receita na bancada e conferir os ingredientes.'], ['Provisões', 'Refeições e bebidas para a jornada.']],
      ranks: [[['Cozinha simples', '82 receitas de grau Novato.']], [['Pratos regionais', 'Receitas de grau Aprendiz.']], [['Mesa farta', 'Receitas de grau Adepto.']], [['Economia', '20% de chance de preservar ingrediente comum.']], [['Banquete', 'Pode dobrar porções elegíveis, exceto Skooma.']]] }
  };
  const professionIcon = id => `<img src="./modules/professions/assets/icons/${esc(id)}.svg" alt="" class="hall-icon">`;
  const insigniaIcon = id => `<img src="./modules/professions/assets/ui/${esc(id)}.svg" alt="" class="hall-icon hall-insignia">`;
  const hallOrnament = '<svg class="hall-ornament" viewBox="0 0 320 24" aria-hidden="true"><path d="M0 12h129l11-5 10 5-10 5-11-5m22 0 9-9 9 9-9 9-9-9m18 0h22l11-5 10 5-10 5-11-5h118"/><path d="M154 12l6-6 6 6-6 6z"/></svg>';
  const hallMedallion = id => `<div class="hall-medallion" aria-hidden="true"><svg viewBox="0 0 200 200"><path d="M100 8 174 48 187 133 100 192 13 133 26 48Z M100 17 167 54 178 129 100 182 22 129 33 54Z"/><path d="M48 33 37 26 27 34 M152 33 163 26 173 34 M10 86 5 98 11 111 M190 86 195 98 189 111 M61 172 65 184 79 187 M139 172 135 184 121 187"/><path d="M100 3v18 M100 179v18 M3 100h17 M180 100h17"/></svg>${professionIcon(id)}<span class="hall-medallion-spark"></span></div>`;

  const materialNames = {
    DeerHide: 'Pele de cervo', CowHide: 'Pele bovina', GoatHide: 'Pele de cabra', WolfPelt: 'Pele de lobo',
    FoxPelt: 'Pele de raposa', FoxPeltSnow: 'Pele de raposa-das-neves', HorseHide: 'Pele de cavalo',
    SabreCatSnowPelt: 'Pele de gato-dente-de-sabre-das-neves', SabreCatPelt: 'Pele de gato-dente-de-sabre',
    BearSnowPelt: 'Pele de urso-das-neves', BearCavePelt: 'Pele de urso-das-cavernas', BearPelt: 'Pele de urso',
    WolfIcePelt: 'Pele de lobo-do-gelo', Leather01: 'Couro', LeatherStrips: 'Tiras de couro'
  };

  const workshopRanks = {
    novice: 'Novato', apprentice: 'Aprendiz', adept: 'Adepto', expert: 'Especialista', master: 'Mestre'
  };
  const workshopRankIds = Object.keys(workshopRanks);
  const workshopStations = {
    tanner: { title: 'Mesa de curtimento', icon: '✧', task: 'Processamento de materiais' },
    blacksmith: { title: 'Bancada de forja', icon: '⚒︎', task: 'Forja' },
    cook: { title: 'Panela e fogo', icon: '♨︎', task: 'Preparo culinário' },
    tailor: { title: 'Mesa de Curtimento (Alfaiate)', icon: '✂︎', task: 'Costura' },
    artificer: { title: 'Bancada de artífice', icon: '⚙︎', task: 'Montagem de artefato' }
  };
  const rankName = id => workshopRankIds.includes(id) ? workshopRanks[id] : '—';
  const recipeRank = recipe => recipe?.requiredRank || 'novice';
  const isRankLocked = (recipe, rank) => workshopRankIds.indexOf(recipeRank(recipe)) < 0
    || workshopRankIds.indexOf(rank) < workshopRankIds.indexOf(recipeRank(recipe));

  // Workshop copy per craft. Both minigame families share one protocol; only what the player reads changes.
  // Precision (prepare → trace → rhythm → finish): Tanner, Tailor, Artificer. Forge (four timed strikes): Blacksmith, Cook.
  const precisionProfiles = {
    tanner: {
      api: { snapshot: 'tannerWorkshopSnapshot', begin: 'tannerWorkshopBegin', advance: 'tannerWorkshopAdvance', input: 'tannerWorkshopInput', craft: 'tannerWorkshopCraft' },
      stages: [['PREPARE_TABLE', 'Preparar a mesa', '⊓'], ['BUILD_MOLD', 'Traçar o molde', '◇'], ['SEW', 'Costurar a peça', '⟋'], ['FINISH', 'Fazer o acabamento', '✦']],
      needsWorkflow: recipe => recipe?.recipeCategory === 'equipment',
      art: stage => stage,
      idle: ['Prepare a mesa', 'Trace o molde, costure a peça e faça o acabamento.', 'Iniciar Fabricação'],
      prepare: ['Tenha pelo menos 2 tiras de couro no inventário para traçar o molde.', 'PREPARAR A MESA'],
      trace: ['TRACE O MOLDE', 'Segure o botão do mouse e siga o contorno.', 'Molde de couro para traçar', 'VALIDAR MOLDE', 'LIMPAR TRAÇADO'],
      rhythm: ['COSTURA · PONTO', 'Clique quando o marcador atravessar a faixa verde. Há 2,25 segundos para cada ponto.', 'MARCAR PONTO', 'Sem perda de material ao reiniciar a costura'],
      finish: ['RETOQUES FINAIS', 'Pressione Espaço ou clique quando o marcador passar pela faixa verde. Se errar, esta etapa pode ser repetida sem custo.', 'PRESSIONE ESPAÇO OU CLIQUE'],
      ready: 'Confirme a produção para consumir os materiais e receber a peça.',
      extra: ['Molde', '2 tiras de couro para iniciar'],
      fallback: 'Interaja novamente com a mesa de curtimento.'
    },
    tailor: {
      api: { snapshot: 'craftingWorkshopSnapshot', begin: 'craftingWorkshopBegin', advance: 'craftingWorkshopAdvance', input: 'craftingWorkshopInput', craft: 'craftingWorkshopCraft' },
      stages: [['SPREAD_CLOTH', 'Estender o tecido', '▭'], ['MARK_PATTERN', 'Riscar o molde', '✎'], ['STITCH_SEAMS', 'Costurar as costuras', '⟋'], ['HEM', 'Fazer a bainha', '✦']],
      needsWorkflow: () => true,
      art: () => 'tailor',
      idle: ['Estenda o tecido', 'Risque o molde no linho, costure as partes e faça a bainha.', 'Iniciar Costura'],
      prepare: ['Tenha pelo menos 2 panos de linho no inventário para riscar o molde.', 'ESTENDER O TECIDO'],
      trace: ['RISQUE O MOLDE', 'Segure o botão do mouse e siga o contorno da peça.', 'Molde de roupa para riscar', 'CONFIRMAR MOLDE', 'APAGAR RISCO'],
      rhythm: ['COSTURA · PASSADA', 'Clique quando a agulha atravessar a faixa verde. Há 2,25 segundos para cada passada.', 'PASSAR A AGULHA', 'Errar não desperdiça linha'],
      hem: ['BAINHA · PONTO INVISÍVEL', 'Clique nos pontos na ordem, alternando as bordas do tecido. Cada ponto é menor que o anterior. Três erros ou o tempo esgotado recomeçam a bainha, sem custo.', 'RECOMEÇAR A BAINHA'],
      finish: ['BAINHA E ARREMATE', 'Pressione Espaço ou clique quando o marcador passar pela faixa verde para dar o nó final. Errar não custa material.', 'ARREMATAR · ESPAÇO OU CLIQUE'],
      ready: 'Confirme a costura para consumir os tecidos e receber a peça.',
      extra: ['Molde', '2 panos de linho para iniciar'],
      fallback: 'Interaja novamente com a bancada de costura.'
    },
    artificer: {
      api: { snapshot: 'craftingWorkshopSnapshot', begin: 'craftingWorkshopBegin', advance: 'craftingWorkshopAdvance', input: 'craftingWorkshopInput', craft: 'craftingWorkshopCraft' },
      stages: [['PREPARE_BENCH', 'Preparar a bancada', '⊓'], ['ENGRAVE_DESIGN', 'Desenhar o projeto', '◇'], ['SET_PIECES', 'Encaixar as peças', '⚙︎'], ['POLISH', 'Polir o artefato', '✦']],
      needsWorkflow: () => true,
      art: () => 'artificer',
      idle: ['Prepare a bancada', 'Desenhe o projeto a carvão, encaixe as peças e dê o polimento.', 'Iniciar Montagem'],
      prepare: ['Tenha pelo menos 1 bastão de carvão no inventário para desenhar o projeto.', 'PREPARAR A BANCADA'],
      trace: ['DESENHE O PROJETO', 'Segure o botão do mouse e siga o contorno do projeto.', 'Projeto de artefato para desenhar', 'CONFIRMAR DESENHO', 'APAGAR DESENHO'],
      rhythm: ['ENCAIXE · PEÇA', 'Clique quando o marcador atravessar a faixa verde para assentar cada peça. Há 2,25 segundos por encaixe.', 'ASSENTAR PEÇA', 'Uma peça mal assentada pode ser refeita sem custo'],
      polish: ['POLIMENTO EM CÍRCULOS', 'Segure o botão do mouse e esfregue em círculos dentro do anel, sempre no mesmo sentido e sem pressa. O anel estreita a cada volta completa.', 'RECOMEÇAR O POLIMENTO'],
      finish: ['POLIMENTO', 'Pressione Espaço ou clique quando o brilho passar pela faixa verde. Errar não custa material.', 'POLIR · ESPAÇO OU CLIQUE'],
      ready: 'Confirme a montagem para consumir os componentes e receber o artefato.',
      extra: ['Projeto', '1 bastão de carvão para iniciar'],
      fallback: 'Interaja novamente com a bancada.'
    }
  };
  const forgeProfiles = {
    blacksmith: {
      stages: [['HEAT_FORGE', 'Aquecer a forja', '♨︎', 'Acione o fole'], ['MELT_METAL', 'Derreter o metal', '▱', 'Ajuste o calor'],
        ['SHAPE_METAL', 'Moldar a peça', '⚒︎', 'Martele a peça'], ['COOL', 'Resfriar a peça', '❄︎', 'Mergulhe a peça']],
      art: stage => stage,
      idle: ['Aqueça a forja', 'Depois de aquecer a forja, derreta o metal, molde a peça e resfrie o resultado.', 'Iniciar Fabricação'],
      ready: ['Peça pronta', 'Confirme a fabricação para consumir os materiais e receber a peça.', 'Confirmar fabricação'],
      cancel: 'Cancelar projeto', hint: 'Clique quando o marcador entrar na faixa verde.'
    },
    cook: {
      stages: [['KINDLE_FIRE', 'Acender o fogo', '♨︎', 'Atiçar as brasas'], ['PREPARE_INGREDIENTS', 'Preparar os ingredientes', '◇', 'Cortar no ritmo'],
        ['COOK', 'Cozinhar no ponto', '◒', 'Mexer a panela'], ['SEASON', 'Temperar e servir', '✦', 'Temperar']],
      art: () => 'cook',
      idle: ['Acenda o fogo', 'Acenda o fogo com uma lenha, prepare os ingredientes, cozinhe no ponto e tempere antes de servir. O fogo aceso vale para toda a sessão na panela.', 'Começar a Cozinhar'],
      ready: ['Prato pronto', 'Confirme o preparo para consumir os ingredientes e servir o prato.', 'Servir o prato'],
      heat: ['COZINHAR NO PONTO', 'Segure o botão ou a tecla Espaço para avivar o fogo e solte para baixar. Mantenha o ponteiro na faixa verde até o prato ficar pronto; a faixa estreita a cada quarto do cozimento. Passar do ponto queima o prato, mas tentar de novo não gasta ingredientes.', 'AVIVAR O FOGO · SEGURE'],
      cancel: 'Abandonar o preparo', hint: 'Clique quando o marcador entrar na faixa verde.'
    }
  };

  const zoneLabel = (value, base) => `ZONA ${Math.round(Number(value) / base * 100)}%`;
  function forgeStepBellows(state, c, pumps) {
    const air = Math.min(1, state.air + pumps * .32) * .96;
    const temp = Math.max(0, Math.min(1, state.temp + air * .012 - .0025));
    let {done} = state;
    const half = c.zoneHalf * Math.max(c.floor, c.zoneShrink ** Math.floor(done / 10));
    if (Math.abs(temp - c.center) <= half) done++;
    return {air, temp, done};
  }
  // Same rules as simulatePolish/stepHeat in integration/host/workshop-engine.cjs: the client draws, the server replays and decides.
  function simulatePolish(c, path) {
    let accumulated = 0, direction = 0, turns = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], dt = b.t - a.t;
      if (dt < 15) continue;
      const thickness = c.thickness * Math.max(c.floor, c.shrinkPerTurn ** turns);
      const ra = Math.hypot(a.x - c.center[0], a.y - c.center[1]), rb = Math.hypot(b.x - c.center[0], b.y - c.center[1]);
      if (Math.abs(ra - c.radius) > thickness / 2 || Math.abs(rb - c.radius) > thickness / 2) continue;
      let delta = Math.atan2(b.y - c.center[1], b.x - c.center[0]) - Math.atan2(a.y - c.center[1], a.x - c.center[0]);
      if (delta > Math.PI) delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;
      const speed = Math.abs(delta) / (2 * Math.PI) / (dt / 1000);
      if (speed < c.minSpeed || speed > c.maxSpeed) continue;
      const sign = Math.sign(delta);
      if (!direction) direction = sign;
      if (sign !== direction) continue;
      accumulated += Math.abs(delta);
      turns = Math.floor(accumulated / (2 * Math.PI));
    }
    return { turns, accumulated };
  }
  function stepHeat(state, c, tick, on) {
    const temp = Math.min(1, Math.max(0, state.temp + (on ? c.heatUp : -c.heatCool) + c.drift[tick]));
    let { done, half, over } = state;
    if (Math.abs(temp - c.center) <= half) {
      done++;
      if (done % Math.ceil(c.doneTicks / 4) === 0) half = Math.max(c.zoneFloor, half * c.zoneShrink);
    }
    over = temp >= c.burnAt ? over + 1 : 0;
    return { temp, done, half, over, burnt: over >= c.burnTicks, cooked: done >= c.doneTicks };
  }
  function stepSeason(point, c, jar, holdMs, index) {
    const corner = c.corners[jar];
    const dose = Math.min(.9, Math.max(.2, holdMs / c.holdUnitMs) * c.step * (1 + c.noise[index]));
    return [point[0] + (corner[0] - point[0]) * dose, point[1] + (corner[1] - point[1]) * dose];
  }
  function localPoint(svg, event) {
    const transform = svg.getScreenCTM?.();
    if (!transform) return null;
    const cursor = svg.createSVGPoint();
    cursor.x = event.clientX;
    cursor.y = event.clientY;
    const local = cursor.matrixTransform(transform.inverse());
    return { x: Math.round(Math.max(0, Math.min(100, local.x)) * 10) / 1000, y: Math.round(Math.max(0, Math.min(100, local.y)) * 10) / 1000 };
  }

  // Workshop bench layout: 1:1 with referencia/INTERFACE - PROFISSÃO*.png (header, Receitas | item + processo | Requisitos + Resultado).
  // Drawings: reference crops (Ferreiro/Curtidor) and same-style equivalents for the other crafts, under assets/art.
  const ART_BASE = './modules/professions/assets/art/';
  const artUrl = file => ART_BASE + file;
  const tierRoman = ['I', 'II', 'III', 'IV', 'V'];
  const tierOf = recipe => tierRoman[Math.max(0, workshopRankIds.indexOf(recipeRank(recipe)))];
  // L: free in every Aetherius system (artifacts/research/2026-11-22-hotkeys-census.md) and unbound in vanilla Skyrim. V is push-to-talk.

  const workshopMeta = {
    blacksmith: {
      title: 'Bancada de Criação', subtitle: 'Transforme matérias-primas em equipamentos e ferramentas.', emblem: 'reference/blacksmith-emblem-glyph.png',
      groups: { weapons: 'Armas', armor: 'Armaduras', tools: 'Ferramentas', kits: 'Kits' },
      categories: { 'heavy-armor': ['armor', 'Armadura Pesada'], ammunition: ['weapons', 'Munição'], tool: ['tools', 'Ferramenta'], kit: ['kits', 'Consumível'], equipment: ['weapons', 'Arma'] },
      fallback: ['weapons', 'Arma'],
      tools: [['reference/tool-forge.png', 'Forja'], ['reference/tool-anvil.png', 'Bigorna'], ['reference/tool-hammer.png', 'Martelo de Ferreiro']],
      prep: null,
      steps: { HEAT_FORGE: 'reference/blacksmith-step-heat.png', MELT_METAL: 'reference/blacksmith-step-melt.png', SHAPE_METAL: 'reference/blacksmith-step-shape.png', COOL: 'reference/blacksmith-step-cool.png' },
      stages: { HEAT_FORGE: 'reference/blacksmith-stage-heat.png', MELT_METAL: 'generated-b/blacksmith-stage-melt.png', SHAPE_METAL: 'generated-b/blacksmith-stage-shape.svg', COOL: 'generated-b/blacksmith-stage-cool.svg' },
      stageText: { HEAT_FORGE: 'Acione o fole e mantenha o metal na cor certa até aquecer.', MELT_METAL: 'Pressione Espaço ou clique quando o marcador entrar na faixa verde.', SHAPE_METAL: 'Segure e solte sobre cada ponto na força indicada.', COOL: 'Segure para mergulhar a peça pelo tempo indicado.' },
      note: 'Após aquecer a forja, ela permanecerá ativa durante toda a sessão de crafting.',
      icons: [[/espada|sword|lâmina|blade/i, 'reference/blacksmith-recipe-sword.png'], [/machad|axe|martelo de guerra|warhammer|maça|mace/i, 'reference/blacksmith-recipe-axe.png'],
        [/escudo|shield/i, 'reference/blacksmith-recipe-shield.png'], [/picareta|pickaxe/i, 'reference/blacksmith-recipe-pickaxe.png'], [/kit/i, 'reference/blacksmith-recipe-kit.png'],
        [/armadura|couraça|elmo|helm|botas|boots|manopla|gauntlet|armor/i, 'reference/blacksmith-recipe-armor.png']],
      defaultIcon: 'reference/blacksmith-recipe-sword.png'
    },
    tanner: {
      title: 'Mesa de Trabalho', subtitle: 'Transforme peles em armaduras. Crie. Reforce. Sirva Tamriel.', emblem: 'reference/tanner-emblem-glyph.png',
      groups: { armor: 'Armaduras', accessories: 'Acessórios', processing: 'Processamento', kits: 'Kits' },
      categories: { equipment: ['armor', 'Armadura Leve'], accessory: ['accessories', 'Acessório'], 'material-processing': ['processing', 'Processamento de Material'], kit: ['kits', 'Consumível'] },
      fallback: ['armor', 'Armadura Leve'],
      tools: [],
      prep: ['Preparação da mesa', 'reference/material-leather-strips.png', 'Tiras de couro', 2],
      steps: { PREPARE_TABLE: 'reference/tanner-step-table.png', BUILD_MOLD: 'reference/tanner-step-mold.png', SEW: 'reference/tanner-step-sew.png', FINISH: 'reference/tanner-step-finish.png' },
      stages: { PREPARE_TABLE: 'reference/tanner-stage-chest.png', BUILD_MOLD: 'generated-b/tanner-stage-mold.svg', SEW: 'generated-b/tanner-stage-sew.svg', FINISH: 'generated-b/tanner-stage-finish.svg', 'tanner-processing': 'generated-b/tanner-stage-table.png' },
      stageText: { PREPARE_TABLE: 'Prepare a mesa de trabalho e separe o couro necessário.', BUILD_MOLD: 'Trace o molde da peça sobre o couro.', SEW: 'Costure as partes no ritmo da agulha.', FINISH: 'Dê os retoques finais na peça.' },
      note: 'Após preparar a mesa, ela permanecerá ativa durante toda a sessão de crafting.',
      icons: [[/peitoral|armadura|couraça|cuirass|armor/i, 'reference/tanner-recipe-chest.png'], [/braçadeira|bracer/i, 'reference/tanner-recipe-bracers.png'], [/bota|boot/i, 'reference/tanner-recipe-boots.png'],
        [/capuz|elmo|hood|helm/i, 'reference/tanner-recipe-hood.png'], [/luva|glove/i, 'reference/tanner-recipe-gloves.png'], [/cinto|belt/i, 'reference/tanner-recipe-belt.png'], [/couro|tira|leather|strip/i, 'reference/material-leather.png']],
      defaultIcon: 'reference/tanner-recipe-chest.png'
    },
    tailor: {
      title: 'Mesa de Curtimento', subtitle: 'Transforme tecidos em vestimentas. Corte. Costure. Vista Tamriel.', emblem: 'generated-a/tailor-emblem.png',
      groups: { clothes: 'Vestimentas', accessories: 'Acessórios' },
      categories: { 'common-apparel': ['clothes', 'Vestimenta Comum'], 'elaborate-apparel': ['clothes', 'Vestimenta Elaborada'], 'fur-accessory': ['accessories', 'Acessório de Pele'] },
      fallback: ['clothes', 'Vestimenta'],
      tools: [['generated-a/tool-sewing-table.svg', 'Mesa de Curtimento'], ['generated-a/tool-needle.svg', 'Agulha'], ['generated-a/tool-scissors.svg', 'Tesoura']],
      prep: ['Preparação do molde', 'generated-a/material-linen.png', 'Pano de linho', 2],
      steps: { SPREAD_CLOTH: 'generated-a/tailor-step-cloth.png', MARK_PATTERN: 'generated-a/tailor-step-pattern.png', STITCH_SEAMS: 'generated-a/tailor-step-stitch.png', HEM: 'generated-a/tailor-step-hem.png' },
      stages: { SPREAD_CLOTH: 'generated-a/tailor-stage-cloth.png', MARK_PATTERN: 'generated-a/tailor-stage-pattern.png', STITCH_SEAMS: 'generated-a/tailor-stage-stitch.png', HEM: 'generated-a/tailor-stage-hem.png' },
      stageText: { SPREAD_CLOTH: 'Estenda o tecido sobre a mesa e separe o linho do molde.', MARK_PATTERN: 'Risque o molde da peça sobre o pano de linho.', STITCH_SEAMS: 'Costure as partes no ritmo da agulha.', HEM: 'Faça a bainha com pontos invisíveis.' },
      note: 'Após estender o tecido, a mesa permanecerá pronta durante toda a sessão de crafting.',
      icons: [[/bota|boot/i, 'generated-a/tailor-recipe-boots.png'], [/luva|braçadeira|glove|bracer/i, 'generated-a/tailor-recipe-gloves.png'], [/capuz|hood/i, 'generated-a/tailor-recipe-hood.png'],
        [/diadema|circlet|coroa/i, 'generated-a/tailor-recipe-circlet.png'], [/manto|túnica|robe|veste/i, 'generated-a/tailor-recipe-robe.png']],
      defaultIcon: 'generated-a/tailor-recipe-robe.png'
    },
    artificer: {
      title: 'Bancada de Artífice', subtitle: 'Transforme metais e gemas em artefatos. Desenhe. Encaixe. Lapide.', emblem: 'generated-b/artificer-emblem.svg',
      groups: { jewelry: 'Joias', gear: 'Equipamento', devices: 'Dispositivos' },
      categories: { jewelry: ['jewelry', 'Joia'], backpack: ['gear', 'Mochila'], device: ['devices', 'Dispositivo'] },
      fallback: ['devices', 'Artefato'],
      nameGroups: [[/anel|colar|amuleto|ring|necklace|amulet|circlet/i, ['jewelry', 'Joia']], [/mochila|backpack/i, ['gear', 'Mochila']], [/lanterna|lantern|engrenagem|gear|dwemer/i, ['devices', 'Dispositivo']]],
      tools: [['generated-b/tool-jeweler-bench.svg', 'Bancada de Joalheiro'], ['generated-b/tool-pliers.svg', 'Alicate'], ['generated-b/tool-loupe.svg', 'Lupa']],
      prep: ['Preparação do projeto', 'generated-a/material-charcoal.svg', 'Bastão de carvão', 1],
      steps: { PREPARE_BENCH: 'generated-b/artificer-step-bench.svg', ENGRAVE_DESIGN: 'generated-b/artificer-step-design.svg', SET_PIECES: 'generated-b/artificer-step-set.svg', POLISH: 'generated-b/artificer-step-polish.svg' },
      stages: { PREPARE_BENCH: 'generated-b/artificer-stage-bench.svg', ENGRAVE_DESIGN: 'generated-b/artificer-stage-design.svg', SET_PIECES: 'generated-b/artificer-stage-set.svg', POLISH: 'generated-b/artificer-stage-polish.svg' },
      stageText: { PREPARE_BENCH: 'Organize a bancada e separe o carvão do desenho.', ENGRAVE_DESIGN: 'Desenhe o projeto do artefato a carvão.', SET_PIECES: 'Assente cada peça no momento certo.', POLISH: 'Polir em círculos até a peça brilhar.' },
      note: 'Após preparar a bancada, ela permanecerá pronta durante toda a sessão de crafting.',
      icons: [[/anel|ring/i, 'generated-b/artificer-recipe-ring.svg'], [/colar|amuleto|necklace|amulet/i, 'generated-b/artificer-recipe-necklace.svg'], [/mochila|backpack/i, 'generated-b/artificer-recipe-backpack.svg']],
      defaultIcon: 'generated-b/artificer-recipe-gear.svg'
    },
    cook: {
      title: 'Panela e Fogo', subtitle: 'Transforme colheitas e caça em refeições. Prepare. Tempere. Sirva.', emblem: 'generated-a/cook-emblem.png',
      groups: { meals: 'Refeições', drinks: 'Bebidas' },
      categories: { culinary: ['meals', 'Refeição'], drink: ['drinks', 'Bebida'] },
      fallback: ['meals', 'Refeição'],
      tools: [['generated-a/tool-cookpot.svg', 'Panela de Ferro'], ['generated-a/tool-ladle.svg', 'Concha'], ['generated-a/tool-fire.svg', 'Fogueira']],
      prep: ['Combustível do fogo', 'generated-a/material-firewood.svg', 'Lenha', 1],
      steps: { KINDLE_FIRE: 'generated-a/cook-step-kindle.png', PREPARE_INGREDIENTS: 'generated-a/cook-step-prepare.png', COOK: 'generated-a/cook-step-cook.png', SEASON: 'generated-a/cook-step-season.png' },
      stages: { KINDLE_FIRE: 'generated-a/cook-stage-kindle.svg', PREPARE_INGREDIENTS: 'generated-a/cook-stage-prepare.svg', COOK: 'generated-a/cook-stage-cook.svg', SEASON: 'generated-a/cook-stage-season.svg' },
      stageText: { KINDLE_FIRE: 'Acenda o fogo e mantenha as brasas vivas.', PREPARE_INGREDIENTS: 'Corte os ingredientes no ritmo certo.', COOK: 'Mantenha a panela no ponto até o prato cozinhar.', SEASON: 'Equilibre o tempero até o sabor da receita e sirva.' },
      note: 'Após acender o fogo, ele permanecerá aceso durante toda a sessão na panela.',
      icons: [[/pão|loaf|bread/i, 'generated-a/cook-recipe-bread.svg'], [/pernil|assad|roast|leg|bife|steak/i, 'generated-a/cook-recipe-roast.svg'], [/peixe|fish|salmão|salmon/i, 'generated-a/cook-recipe-fish.svg'],
        [/sopa|ensopado|soup|stew|chowder|caldo/i, 'generated-a/cook-recipe-soup.svg'], [/doce|sweet|bolo|cake|torta|pie/i, 'generated-a/cook-recipe-sweetroll.svg']],
      defaultIcon: 'generated-a/cook-recipe-roast.svg'
    }
  };
  const materialIcons = [[/lingote de prata|silver/i, 'generated-b/material-silver-ingot.png'], [/coríndon|corundum/i, 'generated-b/material-corundum-ingot.png'], [/lingote|ingot/i, 'reference/material-ingot.png'],
    [/tira|strip/i, 'reference/material-leather-strips.png'], [/linha de couro|thread/i, 'reference/material-leather-thread.png'], [/prego|nail/i, 'reference/material-nail.png'],
    [/linho|linen/i, 'generated-a/material-linen.png'], [/carvão|charcoal/i, 'generated-a/material-charcoal.svg'], [/retalho|scrap.*fur|fur.*scrap/i, 'generated-a/material-fur-scrap.svg'],
    [/sucata|scrap|dwemer/i, 'generated-b/material-dwemer-scrap.svg'], [/gema|esmeralda|granada|rubi|safira|ametista|diamante|gem|emerald|garnet|ruby|sapphire|amethyst/i, 'generated-b/material-gem.svg'],
    [/couro|pele|hide|pelt|leather/i, 'reference/material-leather.png'], [/carne|meat|caranguejo|crab/i, 'generated-a/material-meat.svg'], [/sal\b|salt/i, 'generated-a/material-salt.svg'],
    [/batata|potato/i, 'generated-a/material-potato.svg'], [/leite|milk/i, 'generated-a/material-milk.svg'], [/manteiga|butter/i, 'generated-a/material-butter.svg'], [/lenha|firewood/i, 'generated-a/material-firewood.svg'],
    [/peixe|fish/i, 'generated-a/cook-recipe-fish.svg'], [/farinha|flour|ovo|egg/i, 'generated-a/cook-recipe-bread.svg']];
  const pick = (list, text, fallback) => list.find(([pattern]) => pattern.test(text || ''))?.[1] || fallback;
  const artImg = (file, className = '', alt = '') => file ? `<img class="${className}" src="${artUrl(file)}" alt="${esc(alt)}" draggable="false">` : '';
  const emblemFrame = '<svg class="ws-emblem-frame" viewBox="0 0 100 116" aria-hidden="true"><path d="M50 2 96 18 V70 C96 92 74 106 50 114 C26 106 4 92 4 70 V18 Z"/><path d="M50 9 89 23 V69 C89 87 70 99 50 106 C30 99 11 87 11 69 V23 Z"/><path d="M47 113 50 116 53 113 50 110 Z"/></svg>';
  const cornerMarks = '<i class="ws-corner ws-corner-tl"></i><i class="ws-corner ws-corner-tr"></i><i class="ws-corner ws-corner-bl"></i><i class="ws-corner ws-corner-br"></i>';
  const panelTitle = text => `<h3 class="ws-panel-title">${esc(text)}</h3><span class="ws-rule" aria-hidden="true"></span>`;

  function recipeCategory(professionId, recipe) {
    const meta = workshopMeta[professionId];
    if (recipe?.categoryLabel && recipe?.categoryGroup) return [recipe.categoryGroup, recipe.categoryLabel];
    const byName = meta.nameGroups && pick(meta.nameGroups, recipe?.name, null);
    return meta.categories[recipe?.recipeCategory] || byName || meta.fallback;
  }
  const recipeIcon = (professionId, recipe) => recipe?.icon || pick(workshopMeta[professionId].icons, recipe?.name, workshopMeta[professionId].defaultIcon);

  function createWorkshopLayout(container, professionId, options = {}) {
    const [, label] = professions.find(([id]) => id === professionId);
    const meta = workshopMeta[professionId];
    const normalize = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    let query = '';
    let searchTerm = '';
    let filter = 'all';
    const matches = (name, category) => (!searchTerm || normalize(name).includes(searchTerm)) && (filter === 'all' || filter === category);

    function applyFilters() {
      let visible = 0;
      for (const row of container.querySelectorAll('[data-select-recipe]')) {
        row.hidden = !matches(row.dataset.recipeName, row.dataset.recipeCategory);
        if (!row.hidden) visible += 1;
      }
      container.querySelector('[data-workshop-empty]').hidden = visible > 0;
    }

    function onSearch(event) {
      if (!event.target.matches('[data-workshop-search]')) return;
      query = event.target.value;
      searchTerm = normalize(query).trim();
      applyFilters();
    }

    container.classList.add('aetherius-professions', 'craft-workshop', 'ws');
    container.classList.toggle('ws-single-recipe', !!options.singleRecipe);
    container.addEventListener('input', onSearch);

    const api = {
      onFilterClick(event) {
        const button = event.target.closest('[data-workshop-filter]');
        if (!button || !container.contains(button)) return false;
        filter = button.dataset.workshopFilter;
        for (const option of container.querySelectorAll('[data-workshop-filter]')) {
          option.setAttribute('aria-pressed', String(option === button));
        }
        applyFilters();
        return true;
      },
      dispose() {
        container.removeEventListener('input', onSearch);
      },
      /**
       * stageIndex: current step (-1 idle, stages.length when ready). stages: [[id, label]].
       * process: minigame markup (kept as is). action: primary button markup. secondary: extra buttons.
       */
      render(args) {
        const { view, recipes, recipe, busy, message, project, stages = null, stageIndex = -1, process = '', art, action = '', secondary = '', caption = '' } = args;
        const rank = view?.profession?.rank;
        const rankIndex = workshopRankIds.indexOf(rank);
        const xp = Number(view?.profession?.xp ?? 0);
        const nextThreshold = defaultRankThresholds[workshopRankIds[rankIndex + 1]];
        const baseThreshold = defaultRankThresholds[rank] ?? 0;
        const rankProgress = nextThreshold ? Math.max(0, Math.min(100, (xp - baseThreshold) / (nextThreshold - baseThreshold) * 100)) : 100;
        const list = container.querySelector('[data-workshop-recipes]');
        const scrollTop = list?.scrollTop ?? 0;
        const search = container.querySelector('[data-workshop-search]');
        const searchFocused = search && search === container.ownerDocument?.activeElement;
        const groupsPresent = new Set(recipes.map(item => recipeCategory(professionId, item)[0]));
        const filters = [['all', 'Todos'], ...Object.entries(meta.groups).filter(([id]) => groupsPresent.has(id))];
        if (filter !== 'all' && !groupsPresent.has(filter)) filter = 'all';
        let visible = 0;
        const rows = recipes.map(item => {
          const [group, categoryLabel] = recipeCategory(professionId, item);
          const locked = isRankLocked(item, rank);
          const ready = !locked && item.hasIngredients === true;
          const missing = !locked && item.hasIngredients === false;
          const selected = item.id === recipe?.id;
          const match = matches(item.name, group);
          if (match) visible += 1;
          const status = locked ? `Requer ${rankName(recipeRank(item)).toUpperCase()}` : ready ? 'Materiais prontos' : missing ? 'Faltam materiais' : '';
          return `<button type="button" class="ws-recipe ${selected ? 'is-selected' : ''} ${locked ? 'is-locked' : ''} ${missing ? 'is-missing' : ''}"
            aria-pressed="${selected}" data-select-recipe="${esc(item.id)}" data-recipe-name="${esc(item.name)}" data-recipe-category="${esc(group)}"
            data-recipe-ready="${ready}" title="${esc(status)}" ${!match ? 'hidden' : ''} ${project && !selected ? 'disabled' : ''}>
            <span class="ws-icon-box">${artImg(recipeIcon(professionId, item), 'ws-icon')}</span>
            <span class="ws-recipe-copy"><strong>${esc(item.name)}</strong><small>${esc(categoryLabel)}</small></span>
            ${locked ? `<span class="ws-recipe-lock"><svg viewBox="0 0 16 18" aria-hidden="true"><path d="M4 8V5.5a4 4 0 0 1 8 0V8"/><rect x="2" y="8" width="12" height="9" rx="1.5"/></svg>${tierOf(item)}</span>`
              : selected ? '<span class="ws-recipe-mark" aria-hidden="true">◆</span>' : ''}
          </button>`;
        }).join('');
        const materials = (recipe?.materials || []).map(item => {
          const owned = Number.isSafeInteger(item.owned) ? item.owned : null;
          const required = Number(item.count);
          const name = materialNames[item.editorId] || item.name || item.editorId || 'Material';
          return `<li><span class="ws-icon-box is-small">${artImg(pick(materialIcons, `${name} ${item.editorId || ''}`, 'reference/material-ingot.png'), 'ws-icon')}</span>
            <span class="ws-req-name">${esc(name)}${item.alternatives?.length ? `<details><summary>Materiais aceitos</summary><small>${esc(item.alternatives.join(', '))}</small></details>` : ''}</span>
            <strong class="${owned === null ? '' : owned >= required ? 'recipe-ready' : 'recipe-missing'}">${owned === null ? `× ${required}` : `${owned} / ${required}`}</strong></li>`;
        }).join('');
        const tools = meta.tools.map(([file, name]) => `<li><span class="ws-icon-box is-small">${artImg(file, 'ws-icon')}</span><span class="ws-req-name">${esc(name)}</span><span class="ws-check" aria-label="Disponível na bancada">✓</span></li>`).join('');
        const prepInfo = recipe?.preparation;
        const prepOwned = Number.isSafeInteger(prepInfo?.owned) ? prepInfo.owned : null;
        const prep = meta.prep && (!recipe || stages) ? `<h4>${esc(meta.prep[0])}</h4><ul class="ws-req-list"><li><span class="ws-icon-box is-small">${artImg(meta.prep[1], 'ws-icon')}</span><span class="ws-req-name">${esc(meta.prep[2])}${prepInfo?.exempt ? ' (não exigido nesta receita)' : ''}</span><strong class="${prepOwned === null || prepInfo?.exempt ? '' : prepOwned >= prepInfo.count ? 'recipe-ready' : 'recipe-missing'}">${prepOwned === null ? `× ${meta.prep[3]}` : `${prepOwned} / ${prepInfo.count}`}</strong></li></ul>` : '';
        const [, categoryLabel] = recipe ? recipeCategory(professionId, recipe) : [null, ''];
        const outputName = materialNames[recipe?.output?.editorId] || recipe?.output?.name || recipe?.name;
        // Aetherius (25/11): o que a comida faz ao ser consumida (servidor: efeitos do ALCH + fome/sede/calor do sobrevivência).
        const food = recipe?.output || {};
        const foodNum = v => (Math.round(Number(v) * 10) / 10).toLocaleString('pt-BR');
        const foodSurvival = [['hunger', 'Fome'], ['thirst', 'Sede'], ['cold', 'Calor']].filter(([k]) => Number.isFinite(food.survival?.[k]) && food.survival[k] > 0).map(([k, n]) => `${n} +${foodNum(food.survival[k])}`);
        const foodEffects = Array.isArray(food.effects) ? food.effects.filter(e => typeof e === 'string' && e) : [];
        const foodMarkup = recipe && (foodSurvival.length || foodEffects.length) ? `<h4>Ao consumir</h4><ul class="ws-food-list">${foodSurvival.length ? `<li class="ws-food-survival">${esc(foodSurvival.join(' · '))}</li>` : ''}${foodEffects.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : '';
        const current = stages && stageIndex >= 0 && stageIndex < stages.length ? stages[stageIndex] : stages && stageIndex < 0 ? stages[0] : null;
        const stageNumber = stages ? Math.min(Math.max(stageIndex, 0), stages.length - 1) + 1 : 0;
        const stepsMarkup = stages ? `<ol class="ws-steps" aria-label="Etapas da fabricação">${stages.map(([id, stepLabel], index) => {
          const state = index < stageIndex ? 'is-complete' : index === stageIndex || (stageIndex < 0 && index === 0) ? 'is-current' : '';
          return `<li class="${state}" ${index === stageIndex ? 'aria-current="step"' : ''}><span class="ws-step-diamond">${artImg(meta.steps[id], 'ws-step-icon')}</span><span class="ws-step-number">${index + 1}</span><span class="ws-step-label">${esc(stepLabel)}</span></li>`;
        }).join('')}</ol>` : '';
        const stageArtFile = art && (meta.stages[art] || meta.stages[stages?.[0]?.[0]]);
        const stageHeading = stageIndex >= (stages?.length ?? 1) ? 'Peça pronta' : current ? `${stageNumber}. ${current[1]}` : 'Preparar os materiais';
        const stageText = stageIndex >= (stages?.length ?? 1) ? '' : current ? meta.stageText[current[0]] || '' : '';
        const previewButton = '';
        container.innerHTML = `<header class="ws-header">
          <span class="ws-emblem">${emblemFrame}${artImg(meta.emblem, 'ws-emblem-glyph')}</span>
          <div class="ws-heading"><span class="ws-kicker">${esc(label.toUpperCase())}</span><h2>${esc(meta.title)}</h2><p>${esc(meta.subtitle)}</p></div>
          <div class="ws-rank" aria-label="Grau do ofício"><div class="ws-rank-copy"><strong>${rankName(rank)}</strong><span class="ws-rank-bar"><i style="width:${rankProgress.toFixed(1)}%"></i></span><small>${esc(label)} · ${rank ? xp.toLocaleString('pt-BR') + ' XP' : '—'}</small></div>
            <span class="ws-rank-diamond" aria-hidden="true"><span>${tierRoman[rankIndex] ?? '–'}</span></span></div>
          <nav class="ws-header-links" aria-label="Bancada"><button type="button" data-action="refresh" ${busy ? 'disabled' : ''}>ATUALIZAR</button><button type="button" data-action="back">VOLTAR</button></nav>
        </header>
        <div class="ws-columns">
          ${options.singleRecipe ? '' : `<aside class="ws-panel ws-recipes" aria-label="Receitas">${cornerMarks}
            ${panelTitle('Receitas')}
            <label class="ws-search"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5"/><path d="M11 11l4 4"/></svg><input type="search" placeholder="Buscar receita…" aria-label="Buscar receita" data-workshop-search value="${esc(query)}"></label>
            <div class="ws-filters" role="group" aria-label="Filtrar receitas">${filters.map(([id, name]) => `<button type="button" data-workshop-filter="${id}" aria-pressed="${filter === id}">${esc(name)}</button>`).join('')}</div>
            <div class="ws-recipe-list" data-workshop-recipes>${rows}<p class="ws-empty" data-workshop-empty ${visible ? 'hidden' : ''}>${recipes.length ? 'Nenhuma receita corresponde à busca.' : busy ? 'Carregando receitas…' : 'Nenhuma receita disponível nesta bancada.'}</p></div>
          </aside>`}
          <section class="ws-panel ws-process" aria-label="Receita e processo">${cornerMarks}
            <header class="ws-item">
              <span class="ws-item-ring">${recipe ? artImg(recipeIcon(professionId, recipe), 'ws-icon') : ''}</span>
              <div class="ws-item-copy"><h3>${esc(recipe?.name || 'Selecione uma receita')}</h3>${recipe ? `<p>${esc(recipe.description || meta.subtitle)}</p>` : ''}</div>
              ${recipe ? `<div class="ws-item-meta"><span class="ws-tier">TIER ${tierOf(recipe)}</span><small>${esc(categoryLabel)}</small>${previewButton}</div>` : ''}
            </header>
            ${stepsMarkup}
            <div class="ws-stage">
              <figure class="ws-stage-art" ${art ? `data-workshop-art="${esc(art)}"` : ''}>${artImg(stageArtFile, 'ws-stage-image')}</figure>
              <div class="ws-stage-body"><h4>${esc(stageHeading)}</h4>${stageText ? `<p class="ws-stage-text">${esc(stageText)}</p>` : ''}<div class="ws-stage-controls">${process}</div></div>
            </div>
            <p class="profession-feedback tanner-feedback ws-feedback" role="status" aria-live="polite">${esc(message)}</p>
            ${stages ? `<footer class="ws-note"><span class="ws-note-icon" aria-hidden="true">i</span>${esc(meta.note)}</footer>` : ''}
          </section>
          <div class="ws-sidebar">
            <aside class="ws-panel ws-requirements" aria-label="Requisitos">${cornerMarks}
              ${panelTitle('Requisitos')}
              ${recipe ? `<h4>Materiais de criação</h4><ul class="ws-req-list">${materials || '<li><span class="ws-req-name">Sem materiais listados.</span></li>'}</ul>` : '<p class="ws-empty">Selecione uma receita.</p>'}
              ${tools ? `<h4>Ferramentas necessárias</h4><ul class="ws-req-list">${tools}</ul>` : ''}
              ${prep}
              ${foodMarkup}
            </aside>
            <section class="ws-panel ws-result" aria-label="Resultado">${cornerMarks}
              ${panelTitle('Resultado')}
              ${recipe ? `<div class="ws-result-item"><span class="ws-icon-box is-large">${artImg(recipeIcon(professionId, recipe), 'ws-icon')}</span><div><strong>${esc(outputName)}</strong><small>${esc(categoryLabel)}${Number(recipe.output?.count || 1) > 1 ? ` · × ${Number(recipe.output.count)}` : ''}</small></div><span class="ws-tier">TIER ${tierOf(recipe)}</span></div>` : '<p class="ws-empty">Selecione uma receita.</p>'}
              <div class="ws-actions">${action}${secondary}</div>
              ${caption ? `<p class="ws-caption">${esc(caption)}</p>` : ''}
            </section>
          </div>
        </div>`;
        const nextList = container.querySelector('[data-workshop-recipes]');
        if (nextList) nextList.scrollTop = scrollTop;
        if (searchFocused) {
          const nextSearch = container.querySelector('[data-workshop-search]');
          nextSearch.focus({ preventScroll: true });
          nextSearch.setSelectionRange(search.selectionStart, search.selectionEnd);
        }
      }
    };
    return api;
  }

  // Mirrors the server's ordered projection and step checks for display only; the server decides success.
  function moldActiveMs(path) {
    let activeMs = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], distance = Math.hypot(b.x - a.x, b.y - a.y), dt = b.t - a.t;
      if (distance > .001 && dt > 0 && dt <= 1000) activeMs += dt;
    }
    return activeMs;
  }
  function moldSamples(path) {
    if (path.length < 2) return path;
    const samples = [path[0]];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], distance = Math.hypot(b.x - a.x, b.y - a.y), dt = b.t - a.t;
      if (distance > .25 || dt > 1000 || (distance > .001 && dt <= 0)) return null;
      const steps = Math.max(1, Math.ceil(distance / .01));
      for (let j = 1; j <= steps; j++) {
        const u = j / steps;
        samples.push({x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, t: a.t + dt * u});
      }
    }
    return samples;
  }
  function moldStats(path, contour, radius) {
    if (!Array.isArray(path) || !path.length || !Array.isArray(contour) || contour.length < 2) {
      return { progress: 0, outsideRatio: 0, hasJump: false, lastT: 0 };
    }
    const sampled = moldSamples(path);
    if (!sampled) return { progress: 0, outsideRatio: 1, hasJump: true, lastT: path[path.length - 1]?.t || 0 };
    path = sampled;
    const lengths = contour.slice(1).map((p, i) => Math.hypot(p[0] - contour[i][0], p[1] - contour[i][1]));
    const total = lengths.reduce((a, b) => a + b, 0) || 1;
    let progress = 0, outside = 0, hasJump = false;
    for (let pointIndex = 0; pointIndex < path.length; pointIndex++) {
      const point = path[pointIndex];
      const step = pointIndex ? Math.hypot(point.x - path[pointIndex - 1].x, point.y - path[pointIndex - 1].y) : 0;
      if (pointIndex && step > .08) hasJump = true;
      const maxAdvance = Math.min(.08, Math.max(.03, (step * 2 + radius * 2.4) / total));
      let bestNear = Infinity, bestFwd = Infinity, position = 0, offset = 0;
      for (let i = 0; i < lengths.length; i++) {
        const a = contour[i], b = contour[i + 1], len = lengths[i];
        const u = Math.max(0, Math.min(1, ((point.x-a[0])*(b[0]-a[0])+(point.y-a[1])*(b[1]-a[1])) / (len*len)));
        const d = Math.hypot(point.x-a[0]-u*(b[0]-a[0]), point.y-a[1]-u*(b[1]-a[1]));
        const candidate = (offset + u * len) / total;
        if (candidate >= progress - .08 && candidate <= progress + maxAdvance && d < bestNear) bestNear = d;
        if (candidate >= progress - .025 && candidate <= progress + maxAdvance && d < bestFwd) { bestFwd = d; position = candidate; }
        offset += len;
      }
      if (bestNear > radius) outside++;
      if (bestFwd <= radius) progress = Math.max(progress, position);
    }
    return {
      progress,
      outsideRatio: outside / path.length,
      hasJump,
      lastT: path[path.length - 1]?.t || 0
    };
  }
  const moldCoverageText = stats => `${Math.round(stats.progress * 100)}% do contorno${stats.hasJump ? ' · traço interrompido' : stats.outsideRatio > .1 ? ' · muito fora da linha' : ''}`;

  function mountPrecisionWorkshop(container, context, professionId) {
    const profile = precisionProfiles[professionId];
    const usesCraftingApi = profile.api.snapshot === 'craftingWorkshopSnapshot';
    const withProfession = payload => usesCraftingApi ? { profession: professionId, ...payload } : payload;
    let selectedRecipeId = takePendingRecipe();
    const singleRecipeId = selectedRecipeId;
    const layout = createWorkshopLayout(container, professionId, { singleRecipe: !!singleRecipeId });
    let view = null;
    let busy = false;
    let message = '';
    let disposed = false;
    let moldPath = [];
    let moldStartedAt = null;
    let sewingTimeoutFor = null;
    let challengeClock = null;
    let hem = { clicks: [], misses: 0, startedAt: 0 };
    let polish = { path: [], startedAt: 0, sent: false };
    let leather = { startedAt: null, down: null, strokes: [] };
    let drag = null;
    const stages = profile.stages;
    const traceStage = stages[1][0];
    const rhythmStage = stages[2][0];
    const finishStage = stages[3][0];

    const moldCoordinates = path => path.map(({ x, y }) => `${(x * 100).toFixed(2)},${(y * 100).toFixed(2)}`).join(' ');

    function updateWorkflow(workflow) {
      const previous = view?.workflow;
      if (previous?.workflowId !== workflow?.workflowId || previous?.stage !== workflow?.stage
        || previous?.challenge?.attempt !== workflow?.challenge?.attempt
        || previous?.challenge?.attemptId !== workflow?.challenge?.attemptId) {
        moldPath = [];
        moldStartedAt = null;
        sewingTimeoutFor = null;
        hem = { clicks: [], misses: 0, startedAt: 0 };
        polish = { path: [], startedAt: 0, sent: false };
        leather = { startedAt: null, down: null, strokes: [] };
      }
      view = { ...view, workflow };
    }

    function restartHem(text) {
      hem = { clicks: [], misses: 0, startedAt: 0 };
      message = text;
      render();
    }

    function hemClick(event) {
      if (disposed) return;
      const svg = event.target.closest('[data-hem-canvas]');
      const workflow = view?.workflow;
      const challenge = workflow?.challenge;
      if (!svg || !container.contains(svg) || busy || challenge?.kind !== 'hem-sequence') return;
      const point = localPoint(svg, event);
      if (!point) return;
      const now = Date.now();
      if (!hem.startedAt) hem.startedAt = now;
      const t = now - hem.startedAt;
      if (t > challenge.timeLimitMs) { restartHem('O tempo acabou. A bainha recomeçou.'); return; }
      const previous = hem.clicks[hem.clicks.length - 1];
      if (previous && t - previous.t < challenge.minGapMs) return;
      const target = challenge.targets[hem.clicks.length];
      if (Math.hypot(point.x - target.x, point.y - target.y) > target.r) {
        hem.misses += 1;
        if (hem.misses >= 3) { restartHem('Três pontos errados. A bainha recomeçou, sem custo.'); return; }
        message = 'A agulha errou o ponto.';
        render();
        return;
      }
      hem.clicks.push({ ...point, t });
      message = '';
      if (hem.clicks.length === challenge.targets.length) {
        void sendAction(profile.api.input, { action: 'hem', expectedStage: workflow.stage, clicks: hem.clicks });
        return;
      }
      render();
    }

    function polishPoint(event) {
      if (disposed) return;
      const svg = drag?.svg.matches('[data-polish-canvas]') ? drag.svg : null;
      const workflow = view?.workflow;
      const challenge = workflow?.challenge;
      if (!svg || !container.contains(svg) || busy || polish.sent || challenge?.kind !== 'polish-circles') return;
      const point = localPoint(svg, event);
      if (!point) return;
      const now = Date.now();
      if (!polish.startedAt) polish.startedAt = now;
      const t = now - polish.startedAt;
      const previous = polish.path[polish.path.length - 1];
      if ((previous && t - previous.t < 50) || polish.path.length >= challenge.maxPoints) return;
      polish.path.push({ ...point, t });
      const progress = simulatePolish(challenge, polish.path);
      const thickness = challenge.thickness * Math.max(challenge.floor, challenge.shrinkPerTurn ** progress.turns);
      const ring = container.querySelector('[data-polish-ring]');
      if (ring) ring.style.strokeWidth = (thickness * 100).toFixed(2);
      const meter = container.querySelector('[data-polish-meter]');
      if (meter) meter.style.width = `${Math.min(100, progress.accumulated / (2 * Math.PI * challenge.turns) * 100)}%`;
      const turns = container.querySelector('[data-polish-turns]');
      if (turns) turns.textContent = String(progress.turns);
      const shine = container.querySelector('[data-polish-shine]');
      if (shine) shine.style.opacity = String(Math.min(1, progress.turns / challenge.turns));
      const feedback = container.querySelector('[data-polish-feedback]');
      if (feedback && previous) {
        const radius = Math.hypot(point.x - challenge.center[0], point.y - challenge.center[1]);
        let delta = Math.atan2(point.y - challenge.center[1], point.x - challenge.center[0]) - Math.atan2(previous.y - challenge.center[1], previous.x - challenge.center[0]);
        if (delta > Math.PI) delta -= 2 * Math.PI;
        if (delta < -Math.PI) delta += 2 * Math.PI;
        const speed = Math.abs(delta) / (2 * Math.PI) / (Math.max(1, t - previous.t) / 1000);
        feedback.textContent = Math.abs(radius - challenge.radius) > thickness / 2 ? 'Fora do anel'
          : speed > challenge.maxSpeed ? 'Devagar, assim risca a peça' : speed < challenge.minSpeed ? 'Um pouco mais rápido' : 'Bom ritmo';
      }
      if (progress.turns >= challenge.turns) {
        polish.sent = true;
        void sendAction(profile.api.input, { action: 'polish', expectedStage: workflow.stage, path: polish.path });
      }
    }

    // Escala da barra de tempo do couro: um pouco além da faixa aceita, para ver o "passou do tempo".
    function leatherScale(target) { return Number(target.duration) + Number(target.tolerance) + 500; }
    function leatherLive(svg, down) {
      const live = svg?.querySelector?.('[data-leather-live]');
      if (!live) return;
      const pts = [down, ...(down.mid && Number.isFinite(down.mid.x) ? [down.mid] : []), down.cur || down].map(pt => `${pt.x * 100},${pt.y * 100}`);
      live.setAttribute('points', pts.join(' '));
    }

    function renderChallenge(workflow) {
      const challenge = workflow?.challenge;
      if (challenge?.kind === 'leather-stretch' || challenge?.kind === 'leather-carve') {
        const stretch = challenge.kind === 'leather-stretch';
        const i = leather.strokes.length, target = challenge.targets[i];
        // Sem traços enviados, busy é carregamento da oficina (páginas do snapshot), não validação.
        if (!target) return busy ? (leather.strokes.length ? '<p>Validando a peça…</p>' : '<p>Carregando a oficina…</p>') : '<p>Tentativa encerrada.</p><button type="button" data-action="leather-reset">RECOMEÇAR</button>';
        const label = stretch ? 'ESTICAR O COURO' : 'GRAVAR A BORDA';
        // Aetherius (26/11): o jogador arrastava rápido e "nada acontecia" (a passada tem tempo certo e a
        // tela não desenhava nada). Agora: linha que segue o mouse, passadas certas marcadas e uma barra
        // de tempo com a faixa verde de quando soltar.
        const seconds = (target.duration / 1000).toFixed(1).replace('.', ',');
        const instruction = stretch
          ? `Pressione no INÍCIO, arraste até o FIM e solte quando a barra de tempo estiver na faixa verde (cerca de ${seconds} s). Alterne os lados a cada passada.`
          : `Pressione no INÍCIO, passe pela marca do meio e solte no FIM quando a barra estiver na faixa verde (cerca de ${seconds} s).`;
        const guide = stretch ? `${target.x1*100},${target.y1*100} ${target.x2*100},${target.y2*100}` : `${target.x1*100},${target.y1*100} ${target.xm*100},${target.ym*100} ${target.x2*100},${target.y2*100}`;
        const done = leather.strokes.map(st => `<polyline class="ws-leather-done" points="${st.x1*100},${st.y1*100} ${Number.isFinite(st.xm) ? `${st.xm*100},${st.ym*100} ` : ''}${st.x2*100},${st.y2*100}"/>`).join('');
        const scale = leatherScale(target);
        return `<div class="tanner-minigame" data-leather-game="${stretch ? 'stretch' : 'carve'}"><div class="tanner-minigame-heading"><strong>${label} ${i + 1}/${challenge.targets.length}</strong><span>TENTATIVA ${Number(challenge.attempt || 1)}</span></div><p>${instruction}</p>`
          + `<svg class="tanner-mold-canvas ws-board" data-leather-canvas viewBox="0 0 100 100" role="img" aria-label="Couro com marcas de início e fim"><path class="ws-pelt" d="M18 14 C30 8 42 12 50 9 C58 12 70 8 82 14 C90 22 86 30 92 38 C88 50 94 62 88 72 C90 82 80 90 70 88 C60 93 40 93 30 88 C20 90 10 82 12 72 C6 62 12 50 8 38 C14 30 10 22 18 14 Z"/><path class="ws-line ws-fine" d="M22 24 C40 20 60 20 78 24 M20 76 C40 80 60 80 80 76"/>${done}<polyline class="ws-guide" points="${guide}"/>${stretch ? '' : `<circle class="ws-mark ws-mark-mid" cx="${target.xm*100}" cy="${target.ym*100}" r="${target.radius*100}"/>`}<circle class="ws-mark ws-mark-start ws-leather-next" cx="${target.x1*100}" cy="${target.y1*100}" r="${target.radius*100}"/><circle class="ws-mark ws-mark-end" cx="${target.x2*100}" cy="${target.y2*100}" r="${target.radius*100}"/><text class="ws-mark-label" x="${target.x1*100}" y="${target.y1*100-target.radius*100-1.5}" text-anchor="middle" pointer-events="none">INÍCIO</text><text class="ws-mark-label" x="${target.x2*100}" y="${target.y2*100-target.radius*100-1.5}" text-anchor="middle" pointer-events="none">FIM</text><polyline class="ws-leather-live" data-leather-live points="" pointer-events="none"/></svg>`
          + `<div class="tanner-timing-track tanner-timing-game leather-timing" aria-hidden="true"><b style="left:${(target.duration / scale * 100).toFixed(2)}%;width:${(2 * target.tolerance / scale * 100).toFixed(2)}%"></b><i data-leather-fill style="left:0%"></i></div>`
          + `<div class="tanner-minigame-status"><span data-leather-clock>Pressione no INÍCIO</span><span>Passada ${i + 1}/${challenge.targets.length} · ${seconds} s ± ${target.tolerance} ms</span></div>`
          + `${message ? `<p class="leather-feedback" role="status">${esc(message)}</p>` : ''}<button type="button" data-action="leather-reset" ${busy ? 'disabled' : ''}>RECOMEÇAR</button></div>`;
      }
      if (workflow?.stage === stages[0][0]) {
        return `<p class="tanner-game-note">${esc(profile.prepare[0])}</p><button type="button" data-action="advance-equipment" ${busy ? 'disabled' : ''}>${busy ? 'SALVANDO…' : esc(profile.prepare[1])}</button>`;
      }
      if (challenge?.kind === 'mold-trace') {
        const [title, text, aria, validate, clear] = profile.trace;
        const targetPoints = challenge.target.map(point => `${(point[0] * 100).toFixed(2)},${(point[1] * 100).toFixed(2)}`).join(' ');
        const arrows = challenge.target.slice(1).map((point, i) => {
          if (i % 4 !== 0) return '';
          const a = challenge.target[i], x = (a[0] + point[0]) * 50, y = (a[1] + point[1]) * 50;
          const angle = Math.atan2(point[1] - a[1], point[0] - a[0]) * 180 / Math.PI;
          return `<path data-mold-direction d="M -2 -1.3 L 0 0 L -2 1.3" transform="translate(${x} ${y}) rotate(${angle})"/>`;
        }).join('');
        const coverage = moldCoverageText(moldStats(moldPath, challenge.target, challenge.radius || .055));
        return `<div class="tanner-minigame" data-tanner-minigame="mold"><div class="tanner-minigame-heading"><strong>${esc(title)}</strong><span>TENTATIVA ${Number(challenge.attempt || 1)}</span></div><p>${esc(text)} Comece no círculo e siga as setas sem parar de desenhar por ${Number(challenge.minimumDurationMs)/1000} a ${Number(challenge.maximumDurationMs || 60000)/1000} segundos. Tolerância: ${((challenge.radius || .055)*100).toFixed(1)}%.</p><svg class="tanner-mold-canvas" data-mold-canvas viewBox="0 0 100 100" role="img" aria-label="${esc(aria)}"><polyline class="mold-tolerance" data-mold-tolerance style="stroke-width:${(challenge.radius || .055)*200}" points="${targetPoints}"/><polyline class="tanner-mold-target" points="${targetPoints}"/>${arrows}<circle data-mold-start cx="${challenge.target[0][0]*100}" cy="${challenge.target[0][1]*100}" r="2"/><polyline class="tanner-mold-trace" data-mold-trace points="${moldCoordinates(moldPath)}"/></svg><div class="tanner-minigame-status"><span data-tanner-clock>Comece no círculo</span><span data-mold-points>${moldPath.length} pontos</span><span data-mold-coverage>${coverage}</span></div><div class="tanner-timing-track"><i data-tanner-progress></i></div><button type="button" data-tanner-input="mold" disabled>${esc(validate)}</button><button type="button" data-action="clear-mold" ${busy ? 'disabled' : ''}>${esc(clear)}</button></div>`;
      }
      if (challenge?.kind === 'stitch-timing') {
        const [title, text, button, note] = profile.rhythm;
        const target = Number(challenge.targetDelayMs || 0) / Number(challenge.intervalMs || 1) * 100;
        const tolerance = Number(challenge.toleranceMs ?? 650);
        const width = Math.min(100, 2 * tolerance / Number(challenge.intervalMs || 1) * 100);
        return `<div class="tanner-minigame" data-tanner-minigame="sew"><div class="tanner-minigame-heading"><strong>${esc(title)} ${Number(challenge.completed || 0) + 1}/${Number(challenge.required || 8)}</strong><span>${zoneLabel(tolerance, 650)} · ERROS ${Number(challenge.errors || 0)}/${Number(challenge.maxErrors || 5)}</span></div><p>${esc(text)}</p><div class="tanner-timing-track tanner-timing-game"><i data-tanner-progress></i><b data-tanner-target style="left:${target}%;width:${width}%"></b></div><div class="tanner-minigame-status"><span data-tanner-clock>Prepare o próximo movimento</span><span>${esc(note)}</span></div><button type="button" data-tanner-input="stitch" ${busy ? 'disabled' : ''}>${esc(button)}</button></div>`;
      }
      if (challenge?.kind === 'hem-sequence') {
        const [title, text, reset] = profile.hem;
        const next = challenge.targets[hem.clicks.length];
        const after = challenge.targets[hem.clicks.length + 1];
        const thread = [{ x: 0.04, y: 0.5 }, ...hem.clicks].map(point => `${(point.x * 100).toFixed(2)},${(point.y * 100).toFixed(2)}`).join(' ');
        return `<div class="tanner-minigame" data-tanner-minigame="hem"><div class="tanner-minigame-heading"><strong>${esc(title)}</strong><span>PONTO ${Math.min(hem.clicks.length + 1, challenge.targets.length)}/${challenge.targets.length} · TENTATIVA ${Number(challenge.attempt || 1)}</span></div><p>${esc(text)}</p><svg class="workshop-game-canvas hem-canvas" data-hem-canvas viewBox="0 18 100 64" role="img" aria-label="Barra do tecido para costurar"><defs><pattern id="ws-weave" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 1.5 H3 M1.5 0 V3" stroke="rgba(201,164,106,.05)" stroke-width=".3"/></pattern></defs><rect class="hem-cloth" x="2" y="22" width="96" height="56" fill="url(#ws-weave)"/><line class="hem-edge" x1="2" y1="32" x2="98" y2="32"/><line class="hem-edge" x1="2" y1="68" x2="98" y2="68"/><polyline class="hem-thread" points="${thread}"/>${after ? `<circle class="hem-target is-next" cx="${(after.x * 100).toFixed(2)}" cy="${(after.y * 100).toFixed(2)}" r="${(after.r * 100).toFixed(2)}"/>` : ''}${next ? `<circle class="hem-target" cx="${(next.x * 100).toFixed(2)}" cy="${(next.y * 100).toFixed(2)}" r="${(next.r * 100).toFixed(2)}"/>` : ''}</svg><div class="tanner-minigame-status"><span data-tanner-clock>${(challenge.timeLimitMs / 1000).toFixed(1)} s</span><span>ERROS ${hem.misses}/3</span></div><div class="tanner-timing-track"><i data-tanner-progress></i></div><button type="button" data-action="hem-reset" ${busy ? 'disabled' : ''}>${esc(reset)}</button></div>`;
      }
      if (challenge?.kind === 'polish-circles') {
        const [title, text, reset] = profile.polish;
        const progress = simulatePolish(challenge, polish.path);
        const thickness = challenge.thickness * Math.max(challenge.floor, challenge.shrinkPerTurn ** progress.turns);
        return `<div class="tanner-minigame" data-tanner-minigame="polish"><div class="tanner-minigame-heading"><strong>${esc(title)}</strong><span>VOLTAS <b data-polish-turns>${progress.turns}</b>/${challenge.turns} · TENTATIVA ${Number(challenge.attempt || 1)}</span></div><p>${esc(text)}</p><svg class="workshop-game-canvas polish-canvas" data-polish-canvas viewBox="0 0 100 100" role="img" aria-label="Peça para polir em círculos"><circle class="polish-ring" data-polish-ring cx="50" cy="50" r="${challenge.radius * 100}" style="stroke-width:${(thickness * 100).toFixed(2)}"/><path class="polish-gem" d="M50 36 L59 46 L50 64 L41 46 Z M41 46 H59 M46 46 L50 64 L54 46 M45 41 L50 46 L55 41"/><circle class="polish-shine" data-polish-shine cx="50" cy="50" r="10" style="opacity:${(progress.turns / challenge.turns).toFixed(2)}"/></svg><div class="tanner-minigame-status"><span data-polish-feedback>Esfregue em círculos dentro do anel</span><span>${zoneLabel(challenge.thickness, 0.2)}</span></div><div class="tanner-timing-track"><i data-polish-meter style="width:${Math.min(100, progress.accumulated / (2 * Math.PI * challenge.turns) * 100)}%"></i></div><button type="button" data-action="polish-reset" ${busy ? 'disabled' : ''}>${esc(reset)}</button></div>`;
      }
      if (challenge?.kind === 'finish-timing') {
        const [title, text, button] = profile.finish;
        const target = Number(challenge.targetDelayMs || 0) / Number(challenge.cycleMs || 1) * 100;
        const tolerance = Number(challenge.toleranceMs ?? 450);
        const width = Math.min(100, 2 * tolerance / Number(challenge.cycleMs || 1) * 100);
        return `<div class="tanner-minigame" data-tanner-minigame="finish"><div class="tanner-minigame-heading"><strong>${esc(title)}</strong><span>${zoneLabel(tolerance, 450)} · TENTATIVA ${Number(challenge.attempt || 1)}</span></div><p>${esc(text)}</p><div class="tanner-timing-track tanner-timing-game"><i data-tanner-progress></i><b data-tanner-target style="left:${target}%;width:${width}%"></b></div><div class="tanner-minigame-status"><span data-tanner-clock>Aguardando o momento certo</span></div><button type="button" data-tanner-input="finish" ${busy ? 'disabled' : ''}>${esc(button)}</button></div>`;
      }
      return '';
    }

    function render() {
      if (disposed) return;
      // The stage markup is replaced on retries and transitions. Release any
      // active drag before detaching its canvas.
      endDrag();
      const recipes = [...(view?.equipmentRecipes || []), ...(view?.recipes || [])];
      const workflow = view?.workflow;
      if (workflow) selectedRecipeId = workflow.recipeId;
      const recipe = recipes.find(item => item.id === selectedRecipeId) || (singleRecipeId ? undefined : recipes[0]);
      if (recipe) selectedRecipeId = recipe.id;
      const isEquipment = !!recipe && profile.needsWorkflow(recipe);
      const locked = isRankLocked(recipe, view?.profession?.rank);
      const complete = workflow?.stage === 'FINAL_COMMIT';
      const disabled = busy || recipe?.hasIngredients === false ? 'disabled' : '';
      let process = '';
      let action = '';

      if (workflow && workflow.recipeId !== recipe?.id) {
        process = '<p>A receita em andamento não está disponível. Reabra a oficina.</p>';
      } else if (recipe && locked) {
        process = `<p class="tanner-lock-note">Esta receita exige o rank ${esc(rankName(recipeRank(recipe)))}.</p>`;
      } else if (complete) {
        process = `<p>${esc(profile.ready)}</p>`;
        action = `<button type="button" class="tanner-primary-action" data-action="finish-equipment" data-recipe-id="${esc(recipe.id)}" ${disabled}>Finalizar e confirmar</button>`;
      } else if (workflow) {
        process = `<section class="tanner-workflow">${renderChallenge(workflow)}</section>`;
      } else if (isEquipment) {
        process = `<p>${esc(profile.idle[1])}</p>`;
        action = `<button type="button" class="tanner-primary-action" data-equipment-recipe="${esc(recipe.id)}" ${disabled}>${esc(profile.idle[2])}</button>`;
      } else if (recipe) {
        process = '<p>Confira os materiais exigidos para a conversão. Sem minigame.</p>';
        action = `<button type="button" class="tanner-primary-action" data-recipe="${esc(recipe.id)}" ${disabled}>Processar material</button>`;
      }

      const art = recipe && (isEquipment ? (complete ? finishStage : workflow?.stage || stages[0][0]) : 'tanner-processing');
      const caption = complete ? 'Os materiais serão consumidos na confirmação.' : workflow ? 'Conclua as etapas para liberar a confirmação.' : 'Prepare todos os requisitos para começar.';
      layout.render({ view, recipes, recipe, busy, message, project: workflow, process, art, action, caption,
        stages: isEquipment ? stages : null, stageIndex: !workflow ? -1 : complete ? stages.length : workflow.stageIndex });
    }

    async function pullSnapshot() {
      const result = await context.request('professions', profile.api.snapshot, withProfession({}));
      if (!result?.ok || disposed) return result;
      const recipes = [...(result.recipes || [])];
      const equipmentRecipes = [...(result.equipmentRecipes || [])];
      let offset = result.nextOffset;
      while (offset != null && !disposed) {
        if (offset !== recipes.length + equipmentRecipes.length || offset <= 0) throw new Error('Lista de receitas incompleta. Clique em Atualizar.');
        const page = await context.request('professions', profile.api.snapshot, withProfession({ offset, workshopId: result.workshopId }));
        if (!page?.ok) return page;
        if (page.workshopId !== result.workshopId) throw new Error('A bancada mudou durante o carregamento. Interaja novamente.');
        if (!page.recipes?.length && !page.equipmentRecipes?.length) throw new Error('O servidor enviou uma página de receitas vazia. Clique em Atualizar.');
        if (page.recipes?.length) recipes.push(...page.recipes);
        if (page.equipmentRecipes?.length) equipmentRecipes.push(...page.equipmentRecipes);
        offset = page.nextOffset;
      }
      updateWorkflow(result.workflow);
      view = { ...result, recipes, ...(result.equipmentRecipes ? { equipmentRecipes } : {}) };
      if (result.workflow?.recipeId) selectedRecipeId = result.workflow.recipeId;
      return result;
    }

    async function refresh() {
      if (busy || disposed) return;
      endDrag();
      busy = true; message = ''; render();
      try {
        const result = await pullSnapshot();
        if (!result?.ok) throw Object.assign(new Error(result?.message || result?.error?.message || result?.code || result?.error?.code || ''), { code: result?.code || result?.error?.code });
      } catch (error) {
        message = error?.message || 'A sessão da oficina expirou. ' + profile.fallback;
      } finally { busy = false; render(); }
    }

    async function sendAction(name, payload) {
      if (busy || disposed) return;
      endDrag();
      busy = true; message = ''; render();
      try {
        const result = await context.request('professions', name, withProfession(payload));
        // A rejected trace still returns the server's retry state; keep it so the next attempt is correct.
        if (!result?.ok && result?.workflow) updateWorkflow(result.workflow);
        if (!result?.ok) throw Object.assign(new Error(result?.message || result?.error?.message || result?.code || result?.error?.code || ''), { code: result?.code || result?.error?.code });
        message = result.message || 'Etapa registrada pelo servidor.';
        updateWorkflow(result.workflow);
        if (payload.action === 'mold' && result.workflow?.stage === traceStage) await pullSnapshot();
      } catch (error) {
        if (payload.action === 'stretch' || payload.action === 'carve') leather = { startedAt: null, down: null, strokes: [] };
        if (payload.action === 'polish') polish = { path: [], startedAt: 0, sent: false };
        message = (error?.message || 'Não foi possível avançar nesta oficina.') + ' Clique em Atualizar para consultar o estado da etapa no servidor.';
      }
      finally { busy = false; render(); }
    }

    function advanceEquipment() {
      const stage = view?.workflow?.stage;
      if (stage) void sendAction(profile.api.advance, { expectedStage: stage });
    }

    // Aetherius (24/11): com FPS baixo na interface o corte de couro não passava. Os eventos do mouse
    // chegam espaçados: (1) o tempo agora vem do próprio evento (event.timeStamp), não da hora em que o
    // handler rodou; (2) o ponto do meio é o mais próximo do alvo AO LONGO do traço (entre amostras), não
    // só nas amostras, que ficavam longe do alvo quando o mouse andava muito entre dois quadros.
    function eventNow(event) {
      const origin = typeof performance !== 'undefined' ? performance.timeOrigin : NaN;
      const at = Number(event?.timeStamp);
      const value = Number.isFinite(origin) && at > 0 ? Math.round(origin + at) : NaN;
      const now = Date.now();
      return Number.isFinite(value) && value <= now && now - value < 1000 ? value : now;
    }
    function leatherDown(event) {
      if (disposed) return;
      const svg = drag?.svg.matches('[data-leather-canvas]') ? drag.svg : null, challenge = view?.workflow?.challenge;
      if (!svg || !container.contains(svg) || busy || leather.down || !['leather-stretch', 'leather-carve'].includes(challenge?.kind)) return;
      const point = localPoint(svg, event);
      if (!point) return;
      event.preventDefault?.();
      const at = eventNow(event);
      if (leather.startedAt === null) leather.startedAt = at;
      leather.down = { ...point, t: Math.max(0, at - leather.startedAt), pointerId: event.pointerId, last: { ...point, t: Math.max(0, at - leather.startedAt) }, cur: point };
      leatherLive(svg, leather.down);
    }

    function leatherUp(event, svg) {
      if (!leather.down || event.pointerId !== leather.down.pointerId) return;
      const down = leather.down;
      leather.down = null;
      if (disposed || busy) return;
      const workflow = view?.workflow, c = workflow?.challenge;
      if (!svg || !container.contains(svg) || !['leather-stretch', 'leather-carve'].includes(c?.kind)) return;
      const point = localPoint(svg, event);
      if (!point) return;
      const up = Math.max(down.t + 1, eventNow(event) - leather.startedAt);
      if (c.kind === 'leather-carve') considerMid(down, down.last, { ...point, t: up }, c.targets[leather.strokes.length]);
      if (up > (c.maxMs || 20000)) {
        leather = { startedAt: null, down: null, strokes: [] };
        message = 'Tempo esgotado. A etapa recomeçou, sem custo.';
        render();
        return;
      }
      const mid = down.mid || {x: down.x, y: down.y, t: down.t};
      const target = c.targets[leather.strokes.length];
      const off = Math.hypot(down.x - target.x1, down.y - target.y1) > target.radius ||
        Math.hypot(point.x - target.x2, point.y - target.y2) > target.radius ||
        (c.kind === 'leather-carve' && Math.hypot(mid.x - target.xm, mid.y - target.ym) > target.radius);
      const held = up - down.t;
      if (off || Math.abs(held - target.duration) > target.tolerance) {
        leather = { startedAt: null, down: null, strokes: [] };
        message = off ? 'Traço fora das marcas. Recomece a sequência, sem custo.' :
          `Duração ${(held / 1000).toFixed(2)} s; necessária ${(target.duration / 1000).toFixed(2)} s ± ${target.tolerance} ms. Recomece, sem custo.`;
        render();
        return;
      }
      leather.strokes.push({x1: down.x, y1: down.y, x2: point.x, y2: point.y, down: down.t, up,
        ...(c.kind === 'leather-carve' ? {xm: mid.x, ym: mid.y, mid: mid.t} : {})});
      if (leather.strokes.length === c.targets.length) {
        message = 'Passadas concluídas. Validando com o servidor…';
        void sendAction(profile.api.input, {action: c.kind === 'leather-stretch' ? 'stretch' : 'carve', expectedStage: workflow.stage,
          attemptId: c.attemptId, strokes: leather.strokes});
      } else { message = `Passada ${leather.strokes.length}/${c.targets.length} certa. Próxima: comece no novo INÍCIO.`; render(); }
    }

    function leatherMove(event) {
      if (disposed) return;
      const svg = drag?.svg, c = view?.workflow?.challenge;
      if (!svg || !leather.down || !['leather-stretch', 'leather-carve'].includes(c?.kind) || event.pointerId !== leather.down.pointerId) return;
      const target = c.targets[leather.strokes.length];
      if (!target) return;
      const now = localPoint(svg, event);
      if (now) { leather.down.cur = now; leatherLive(svg, leather.down); }
      if (c.kind !== 'leather-carve') return;
      const samples = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [];
      for (const sample of (samples.length ? samples : [event])) {
        const point = localPoint(svg, sample);
        if (!point) continue;
        const next = { ...point, t: Math.max(leather.down.t, eventNow(sample) - leather.startedAt) };
        considerMid(leather.down, leather.down.last, next, target);
        leather.down.last = next;
      }
    }
    // Ponto do segmento a→b mais próximo do meio do alvo (tempo interpolado junto).
    function considerMid(down, a, b, target) {
      if (!down || !b || !target || !Number.isFinite(target.xm)) return;
      const from = a || b, dx = b.x - from.x, dy = b.y - from.y, len = dx * dx + dy * dy;
      const k = len > 0 ? Math.max(0, Math.min(1, ((target.xm - from.x) * dx + (target.ym - from.y) * dy) / len)) : 0;
      const x = from.x + dx * k, y = from.y + dy * k, t = Math.round(from.t + (b.t - from.t) * k);
      const distance = Math.hypot(x - target.xm, y - target.ym);
      if (!down.mid || distance < down.mid.distance) down.mid = { x, y, t: Math.min(Math.max(t, down.t), b.t), distance };
    }

    function submitMold() {
      const stage = view?.workflow?.stage;
      if (stage === traceStage && moldPath.length >= 2) {
        void sendAction(profile.api.input, { action: 'mold', expectedStage: stage, path: moldPath });
      }
    }

    function addMoldPoint(event) {
      if (disposed) return;
      const svg = drag?.svg.matches('[data-mold-canvas]') ? drag.svg : null;
      if (!svg || !container.contains(svg) || busy || view?.workflow?.stage !== traceStage) return;
      const transform = svg.getScreenCTM();
      if (!transform) return;
      const cursor = svg.createSVGPoint();
      cursor.x = event.clientX;
      cursor.y = event.clientY;
      const local = cursor.matrixTransform(transform.inverse());
      const at = eventNow(event);
      if (moldStartedAt === null) moldStartedAt = at;
      // Three decimal places keep even a full trace within the UI protocol envelope.
      const point = {
        x: Math.round(Math.max(0, Math.min(100, local.x)) * 10) / 1000,
        y: Math.round(Math.max(0, Math.min(100, local.y)) * 10) / 1000,
        t: Math.max(0, at - moldStartedAt)
      };
      const previous = moldPath[moldPath.length - 1];
      const dist = previous ? Math.hypot(point.x - previous.x, point.y - previous.y) : Infinity;
      const dt = previous ? point.t - previous.t : Infinity;
      if (previous && (dt <= 0 || (dt < 100 && (dist < 0.015 || (dt < 30 && dist < 0.05))))) return;
      if (moldPath.length >= 400) return;
      moldPath.push(point);
      const trace = container.querySelector('[data-mold-trace]');
      if (trace) trace.setAttribute('points', moldCoordinates(moldPath));
      const counter = container.querySelector('[data-mold-points]');
      if (counter) counter.textContent = `${moldPath.length} pontos`;
      const coverage = container.querySelector('[data-mold-coverage]');
      const challenge = view.workflow.challenge;
      if (coverage) coverage.textContent = moldCoverageText(moldStats(moldPath, challenge.target, challenge.radius || .055));
    }

    function updateChallengeClock() {
      if (disposed || !view?.workflow) return;
      const workflow = view.workflow;
      const challenge = workflow.challenge;
      if (challenge?.kind === 'leather-stretch' || challenge?.kind === 'leather-carve') {
        if (leather.startedAt !== null && !busy && Date.now() - leather.startedAt > (challenge.maxMs || 20000)) {
          leather = { startedAt: null, down: null, strokes: [] };
          message = 'Tempo esgotado. A etapa recomeçou, sem custo.';
          render();
          return;
        }
        const label = container.querySelector('[data-leather-clock]');
        const fill = container.querySelector('[data-leather-fill]');
        const target = challenge.targets?.[leather.strokes.length];
        if (leather.down && target) {
          const held = Math.max(0, Date.now() - leather.startedAt - leather.down.t);
          const early = held < target.duration - target.tolerance, late = held > target.duration + target.tolerance;
          if (label) label.textContent = `${(held / 1000).toFixed(2).replace('.', ',')} s · ${early ? 'segure mais' : late ? 'passou do tempo, solte e recomece' : 'solte agora no FIM!'}`;
          if (fill) { fill.style.left = `${Math.min(100, held / leatherScale(target) * 100).toFixed(2)}%`; fill.dataset.state = early ? 'early' : late ? 'late' : 'ok'; }
        } else {
          if (label) label.textContent = 'Pressione no INÍCIO';
          if (fill) { fill.style.left = '0%'; fill.dataset.state = ''; }
        }
        return;
      }
      const clock = container.querySelector('[data-tanner-clock]');
      const progress = container.querySelector('[data-tanner-progress]');
      const button = container.querySelector('[data-tanner-input]');
      if (!challenge || !clock || !progress) return;
      if (challenge.kind === 'mold-trace') {
        const lastT = moldPath[moldPath.length - 1]?.t || 0;
        const activeT = moldActiveMs(moldPath);
        const maxMs = challenge.maximumDurationMs || 60000;
        const remaining = Math.max(0, challenge.minimumDurationMs - activeT);
        clock.textContent = moldPath.length >= 400 && activeT < challenge.minimumDurationMs
          ? 'Limite de pontos atingido · limpe para recomeçar'
          : lastT > maxMs ? 'Tempo máximo excedido · limpe para recomeçar'
          : moldStartedAt === null ? 'Comece no círculo'
          : remaining ? `${(remaining / 1000).toFixed(1)} s de traçado` : 'Tempo concluído';
        progress.style.width = `${Math.min(100, activeT / challenge.minimumDurationMs * 100)}%`;
        if (button) button.disabled = busy || moldPath.length < 2 || activeT < challenge.minimumDurationMs || lastT > maxMs;
      } else if (challenge.kind === 'stitch-timing') {
        const elapsed = Math.max(0, Date.now() - Number(challenge.windowStartedAt || Date.now()));
        clock.textContent = elapsed >= challenge.intervalMs ? 'Janela encerrada · registrando erro' : `${Math.max(0, (challenge.intervalMs - elapsed) / 1000).toFixed(1)} s`;
        progress.style.left = `${Math.min(100, elapsed / challenge.intervalMs * 100)}%`;
        const target = container.querySelector('[data-tanner-target]');
        if (target) target.style.left = `${challenge.targetDelayMs / challenge.intervalMs * 100}%`;
        if (button) button.disabled = busy;
        if (elapsed >= challenge.intervalMs && sewingTimeoutFor !== challenge.windowStartedAt && !busy) {
          sewingTimeoutFor = challenge.windowStartedAt;
          void sendAction(profile.api.input, { action: 'stitch', expectedStage: rhythmStage });
        }
      } else if (challenge.kind === 'hem-sequence') {
        const elapsed = hem.startedAt ? Date.now() - hem.startedAt : 0;
        const remaining = Math.max(0, challenge.timeLimitMs - elapsed);
        clock.textContent = hem.startedAt ? `${(remaining / 1000).toFixed(1)} s restantes` : 'O tempo começa no primeiro ponto';
        progress.style.width = `${Math.min(100, elapsed / challenge.timeLimitMs * 100)}%`;
        if (hem.startedAt && !remaining && !busy) restartHem('O tempo acabou. A bainha recomeçou, sem custo.');
      } else if (challenge.kind === 'finish-timing') {
        const elapsed = Math.max(0, Date.now() - Number(challenge.stageStartedAt || Date.now()));
        const cycle = Number(challenge.cycleMs || 1);
        const phase = elapsed % cycle;
        clock.textContent = 'Acompanhe o marcador';
        progress.style.left = `${Math.min(100, phase / cycle * 100)}%`;
        const target = container.querySelector('[data-tanner-target]');
        if (target) target.style.left = `${challenge.targetDelayMs / cycle * 100}%`;
        if (button) button.disabled = busy;
      }
    }

    async function craft(recipeId) {
      if (busy || disposed || !/^[a-z0-9.-]{1,96}$/.test(recipeId)) return;
      busy = true; message = ''; render();
      try {
        const result = await context.request('professions', profile.api.craft, withProfession({ recipeId }));
        if (!result?.ok) throw Object.assign(new Error(result?.message || ''), { code: result?.code });
        message = result.message || 'Produção concluída.';
        const next = await pullSnapshot();
        if (!next?.ok) message = next?.message || message;
      } catch (error) { message = error?.message || 'Não foi possível processar essa receita.'; }
      finally { busy = false; render(); }
    }

    function onWorkshopClick(event) {
      if (layout.onFilterClick(event)) return;
      const selected = event.target.closest('[data-select-recipe]');
      if (selected && container.contains(selected)) {
        selectedRecipeId = selected.dataset.selectRecipe; render(); return;
      }
      const recipe = event.target.closest('[data-recipe]');
      if (recipe && container.contains(recipe)) { void craft(recipe.dataset.recipe); return; }
      const equipmentRecipe = event.target.closest('[data-equipment-recipe]');
      if (equipmentRecipe && container.contains(equipmentRecipe)) {
        void sendAction(profile.api.begin, { recipeId: equipmentRecipe.dataset.equipmentRecipe }); return;
      }
      const actionButton = event.target.closest('[data-action]');
      const actionName = actionButton?.dataset.action;
      if (actionName === 'refresh') void refresh();
      if (actionName === 'back') context.navigate('/professions');
      if (actionName === 'clear-mold' && !busy && view?.workflow?.stage === traceStage) {
        moldPath = [];
        moldStartedAt = null;
        render();
      }
      if (actionName === 'hem-reset' && !busy) restartHem('');
      if (actionName === 'polish-reset' && !busy) { polish = { path: [], startedAt: 0, sent: false }; message = ''; render(); }
      if (actionName === 'leather-reset' && !busy) { leather = { startedAt: null, down: null, strokes: [] }; message = ''; render(); }
      if (actionName === 'advance-equipment') advanceEquipment();
      if (actionName === 'finish-equipment') {
        const recipeId = actionButton.dataset.recipeId;
        if (recipeId) void craft(recipeId);
      }
      const minigameAction = event.target.closest('[data-tanner-input]')?.dataset.tannerInput;
      if (minigameAction === 'mold') submitMold();
      if (minigameAction === 'stitch' || minigameAction === 'finish') {
        void sendAction(profile.api.input, { action: minigameAction, expectedStage: view?.workflow?.stage });
      }
    }
    function onPointerDown(event) {
      if (disposed || event.button !== 0) return;
      const svg = event.target.closest('[data-mold-canvas], [data-leather-canvas], [data-polish-canvas]');
      if (!svg) { hemClick(event); return; }
      if (busy || drag || !container.contains(svg)) return;
      event.preventDefault();
      drag = { svg, id: event.pointerId };
      // The container survives layout.render(), unlike a stage canvas.
      container.setPointerCapture?.(event.pointerId);
      addMoldPoint(event);
      leatherDown(event);
      polishPoint(event);
    }
    function onPointerMove(event) {
      if (!drag || event.pointerId !== drag.id) return;
      if (!(event.buttons & 1)) { endDrag(); return; }
      leatherMove(event);
      addMoldPoint(event);
      polishPoint(event);
    }
    function releaseDrag() {
      const current = drag;
      drag = null;
      if (current && container.hasPointerCapture?.(current.id)) container.releasePointerCapture(current.id);
    }
    function endDrag(event) {
      if (event?.pointerId !== undefined && event.pointerId !== drag?.id) return;
      releaseDrag();
      leather.down = null;
    }
    function onPointerUp(event) {
      if (!drag || event.pointerId !== drag.id || event.button !== 0) return;
      const { svg } = drag;
      addMoldPoint(event); // Keep the final segment when no pointermove arrived before release.
      releaseDrag();
      leatherUp(event, svg);
    }
    container.addEventListener('click', onWorkshopClick);
    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('lostpointercapture', endDrag);
    window.addEventListener?.('pointerup', onPointerUp);
    window.addEventListener?.('pointercancel', endDrag);
    window.addEventListener?.('blur', endDrag);
    function handleFinishKey(event) {
      if (disposed) return;
      if (event.code !== 'Space' || event.defaultPrevented
        || event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
      if (view?.workflow?.stage !== finishStage || view.workflow.challenge?.kind !== 'finish-timing') {
        if (!event.target?.closest?.('button, summary, [role="button"]')) event.preventDefault();
        return;
      }
      event.preventDefault();
      if (!busy && !event.repeat) void sendAction(profile.api.input, { action: 'finish', expectedStage: finishStage });
    }
    window.addEventListener('keydown', handleFinishKey);
    void refresh();
    render();
    challengeClock = window.setInterval(updateChallengeClock, 50);
    return disposable(() => {
      disposed = true;
      endDrag();
      layout.dispose();
      container.removeEventListener('click', onWorkshopClick);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('lostpointercapture', endDrag);
      window.removeEventListener?.('pointerup', onPointerUp);
      window.removeEventListener?.('pointercancel', endDrag);
      window.removeEventListener?.('blur', endDrag);
      if (challengeClock !== null) window.clearInterval(challengeClock);
      window.removeEventListener('keydown', handleFinishKey);
      container.replaceChildren();
    });
  }

  function mountForgeWorkshop(container, context, professionId) {
    const profile = forgeProfiles[professionId];
    let selectedRecipeId = takePendingRecipe();
    const singleRecipeId = selectedRecipeId;
    const layout = createWorkshopLayout(container, professionId, { singleRecipe: !!singleRecipeId });
    let view = null;
    let busy = false;
    let message = '';
    let disposed = false;
    const forgeStages = profile.stages;
    let forgeReceivedAt = 0;
    let heat = null;
    let forgeGame = null;

    function forgeSyncGame() {
      const c = view?.forge?.forgeGame;
      if (!c) { forgeGame = null; return; }
      if (forgeGame?.attemptId !== c.attemptId) forgeGame = {attemptId: c.attemptId, c, start: 0, down: null, entries: [], sent: false,
        state: {air: 0, temp: c.start, done: 0}, tick: 0, pumpIndex: 0};
    }

    // Ornate bar of the reference: dark track, gold frame, diamond caps, green window, light needle.
    const gameGauge = (zoneLeft, zoneWidth, needleAttr, needleLeft = 0, extra = '') =>
      `<div class="ws-gauge ${extra}"><span class="ws-gauge-zone" ${needleAttr === 'data-forge-needle' ? 'data-forge-zone' : ''} style="left:${zoneLeft.toFixed(2)}%;width:${zoneWidth.toFixed(2)}%"></span><span class="ws-gauge-needle" ${needleAttr} style="left:${needleLeft.toFixed(2)}%"></span></div>`;
    const holdScaleMs = 2000;

    const seasonJars = [['salt', 'SAL'], ['herbs', 'ERVAS'], ['spice', 'PIMENTA']];
    function seasonPath(g) {
      const points = [[...g.c.start]];
      g.entries.forEach((pinch, i) => points.push(stepSeason(points[points.length - 1], g.c, pinch.jar, pinch.up - pinch.down, i)));
      return points;
    }
    function seasonMarkup(c) {
      const g = forgeGame;
      const points = seasonPath(g);
      const here = points[points.length - 1];
      const distance = Math.hypot(here[0] - c.target[0], here[1] - c.target[1]);
      const state = distance <= c.radius ? 'No ponto' : distance <= c.radius * 2 ? 'Quase lá' : 'Longe do ponto';
      const xy = p => `${(p[0] * 100).toFixed(2)},${(p[1] * 100).toFixed(2)}`;
      const [sx, sy] = [c.corners.salt, c.corners.herbs, c.corners.spice].map(p => p).reduce((a, p) => [a[0] + p[0] / 3, a[1] + p[1] / 3], [0, 0]);
      return `<div class="forge-v2 ws-season-game">
        <svg class="ws-season" data-season-board viewBox="0 0 100 100" role="img" aria-label="Triângulo de sabores">
          <path class="ws-line" d="M${xy(c.corners.salt)} L${xy(c.corners.herbs)} L${xy(c.corners.spice)} Z"/>
          <path class="ws-line ws-fine" d="M${xy(c.corners.salt)} L${(sx * 100).toFixed(2)},${(sy * 100).toFixed(2)} M${xy(c.corners.herbs)} L${(sx * 100).toFixed(2)},${(sy * 100).toFixed(2)} M${xy(c.corners.spice)} L${(sx * 100).toFixed(2)},${(sy * 100).toFixed(2)}"/>
          <circle class="ws-season-target" cx="${(c.target[0] * 100).toFixed(2)}" cy="${(c.target[1] * 100).toFixed(2)}" r="${(c.radius * 100).toFixed(2)}"/>
          <polyline class="ws-season-trail" points="${points.map(xy).join(' ')}"/>
          <path class="ws-season-preview" data-season-preview d="M${xy(here)} L${xy(here)}"/>
          <path class="ws-season-dot" data-season-dot transform="translate(${xy(here)})" d="M0 -2.6 L2.6 0 L0 2.6 L-2.6 0 Z"/>
          <text class="ws-season-label" x="${(c.corners.salt[0] * 100).toFixed(2)}" y="${(c.corners.salt[1] * 100 - 3).toFixed(2)}" text-anchor="middle">SAL</text>
          <text class="ws-season-label" x="${(c.corners.herbs[0] * 100).toFixed(2)}" y="${(c.corners.herbs[1] * 100 + 7).toFixed(2)}" text-anchor="middle">ERVAS</text>
          <text class="ws-season-label" x="${(c.corners.spice[0] * 100).toFixed(2)}" y="${(c.corners.spice[1] * 100 + 7).toFixed(2)}" text-anchor="middle">PIMENTA</text>
        </svg>
        <div class="ws-hud"><span data-season-state class="${distance <= c.radius ? 'is-ok' : ''}">${state}</span><span>Pitadas ${g.entries.length} / ${c.maxPinches}</span></div>
        <div class="ws-thin"><i data-season-dose></i></div>
        <div class="ws-season-jars" role="group" aria-label="Potes de tempero">${seasonJars.map(([jar, label]) => `<button type="button" class="ws-key" data-season-jar="${jar}" ${g.entries.length >= c.maxPinches || g.sent ? 'disabled' : ''}>${label}</button>`).join('')}</div>
        <p class="ws-season-help">Segure um pote para dosar: quanto mais tempo, mais o sabor vai para aquele canto. Não dá para tirar tempero depois.</p>
        <div class="ws-season-actions"><button type="button" class="ws-game-button" data-season-serve ${!g.entries.length || g.sent || busy ? 'disabled' : ''}>SERVIR</button><button type="button" class="ws-link-button" data-season-reset ${!g.entries.length || g.sent || busy ? 'disabled' : ''}>RECOMEÇAR</button></div>
      </div>`;
    }

    function forgeGameMarkup(c) {
      if (c.kind === 'season-balance') return seasonMarkup(c);
      if (c.kind === 'forge-bellows') {
        return `<div class="forge-v2">
          <div class="ws-scale"><span>FRIO</span><span>RUBRO</span><span>AMARELO</span><span>BRANCO</span></div>
          ${gameGauge((c.center - c.zoneHalf) * 100, c.zoneHalf * 200, 'data-forge-needle', c.start * 100, 'is-heat')}
          <div class="ws-hud"><span data-forge-metal>Metal frio</span><span data-forge-bellows-status>Acione o fole para começar</span></div>
          <div class="ws-thin"><i data-forge-bellows-progress></i></div>
          <div class="ws-keyhint"><button type="button" class="ws-key" data-forge-bellows>ESPAÇO</button><span>Bombeie o fole (tecla ou clique). O calor reage<br>com atraso: mantenha o ponteiro na faixa verde.</span></div>
        </div>`;
      }
      const hammer = c.kind === 'forge-hammer';
      const list = hammer ? c.targets : c.dips;
      const index = forgeGame?.entries.length || 0;
      const target = list[index];
      if (!target) return busy ? '<p>Validando tentativa…</p>' : '<p>Tentativa encerrada.</p><button type="button" class="ws-game-button" data-action="refresh">ATUALIZAR</button>';
      const wanted = hammer ? target.force : target.duration;
      const zone = gameGauge((wanted - target.tolerance) / holdScaleMs * 100, target.tolerance * 2 / holdScaleMs * 100, 'data-forge-v2-meter');
      const steps = `<ol class="ws-pips" aria-label="Progresso">${list.map((_, i) => `<li class="${i < index ? 'is-done' : i === index ? 'is-current' : ''}"></li>`).join('')}</ol>`;
      if (hammer) {
        return `<div class="forge-v2">
          <svg class="forge-v2-blade-svg" data-forge-board viewBox="0 0 100 100" role="img" aria-label="Lâmina para moldar">
            <defs><linearGradient id="ws-hot-blade" x1="0" x2="1"><stop offset="0" stop-color="#e98a3c" stop-opacity=".45"/><stop offset=".55" stop-color="#b8532a" stop-opacity=".28"/><stop offset="1" stop-color="#3a2a1d" stop-opacity=".2"/></linearGradient></defs>
            <path class="forge-v2-blade-shape" d="M4 40 L16 28 H86 L90 32 V48 L86 52 H16 Z"/>
            <path class="forge-v2-blade-line" d="M16 40 H84 M86 28 L96 24 V56 L86 52"/>
            ${c.targets.map((p, i) => `<g class="forge-v2-target ${i === index ? 'active' : i < index ? 'done' : ''}"><circle cx="${(p.x * 100).toFixed(2)}" cy="${(p.y * 100).toFixed(2)}" r="${(p.radius * 100).toFixed(2)}"/><text x="${(p.x * 100).toFixed(2)}" y="${(p.y * 100).toFixed(2)}" text-anchor="middle" dominant-baseline="central" pointer-events="none">${i + 1}</text></g>`).join('')}
          </svg>
          ${steps}
          ${zone}
          <div class="ws-hud"><span data-forge-v2-status>Golpe ${index + 1} de ${list.length}</span><span>Força certa: ${(wanted / 1000).toFixed(2)} s ± ${target.tolerance} ms</span></div>
          <div class="ws-keyhint"><kbd>MOUSE</kbd><span>Segure sobre o ponto marcado<br>e solte na faixa verde.</span></div>
        </div>`;
      }
      return `<div class="forge-v2">
        <svg class="forge-v2-quench" data-forge-water data-state="idle" viewBox="0 0 120 70" role="img" aria-label="Tina de têmpera">
          <path class="ws-line" d="M14 30 H106 L100 64 H20 Z"/><path class="ws-line ws-fine" d="M18 40 C30 36 42 44 54 40 S78 36 90 40 S100 44 102 40"/>
          <path class="forge-v2-quench-blade" d="M58 2 L62 2 L62 34 L60 40 L58 34 Z"/><path class="ws-line ws-fine" d="M54 8 H66"/>
          <path class="forge-v2-steam" d="M48 28 C44 22 52 18 48 10 M60 26 C56 20 64 16 60 8 M72 28 C68 22 76 18 72 10"/>
        </svg>
        ${steps}
        ${zone}
        <div class="ws-hud"><span data-forge-v2-status>Imersão ${index + 1} de ${list.length}</span><span>Tempo certo: ${(wanted / 1000).toFixed(2)} s ± ${target.tolerance} ms</span></div>
        <div class="ws-keyhint"><button type="button" class="ws-key" data-forge-dip>SEGURE</button><span>Segure para mergulhar a peça<br>e solte na faixa verde.</span></div>
      </div>`;
    }

    function forgeGameDown(event) {
      if (disposed) return;
      const g = forgeGame;
      if (!g || g.sent || busy || event.button !== 0 || g.down) return;
      if (g.c.kind === 'forge-bellows') return;
      if (g.c.kind === 'season-balance') {
        const jar = event.target.closest('[data-season-jar]');
        if (!jar || !container.contains(jar) || jar.disabled || g.entries.length >= g.c.maxPinches) return;
        event.preventDefault?.();
        const now = Date.now();
        if (!g.start) g.start = now;
        const previous = g.entries[g.entries.length - 1];
        g.down = { jar: jar.dataset.seasonJar, down: Math.max(now - g.start, previous ? previous.up : 0) };
        return;
      }
      const hammer = g.c.kind === 'forge-hammer';
      const el = event.target.closest(hammer ? '[data-forge-board]' : '[data-forge-dip]');
      if (!el || !container.contains(el)) return;
      event.preventDefault?.();
      let point = null;
      if (hammer) {
        point = localPoint(el, event);
        if (!point) {
          const rect = el.getBoundingClientRect?.();
          if (!rect?.width || !rect?.height) return;
          point = {
            x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
            y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
          };
        }
      }
      const now = Date.now();
      if (!g.start) g.start = now;
      g.down = { down: now - g.start, ...(hammer ? point : {}) };
    }

    function forgeGameUp() {
      const g = forgeGame;
      if (!g?.down || g.sent) return;
      if (g.c.kind === 'season-balance') {
        // The dose is bounded on both sides, so every pinch the jar accepts is a valid input for the server.
        const held = Math.max(g.c.minHoldMs, Math.min(g.c.maxHoldMs, Date.now() - g.start - g.down.down));
        g.entries.push({ jar: g.down.jar, down: g.down.down, up: g.down.down + held });
        g.down = null;
        if (!disposed) render();
        return;
      }
      const up = Math.max(g.down.down + 1, Date.now() - g.start);
      g.entries.push({ ...g.down, up });
      g.down = null;
      if (disposed || busy) return;
      if (up > g.c.maxMs) {
        forgeGame = null;
        message = 'Tempo esgotado. Tente novamente, sem custo.';
        render();
        return;
      }
      const hammer = g.c.kind === 'forge-hammer';
      // Immediate feedback: the targets are public, so a clear miss restarts the sequence here (attempts are free)
      // instead of after the last strike. The server still replays and decides on the full sequence.
      const i = g.entries.length - 1, entry = g.entries[i], target = (hammer ? g.c.targets : g.c.dips)[i];
      const wanted = hammer ? target.force : target.duration, held = entry.up - entry.down;
      const offPoint = hammer && Math.hypot(entry.x - target.x, entry.y - target.y) > target.radius;
      if (offPoint || Math.abs(held - wanted) > target.tolerance) {
        forgeGame = null;
        const what = hammer ? `Golpe ${i + 1}` : `Imersão ${i + 1}`;
        message = offPoint ? `${what} fora do ponto marcado. Recomece a sequência, sem custo.`
          : `${what} ${held < wanted ? (hammer ? 'fraco' : 'curta') : (hammer ? 'forte' : 'longa')} demais: ${(held / 1000).toFixed(2)} s (certo ${(wanted / 1000).toFixed(2)} s ± ${target.tolerance} ms). Recomece, sem custo.`;
        render();
        return;
      }
      if (g.entries.length === (hammer ? g.c.targets.length : g.c.dips.length)) {
        g.sent = true;
        void interactWithForge(hammer ? 'hammer' : 'quench');
      } else render();
    }

    function forgeGameAnimate() {
      const g = forgeGame;
      if (g?.c.kind === 'forge-bellows') { forgeAdvanceBellows(); return; }
      if (g?.c.kind === 'season-balance') {
        if (!g.down) return;
        const held = Math.max(g.c.minHoldMs, Math.min(g.c.maxHoldMs, Date.now() - g.start - g.down.down));
        const points = seasonPath(g), here = points[points.length - 1];
        const next = stepSeason(here, g.c, g.down.jar, held, g.entries.length);
        const preview = container.querySelector('[data-season-preview]');
        if (preview) preview.setAttribute('d', `M${(here[0] * 100).toFixed(2)},${(here[1] * 100).toFixed(2)} L${(next[0] * 100).toFixed(2)},${(next[1] * 100).toFixed(2)}`);
        const dose = container.querySelector('[data-season-dose]');
        if (dose) dose.style.width = `${(held / g.c.maxHoldMs * 100).toFixed(1)}%`;
        return;
      }
      if (!g?.down) return;
      const elapsed = Date.now() - g.start - g.down.down;
      const meter = container.querySelector('[data-forge-v2-meter]');
      if (meter) meter.style.left = `${Math.min(100, elapsed / holdScaleMs * 100)}%`;
      const water = container.querySelector('[data-forge-water]');
      const dip = g.c.dips?.[g.entries.length];
      if (water && dip) water.dataset.state = elapsed < dip.duration - dip.tolerance ? 'early' : elapsed <= dip.duration + dip.tolerance ? 'ok' : 'late';
    }

    function forgeAdvanceBellows(now = Date.now()) {
      const g = forgeGame;
      if (!g || g.c.kind !== 'forge-bellows' || !g.start || g.sent || busy) return;
      const c = g.c, target = Math.min(c.maxTicks, Math.floor((now - g.start) / c.tickMs));
      while (g.tick < target && g.state.done < c.doneTicks) {
        let count = 0;
        while (g.pumpIndex < g.entries.length && g.entries[g.pumpIndex].t <= g.tick * c.tickMs) { count++; g.pumpIndex++; }
        g.state = forgeStepBellows(g.state, c, count); g.tick++;
      }
      const metal = container.querySelector('[data-forge-metal]');
      const half = c.zoneHalf * Math.max(c.floor, c.zoneShrink ** Math.floor(g.state.done / 10));
      const zoneEl = container.querySelector('[data-forge-zone]');
      if (zoneEl) { zoneEl.style.left = `${((c.center - half) * 100).toFixed(2)}%`; zoneEl.style.width = `${(half * 200).toFixed(2)}%`; }
      const needle = container.querySelector('[data-forge-needle]');
      if (needle) needle.style.left = `${Math.max(0, Math.min(100, g.state.temp * 100)).toFixed(2)}%`;
      if (metal) {
        metal.textContent = g.state.temp < c.center - half ? 'Metal escuro · bombeie mais' : g.state.temp > c.center + half ? 'Claro demais · espere esfriar' : 'Cor certa';
        metal.dataset.state = g.state.temp < c.center - half ? 'cold' : g.state.temp > c.center + half ? 'hot' : 'ok';
      }
      const progress = container.querySelector('[data-forge-bellows-progress]');
      if (progress) progress.style.width = `${Math.min(100, g.state.done / c.doneTicks * 100)}%`;
      const status = container.querySelector('[data-forge-bellows-status]');
      if (status) status.textContent = `${Math.round(g.state.done / c.doneTicks * 100)}% aquecido`;
      if (g.state.done >= c.doneTicks || g.tick >= c.maxTicks) { g.sent = true; void interactWithForge('bellows'); }
    }

    function forgePumpBellows() {
      if (disposed) return;
      const g = forgeGame;
      if (!g || g.c.kind !== 'forge-bellows' || g.sent || busy) return;
      const now = Date.now();
      if (!g.start) g.start = now;
      forgeAdvanceBellows(now);
      if (g.sent) return;
      const t = now - g.start;
      if (g.entries.length < g.c.maxPumps && (!g.entries.length || t - g.entries[g.entries.length - 1].t >= g.c.minGapMs)) g.entries.push({t});
    }

    // Local replay of the pot so the gauge moves; the server replays the same inputs and decides.
    function syncHeat() {
      const challenge = view?.forge?.heat;
      if (!challenge) { heat = null; return; }
      if (heat?.attemptId === challenge.attemptId) return;
      // The pot starts on the player's first press; the server only requires that much real time to have passed.
      heat = { attemptId: challenge.attemptId, challenge, startedAt: 0,
        state: { temp: challenge.start, done: 0, half: challenge.zoneHalf, over: 0 }, tick: 0, on: false, inputs: [], sent: false };
    }

    function setFire(on) {
      if (!heat || heat.sent || busy || heat.on === on || heat.inputs.length >= 400) return;
      if (!heat.startedAt) {
        if (!on) return;
        heat.startedAt = Date.now();
      }
      heat.on = on;
      heat.inputs.push({ t: heat.tick * heat.challenge.tickMs, on });
      const button = container.querySelector('[data-heat-hold]');
      button?.classList?.toggle?.('is-holding', on);
    }

    function heatMarkup(challenge) {
      const [title, text, button] = profile.heat;
      return `<div class="tanner-minigame heat-game" data-heat-game><div class="tanner-minigame-heading"><strong>${esc(title)}</strong><span>${zoneLabel(challenge.zoneHalf, 0.12)} · TENTATIVA ${Number(challenge.attempt || 1)}</span></div><p>${esc(text)}</p>
        <div class="heat-gauge" aria-hidden="true"><span class="heat-zone" data-heat-zone style="left:${((challenge.center - challenge.zoneHalf) * 100).toFixed(2)}%;width:${(challenge.zoneHalf * 200).toFixed(2)}%"></span><span class="heat-burn" style="left:${challenge.burnAt * 100}%"></span><span class="heat-needle" data-heat-needle style="left:${challenge.start * 100}%"></span></div>
        <div class="heat-scale" aria-hidden="true"><span>Frio</span><span>No ponto</span><span>Queimando</span></div>
        <div class="tanner-minigame-status"><span data-heat-status>Avive o fogo para começar</span><span data-heat-done-label>0%</span></div>
        <div class="tanner-timing-track"><i data-heat-done></i></div>
        <button type="button" class="heat-hold" data-heat-hold ${busy ? 'disabled' : ''}>${esc(button)}</button></div>`;
    }

    function advanceHeat() {
      if (!heat || !heat.startedAt || heat.sent || busy || disposed) return;
      const c = heat.challenge;
      const target = Math.min(c.maxTicks, Math.floor((Date.now() - heat.startedAt) / c.tickMs));
      while (heat.tick < target && !heat.state.cooked && !heat.state.burnt) {
        heat.state = stepHeat(heat.state, c, heat.tick, heat.on);
        heat.tick += 1;
      }
      const { temp, half, done, over } = heat.state;
      const zoneEl = container.querySelector('[data-heat-zone]');
      if (zoneEl) { zoneEl.style.left = `${(c.center - half) * 100}%`; zoneEl.style.width = `${half * 200}%`; }
      const needle = container.querySelector('[data-heat-needle]');
      if (needle) needle.style.left = `${temp * 100}%`;
      const doneBar = container.querySelector('[data-heat-done]');
      if (doneBar) doneBar.style.width = `${Math.min(100, done / c.doneTicks * 100)}%`;
      const doneLabel = container.querySelector('[data-heat-done-label]');
      if (doneLabel) doneLabel.textContent = `${Math.min(100, Math.round(done / c.doneTicks * 100))}% cozido`;
      const status = container.querySelector('[data-heat-status]');
      if (status) status.textContent = over ? 'Passando do ponto!' : Math.abs(temp - c.center) <= half ? 'No ponto' : temp < c.center ? 'Fogo baixo' : 'Fogo alto';
      if (heat.state.cooked || heat.state.burnt || heat.tick >= c.maxTicks) {
        heat.sent = true;
        void interactWithForge('cook');
      }
    }

    function forgeProcess(index) {
      const forge = view?.forge;
      if (!forge) return `<p>${esc(profile.idle[1])}</p>`;
      if (index === forgeStages.length) return `<p>${esc(profile.ready[1])}</p>`;
      if (forge.heat) return heatMarkup(forge.heat);
      if (forge.forgeGame) return forgeGameMarkup(forge.forgeGame);
      return `<p class="ws-hits">Acertos ${forge.completed} de ${forge.required} · ${zoneLabel(forge.toleranceMs, 450)}</p>
        <div class="forge-timing" aria-hidden="true">
          <span class="forge-zone" style="left:${100 * (forge.targetMs - forge.toleranceMs) / forge.cycleMs}%;width:${200 * forge.toleranceMs / forge.cycleMs}%"></span>
          <span class="forge-marker"></span>
        </div>
        <div class="ws-keyhint"><button type="button" class="ws-key" data-forge-action="strike" ${busy ? 'disabled' : ''}>ESPAÇO</button><span>${esc(forgeStages[index][3])}: pressione quando<br>o marcador entrar na faixa verde.</span></div>`;
    }

    function updateForgeMarker() {
      const forge = view?.forge;
      if (!forge?.cycleMs) return;
      const marker = container.querySelector('.forge-marker');
      if (marker) marker.style.left = (100 * ((forge.phaseMs + Date.now() - forgeReceivedAt) % forge.cycleMs) / forge.cycleMs) + '%';
    }

    function render() {
      if (disposed) return;
      const recipes = view?.recipes || [];
      const forge = view?.forge;
      if (forge) selectedRecipeId = forge.recipeId;
      syncHeat();
      forgeSyncGame();
      const recipe = recipes.find(item => item.id === selectedRecipeId) || (singleRecipeId ? undefined : recipes[0]);
      if (recipe) selectedRecipeId = recipe.id;
      const locked = isRankLocked(recipe, view?.profession?.rank);
      const disabled = busy || (!forge && recipe?.hasIngredients === false) ? 'disabled' : '';
      let steps = '';
      let process = '';
      let action = '';
      const index = forge?.stage === 'FINAL_COMMIT' ? forgeStages.length : forgeStages.findIndex(([id]) => id === forge?.stage);

      if (recipe && locked && !forge) {
        process = `<p class="tanner-lock-note">Esta receita exige o rank ${esc(rankName(recipeRank(recipe)))}.</p>`;
      } else if (recipe) {
        process = forge && index < 0 ? '<p>Atualize a oficina para continuar.</p>' : forgeProcess(index);
        if (!forge) {
          action = `<button type="button" class="tanner-primary-action" data-forge-action="begin" data-recipe-id="${esc(recipe.id)}" ${disabled}>${esc(profile.idle[2])}</button>`;
        } else {
          if (index === forgeStages.length) {
            action = `<button type="button" class="tanner-primary-action" data-workshop-craft="${esc(forge.recipeId)}" ${disabled}>${esc(profile.ready[2])}</button>`;
          }
          action += `<button type="button" class="forge-cancel" data-forge-action="cancel" ${disabled}>${esc(profile.cancel)}</button>`;
        }
      }

      const lastStage = forgeStages[forgeStages.length - 1][0];
      const art = recipe && (forge?.stage === 'FINAL_COMMIT' ? lastStage : forge?.stage || forgeStages[0][0]);
      const caption = forge?.stage === 'FINAL_COMMIT' ? 'Os materiais serão consumidos na confirmação.' : forge ? 'Conclua as etapas para liberar a confirmação.' : 'Prepare todos os requisitos para começar.';
      layout.render({ view, recipes, recipe, busy, message, project: forge, process, art, action, caption,
        stages: recipe && !(locked && !forge) ? forgeStages : null, stageIndex: forge ? index : -1 });
    }

    async function pullSnapshot() {
      const result = await context.request('professions', 'craftingWorkshopSnapshot', { profession: professionId });
      if (!result?.ok || disposed) return result;
      const receivedAt = Date.now();
      const recipes = [...result.recipes];
      let offset = result.nextOffset;
      while (offset != null && !disposed) {
        if (offset !== recipes.length || offset <= 0) throw new Error('Lista de receitas incompleta. Clique em Atualizar.');
        const page = await context.request('professions', 'craftingWorkshopSnapshot', { profession: professionId, offset, workshopId: result.workshopId });
        if (!page?.ok) return page;
        if (page.stationKeywordFormKey !== result.stationKeywordFormKey || page.workshopId !== result.workshopId) {
          throw new Error('A bancada mudou durante o carregamento. Interaja novamente.');
        }
        if (!page.recipes?.length) throw new Error('O servidor enviou uma página de receitas vazia. Clique em Atualizar.');
        recipes.push(...page.recipes);
        offset = page.nextOffset;
      }
      if (!disposed) {
        view = { ...result, recipes };
        forgeReceivedAt = receivedAt;
      }
      return result;
    }

    async function refresh() {
      if (busy || disposed) return;
      busy = true; message = ''; render();
      try {
        const result = await pullSnapshot();
        if (!result?.ok) throw new Error(result?.message || 'A sessão da oficina expirou. Interaja novamente com a bancada.');
      } catch (error) { message = error?.message || 'Não foi possível carregar as receitas.'; }
      finally { busy = false; render(); }
    }

    async function interactWithForge(action, recipeId) {
      if (busy || disposed || !view?.workshopId) return;
      const payload = { workshopId: view.workshopId, action };
      if (action === 'begin') payload.recipeId = recipeId;
      if (action === 'strike' || action === 'cook') payload.attemptId = view.forge?.attemptId;
      if (action === 'cook') payload.inputs = heat?.inputs || [];
      if (action === 'season') { payload.attemptId = view.forge?.attemptId; payload.pinches = forgeGame?.entries || []; }
      if (action === 'hammer' || action === 'quench') {
        payload.attemptId = view.forge?.attemptId;
        payload[action === 'hammer' ? 'hits' : 'dips'] = forgeGame?.entries || [];
      }
      if (action === 'bellows') {
        const elapsedMs = (forgeGame?.tick || 0) * (forgeGame?.c?.tickMs || 100);
        payload.attemptId = view.forge?.attemptId;
        payload.pumps = (forgeGame?.entries || []).filter(p => p.t < elapsedMs);
        payload.elapsedMs = elapsedMs;
      }
      busy = true; message = ''; render();
      try {
        const result = await context.request('professions', 'forgeWorkshopAction', payload);
        // A burnt or unfinished dish comes back with a fresh challenge; keep it for the retry.
        if (!result?.ok && result?.forge) { view.forge = result.forge; forgeReceivedAt = Date.now(); }
        if (!result?.ok) throw new Error(result?.message || 'Não foi possível continuar nesta etapa.');
        view.forge = result.forge;
        forgeReceivedAt = Date.now();
        message = result.message || '';
      } catch (error) {
        if (['bellows', 'hammer', 'quench', 'season'].includes(action)) forgeGame = null;
        if (action === 'cook') heat = null;
        message = error?.message || 'Não foi possível continuar nesta etapa.';
      }
      finally { busy = false; render(); }
    }

    async function craft(recipeId) {
      if (busy || disposed || !/^[a-z0-9.-]{1,96}$/.test(recipeId || '')) return;
      busy = true; message = ''; render();
      try {
        const payload = { profession: professionId, recipeId, workflowId: view?.forge?.workflowId };
        const result = await context.request('professions', 'craftingWorkshopCraft', payload);
        if (!result?.ok) await pullSnapshot().catch(() => {});
        if (!result?.ok) throw new Error(result?.message || 'Não foi possível produzir esta receita.');
        message = result.message || 'Produção concluída.';
        const next = await pullSnapshot();
        if (!next?.ok) message = next?.message || message;
      } catch (error) { message = error?.message || 'Não foi possível produzir esta receita.'; }
      finally { busy = false; render(); }
    }

    function onWorkshopClick(event) {
      if (layout.onFilterClick(event)) return;
      if (event.target.closest('[data-forge-bellows]')) { forgePumpBellows(); return; }
      if (event.target.closest('[data-season-serve]') && forgeGame?.entries.length && !forgeGame.sent) { forgeGame.sent = true; void interactWithForge('season'); return; }
      if (event.target.closest('[data-season-reset]') && forgeGame && !forgeGame.sent) { forgeGame.entries = []; forgeGame.start = 0; message = ''; render(); return; }
      const forgeButton = event.target.closest('[data-forge-action]');
      if (forgeButton && container.contains(forgeButton)) {
        void interactWithForge(forgeButton.dataset.forgeAction, forgeButton.dataset.recipeId);
        return;
      }
      const selected = event.target.closest('[data-select-recipe]');
      if (selected && container.contains(selected)) {
        if (!view?.forge && !busy) { selectedRecipeId = selected.dataset.selectRecipe; render(); }
        return;
      }
      const craftButton = event.target.closest('[data-workshop-craft]');
      if (craftButton && container.contains(craftButton)) { void craft(craftButton.dataset.workshopCraft); return; }
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'back') context.navigate('/professions');
      if (action === 'refresh') void refresh();
    }
    const cancelForgePointer = () => { if (forgeGame) forgeGame.down = null; setFire(false); };
    const holdFire = event => { if (!disposed && event.button === 0 && event.target.closest('[data-heat-hold]')) setFire(true); };
    const releaseFire = () => setFire(false);
    const heatKey = event => {
      if (disposed) return;
      if (event.code === 'Space' && event.type === 'keydown' && forgeGame?.c.kind === 'forge-bellows' && !event.repeat
        && !event.target?.matches?.('input, textarea, [contenteditable="true"]')) {
        event.preventDefault();
        forgePumpBellows();
        return;
      }
      // Space also strikes in the timed stages, as the reference key hint shows.
      if (event.code === 'Space' && event.type === 'keydown' && !heat && !forgeGame && view?.forge?.attemptId && view.forge.stage !== 'FINAL_COMMIT'
        && !event.repeat && !event.target?.matches?.('input, textarea, [contenteditable="true"]')) {
        event.preventDefault();
        void interactWithForge('strike');
        return;
      }
      if (event.code !== 'Space' || !heat || event.target?.matches?.('input, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      if (!event.repeat) setFire(event.type === 'keydown');
    };
    container.addEventListener('pointerdown', holdFire);
    container.addEventListener('pointerdown', forgeGameDown);
    container.addEventListener('click', onWorkshopClick);
    window.addEventListener?.('pointerup', releaseFire);
    window.addEventListener?.('pointerup', forgeGameUp);
    window.addEventListener?.('pointercancel', cancelForgePointer);
    window.addEventListener?.('blur', cancelForgePointer);
    window.addEventListener?.('keydown', heatKey);
    window.addEventListener?.('keyup', heatKey);
    const animation = window.setInterval(() => { updateForgeMarker(); advanceHeat(); forgeGameAnimate(); }, 33);
    void refresh();
    render();
    return disposable(() => {
      disposed = true;
      cancelForgePointer();
      layout.dispose();
      container.removeEventListener('click', onWorkshopClick);
      container.removeEventListener('pointerdown', holdFire);
      container.removeEventListener('pointerdown', forgeGameDown);
      window.removeEventListener?.('pointerup', releaseFire);
      window.removeEventListener?.('pointerup', forgeGameUp);
      window.removeEventListener?.('pointercancel', cancelForgePointer);
      window.removeEventListener?.('blur', cancelForgePointer);
      window.removeEventListener?.('keydown', heatKey);
      window.removeEventListener?.('keyup', heatKey);
      if (animation !== null) window.clearInterval(animation);
      if (view?.workshopId) void context.request('professions', 'forgeWorkshopAction', { action: 'close', workshopId: view.workshopId }).catch(() => {});
      container.replaceChildren();
    });
  }

  window.unregisterAetheriusProfessions = ui.registerModule({
    id: 'professions', label: 'PROFISSÕES', version: '0.3.0', sdkMin: '1.0.0', sdkMaxExclusive: '2.0.0',
    rootRoute: '/professions', subroutes: ['/professions/tanner-workshop', '/professions/blacksmith-workshop', '/professions/cook-workshop',
      '/professions/artificer-workshop', '/professions/tailor-workshop', '/professions/alchemist-workshop'], radialSlot: 7,
    assets: ['modules/professions/professions-module.css', 'modules/professions/alchemy/alchemy-module.css'],
    capabilities: ['professions.read', 'professions.select'],
    mount(container, context) {
      const workshop = /^\/professions\/([a-z]+)-workshop$/.exec(context.route || '')?.[1];
      if (workshop === 'alchemist') {
        if (window.AetheriusAlchemyWorkshop && typeof window.AetheriusAlchemyWorkshop.mount === 'function') {
          return window.AetheriusAlchemyWorkshop.mount(container, context);
        }
        container.replaceChildren();
        const notice = typeof document !== 'undefined' && document.createElement ? document.createElement('div') : null;
        if (notice) {
          notice.className = 'profession-empty';
          notice.textContent = 'Bancada de Alquimia indisponível neste cliente.';
          container.appendChild(notice);
        }
        return () => container.replaceChildren();
      }
      // Aetherius (23/11): as oficinas usam o mesmo tema do salão (preto 73% sobre véu de 12%). Sem a
      // classe elas caíam no fundo #000 sólido do launcher-theme.css.
      if (precisionProfiles[workshop] || forgeProfiles[workshop]) {
        const workshopShell = typeof document !== 'undefined' ? document.getElementById?.('aetherius-shell') : null;
        workshopShell?.classList.add('is-professions-workspace');
        const dispose = precisionProfiles[workshop] ? mountPrecisionWorkshop(container, context, workshop) : mountForgeWorkshop(container, context, workshop);
        // disposable(): o shell só desmonta o que expõe .unmount.
        return disposable(() => { workshopShell?.classList.remove('is-professions-workspace'); if (typeof dispose === 'function') dispose(); });
      }
      // Profession hall: follows the ClassSystem catalog → presentation flow (GameplayCore class-module.js).
      container.classList.add('aetherius-professions', 'profession-hall');
      const shell = typeof document !== 'undefined' ? document.getElementById?.('aetherius-shell') : null;
      shell?.classList.add('is-professions-workspace');
      let snapshot = null;
      let selected = null;
      let inspecting = false;
      let changing = false;
      let busy = false;
      let message = '';
      let tab = 'progression';
      let rankFocus = null;
      let disposed = false;

      const nameOf = id => professions.find(([key]) => key === id)?.[1] || id;
      const availabilityOf = id => snapshot?.professionAvailability?.[id];
      const isAvailable = id => availabilityOf(id)?.available === true;
      const thresholds = () => {
        const fromServer = Array.isArray(snapshot?.progression) ? snapshot.progression : [];
        return workshopRankIds.map(rank => {
          const entry = fromServer.find(item => item?.rank === rank);
          return { rank, threshold: Number.isFinite(entry?.threshold) ? entry.threshold : defaultRankThresholds[rank], enabled: entry?.enabled !== false };
        });
      };
      const unavailableReason = id => {
        const reason = availabilityOf(id)?.reason;
        return reason === 'PROFESSION_DISABLED' ? 'Política ainda bloqueada.'
          : reason === 'FEATURE_NOT_WRITABLE' ? 'Servidor em modo somente leitura.'
          : reason === 'CATALOG_NOT_READY' ? 'Catálogo da versão não disponível.'
          : reason === 'PROFESSION_NOT_IN_RELEASE' ? 'Sem atividade liberada nesta versão.'
          : 'O servidor não confirmou a disponibilidade desta profissão.';
      };

      function acceptSnapshot(next) {
        if (!next || !Number.isSafeInteger(next.revision) || next.revision < 0
          || (snapshot && next.revision < snapshot.revision)) return false;
        const previous = snapshot;
        snapshot = next;
        if (!previous || snapshot.selectedProfession !== previous.selectedProfession) {
          changing = false;
          selected = snapshot.selectedProfession || null;
          inspecting = !!snapshot.selectedProfession;
          tab = 'progression';
          rankFocus = null;
        }
        return true;
      }

      function metrics() {
        const current = snapshot?.selectedProfession || null;
        const vigor = snapshot?.vigor;
        const vigorText = Number.isFinite(vigor?.current) && Number.isFinite(vigor?.max)
          ? `${vigor.current.toLocaleString('pt-BR')} / ${vigor.max.toLocaleString('pt-BR')}` : '—';
        const xpText = Number.isFinite(snapshot?.xp) ? `${snapshot.xp.toLocaleString('pt-BR')} XP` : '—';
        return `<dl class="profession-metrics hall-metrics"><div><dt class="profession-kicker">ESPECIALIZAÇÃO</dt><dd>${current ? esc(nameOf(current)) : 'Nenhuma'}</dd></div><div><dt class="profession-kicker">GRAU</dt><dd>${current ? esc(rankName(snapshot.rank)) : '—'}</dd></div><div><dt class="profession-kicker">XP ACUMULADO</dt><dd>${xpText}</dd></div><div><dt class="profession-kicker">VIGOR ATUAL</dt><dd>${vigorText}</dd></div></dl>`;
      }

      function changeWarning() {
        return `<section class="hall-warning" role="alert" aria-label="Troca de profissão"><p><strong>Você perderá todo o XP e o rank da profissão atual.</strong> A nova profissão começa como Novato, com 0 XP.</p><button type="button" data-action="cancel-change" ${busy ? 'disabled' : ''}>CANCELAR TROCA</button></section>`;
      }

      function catalog() {
        const current = snapshot?.selectedProfession || null;
        const columns = professionGroups.map(([groupId, title, number, subtitle]) => {
          const cards = professions.filter(([id]) => professionLore[id].group === groupId).map(([id, label, detail, description, examples]) => {
            const lore = professionLore[id];
            const unavailable = !isAvailable(id);
            const reason = unavailable ? unavailableReason(id) : '';
            const status = availabilityOf(id)?.reason === 'PROFESSION_DISABLED' ? 'BLOQUEADA' : 'INDISPONÍVEL';
            const disabled = busy || unavailable;
            const infoId = `profession-info-${id}`;
            return `<div class="profession-option"><button type="button" class="hall-choice ${selected === id ? 'is-selected' : ''} ${current === id ? 'is-current' : ''} ${unavailable ? 'is-unavailable' : ''}" data-profession="${id}" aria-describedby="${infoId}" aria-pressed="${selected === id}" ${reason ? `title="${esc(reason)}"` : ''} ${disabled ? 'disabled' : ''}><span class="hall-card-illustration">${professionIcon(id)}</span><span class="hall-card-copy"><strong>${esc(label)}</strong><small>${esc(lore.motto)}</small></span><span class="hall-card-arrow" aria-hidden="true">›</span>${current === id ? '<span class="hall-card-lock is-current">SUA PROFISSÃO</span>' : unavailable ? `<span class="hall-card-lock">${status}</span>` : ''}</button><span class="profession-card-detail" id="${infoId}" role="tooltip"><strong>${esc(label)}</strong><span>${esc(description)}</span><small>EXEMPLOS DO OFÍCIO</small><span>${esc(examples.join(' · '))}</span></span></div>`;
          }).join('');
          return `<section class="hall-archetype"><header><span class="hall-archetype-number">${number}</span>${insigniaIcon(groupId)}<h3>${esc(title)}</h3><p>${esc(subtitle)}</p><span class="hall-archetype-rule" aria-hidden="true"></span></header><div class="hall-archetype-list">${cards}</div></section>`;
        }).join('');
        const heading = changing ? 'ESCOLHA O NOVO OFÍCIO' : current ? 'CONHEÇA OS OFÍCIOS' : 'ESCOLHA SEU OFÍCIO';
        const lead = changing ? 'Selecione o ofício que substituirá a sua especialização.'
          : current ? 'Explore os onze ofícios e o que cada grau desbloqueia.' : 'Onze ofícios. Seu personagem pode seguir um por vez.';
        return `${current ? `<div class="hall-toolbar"><span>SUA PROFISSÃO · ${esc(nameOf(current))}</span><div><button type="button" data-action="own-profession">MINHA PROFISSÃO</button><button type="button" data-action="refresh" ${busy ? 'disabled' : ''}>↻ ATUALIZAR</button></div></div>` : ''}
          <header class="hall-heading"><span class="hall-kicker">AETHERIUS · OFÍCIOS</span><h2>${heading}</h2><p>${lead}</p>${hallOrnament}</header>
          ${metrics()}${changing ? changeWarning() : ''}
          <div class="hall-catalog">${columns}</div>
          <footer class="hall-catalog-footer"><span>11 OFÍCIOS <i>◇</i> 3 CAMINHOS <i>◇</i> UMA ESPECIALIZAÇÃO</span><p>Selecione um ofício para conhecer seus graus e atividades.</p>${current ? '' : `<button type="button" class="hall-ghost" data-action="refresh" ${busy ? 'disabled' : ''}>↻ ATUALIZAR</button>`}</footer>`;
      }

      // Profession page: same composition as the Sobrenatural screen (referencia/TELA SOBRENATURAL.png):
      // identity column on the left, the five ranks as cards on the right, the craft's practice below.
      const rankGlyphs = ['◇', '◈', '❖', '✦', '✧'];
      const pad = n => String(n).padStart(2, '0');

      function rankCards(id, own) {
        const lore = professionLore[id];
        const steps = thresholds();
        const ownIndex = own ? workshopRankIds.indexOf(snapshot.rank) : -1;
        return steps.map((step, i) => {
          const closed = (step.rank === 'master' && lore.masterBlocked) || !step.enabled;
          const state = closed ? 'BLOQUEADO NESTA VERSÃO' : own && i === ownIndex ? 'GRAU ATUAL' : own && i < ownIndex ? 'CONQUISTADO' : 'A DESBLOQUEAR';
          const [first, second] = lore.ranks[i];
          return `<article class="hall-rank-card ${own && i === ownIndex ? 'is-current' : ''} ${own && i < ownIndex ? 'is-earned' : ''} ${closed ? 'is-closed' : ''}">
            <span class="hall-rank-count">${pad(i + 1)} / 05</span><span class="hall-rank-state">${state}</span>
            <span class="hall-rank-glyph" aria-hidden="true">${rankGlyphs[i]}</span>
            <h3>${esc(rankName(step.rank).toUpperCase())}</h3>
            <p class="hall-rank-main"><strong>${esc(first[0])}.</strong> ${esc(first[1])}</p>
            ${second ? `<p class="hall-rank-sub">${esc(second[0])}: ${esc(second[1])}</p>` : ''}
            <footer><span>${step.threshold.toLocaleString('pt-BR')} XP</span><i aria-hidden="true">${own && i <= ownIndex ? '◆' : '◇'}</i></footer>
          </article>`;
        }).join('');
      }

      function rankPanel(id, own) {
        const steps = thresholds();
        const ownIndex = own ? workshopRankIds.indexOf(snapshot.rank) : 0;
        const nextStep = steps[ownIndex + 1];
        const xp = own ? Number(snapshot.xp) || 0 : 0;
        const base = steps[ownIndex].threshold;
        const pct = !own ? 0 : nextStep ? Math.max(0, Math.min(100, 100 * (xp - base) / Math.max(1, nextStep.threshold - base))) : 100;
        const vigor = snapshot?.vigor;
        const vigorPct = Number.isFinite(vigor?.current) && vigor?.max > 0 ? Math.max(0, Math.min(100, 100 * vigor.current / vigor.max)) : 0;
        const regen = Number.isFinite(vigor?.regenPerMinute) ? vigor.regenPerMinute.toLocaleString('pt-BR') : '1';
        return `<section class="hall-rank-panel" aria-label="Grau do ofício">
          <span class="hall-kicker">GRAU ${pad(ownIndex + 1)} / 05</span>
          <h3>${esc(rankName(steps[ownIndex].rank).toUpperCase())}</h3>
          <ol class="hall-rank-path">${steps.map((step, i) => `<li class="${i === ownIndex ? 'is-current' : i < ownIndex ? 'is-earned' : ''}"><span aria-hidden="true">${rankGlyphs[i]}</span><small>${pad(i + 1)}</small></li>`).join('')}</ol>
          ${own ? `<div class="hall-bar-label"><span>XP NESTE GRAU</span><span>${xp.toLocaleString('pt-BR')}${nextStep ? ` / ${nextStep.threshold.toLocaleString('pt-BR')}` : ''} XP</span></div>
          <progress class="hall-xp-bar" max="100" value="${pct}" aria-label="Experiência até o próximo grau"></progress>
          <div class="hall-bar-label"><span>VIGOR PROFISSIONAL</span><span>${Number.isFinite(vigor?.current) ? vigor.current.toLocaleString('pt-BR') : '—'} / ${Number.isFinite(vigor?.max) ? vigor.max.toLocaleString('pt-BR') : '—'}</span></div>
          <progress class="hall-vigor-bar" max="100" value="${vigorPct}" aria-label="Vigor disponível"></progress>
          <p class="hall-bar-note">${snapshot.pendingOperationId ? 'Atividade em andamento.' : `Recupera ${regen} por minuto após 60 s sem atividade.`}</p>
          ${snapshot.promotionBlockedReason ? `<p class="hall-bar-note">A promoção está retida: ${esc(snapshot.promotionBlockedReason === 'MASTER_GATE_CLOSED' ? 'o grau Mestre deste ofício está fechado nesta versão.' : 'o próximo grau está fechado nesta versão.')}</p>` : ''}`
          : '<p class="hall-bar-note">Todo ofício começa no grau Novato, com 0 XP.</p>'}
        </section>`;
      }

      function practice(id) {
        const lore = professionLore[id];
        const [, , , , examples] = professions.find(([key]) => key === id);
        const cards = [
          ...lore.activities.map(([title, text]) => ['◈', title, text]),
          ['⚒', 'Ferramenta', lore.tool],
          ['✦', 'Exemplos do ofício', examples.join(' · ')],
          ['◇', 'Nesta versão', lore.release]
        ];
        return `<section class="hall-practice"><header><div><span class="hall-kicker hall-accent">PRÁTICA DO OFÍCIO</span><h3>ATIVIDADES</h3></div><span class="hall-practice-meta">${esc(lore.specialties.toUpperCase())}</span></header>
          <div class="hall-practice-grid">${cards.map(([glyph, title, text]) => `<article><span aria-hidden="true">${glyph}</span><h4>${esc(title)}</h4><p>${esc(text)}</p></article>`).join('')}</div></section>`;
      }

      function detail() {
        const current = snapshot?.selectedProfession || null;
        const id = selected;
        const [, label, detailText] = professions.find(([key]) => key === id);
        const lore = professionLore[id];
        const own = current === id && !changing;
        const available = isAvailable(id);
        const confirmDisabled = busy || !available;
        let enlist = '';
        if (!current) {
          enlist = `<div class="hall-enlist"><p>${available ? `Confirmar <strong>${esc(label)}</strong> como sua especialização? Você começa como Novato.` : esc(unavailableReason(id))}</p><button type="button" class="hall-primary" data-action="confirm" ${confirmDisabled ? 'disabled' : ''}>${busy ? 'SALVANDO…' : 'CONFIRMAR ' + esc(label.toUpperCase())}</button></div>`;
        } else if (changing && id !== current) {
          enlist = `${changeWarning()}<div class="hall-enlist"><p>Trocar <strong>${esc(nameOf(current))}</strong> por <strong>${esc(label)}</strong>?</p><button type="button" class="hall-primary" data-action="confirm" ${confirmDisabled ? 'disabled' : ''}>${busy ? 'SALVANDO…' : 'CONFIRMAR'}</button></div>`;
        } else if (id !== current) {
          enlist = `<p class="hall-note">Você está conhecendo ${esc(label)}. Sua profissão atual é ${esc(nameOf(current))}. Para mudar, volte à sua profissão e use Trocar de profissão.</p>`;
        }
        const statusLine = own
          ? (snapshot.status && snapshot.status !== 'active' ? `ESPECIALIZAÇÃO ${snapshot.status === 'suspended' ? 'SUSPENSA' : 'REVOGADA'}` : 'ESPECIALIZAÇÃO ATIVA')
          : 'PRÉVIA DO OFÍCIO';
        return `<div class="hall-page-head"><div><span class="hall-crumb">AETHERIUS UI / OFÍCIOS</span><h2>${own ? 'SUA PROFISSÃO' : 'PROFISSÃO'}</h2></div>
            <div class="hall-page-actions"><button type="button" data-action="back-catalog">TODOS OS OFÍCIOS</button>${current && !own ? '<button type="button" data-action="own-profession">MINHA PROFISSÃO</button>' : ''}<button type="button" data-action="refresh" ${busy ? 'disabled' : ''}>ATUALIZAR</button></div></div>
          <main class="hall-page">
            <aside class="hall-identity">
              ${hallMedallion(id)}
              <span class="hall-kicker hall-accent">${esc(detailText.toUpperCase())}</span>
              <h2>${esc(label.toUpperCase())}</h2>
              <p class="hall-motto">${esc(lore.motto)}</p>
              ${hallOrnament}
              <span class="hall-status-line">${statusLine}</span>
              ${rankPanel(id, own)}
              ${metrics()}
            </aside>
            <section class="hall-board">
              ${enlist}
              <div class="hall-rank-grid">${rankCards(id, own)}</div>
              <p class="hall-board-note">Graus previstos para este ofício. Benefícios e liberações dependem do catálogo aprovado no servidor.</p>
              ${practice(id)}
              ${own ? `<footer class="hall-management"><button type="button" data-action="change-profession" ${busy ? 'disabled' : ''}>TROCAR DE PROFISSÃO</button><span>A troca apaga todo o XP e o grau atuais. A nova profissão começa como Novato.</span></footer>` : ''}
            </section>
          </main>`;
      }

      function render() {
        if (disposed) return;
        hideProfessionDetail();
        if (!snapshot) {
          container.innerHTML = `<div class="hall-empty">${hallMedallion('miner')}<h2>${busy ? 'CARREGANDO OFÍCIOS' : 'OFÍCIOS INDISPONÍVEIS'}</h2>${metrics()}<p class="profession-feedback" role="status" aria-live="polite">${esc(message || 'Aguardando dados do servidor.')}</p>${busy ? '' : '<button type="button" data-action="refresh">TENTAR NOVAMENTE</button>'}</div>`;
          return;
        }
        const body = inspecting && selected && professionLore[selected] ? detail() : catalog();
        container.innerHTML = `${body}<p class="profession-feedback hall-feedback" role="status" aria-live="polite">${esc(message)}</p>`;
      }

      async function refresh() {
        if (busy || disposed) return;
        busy = true; message = ''; render();
        try {
          const result = await context.request('professions', 'snapshot', {});
          if (!result?.ok) throw Object.assign(new Error(), { code: result?.code });
          acceptSnapshot(result.snapshot);
        } catch (error) { message = errors[error?.code] || error?.message || 'Não foi possível obter os dados agora.'; }
        finally { busy = false; render(); }
      }

      async function select() {
        const current = snapshot?.selectedProfession;
        if (busy || disposed || !selected || (current && (!changing || selected === current))
          || !isAvailable(selected)) return;
        const action = current ? 'change' : 'select';
        busy = true; message = ''; render();
        try {
          const result = await context.request('professions', action, {
            requestId: requestId(), professionId: selected, expectedRevision: snapshot?.revision ?? 0
          });
          if (!result?.ok) throw Object.assign(new Error(), { code: result?.code });
          acceptSnapshot(result.snapshot);
          changing = false;
          message = action === 'change' ? 'Profissão trocada. Você começou como Novato, com 0 XP.' : 'Especialização registrada para este personagem.';
        } catch (error) { message = errors[error?.code] || error?.message || 'Não foi possível confirmar a especialização.'; }
        finally { busy = false; render(); }
      }

      function onClick(event) {
        const card = event.target.closest('[data-profession]');
        if (card && container.contains(card)) {
          const id = card.dataset.profession;
          if (!busy && professionLore[id] && isAvailable(id)) {
            selected = id; inspecting = true; tab = 'progression'; rankFocus = null; message = ''; render();
          }
          return;
        }
        const button = event.target.closest('[data-action]');
        const action = button?.dataset.action;
        if (!action || busy) return;
        const current = snapshot?.selectedProfession;
        if (action === 'refresh') void refresh();
        else if (action === 'confirm') void select();
        else if (action === 'tab') { tab = button.dataset.tab === 'activities' ? 'activities' : 'progression'; render(); }
        else if (action === 'rank') { rankFocus = Math.max(0, Math.min(4, Number(button.dataset.rank) || 0)); render(); }
        else if (action === 'back-catalog') { inspecting = false; message = ''; render(); }
        else if (action === 'own-profession' && current) { selected = current; inspecting = true; changing = false; tab = 'progression'; rankFocus = null; render(); }
        else if (action === 'change-profession' && current) { changing = true; inspecting = false; selected = null; message = ''; render(); }
        else if (action === 'cancel-change' && current) { changing = false; selected = current; inspecting = true; rankFocus = null; message = ''; render(); }
      }

      // O detalhe fica fora dos ancestrais roláveis (e de transforms da workspace).
      // Medir o clone invisível não altera o scrollHeight nem o cartão sob o cursor.
      let detailOverlay = null;
      function hideProfessionDetail() {
        detailOverlay?.remove();
        detailOverlay = null;
      }
      function placeProfessionDetail(event) {
        const option = event.target?.closest?.('.profession-option');
        const detail = option?.querySelector(':scope > .profession-card-detail');
        if (!detail || option.contains(event.relatedTarget)) return;
        hideProfessionDetail();
        let upper = 8;
        let limit = window.innerHeight;
        for (let el = option.parentElement; el && el !== document.body; el = el.parentElement) {
          const overflow = getComputedStyle(el).overflowY;
          if (overflow === 'auto' || overflow === 'scroll' || overflow === 'hidden') {
            const bounds = el.getBoundingClientRect();
            upper = Math.max(upper, bounds.top);
            limit = Math.min(limit, bounds.bottom);
          }
        }
        const overlay = document.createElement('div');
        overlay.className = 'aetherius-professions profession-detail-overlay';
        overlay.setAttribute('aria-hidden', 'true');
        const styles = getComputedStyle(option);
        for (const name of ['--profession-gold', '--text', '--surface']) overlay.style.setProperty(name, styles.getPropertyValue(name));
        const clone = detail.cloneNode(true);
        clone.removeAttribute('id');
        clone.style.cssText = 'display:grid;position:fixed;top:0;left:0;visibility:hidden';
        // Fora do salão o clone perde regras como .profession-hall .profession-card-detail; copia as cores calculadas.
        const detailStyles = getComputedStyle(detail);
        for (const name of ['background-color', 'border-color', 'color']) clone.style.setProperty(name, detailStyles.getPropertyValue(name));
        overlay.appendChild(clone);
        document.body.appendChild(overlay);
        detailOverlay = overlay;
        clone.style.maxHeight = `${Math.max(1, limit - upper - 8)}px`;
        const needed = clone.offsetHeight;
        const rect = option.getBoundingClientRect();
        const opensUp = rect.bottom + 6 + needed > limit;
        clone.style.top = `${Math.max(upper, Math.min(opensUp ? rect.top - needed - 6 : rect.bottom + 6, limit - needed - 8))}px`;
        clone.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - clone.offsetWidth - 8))}px`;
        clone.style.visibility = 'visible';
      }
      function leaveProfessionDetail(event) {
        const option = event.target?.closest?.('.profession-option');
        if (option && !option.contains(event.relatedTarget)) hideProfessionDetail();
      }
      container.addEventListener('click', onClick);
      container.addEventListener('pointerover', placeProfessionDetail);
      container.addEventListener('focusin', placeProfessionDetail);
      container.addEventListener('pointerout', leaveProfessionDetail);
      container.addEventListener('focusout', leaveProfessionDetail);
      container.addEventListener('scroll', hideProfessionDetail, true);
      window.addEventListener?.('resize', hideProfessionDetail);
      const unsubscribe = context.subscribe(envelope => {
        if (disposed || envelope?.kind !== 'event' || envelope.action !== 'changed') return;
        const payload = envelope.payload;
        if (!payload || !Number.isSafeInteger(payload.revision) || !payload.snapshot
          || payload.snapshot.revision !== payload.revision) return;
        if (!acceptSnapshot(payload.snapshot)) return;
        message = '';
        render();
      });
      void refresh();
      return disposable(() => {
        disposed = true;
        unsubscribe();
        shell?.classList.remove('is-professions-workspace');
        container.removeEventListener?.('click', onClick);
        container.removeEventListener?.('pointerover', placeProfessionDetail);
        container.removeEventListener?.('focusin', placeProfessionDetail);
        container.removeEventListener?.('pointerout', leaveProfessionDetail);
        container.removeEventListener?.('focusout', leaveProfessionDetail);
        container.removeEventListener?.('scroll', hideProfessionDetail, true);
        window.removeEventListener?.('resize', hideProfessionDetail);
        hideProfessionDetail();
        container.replaceChildren();
      });
    }
  });
}());
