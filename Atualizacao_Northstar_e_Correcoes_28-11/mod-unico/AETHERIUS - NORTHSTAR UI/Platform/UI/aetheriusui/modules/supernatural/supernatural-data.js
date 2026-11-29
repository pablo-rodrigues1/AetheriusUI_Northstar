(function () {
  'use strict';
  const xp = [0, 20000, 60000, 190000, 610000, 2000000];
  const stages = {
    vampire: [
      ['Neófito','Visão vampírica e resistência a doenças marcam o despertar.','Uma gota basta para que a noite aprenda seu nome.'],
      ['Vampiro Pleno','Sedução, força desmedida e escolha da primeira disciplina.','O primeiro juramento de sangue desenha o destino nas sombras.'],
      ['Ancilla','Forma de névoa e forma de morcegos ampliam o domínio da noite.','Entre névoa e asas, seu corpo esquece os próprios limites.'],
      ['Ancião','Celeridade sobrenatural e drenagem vampírica.','O tempo se curva diante de passos que já não envelhecem.'],
      ['Suserano','Enxame devorador e reanimação vampírica.','Sob sua sombra, até a morte aguarda uma ordem.'],
      ['Apoteótico','O ápice do legado abre a escolha da segunda disciplina.','Do último sacramento, emerge um ser divino.']
    ],
    werewolf: [
      ['Iniciado','Vigor animal, garras que sangram e velocidade feral marcam o primeiro despertar.','A primeira lua cheia nunca é esquecida.'],
      ['Ômega','A fera fica mais forte, aprende o Uivo do Terror e os uivos voltam mais depressa.','Na base da matilha, até o menor lobo aprende a morder.'],
      ['Beta','O vigor dobra, as garras ficam mais pesadas e as feridas se fecham quando o fim se aproxima.','Hircine observa quem sobrevive à caçada.'],
      ['Gama','O couro endurece contra aço e magia, e a força da fera alcança o mortal.','Sob o pelo, a pele já não lembra o que era ser humana.'],
      ['Delta','Golpes que derrubam presas feridas e garras que deixam rastros de sangue.','Onde a fera passa, a trilha é vermelha.'],
      ['Alfa','A Fúria de Hircine, o Uivo da Fúria e o domínio absoluto da matilha.','A matilha não segue a lua. Segue você.']
    ],
    witch: [
      ['Neófito','O Raio Sobrenatural e a maestria das quatro escolas marcam o primeiro pacto.','O primeiro sussurro sempre parece um presente.'],
      ['Acólito','Necromancia, invocações de fenda e o Fogo Funesto se abrem ao aprendiz.','Quem atende ao chamado já não pode fingir que não ouviu.'],
      ['Feiticeiro Negro','Pedras de Oblívio, conjuração dupla e o Raio da Bruxa.','A escuridão aprende o seu nome e passa a responder.'],
      ['Magus Diaboli','Necromestre, Zumbi Sangrento e o Equilíbrio entre carne e magia.','A carne é apenas um preço, e você aprendeu a pagá-lo.'],
      ['Alto Teurgo','Almas gêmeas e poder bruto em sua forma mais pura.','Os planos se curvam a quem ousa negociar com eles.'],
      ['Hierofante','O ápice do pacto: a vertente escolhida revela seus segredos finais.','No altar mais alto, só resta você e o abismo.']
    ]
  };
  const disciplines = [
    ['celeridade','Celeridade','Velocidade de movimento','Antes que o mundo desperte, seus passos já cruzaram a noite.',['10%','20%','30%','40%','50%']],
    ['fortitude','Fortitude','Vida máxima','A eternidade tece uma armadura sob sua pele.',['25','50','100','150','200']],
    ['potencia','Potência','Dano físico, inclusive armas','Cada golpe traz o peso de incontáveis caçadas.',['5%','10%','15%','20%','25%']],
    ['feiticaria_do_sangue','Feitiçaria do Sangue','Magicka máxima','O sangue sussurra palavras que a magia reconhece.',['25','50','100','150','200']],
    ['tenacidade','Tenacidade','Vigor máximo','Quando o fôlego falha, sua vontade ainda arde.',['25','50','100','150','200']]
  ];
  const branches = [
    ['mortui','Mortui','Necromancia','Os mortos não descansam quando você os chama.', [
      ['Conjure Skeleton', 'Reanimate Corpse'],
      ['Conjure Skeleton Archer', 'Conjure Skeleton Warrior'],
      ['Conjure Boneman', 'Revenant'],
      ['Daedric Cure', 'Dread Zombie'],
      ['Conjure Mistman', 'Conjure Skeleton Champion', "Oblivion's Embrace"],
      ['Conjure Wrathman', 'Dead Thrall', 'Conjure Keeper (Archer & Warrior)']
    ]],
    ['daemones','Daemones','Demonologia','Oblívio sempre envia quem ousa pedir.', [
      ['Conjure Dremora Warrior'],
      ['Conjure Ravagor', 'Weaken'],
      ['Conjure Dremora Warlock', 'Conjure Dremora Hunter'],
      ['Daedric Cure', 'Cloudkill'],
      ['Conjure Oathbreaker', 'Frailty'],
      ['Conjure Leviathan', "Oblivion's Embrace", 'Decrepify']
    ]],
    ['tenebrae','Tenebrae','Umbramancia','Onde a luz termina, seu domínio começa.', [
      ['Shadowbolt (Nv. 25)'],
      ['Shadowbolt (Nv. 50)', 'Crush', 'Shadow Stride'],
      ['Dark Arts: Shadow Mastery', 'Curse of Exhaustion'],
      ['Curse of Fragility', 'Shadowform'],
      ['Conjure Shadow Atronach (Expert)'],
      ['Shadowbolt (Nv. 75)', 'Rend']
    ]]
  ];
  // Referência de apresentação; o servidor é responsável por aplicar os bônus.
  const werewolfStats = {
    lifeHuman:[125,150,175,200,225,250],
    lifeBeastBonus:[150,200,250,300,350,400],
    armor:[150,200,250,300,350,400],
    resist:[10,15,20,25,30,35]
  };
  window.AETHERIUS_SUPERNATURAL_DATA = { xp, stages, disciplines, branches, werewolfStats, themes: {
    vampire: ['Corrupção do Sangue','Vampirismo','A eternidade cobra seu preço em sangue.'],
    werewolf: ['Corrupção da Lua','Licantropia','Sob a lua cheia, a carne esquece que um dia foi humana.'],
    witch: ['Corrupção do Véu','Bruxaria','Quem rasga o véu jamais retorna inteiro do outro lado.']
  }};
}());
