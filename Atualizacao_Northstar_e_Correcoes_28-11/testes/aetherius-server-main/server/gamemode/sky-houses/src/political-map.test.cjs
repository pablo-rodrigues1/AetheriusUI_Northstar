'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Houses } = require('./system');
const political = require('./political-map');
const territories = require('./territories');

const reason = 'Resultado aprovado pela Staff';
const ids = territories.map(t => t.id);

function fixture(save) {
  const houses = new Houses({ adminProfiles: [90], save });
  const leaders = [[10, 'whiterun'], [20, 'haafingar'], [30, 'rift']];
  const majors = Object.fromEntries(leaders.map(([leader, hold]) => {
    const { capital } = territories.find(t => t.id === hold);
    const house = houses.create(90, { leader, hold, city: capital, kind: 'major', name: 'Casa de ' + capital });
    return [hold, house];
  }));
  houses.house(majors.whiterun).members.push({ profile: 11, role: null });
  houses.house(majors.whiterun).hand = 11;
  return { houses, majors };
}

test('domínio tem nove holds exclusivas, limita os reinos a 0–9 e restaura a Casa de origem', () => {
  const { houses, majors } = fixture();
  const staff = (command, holds, owner) => political.staffAction(houses, 90, command, { holds, owner, reason });
  assert.equal(political.snapshot(houses).holds.filter(h => h.id === h.owner).length, 9);
  staff('dominion-annex', ids, 'whiterun');
  const annexed = political.snapshot(houses);
  assert.equal(annexed.holds.filter(h => h.owner === 'whiterun').length, 9);
  assert.equal(annexed.holds.filter(h => h.owner === 'haafingar').length, 0);
  assert.equal(annexed.holds.find(h => h.id === 'haafingar').color, '#d4a017');
  assert.ok(houses.state.records[majors.haafingar].some(r => r.action === 'dominion-annex'));
  staff('dominion-release', ['haafingar']);
  assert.deepEqual(political.snapshot(houses).holds.find(h => h.id === 'haafingar'),
    { id: 'haafingar', owner: 'haafingar', color: '#7a1414' });
  assert.throws(() => staff('dominion-annex', [...ids, 'fora-do-mapa'], 'whiterun'), /Selecione holds/);
  assert.throws(() => staff('dominion-annex', ['rift', 'rift'], 'whiterun'), /distintas/);
  assert.throws(() => staff('dominion-annex', ['rift'], 'constructor'), /inválido/);
  assert.equal(political.snapshot(houses).rev, 2);
});

test('ações de domínio e encerramento rejeitam até um Rei sem acesso da Staff', () => {
  const { houses } = fixture();
  for (const action of ['dominion-annex', 'dominion-release', 'war-end']) {
    assert.throws(() => political.staffAction(houses, 10, action, { holds: ['rift'], owner: 'whiterun', reason }), /administradores/);
  }
  assert.equal(political.snapshot(houses).rev, 0);
});

test('a zona inclui todos os caminhos mínimos empatados para cada alvo', () => {
  assert.deepEqual(new Set(political.warZone('haafingar', ['whiterun'])),
    new Set(['haafingar', 'hjaalmarch', 'reach', 'whiterun']));
  assert.deepEqual(new Set(political.warZone('haafingar', ['whiterun', 'winterhold'])),
    new Set(['haafingar', 'hjaalmarch', 'reach', 'whiterun', 'pale', 'winterhold']));
});

test('só o Rei declara, simultaneidade preserva a união e Staff encerra uma por vez', () => {
  const { houses, majors } = fixture();
  const request = { house: majors.whiterun, targets: ['haafingar', 'rift'] };
  for (const actor of [11, 20, 90]) assert.throws(() => political.declareWar(houses, actor, request), /Somente o Rei/);
  assert.throws(() => political.declareWar(houses, 10, { ...request, targets: [] }), /Selecione holds/);
  assert.throws(() => political.declareWar(houses, 10, { ...request, targets: ['whiterun'] }), /fora do seu reino/);
  assert.equal(political.declareWar(houses, 10, request).announcement, 'WHITERUN DECLARA GUERRA A SOLITUDE E RIFTEN');
  assert.throws(() => political.declareWar(houses, 10, request), /Já há uma guerra/);
  political.declareWar(houses, 20, { house: majors.haafingar, targets: ['pale'] });
  const { wars } = political.snapshot(houses);
  assert.equal(wars.length, 2);
  assert.ok(wars.every(w => w.zone.includes('haafingar')));
  political.staffAction(houses, 90, 'war-end', { warId: wars[0].id, reason });
  const after = political.snapshot(houses);
  assert.equal(after.holds.find(h => h.id === 'haafingar').color, '#7a1414');
  assert.equal(after.holds.find(h => h.id === 'rift').color, '#5b2a6e');
  assert.equal(after.wars.length, 1);
  assert.deepEqual(new Set(after.warZone), new Set(after.wars[0].zone));
  assert.ok(!after.warZone.includes('rift'));
  assert.ok(houses.state.records[majors.whiterun].some(r => r.action === 'war-end'));
});

