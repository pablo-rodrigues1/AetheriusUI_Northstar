# 1. Filosofia

[← Índice](../DESIGN.md) · [Cores →](02-cores.md)

## 1.1 Os cinco princípios

1. **Nativo primeiro.** Se o Skyrim (SkyUI, Norden UI e os mods do pacote) já tem um menu que faz o trabalho, use esse menu e alimente-o com dados do servidor. Só crie tela própria quando não houver equivalente nativo.
2. **Monocromático e discreto.** A interface segue o Norden UI: "a funcionalidade limpa do design moderno, o ar rústico dos nórdicos e a contenção de um esquema monocromático e discreto". Não há cor de marca: o destaque é o branco. Cor aparece só para indicar **estado** (perigo, aviso) ou **identidade temática** já aprovada (maldições do Sobrenatural, arte dos minijogos).
3. **Interface limpa.** Nada de caixas ou cartões com fundo ou borda diferente envolvendo textos, e nada de cantoneiras decorativas. Separe por espaçamento, tipografia e, no máximo, filetes de 1 px. (Decisão do dev, 28/11/2026.)
4. **Uma fonte, um idioma.** Sovngarde em toda a interface, nativa e CEF. Todos os textos em português do Brasil.
5. **O servidor decide.** A tela nunca é fonte de verdade. Ela mostra o que o servidor enviou, manda **intenções** (pedidos) e exibe a resposta, inclusive a recusa com o motivo vindo do servidor.

## 1.2 SWF nativo × CEF

A Aetherius tem duas tecnologias de interface:

| | **SWF (Scaleform, nativo)** | **CEF (Chromium do Skyrim Platform)** |
|---|---|---|
| O que é | Filmes Flash (ActionScript 2) desenhados pelo motor do jogo | Páginas HTML/CSS/JS num Chromium embutido (CEF 108), sobrepostas ao jogo |
| Exemplos na Aetherius | Inventário, Magia, Favoritos, baús (SkyUI + Norden), TAB (Tween Menu Overhaul), Mapa (Map Menu Extension), ficha do personagem (Character Menu SE), catálogo de receitas (Crafting Menu), HUD (SkyHUD, STB Widgets, Compass), roda do Wheeler | Classe, Sobrenatural, Grupo, Casas, Loja, Propriedades, oficinas e minijogos das profissões, criação de personagem, login, painel da Staff (F7), HUD de sobrevivência, residências, refino, gestos |
| Desempenho | Melhor: sem processo extra, sem composição de camada | Custa um processo de renderização e composição sobre o jogo |
| Integração | Total: controle, atalhos, pausa, sons e estilo do Norden de graça | Precisa de ponte de foco, teclado e cursor (ver [capítulo 9](09-entrada-e-acessibilidade.md)) |
| Texto livre, formulários | Fraco (campos de texto do Scaleform são limitados) | Forte |
| Layout rico (tabelas, várias colunas, SVG, animação de minijogo) | Caro de fazer e manter | Natural |
| Ferramentas | JPEXS FFDec (decompilar/editar/recompilar), plugin SKSE para abrir o menu e passar dados | Qualquer editor; prévia no navegador |
| Fonte | `fontconfig.txt` mapeia `$EverywhereFont` etc. para Sovngarde | `@font-face` com `Sovngarde-Bold.ttf` |

### Quando usar cada um

Use **SWF nativo** quando:

- o jogo já tem um menu equivalente (itens, magias, mapa, ficha, criação, livro, baú) e basta preencher ou filtrar dados;
- a tela é consultada o tempo todo ou durante o combate (HUD, roda, TAB);
- a interação é lista + seleção + confirmação, sem texto livre.

Use **CEF** quando:

