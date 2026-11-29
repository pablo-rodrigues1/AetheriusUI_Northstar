# Banco de dados (PostgreSQL)

A Northstar **não traz migração nova obrigatória**. Tudo o que ela lê já existe nas migrações oficiais da v0.51.0; a única tabela nova é criada pelo próprio servidor.

## O que precisa existir antes

| Requisito | De onde vem | Usado por |
|---|---|---|
| Migrações do gameplay-core (`server/gameplay/core/database/migrations`), incluindo `0006_gc_character_class`, `0007_gc_leveling_progress`, `0013_gc_professions_uuid_v2` e `0014_gc_profession_world` | runner canônico oficial (`server/gameplay/core-host/migrate-entry.mjs`) | profissões (`gc_profession_world_sites`, `_leases`, `_operations`), ficha (`gc_character_class`, `gc_leveling_progress`) |
| Migrações de `sky-houses`, `residences` e `shop` | `server/gamemode/*/migrations` (oficiais) | mapa político, Casas, Propriedades, Loja |
| Tabelas do site (`users`, `sessions`) | banco do site em produção | login por token, cargo da Staff (painel F7, fluxos do mapa) |

> No ambiente local de teste da Northstar, `users` e `sessions` foram **stubs** criados à mão (ver `docs/TESTE-LOCAL.md`). **Não** crie esses stubs no servidor oficial: lá as tabelas reais do site já existem.

## O que a Northstar cria

| Objeto | Quem cria | Quando | Script de referência |
|---|---|---|---|
| `northstar_corruption_events` + índice `northstar_corruption_time` | `server/gamemode/sky-houses/src/map-corruption.js` (`CREATE TABLE IF NOT EXISTS`) | no primeiro evento de corrupção (alimentação, transformação ou ritual) ou no boot do mapa | [`001_northstar_corruption_events.sql`](001_northstar_corruption_events.sql) (opcional, para conta sem permissão de `CREATE`) |

As tabelas `gameplay_inventory_favorites` e `gameplay_ui_operations` (`server/ts/systems/aetheriusInventoryService.ts`) já eram criadas pelo oficial; a Northstar só removeu o campo `previewToken` das respostas, sem mudar o esquema.

## Dados de configuração (não são migrações)

- **Coleta de ervas:** os 107 sites de planta não são inseridos à mão. Cada referência de planta vira um site em `gc_profession_world_sites` na primeira coleta, a partir do canário `server/gameplay/professions/config/herbalism-local-canary.json` (ver `docs/COLETA-ERVAS.md`).
- **Catálogos e receitas:** JSON em `server/gameplay/professions/config/` (`catalogo-itens/*.json`, `receitas-sem-cobj.json`, `world-defaults.json`), lidos no boot.

## Verificar

```sql
-- depois do primeiro evento de corrupção:
SELECT count(*) FROM northstar_corruption_events;
-- coleta de ervas funcionando (depois de uma colheita):
SELECT site_key, remaining, available_at_ms FROM gc_profession_world_sites WHERE site_key LIKE '%herbalist%' LIMIT 5;
```

(Colunas conforme `0014_gc_profession_world.sql` oficial. O formato exato de `site_key` é definido pelo `world.cjs`; o filtro por `herbalist` é aproximado.)

## Reverter

A tabela de auditoria pode ficar no banco durante uma reversão do código (nada depende dela). Para removê-la: `DROP TABLE IF EXISTS northstar_corruption_events;`. Os sites e operações de `herbalist` gravados pelas profissões são dados de jogo comuns; não apague sem decisão do dev.
