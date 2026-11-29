# Correções do mapa e decisões visuais — 28/11

## Mapa político

- `overlay/aetherius-client-main/client/ui-core/native/src/political_map.cpp:40,335`: parser com limite de profundidade 24, mesma regra do `ParseBounded` em `main.cpp`, antes da validação e do cache.
- `political_map.cpp:336`: objeto deve conter `rev` inteiro inclusive na primeira mensagem, antes de comparar com o anterior.
- `political_map.cpp:48,249`: `EscapeHtml` codifica `&`, `<`, `>`, aspas simples e duplas no texto incluído no HTML do anúncio; o fallback de texto simples continua usando a mensagem original.
- `overlay/aetherius-client-main/client/admin-panel/app.js:595`: cancelar remove conteúdo e a classe `jg-confirm`.

MSVC compilou `political_map.cpp` isoladamente com CommonLibVR ng e vcpkg de `C:/Code/_deps` (`exit 0`, objeto temporário `northstar-political-map.obj`); o ambiente imprimiu aviso de `vswhere.exe` não encontrado e C4005 de `DECLARE_SPECIALIZATION` em header do CommonLibVR. `node --test` em cópia temporária da árvore oficial mais overlay: **8/8 passaram**, zero falhas. Esses testes exercitam o serviço do mapa, não o parser C++ ou a HUD no jogo. `node tools/build-mod.mjs`: **690 arquivos, 21 conflitos**, saída 0; mod reconstruído apenas no projeto.

## Seleção de Classe e Sobrenatural

A seleção retomou a composição do CSS oficial com tons Norden e ícones originais incorporados; espaçamento responsivo mantém as seis linhas e o rodapé visíveis em 1600×900 e 1920×1080. `class-module.css` final, media queries no fim. O módulo Sobrenatural usa o `supernatural-module.css` original e o `supernatural-module.js` original com gestão de tema; as cores por maldição voltam ao padrão oficial. Os módulos suspendem e restauram `theme.css` enquanto montados para impedir sobreposição das regras globais; `norden-recolor.mjs` ignora arquivos de `modules/supernatural`. Verificar o ciclo de foco, ordem e restauração do tema dentro do CEF real; as prévias não substituem o jogo.

## Detalhe de Classe: proposta, não implementação

O módulo oficial `class-module.js:54-95` mostra informações, marcos, perks e grimório; a inspeção de `modules/class/` e do sistema de classes não encontrou arquivos GIF, vídeo ou outra fonte de animações de habilidades. Não foi criado conteúdo animado fictício nem alterada a lógica do personagem. A proposta visual reserva uma coluna para identidade e progresso, e uma grade 3×3 para os marcos e suas futuras mídias, todos na mesma tela; as áreas sem fonte são rotuladas explicitamente. São necessários os assets reais e a associação entre habilidade e mídia para montar uma fixture com animações e validar a exigência de todas elas visíveis simultaneamente. O mockup não é funcional e não representa comportamento implementado.

## Prévias

Todas em `preview-out/`, screenshots com dados simulados:

| Tela | Antes 1600×900 | Depois 1600×900 | Antes 1920×1080 | Depois 1920×1080 |
|---|---|---|---|---|
| Seleção | `decisoes-antes-1600/class-northstar.png` | `decisoes-depois-1600/class-northstar.png` | `decisoes-antes-1920/class-northstar.png` | `decisoes-depois-1920/class-northstar.png` |
| Sobrenatural vampiro | `decisoes-antes-1600/supernatural-northstar.png` | `decisoes-depois-1600/supernatural-northstar.png` | `decisoes-antes-1920/supernatural-northstar.png` | `decisoes-depois-1920/supernatural-northstar.png` |
| Detalhe de Classe | `decisoes-antes-1600/class_detail-northstar.png` | **Proposta:** `decisoes-depois-1600/class_proposta-northstar.png` | `decisoes-antes-1920/class_detail-northstar.png` | **Proposta:** `decisoes-depois-1920/class_proposta-northstar.png` |

`class_detail-northstar.png` nas pastas depois mostra o módulo efetivamente executado, sem o rework das mídias. Os screenshots não possuem animações por falta de fonte real. Fontes vetoriais, tema, scroll e compatibilidade do CEF, mapa, cancelamento e anúncio no HUD ainda dependem da integração e teste em jogo. Os scripts de Classe, Sobrenatural e admin passaram em `node --check`.
