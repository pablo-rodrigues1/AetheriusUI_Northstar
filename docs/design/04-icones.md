# 4. Ícones

[← Tipografia](03-tipografia.md) · [Índice](../DESIGN.md) · [Layout →](05-layout.md)

Há três famílias de ícones, com regras diferentes:

| Família | Estilo | Onde |
|---|---|---|
| **Ícones de interface** | Silhueta ou traço branco, simples, monocromático (estilo Norden) | Botões do TAB, ações, setas, fechar, atualizar |
| **Ícones de estado** | Forma geométrica: **losango** (quadrado a 45°) para estado, etapa e efeito; **círculo** para hora/ciclo | Nível, etapas de minijogo, estágios, marcos |
| **Ícones artísticos** | Desenhos detalhados (heráldica de classe, arquétipos, maldições, estágios, disciplinas, ilustrações de etapa, materiais) | Telas de Classe, Sobrenatural, Profissões |

## 4.1 Botões do TAB (Tween Menu Overhaul + `tweenmenu.swf` do mod único)

O TAB abre **somente** o Tween Menu Overhaul. Cada botão é um JSON em `Interface/tweenoptions/`, e o campo `icon` é um **rótulo de quadro** do `tweenmenu.swf` do mod único (`mod-src/Interface/tweenmenu.swf`: o do Norden UI com os quadros da Aetherius acrescentados). Cada botão tem ícone único.

**Sistemas da Aetherius usam os ícones desenhados pela Aetherius** (quadros `aetherius_*`). Os quadros do Norden ficam para os menus nativos e para os botões cujo desenho do Norden já representa o sistema.

| Botão | `icon` | Ícone | Abre | JSON |
|---|---|---|---|---|
| CASAS | `aetherius_house` | ![aetherius_house](img/tween-aetherius_house.png) castelo | Casas (CEF) | `aetherius-house.json` |
| PROPRIEDADES | `aetherius_property` | ![aetherius_property](img/tween-aetherius_property.png) casa com chave | Propriedades (CEF) | `aetherius-properties.json` |
| PROFISSÕES | `aetherius_professions` | ![aetherius_professions](img/tween-aetherius_professions.png) bigorna e martelo | Profissões (CEF) | `aetherius-professions.json` |
| LOJA | `aetherius_shop` | ![aetherius_shop](img/tween-aetherius_shop.png) bolsa de moedas | Loja (CEF) | `aetherius-shop.json` |
| PERSONAGEM | `human` | Norden | Character Menu (nativo) | `aetherius-character.json` (`skseName: CharacterSheet`) |
| CLASSE | `swords` | Norden | Classe (CEF) | `aetherius-class.json` |
| GRUPO | `squad` | Norden | Grupo (CEF) | `aetherius-party.json` |
| SOBRENATURAL | `werewolf` | Norden | Sobrenatural (CEF) | `aetherius-supernatural.json` |
| ITENS | `inventory` | Norden | Inventário (nativo) | `inventory.json` |
| MAGIA | `magic_alt` | Norden | Magia (nativo) | `magic.json` |
| MISSÕES | `scroll` | Norden | Diário (nativo) | `quests.json` |
| MAPA | `map` | Norden | Mapa (nativo) | `map.json` |

- Os quatro quadros `aetherius_*` (nomes conferidos no SWF com `ffdec -dumpSWF`) são silhuetas brancas chapadas no mesmo peso dos ícones do Norden. Cada imagem acima mostra o quadro em 64, 32 e 16 px.
- Os JSON dos botões da Aetherius estão em `overlay/aetherius-client-main/client/ui-core/tweenoptions/`; os dos menus nativos, em `mod-src/Interface/tweenoptions/`.
- Os ícones dedicados só existem no `tweenmenu.swf` do mod único: ele precisa vencer o do Norden na ordem do MO2 (o mod único já garante isso).
- O botão HABILIDADES foi removido do TAB.

![Ícones do TAB: quadros do Norden (map, swords, human, squad) ao lado dos quatro quadros da Aetherius](img/tween-icones.jpg)

Formato do JSON de um botão que abre um menu **CEF** (evento Papyrus/mod event lido pela bridge):

```json
{
  "papyrus_event": "AetheriusTween_professions",
  "menuName": "PROFISSÕES",
  "icon": "aetherius_professions",
  "priority": 63,
  "category": "left"
}
```

Botão que abre um menu **nativo** (nome do menu SKSE):

```json
{ "skseName": "CharacterSheet", "menuName": "PERSONAGEM", "icon": "human", "priority": 48, "category": "top" }
```

