'use strict';

const { randomUUID } = require('node:crypto');
const actions = new Set([
  'war-declare', 'accept', 'decline', 'invite', 'remove', 'leave', 'hand', 'commander',
  'role-create', 'role-delete', 'role-set', 'tax-collector', 'collector-withdraw', 'collector-bank-fee',
  'guard-invite', 'guard-remove', 'guard-leave', 'guard-role-create',
  'guard-role-delete', 'guard-role-set', 'guard-salary', 'guard-pay', 'fee',
  'castle-lock', 'records-page', 'tax-report-page', 'bank-point-place', 'bank-point-remove',
  'lord-chest-place', 'lord-chest-remove', 'lord-chest-public'
]);

function createCoreBridge({ identity, snapshot, action, clock = Date.now }) {
  const transfers = new Map();
  let disposed = false;
  const error = message => ({ ok: false, error: { code: 'UNAVAILABLE', message } });
  const scope = model => JSON.stringify([model.self, model.house?.id, model.house?.permissions]);

  function prune() {
    for (const [actor, transfer] of transfers) {
      try {
        if (transfer.expires <= clock() || identity(actor) !== transfer.profile) transfers.delete(actor);
      } catch {
        transfers.delete(actor);
      }
    }
  }

  function response(actor, profile, sessionId, model, accepted) {
    const json = JSON.stringify(model);
    const result = accepted === undefined ? { ok: true } : { ok: true, accepted };
    if (Buffer.byteLength(json, 'utf8') <= 12000) {
      transfers.delete(actor);
      // CORE validates the object before serializing: optional undefined fields must be removed.
      return { ...result, model: JSON.parse(json) };
    }
    // Keep each envelope under the CORE limit even with multibyte names.
    const parts = [];
    for (let offset = 0; offset < json.length; offset += 4000) parts.push(json.slice(offset, offset + 4000));
    const id = randomUUID();
    transfers.set(actor, { id, profile, sessionId, parts, scope: scope(model), expires: clock() + 30000 });
    return { ...result, snapshotId: id, parts: parts.length, part: parts[0] };
  }

  function request(context, command, payload = {}) {
    try {
      if (disposed || context?.signal?.aborted || !Number.isSafeInteger(context?.actorId) ||
          typeof context.sessionId !== 'string' || !context.sessionId) {
        return error('Reabra Casas pelo TAB.');
      }
      const actor = context.actorId;
      const profile = identity(actor);
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return error('Pedido inválido.');
      prune();
      if (command === 'snapshotPart') {
        const transfer = transfers.get(actor);
        if (!transfer || transfer.sessionId !== context.sessionId || transfer.profile !== profile ||
            payload.snapshotId !== transfer.id || !Number.isSafeInteger(payload.index) ||
            payload.index < 1 || payload.index >= transfer.parts.length) {
          return error('A consulta expirou. Atualize o painel.');
        }
        if (scope(snapshot(actor)) !== transfer.scope) {
          transfers.delete(actor);
          return error('Suas permissões mudaram. Atualize o painel.');
        }
        const result = { ok: true, snapshotId: transfer.id, index: payload.index, part: transfer.parts[payload.index] };
        if (payload.limit !== 3) return result;
        const following = [];
        const end = Math.min(transfer.parts.length, payload.index + 3);
        for (let index = payload.index + 1; index < end; index++) {
          const candidate = [...following, transfer.parts[index]];
          if (Buffer.byteLength(JSON.stringify({ ...result, following: candidate }), 'utf8') > 13000) break;
          following.push(transfer.parts[index]);
        }
        return { ...result, following };
      }
      if (command === 'snapshot') return response(actor, profile, context.sessionId, snapshot(actor));
      if (command !== 'action' || !actions.has(payload.action) ||
          !payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data) ||
          JSON.stringify(payload.data).length > 4096) return error('Ação indisponível neste painel.');
      // Validate the current player state before invoking the existing permission checks.
      snapshot(actor);
      const accepted = action(actor, payload.action, payload.data);
      return response(actor, profile, context.sessionId, snapshot(actor), accepted);
    } catch (failure) {
      return error(failure.message || 'Casas temporariamente indisponíveis.');
    }
  }
  return {
    contract: 'aetherius-houses-core-v1', request, prune,
    dispose() { disposed = true; transfers.clear(); }
  };
}

module.exports = { createCoreBridge };