- há digitação de texto (motivos, nomes, busca), formulários ou confirmações com várias etapas;
- a tela precisa de layout rico (várias colunas, ilustrações, árvores de progressão, gráficos SVG, minijogos com arrasto);
- há transação com recuperação de estado (compra com `requestId`, reenvio idempotente, snapshot em partes);
- o equivalente nativo não representa o domínio com segurança (ex.: a Loja de benefícios **não** é um BarterMenu).

### Fallback CEF explícito

Todo menu que poderia ser nativo mas fica em CEF é um **fallback explícito**: precisa ser registrado com o motivo e comunicado ao desenvolvedor. Não é "port incompleto escondido".

Registre, no documento do sistema (ou na lista de menus CEF remanescentes do projeto):

```
Menu: Grupo
Destino: CEF (fallback explícito)
Motivo: convites, papéis e subgrupos exigem texto, confirmação e foco que o SWF ainda não comprovou
Decidido por: dev, 28/11/2026
Condição para rever: protótipo SWF com paridade de foco, texto e controle
```

Decisões já tomadas (28/11/2026):

| Menu | Destino | Motivo |
|---|---|---|
| Inventário, Magia, Favoritos, baús | **Nativo** (SkyUI + Norden) | Obrigatório. A autoridade do servidor é feita nos hooks e no servidor, nunca reskinando ou redirecionando esses menus. Os módulos CEF antigos desses menus não são usados e não devem ser alterados. |
| TAB | **Nativo** (Tween Menu Overhaul) | O radial CEF do TAB deixou de existir. |
| Personagem | **Nativo** (Character Menu SE) | A bridge escreve classe, condição sobrenatural e facções da Aetherius na ficha. |
| Mapa | **Nativo** (mapa do jogo + Map Menu Extension) | Mapa político e seletor Skyrim/Solstheim pela bridge. |
| Lista de receitas da bancada | **Nativo** (Crafting Menu) | Filtrada pelo catálogo e pelo grau; "Criar" abre a oficina CEF na receita escolhida. |
| Oficina/minijogo das profissões | **CEF** | Minijogos com arrasto, tempo e ilustração. |
| Classe, Sobrenatural | **CEF** (por ora) | Os fontes SWF próprios não estão disponíveis; telas aprovadas em CEF. |
| Grupo, Casas, Loja | **CEF** (fallback explícito, decisão do dev) | Texto, confirmação, transações e paridade de foco. A Loja nunca usa BarterMenu. |
| Criação de personagem, login, F7, residências | **CEF** | Formulários e texto livre. |

## 1.3 Autoridade do servidor (regra de design, não só de código)

O desenho da tela precisa deixar claro que **o servidor confirma**:

- Botões de ação enviam uma intenção e entram em estado "aguardando" até a resposta. Nunca mostre o resultado antes da confirmação.
- Valores exibidos (saldo, materiais, nível, grau) vêm do último snapshot do servidor. Se o snapshot falhar, mostre "indisponível", **nunca zero**.
- Uma recusa do servidor é exibida com o motivo que ele enviou (ver [Mensagens de erro](06-componentes.md#69-mensagens-de-erro-e-retorno-do-servidor)).
- Filtros no cliente (ex.: receitas por grau) são só visuais. Um cliente adulterado não ganha nada, porque o servidor revalida.
- Nunca exiba dado que o próprio jogador não pode ver (keywords internas, estado oculto de terceiros).

O protocolo em si (bridge, eventos, contrato de dados do personagem) está em `docs/PROTOCOLO.md` e `docs/contrato-dados-personagem.md`.

## 1.4 Integração entre sistemas

Nenhum menu vive sozinho. Ao criar um menu, mapeie:

- quais dados de outros sistemas ele mostra (ex.: a ficha mostra classe, sobrenatural, profissão e, no futuro, guilda);
- quais menus devem mostrar os dados dele;
- espaço reservado para sistemas futuros (guilda já tem lugar previsto, desligado).

Todos consomem o mesmo contrato servido pelo servidor. Nenhum menu guarda cópia própria da verdade.