test('registro de hold sem Casa instalada aparece para o futuro Rei', () => {
  const { houses } = fixture();
  political.staffAction(houses, 90, 'dominion-annex', { holds: ['pale'], owner: 'rift', reason });
  assert.ok(houses.state.records['political:pale'].some(r => r.action === 'dominion-annex'));
  const house = houses.create(90, { leader: 40, hold: 'pale', city: 'Dawnstar', kind: 'major', name: 'Casa de Dawnstar' });
  const log = require('./records').page(houses, houses.house(house), 40);
  assert.ok(log.rows.some(r => r.action === 'dominion-annex'));
});

test('snapshot persistido volta na reinicialização e retornos são independentes do estado', () => {
  let persisted;
  const { houses, majors } = fixture(state => { persisted = structuredClone(state); });
  political.staffAction(houses, 90, 'dominion-annex', { holds: ['pale'], owner: 'rift', reason });
  political.declareWar(houses, 10, { house: majors.whiterun, targets: ['pale'] });
  const snapshot = political.snapshot(houses);
  assert.deepEqual(Object.keys(snapshot), ['rev', 'holds', 'wars', 'warZone']);
  assert.deepEqual(snapshot, political.snapshot(new Houses({ state: persisted })));
  assert.deepEqual(snapshot.holds.find(h => h.id === 'pale'), { id: 'pale', owner: 'rift', color: '#5b2a6e' });
  snapshot.wars[0].zone.length = 0;
  assert.notDeepEqual(snapshot, political.snapshot(houses));
  assert.deepEqual(Object.keys(snapshot.holds[0]), ['id', 'owner', 'color']);
});

test('falha de persistência reverte o estado e impede publicação', () => {
  let fail = false;
  const { houses } = fixture(() => { if (fail) throw Error('disco'); });
  let broadcasts = 0;
  houses.politicalChanged = () => { broadcasts++; };
  fail = true;
  assert.throws(() => political.staffAction(houses, 90, 'dominion-annex',
    { holds: ['rift'], owner: 'whiterun', reason }), /disco/);
  assert.equal(political.snapshot(houses).rev, 0);
  assert.equal(broadcasts, 0);
});

test('broadcast envia snapshot e anúncio a todas as sessões online correspondentes', () => {
  const { houses, majors } = fixture();
  const sent = [];
  const mp = {
    get: () => [100, 200, 300, 400],
    getUserByActor: actor => actor / 100,
    getUserActor: user => user === 4 ? 456 : user * 100,
    isConnected: user => user !== 3,
    sendCustomPacket: (user, packet) => sent.push([user, JSON.parse(packet)])
  };
  houses.politicalChanged = announcement => political.broadcast(mp, houses, announcement);
  political.declareWar(houses, 10, { house: majors.whiterun, targets: ['haafingar'] });
  assert.deepEqual(sent.map(([user, packet]) => [user, packet.customPacketType]), [
    [1, 'aetheriusPoliticalMap'], [1, 'aetheriusWarAnnouncement'],
    [2, 'aetheriusPoliticalMap'], [2, 'aetheriusWarAnnouncement']
  ]);
  assert.equal(sent[0][1].ownerNames.whiterun, 'Casa de Whiterun');
  assert.equal(sent[1][1].text, 'WHITERUN DECLARA GUERRA A SOLITUDE');
});

test('o pacote marca para o pulso apenas a união das zonas de guerras ativas', () => {
  const { houses, majors } = fixture();
  political.declareWar(houses, 10, { house: majors.whiterun, targets: ['haafingar'] });
  political.declareWar(houses, 30, { house: majors.rift, targets: ['winterhold'] });
  const wire = JSON.parse(political.packet(houses, [
    { id: 'rift', curse: 'witch', band: 2, points: 3.1, actor: 44, pos: [1, 2, 3] }
  ]));
  assert.deepEqual(new Set(wire.warZone), new Set(wire.wars.flatMap(war => war.zone)));
  assert.ok(!wire.warZone.includes('falkreath'));
  assert.ok(wire.holds.every(hold => hold.color !== '#ff1a1a'));
  assert.deepEqual(wire.corruption, [{ id: 'rift', curse: 'witch', band: 2 }]);
});
