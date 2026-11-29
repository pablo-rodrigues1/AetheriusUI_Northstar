---
titulo: "ADR: AetheriusUI Northstar — Norden UI e menus nativo-primeiro"
tipo: adr
status: proposto
responsaveis: [pablo-rodrigues1]
atualizado: 2026-11-27
tags: [interface, northstar, norden-ui, swf, cef, seguranca]
relacionados: [ADR-0037-ui-no-cef-do-skyrim-platform-sem-meridian-e-prisma.md]
---

# ADR: AetheriusUI Northstar

## Contexto
O ADR-0037 trocou o Meridian/Prisma pelo CEF do Skyrim Platform, mas ainda restam dependências (`MeridianUI_FocusMenu` nos gamemodes, `meridian-bridge` das profissões, empacotamento do class-system). A UI segue toda em CEF, com o visual Untarnished.

## Decisão
1. Remover por completo o Meridian UI, o Prisma UI e o Untarnished Baseline.
2. Visual único baseado no Norden UI, com a fonte Sovngarde (oficial, com permissão de distribuição), toda em pt-BR.
3. Política nativo-primeiro: inventário e magias obrigatoriamente nativos. Os demais menus vão para nativo ou SWF quando viável. Os que ficarem em CEF são justificados e comunicados.
4. O TAB abre o Tween Menu Overhaul. O radial CEF sai.
5. A UI é server-authoritative: o cliente envia só intenções e o servidor é dono do estado.
6. Os 12 mods de reskin compõem um único mod no MO2.

## Consequências
- Mais performance e integração com o jogo. O inventário nativo exige interceptação e reversão de ações locais.
- O repositório público `AetheriusUI_Northstar` passa a ser o padrão visual e de protocolo para os outros sistemas.
