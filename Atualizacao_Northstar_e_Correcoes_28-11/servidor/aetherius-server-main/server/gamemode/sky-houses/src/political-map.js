'use strict';

const { randomUUID } = require('node:crypto');
const territories = require('./territories');
const records = require('./records');

const capitals = new Map(territories.map(t => [t.id, t.capital]));
const ids = [...capitals.keys()];
const colors = {
  haafingar: '#7a1414', whiterun: '#d4a017', eastmarch: '#1f3a68',
  winterhold: '#7fb3d5', rift: '#5b2a6e', reach: '#8a5a2b',
  falkreath: '#2f5a2f', pale: '#6b7b8c', hjaalmarch: '#5d6b3a'
};
const borders = {
  haafingar: ['reach', 'hjaalmarch'],
  hjaalmarch: ['haafingar', 'reach', 'whiterun', 'pale'],
  pale: ['hjaalmarch', 'whiterun', 'winterhold', 'eastmarch'],
  winterhold: ['pale', 'eastmarch'],
  reach: ['haafingar', 'hjaalmarch', 'whiterun', 'falkreath'],
  whiterun: ['hjaalmarch', 'pale', 'reach', 'falkreath', 'eastmarch', 'rift'],
  eastmarch: ['pale', 'winterhold', 'whiterun', 'rift'],
  falkreath: ['reach', 'whiterun', 'rift'],
  rift: ['falkreath', 'whiterun', 'eastmarch']
};
const check = (ok, message) => { if (!ok) throw Object.assign(Error(message), { code: 'INVALID' }); };
const formatTargets = targets => new Intl.ListFormat('pt-BR').format(targets.map(id => capitals.get(id)));

function distances(start) {
  const result = new Map([[start, 0]]);
  const queue = [start];
  for (const hold of queue) {
    for (const next of borders[hold]) {
      if (result.has(next)) continue;
      result.set(next, result.get(hold) + 1);
      queue.push(next);
    }
  }
  return result;
}

function warZone(attacker, targets) {
  const from = distances(attacker);
  const to = targets.map(distances);
  return ids.filter(id => to.some((dist, i) => from.get(id) + dist.get(id) === from.get(targets[i])));
}

function selection(holds) {
  check(Array.isArray(holds) && holds.length >= 1 && holds.length <= ids.length &&
    new Set(holds).size === holds.length && holds.every(id => capitals.has(id)), 'Selecione holds válidas e distintas.');
  return ids.filter(id => holds.includes(id));
}

function major(houses, hold) {
  return houses.state.houses.find(h => h.kind === 'major' && h.hold === hold && h.city === capitals.get(hold));
}

function audit(houses, actor, holds, action, text) {
  const by = houses.auditActor(actor);
  for (const hold of new Set(holds)) {
    const house = major(houses, hold);
    records.append(houses.state, house?.id ?? 'political:' + hold, { by, action, text });
  }
}

function change(houses, mutate) {
  const result = houses.commit(() => {
    const state = houses.state;
    state.dominion ??= Object.fromEntries(ids.map(id => [id, id]));
    state.wars ??= [];
    const result = mutate(state);
    state.politicalRev = (state.politicalRev ?? 0) + 1;
    return result;
  });
  try { houses.politicalChanged?.(result?.announcement); }
  catch (error) { console.warn('[political-map] estado salvo, publicação falhou:', error.message); }
  return result;
}

function staffAction(houses, actor, command, data) {
  houses.admin(actor);
  const { reason } = data;
  check(typeof reason === 'string' && reason.trim().length >= 8 && reason.length <= 300 &&
    !/[\x00-\x1f]/.test(reason), 'Informe o motivo (8 a 300 caracteres).');
  return change(houses, state => {
    if (command === 'war-end') {
      const war = state.wars.find(w => w.id === data.warId);
      check(war, 'Guerra ativa inexistente.');
      state.wars = state.wars.filter(w => w !== war);
      audit(houses, actor, [war.attacker, ...war.targets], command,
        'Encerrou a guerra ' + war.id + ' de ' + capitals.get(war.attacker) + ' contra ' + formatTargets(war.targets) + '. Motivo: ' + reason.trim());
      return;
    }
    check(command === 'dominion-annex' || command === 'dominion-release', 'Ação política inválida.');
    const holds = selection(data.holds);
    const annex = command === 'dominion-annex';
    check(!annex || capitals.has(data.owner), 'Reino dominante inválido.');
    const changed = holds.filter(id => state.dominion[id] !== (annex ? data.owner : id));
    check(changed.length > 0, 'Uma ou mais holds já pertencem ao reino indicado.');
    for (const id of changed) {
      const previous = state.dominion[id];
      const owner = annex ? data.owner : id;
      state.dominion[id] = owner;
      audit(houses, actor, [id, previous, owner], command,
        'Alterou o domínio de ' + capitals.get(id) + ' de ' + capitals.get(previous) + ' para ' + capitals.get(owner) + '. Motivo: ' + reason.trim());
    }
  });
}

function declareWar(houses, actor, data) {
  const h = houses.member(actor);
  check(h && h.leader === actor && major(houses, h.hold) === h && h.id === data.house, 'Somente o Rei pode declarar guerra.');
  const targets = selection(data.targets);
  return change(houses, state => {
    check(targets.every(id => id !== h.hold && state.dominion[id] !== h.hold), 'Selecione holds fora do seu reino.');
    check(!state.wars.some(w => w.attacker === h.hold && w.targets.some(id => targets.includes(id))), 'Já há uma guerra desse reino contra uma das holds selecionadas.');
    const war = { id: randomUUID(), attacker: h.hold, targets, zone: warZone(h.hold, targets) };
    state.wars.push(war);
    const announcement = (capitals.get(h.hold) + ' declara guerra a ' + formatTargets(targets)).toLocaleUpperCase('pt-BR');
    audit(houses, actor, [h.hold, ...targets], 'war-declare', announcement + ' (' + war.id + ').');
    return { announcement };
  });
}

function snapshot(houses) {
  const state = houses.state;
  const wars = structuredClone(state.wars ?? []);
  const zone = new Set(wars.flatMap(w => w.zone));
  const holds = ids.map(id => {
    const owner = state.dominion?.[id] ?? id;
    return { id, owner, color: colors[owner] };
  });
  return { rev: state.politicalRev ?? 0, holds, wars, warZone: ids.filter(id => zone.has(id)) };
}

function packet(houses, corruption = []) {
  return JSON.stringify({
    customPacketType: 'aetheriusPoliticalMap',
    ...snapshot(houses),
    corruption: corruption.map(({ id, curse, band }) => ({ id, curse, band })),
    ownerNames: Object.fromEntries(ids.map(id => [id, major(houses, id)?.name ?? capitals.get(id)]))
  });
}

function send(mp, actor, encoded) {
  const user = mp.getUserByActor?.(actor);
  if (Number.isInteger(user) && user >= 0 && mp.isConnected(user) && mp.getUserActor(user) === actor) {
    mp.sendCustomPacket(user, encoded);
  }
}

function broadcast(mp, houses, announcement) {
  const encoded = packet(houses, mp.__aetheriusMapCorruption?.snapshot());
  const notice = announcement && JSON.stringify({ customPacketType: 'aetheriusWarAnnouncement', text: announcement });
  for (const actor of mp.get(0, 'onlinePlayers') ?? []) {
    try {
      send(mp, actor, encoded);
      if (notice) send(mp, actor, notice);
    } catch (error) {
      console.warn('[political-map] envio ao jogador falhou:', error.message);
    }
  }
}

module.exports = { staffAction, declareWar, snapshot, warZone, packet, send, broadcast };
