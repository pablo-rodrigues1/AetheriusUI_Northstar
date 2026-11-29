# Perfis do Mod Organizer 2

`modlist.txt` alterados dos perfis **AETHERIUS - GRAFICO - QUALIDADE** e **AETHERIUS - PERFORMANCE**. Destino: `client/profiles/<perfil>/modlist.txt` no `aetherius-client`. O perfil **Default** não muda. O diff de cada um está em `../patches/aetherius-client-main/client/profiles/`.

O que muda (antes/depois e conferência em [`docs/PERFIS-MO2.md`](../../docs/PERFIS-MO2.md)):
- entra `+AETHERIUS - NORTHSTAR UI` no **topo** (maior prioridade);
- saem as caixas avulsas dos mods consolidados no mod único, `AETHERIUS - MENU E LOGO` e `Aetherius UI - Untarnished Baseline`;
- Meridian UI, Prisma UI e `AETHERIUS - MERIDIAN - COMPATIBILIDADE` ficam desligados (ver "Mods a remover" em [`docs/MODS.md`](../../docs/MODS.md));
- `plugins.txt` e `loadorder.txt` **não mudam**: os plugins dos mods consolidados mantêm nome e posição.

Os perfis só funcionam com a caixa `AETHERIUS - NORTHSTAR UI` instalada em `Mods/` do MO2 (o mod único dos [Releases](https://github.com/pablo-rodrigues1/AetheriusUI_Northstar/releases)) e com o pacote `ui-core` da Northstar (bridge, renderer CEF e cliente).
