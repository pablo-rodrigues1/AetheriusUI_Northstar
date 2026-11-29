-- Northstar: auditoria de corrupção do mapa político (docs/MAPA.md, "Corrupção no servidor").
-- OPCIONAL: o próprio servidor cria esta tabela e o índice no primeiro uso
-- (server/gamemode/sky-houses/src/map-corruption.js, ensureTable). Rode este script só se a conta do
-- servidor no PostgreSQL de produção não tiver permissão de CREATE no schema padrão.
-- Idempotente. Não apaga nem altera dados existentes.
CREATE TABLE IF NOT EXISTS northstar_corruption_events (
  id text PRIMARY KEY,           -- ID do recibo (alimentação, transformação ou ritual); torna a gravação idempotente
  hold text NOT NULL,            -- hold (ex.: whiterun)
  curse text NOT NULL,           -- vampire | werewolf | witch
  event text NOT NULL,           -- feeding | transformation | ritual
  points double precision NOT NULL,
  occurred_at bigint NOT NULL    -- epoch em milissegundos
);
CREATE INDEX IF NOT EXISTS northstar_corruption_time ON northstar_corruption_events (occurred_at);

-- Reversão (apaga só a auditoria do mapa; nada mais depende dela):
-- DROP TABLE IF EXISTS northstar_corruption_events;
