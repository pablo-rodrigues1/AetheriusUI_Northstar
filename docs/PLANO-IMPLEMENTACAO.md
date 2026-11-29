# Plano de implementação — AetheriusUI Northstar

Orquestrador: Opus 5.5 Low. Regras gerais em [`AGENTS.md`](../AGENTS.md).
Base lida em 2026-11-27: `C:\Code\Aetherius - OFICIAL` (somente leitura). Alterações vão em `overlay/`.

## Estado atual (levantamento)

- O cliente **já passou por uma migração parcial** para o CEF do Skyrim Platform, conforme o ADR-0037 e o arquivo `aetherius-client-main/docs/MIGRACAO-CEF-SKYRIM-PLATFORM.md` (2026-11-26). O fluxo é `AetheriusUIBridge.dll` → IPC `AetheriusHost` → `aetherius-host.js` → iframes `aetheriusui/*`. Essa migração **não foi testada em jogo**.
- Resíduos do Meridian/Prisma que ainda existem:
  - `client/meridian/` (bootstrap.js, widgets.js, `SkyrimPlatform.ini`, testes);
  - `client/ui-core/meridian/changes.patch`;
  - menções nos `modlist.txt` dos perfis;
  - referências em `skyinventory`, `skydeath`, `skyrobbery`, `skysocial`, `survival-hud`, `supernatural/power-input` e `phase0-basic` (server/gamemode), além do `security-manifest.json`.
- Menus CEF (`client/ui-core/modules`): `character`, `class`, `party`, `house`, `inventory`, `map`, `professions`, `shop`, `spells` e `supernatural`. Também há chargen, HUD, loading e admin-panel.
- Já existem `client/ui-core/swf/` (pipeline SWF) e `client/ui-core/tweenoptions/*.json`, ou seja, uma integração inicial com o Tween Menu.
- O `AGENTS.md` oficial exige documentar no **Acervo Aetherius** (diário, ADRs, status). Isso vale para todas as fases.

## Fases

Legenda de executor: **Sol** = GPT-Sol 6.2, **Terra** = GPT-Terra 6.1, **Luna** = GPT-Luna 6.1, **Opus** = Opus 5.5 Low. Toda entrega passa por revisão do **Gemini 4 Neon** antes de avançar.

### Fase 0 — Fundação (Opus + Luna)
- 0.1 Estrutura do repo: `overlay/{aetherius-server-main,aetherius-client-main,aetherius-launcher-main}`, `mod/` (o mod único), `docs/` e `tools/`.
- 0.2 Script `tools/sync-overlay` com duas funções: listar diferenças entre o overlay e o oficial, e avisar quando o arquivo oficial mudou depois de copiado (detecção de drift).
- 0.3 Inventário completo de dependências Meridian/Prisma/Untarnished, com arquivo, linha e tipo de uso. Saída: `docs/inventario-dependencias.md`. (Luna)
- 0.4 Matriz de menus: para cada menu, registrar destino (SWF nativo, Tween Menu ou CEF), complexidade e executor. Saída: `docs/matriz-menus.md`. (Opus)
- 0.5 Mapa de integração: para cada menu, quais dados ele consome de outros sistemas (classe, sobrenatural, guilda, profissões, casa, grupo…) e onde esses dados aparecem nos mods nativos. Na mesma fase, definir o **contrato de dados de personagem** servido pelo servidor (`docs/contrato-dados-personagem.md`), já com campos reservados para guildas. (Opus)
- 0.6 ADR no Acervo: "Northstar: Norden UI + nativo-primeiro" (rascunho em `docs/acervo/`).
- 0.7 `RETOMADA.md` criado e mantido em todas as fases.

