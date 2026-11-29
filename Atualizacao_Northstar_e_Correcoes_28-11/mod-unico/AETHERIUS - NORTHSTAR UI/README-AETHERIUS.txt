AETHERIUS - BLACK LOGO

Tela inicial e telas de carregamento: fundo preto opaco com a logo Aetherius
centralizada, sem opcoes de menu, textos, nivel, porcentagem ou barras.

Conteudo:
- Interface/startmenu.swf: remove a lista principal e bloqueia selecao/ativacao;
  preserva a interface de callbacks nativos do SWF do perfil.
- Interface/loadingmenu.swf: desativa texto, progresso e animacoes de transicao;
  cobre a cena 3D/fumaca com preto opaco. Logo embutida no SWF.
- Aetherius - Black Logo.esp: overrides dos 380 LSCR do perfil de origem,
  removendo Description e LoadingScreenNif. ESP com flag ESL, sem novos FormIDs.
  Filtros de selecao CTDA removidos: todas as apresentacoes agora sao iguais.
  Nenhum arquivo original alterado.

MO2:
1. Ative o mod houseCARL - Aetherius - Black Logo.
2. Mantenha-o com prioridade maior que Aetherius UI - Untarnished Baseline
   e qualquer outro mod que substitua Interface/startmenu.swf/loadingmenu.swf.
3. Ative Aetherius - Black Logo.esp e mantenha-o depois dos plugins que
   adicionam ou alteram telas de carregamento.
4. Confirme que overwrite nao possui copias desses dois SWFs.

Nao existem botoes nem comandos para Novo/Continuar/Carregar/Sair na tela
inicial. O inicio da partida deve ocorrer pelo fluxo externo do cliente/servidor.

Origem: perfil AETHERIUS - GRAFICO - QUALIDADE, MO2 C:/Modding/MO2.
Arte fornecida pelo usuario: LogoBranco.png.
SWFs base: Aetherius UI - Untarnished Baseline (Untarnished/Dear Diary).
Compilacao de ActionScript e inspecao: JPEXS FFDec 26.3.0.

Verificacao: SWFs recompilados e decompilados novamente; bitmap, simbolo
exportado, metodos de bloqueio e camada opaca conferidos. Registros ESP
conferidos por leitura apos gravacao pelo houseCARL (380 de 380).
A gravacao houseCARL excedeu o limite de 300 segundos em duas tentativas;
o ESP foi serializado localmente a partir da exportacao dos vencedores
houseCARL e validado por parser independente e pela leitura do houseCARL.
O resultado ainda nao foi testado
dentro do Skyrim. preview.png e uma previsao da composicao, nao uma captura.

Para reverter: desative este mod e seu ESP no MO2.