Regras: `menuName` em MAIÚSCULAS, em pt-BR, com acento; `category` é `top`, `bottom`, `left` ou `right`; `priority` define a ordem dentro da categoria (os botões da Aetherius usam 48 a 66).

### Novo ícone no TAB

Um sistema novo da Aetherius ganha um **quadro próprio** `aetherius_<sistema>` no `tweenmenu.swf` do mod único:

1. Desenhe uma silhueta branca chapada (SVG), na mesma caixa e com o mesmo peso visual dos quadros `aetherius_*` existentes.
2. Com o JPEXS FFDec, importe o SVG como forma e acrescente um **quadro rotulado** `aetherius_<sistema>` ao sprite de ícones, sem alterar os quadros existentes.
3. Confira os rótulos com `ffdec -dumpSWF` e compare o novo ícone com os vizinhos em 16, 32 e 64 px, como na imagem acima. Salve uma prévia em `docs/design/img/tween-aetherius_<sistema>.png`.
4. Nunca use cor, degradê ou contorno fino demais (some em 1080p). Não reaproveite um quadro genérico do Norden para um sistema da Aetherius.

## 4.2 Ícones de facção na ficha (`faction_icons.swf`)

O Character Menu SE desenha o ícone de cada facção pelo **rótulo de quadro** do clipe exportado `FactionIcons` em `interface/resources/faction_icons.swf`. O arquivo do mod único preserva os 27 quadros originais e acrescenta 14 quadros vetoriais monocromáticos:

| Grupo | Rótulos |
|---|---|
| Profissões | `blacksmith`, `artificer`, `tanner`, `tailor`, `cook`, `alchemist`, `herbalist`, `miner`, `farmer`, `hunter`, `enchanter` |
| Sobrenatural (dentro de losango) | `vampire`, `werewolf`, `witch` |

O `id` enviado pelo servidor na ficha é o rótulo. Rótulo inexistente cai no primeiro quadro, então todo sistema novo que aparece na ficha (ex.: guilda) precisa do seu quadro. Para acrescentar: exporte as formas com o FFDec, importe o SVG novo como forma e sprite, acrescente um quadro com o rótulo ao `FactionIcons` mantendo o `stop()` de cada quadro, e compare os quadros anteriores em PNG antes de substituir o arquivo.

## 4.3 Ícones de interface no CEF

- SVG inline, `fill: none`, `stroke: currentColor`, `stroke-linecap: round`, `stroke-linejoin: round`.
- Espessura: `2` a `2.4` em ícones de 16 a 22 px; `1.3` a `1.5` em ícones de 24 px ou mais.
- Tamanho: 16 px em botões de ícone (34×34), 22 px em listas.
- Cor herdada do texto (`currentColor`): o ícone muda junto com hover e seleção.
- Botão só com ícone precisa de `aria-label` em pt-BR.
- Glifos tipográficos permitidos como ícone: `✓` (pronto), `×` (quantidade/fechar), `◆`/`◇` (marcador cheio/vazio), `←`, `↻`, `↗` (link externo).

## 4.4 Losango (ícone de estado)

O losango é a assinatura da Aetherius/Norden para **estado, etapa e nível**:

- Marcadores de progresso: `◆` cheio = concluído; `◇` vazio = a alcançar (ver "O caminho até a maestria" na tela de Classe).
- Etapas do minijogo: losango de 54 a 60 px com o ícone da etapa dentro; a etapa atual ganha borda de 2 px e brilho; concluídas ficam com borda apagada.
- Nível/grau: losango com o número romano ou arábico ao centro (ver [Losango de nível](06-componentes.md#65-losango-de-nível)).
- Ornamento de filete: losango de 6 px no fim ou começo de um filete de seção.
- Ícones sobrenaturais na ficha: dentro de losango.

Em CSS: um quadrado com `transform: rotate(45deg)` e o conteúdo com `rotate(-45deg)`. Em SWF: a forma desenhada já girada.

## 4.5 Ícones artísticos (regra geral)

Decisão do dev (28/11/2026): **manter sempre** os ícones desenhados (classes, arquétipos, maldições, estágios, disciplinas, ilustrações das etapas, materiais e ferramentas) em todas as interfaces. Ao reorganizar uma tela, eles mudam de lugar, nunca somem.

- Na paleta Norden, a arte monocromática é recolorida para `#e6e6e6` (traço e preenchimento) com opacidade de `.55` a `1` conforme a importância.
- No Sobrenatural, a arte usa o acento da maldição.
- Nas oficinas, a arte continua dourada (material).
- Não troque arte por emoji ou ícone genérico.