### Fase 1 — Remoção de Meridian/Prisma e consolidação no CEF do SP (Sol)
- 1.1 Validar em jogo a migração do ADR-0037. Corrigir as 7 falhas de teste conhecidas, se forem de UI.
- 1.2 Remover `client/meridian/` e o `changes.patch`. Os trechos que ainda são usados (atalhos, `front-loaded`, widgets) passam para `client/src/aetherius/` com nomes neutros, e os testes migram junto.
- 1.3 Limpar as referências no gamemode do servidor e regenerar o `security-manifest.json` com `--previous`.
- 1.4 Perfis do MO2: remover Meridian UI, Prisma UI e `Aetherius UI - Untarnished Baseline`.
- **Critério:** zero ocorrências de `meridian`/`prisma` (exceto no histórico), testes verdes e todos os menus abrindo no CEF do SP.

### Fase 2 — Mod único "AETHERIUS - NORTHSTAR UI" (Terra)
- 2.1 Montar o mod com os 12 mods na ordem definida no `AGENTS.md` (o último tem prioridade). Gerar `mod/MANIFEST.md` registrando de qual mod veio cada arquivo vencedor.
- 2.2 Resolver conflitos de SWF entre os mods. O Tween Menu Overhaul, o Character Menu SE e o Infinity UI precisam de verificação visual.
- 2.3 Aplicar a fonte do Sovngarde no `fontconfig.txt`, no SWF e no CEF (`@font-face`, substituindo as fontes atuais em `ui-core/frontend/fonts`).
- 2.4 Traduzir para pt-BR via `Translation Plus Plus` (`interface/translations/*_PORTUGUESE`/`ENGLISH`, conforme o idioma do jogo).

### Fase 3 — Design system Norden no CEF (Terra)
- 3.1 Extrair do Norden UI a paleta, as bordas, os ícones e o espaçamento para `theme.css` (tokens) e `components.css`.
- 3.2 Reestilizar todos os menus CEF restantes com esses tokens. Nenhuma cor fora dos tokens.
- 3.3 Revisar todos os textos em pt-BR.

### Fase 4 — TAB = Tween Menu Overhaul (Sol)
- 4.1 Remover o radial CEF do TAB (keybinds, `hostFocus`, `tween` no shell).
- 4.2 Integrar os botões no Tween Menu (completando `tweenoptions/*.json`), cada um abrindo seu menu (nativo ou CEF) pela bridge.
- 4.3 Ícones dos botões no estilo Norden.

### Fase 5 — Inventário e magias nativos com autoridade no servidor (Sol, maior risco)
- 5.1 Os menus já são nativos no oficial (TAB/I/P/Q vão para o jogo). **Não alterar os módulos CEF de inventário, magias e favoritos nem o visual dos menus nativos.** O trabalho é só a autoridade no servidor.
- 5.2 Autoridade:
  - toda ação (equipar, largar, usar, transferir, vender) vira um pedido ao servidor;
  - o cliente só reflete o estado confirmado pelo servidor (`skyinventory`);
  - mudanças locais não confirmadas são revertidas;
  - validações cobrindo quantidade, posse, rate limit, idempotência por id de transação e logs de anomalia.
- 5.3 Testes anti-duplicação: corrida entre drop/pickup, desconexão no meio de uma transação, pacotes repetidos e containers.
- 5.4 Pré-visualização 3D: a do próprio menu nativo (Show Player In Menus).

### Fase 6 — Migração dos demais menus para nativo (Sol/Terra por complexidade)
- 6.1 Seguindo a matriz da Fase 0, migrar para SWF (pipeline `ui-core/swf`) o que for viável: mapa (Map Menu Extension), personagem (Character Menu SE), loja e casa via menus de barter/container nativos quando couber.
- 6.1b Integração cruzada entre os mods: o Character Menu SE (aberto pela aba "Personagem" do Tween) deve exibir classe, estado sobrenatural, guilda e os demais dados do contrato. O mesmo vale para SkyHUD, LoreBox, Map Menu Extension e Infinity UI quando couber. Os dados chegam ao SWF pelo servidor, via bridge.
- 6.2 O que não for viável continua em CEF e é **comunicado ao desenvolvedor**: registrar em `docs/menus-cef-remanescentes.md` com o motivo de cada um. Candidatos prováveis: chargen, admin-panel, sobrenatural/rituais e profissões.
- 6.3 Medir o desempenho antes e depois (FPS e tempo de abertura de cada menu).

### Fase 7 — Segurança transversal (Sol + revisão Gemini)
- 7.1 Auditar cada chamada `call` da bridge e cada evento de UI, confirmando que nenhum altera estado sem validação no servidor.
- 7.2 Testes de fuzzing simples dos payloads da UI no servidor.

### Fase 8 — Documentação e repositório público (Opus + Luna)
- 8.1 `docs/INTEGRACAO.md`: como aplicar o overlay ao oficial, build, mod único, perfis do MO2 e testes.
- 8.2 `docs/DESIGN.md`: tokens, ícones, fonte, componentes, pt-BR e regras sobre quando usar SWF ou CEF.
- 8.3 `docs/PROTOCOLO.md`: bridge, eventos e o contrato de autoridade do servidor.
- 8.4 `templates/`: um menu SWF e um menu CEF de exemplo, completos e funcionais, mais o `CHECKLIST.md` de conformidade.
- 8.5 `AGENTS.md` público, escrito para que qualquer IA que receba o link consiga criar uma interface conforme a Northstar.
- 8.5b `docs/MODS.md`: para cada um dos 12 mods, registrar o que faz, por que é necessário, como instalar e usar, onde entra no ecossistema, a ordem de prioridade e o link de origem. Incluir também como montar o mod único localmente. **Os binários dos mods não vão para este repositório.** Incluir uma seção "Mods a remover" (Meridian UI, Prisma UI, Untarnished Baseline e outros que o inventário 0.3 identificar), com motivo, passo a passo no MO2 e nos perfis, resíduos a apagar, o que substitui cada mod e como verificar a remoção. Os resíduos são levantados com o houseCARL.
- 8.5c `docs/PERFIS-MO2.md`: o que é cada arquivo da pasta `profiles` e as alterações exigidas em cada perfil (Qualidade, Performance e Default). Para cada perfil: mods ligados e desligados, posição do mod único, plugins, INIs e diff antes/depois. As versões alteradas ficam no overlay. A aplicação é feita na Fase 1.4 e na Fase 2, e a verificação da load order resultante é feita com o houseCARL.
- 8.6 Auditoria de segredos e licenças: a fonte tem permissão de distribuição; os mods do Nexus recebem créditos e links, sem incluir seus arquivos.
- 8.7 Criar o repositório público `AetheriusUI_Northstar` e publicar **com a confirmação do desenvolvedor**.

## Dependências entre fases

```
0 ─▶ 1 ─▶ 2 ─▶ 3 ─┬─▶ 4 ─┐
                  ├─▶ 5 ─┼─▶ 6 ─▶ 7 ─▶ 8
                  └──────┘
```
As fases 4 e 5 podem correr em paralelo, cada uma em seu worktree.

## Riscos e pontos que dependem do desenvolvedor

1. **Redistribuição dos mods:** decidido. O Northstar publica só a documentação dos mods. Se a redistribuição acontecer, será nas releases de `AetheriusRP/aetherius-mods`, e **somente com permissão explícita do desenvolvedor**.
2. **Testes em jogo:** o jogo (`C:\Games\Steam\steamapps\common\Skyrim Special Edition`, SKSE 1.6.1170) e o MO2 (`C:\modOrganizer`) estão nesta máquina. O que for verificável sem abrir o jogo (VFS, SWF vencedores, records) é feito pelo houseCARL. A validação visual e jogável em sessão continua com o desenvolvedor.
3. **Inventário nativo + servidor** é a parte mais arriscada: o menu nativo altera o estado local antes de o servidor responder, então será preciso fazer interceptação e reversão.
4. **Drift do oficial:** o overlay pode ficar defasado em relação ao GitHub. O script 0.2 detecta isso.
