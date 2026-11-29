'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { install } = require('./character-sheet.cjs');

function fixture({ classId = 'druida', curse = 'vampire', profession = { profession: 'blacksmith', label: 'Ferreiro', rank: 'adept' }, level = 4, currentXp = 175, nextLevelXp = 700, config } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sheet-'));
  const classesFile = path.join(dir, 'classes.json');
  fs.writeFileSync(classesFile, JSON.stringify({ druida: { id: 'druida', name: 'DRUIDA', fullName: 'DRUIDA', archetype: 'CONJURADORES', description: 'Guardião da natureza.' } }));
  const configFile = path.join(dir, 'config.json');
  if (config) fs.writeFileSync(configFile, JSON.stringify(config));
  const handlers = new Map(), sent = [];
  const router = { register: (prefix, fn) => handlers.set(prefix, fn) };
  const db = { query: async sql => sql.includes('gc_leveling_progress') ? [{ character_level: level, progress: { currentXp, nextLevelXp } }] : (classId ? [{ class_id: classId }] : []) };
  const mp = { getUserByActor: () => 7, sendCustomPacket: (user, json) => sent.push([user, JSON.parse(json)]),
    __aetheriusSupernatural: { stateOf: () => (curse ? { curse, xpTotal: 900 } : { curse: null }) } };
  globalThis.aetheriusGameplayCore = { identity: { lookup: () => ({ status: 'SUPPORTED', value: { characterKey: 'character:1' } }) } };
  globalThis.aetheriusProfessionView = async () => profession;
  let t = 0;
  const api = install(mp, { router, db, configFile, classesFile, stageOf: xp => Math.floor(xp / 300), now: () => (t += 2000) });
  return { api, mp, sent, identity: request => handlers.get('charactersheet')(0x14, { type: 'charactersheet:wheelerIdentity', request }), request: () => handlers.get('charactersheet')(0x14, { type: 'charactersheet:request' }) };
}

test('ficha com classe, sobrenatural e profissão, na ordem dos adaptadores', async () => {
  const f = fixture();
  await f.request();
  const [[user, sheet]] = f.sent;
  assert.equal(user, 7);
  assert.equal(sheet.customPacketType, 'aetheriusCharacterSheet');
  assert.deepEqual(sheet.class, { name: 'Druida', specialization: 'Conjuradores', description: 'Guardião da natureza.', level: 4, progressPercent: 25, currentXp: 175, nextLevelXp: 700 });
  assert.equal(sheet.condition, 'vampire');
  assert.deepEqual(sheet.factions.map(f => [f.name, f.rank]), [['Vampiro', 'Estágio 4'], ['Ferreiro', 'Adepto']]);
});

test('sem classe mostra "Sem classe"; sem maldição e sem profissão não entram facções', async () => {
  const f = fixture({ classId: null, curse: null, profession: { profession: null } });
  await f.request();
  const sheet = f.sent[0][1];
  assert.equal(sheet.class.name, 'Sem classe');
  assert.equal(sheet.class.level, 1);
  assert.equal(sheet.class.progressPercent, 0);
  assert.equal(sheet.condition, '');
  assert.deepEqual(sheet.factions, []);
});

test('adaptador desligado na configuração e adaptador que falha ficam de fora', async () => {
  const f = fixture({ config: { adapters: { sobrenatural: false } } });
  f.api.register({ id: 'quebrado', order: 1, collect: () => { throw new Error('boom'); } });
  await f.request();
  const sheet = f.sent[0][1];
  assert.equal(sheet.condition, null);
  assert.deepEqual(sheet.factions.map(f => f.name), ['Ferreiro']);
});

test('adaptador reservado só entra quando ligado na configuração', async () => {
  const f = fixture({ config: { adapters: { guilda: true } } });
  f.api.register({ id: 'guilda', order: 40, reserved: true, collect: () => ({ factions: [{ name: 'Guilda dos Ladrões', rank: 'Membro' }] }) });
  await f.request();
  assert.ok(f.sent[0][1].factions.some(x => x.name === 'Guilda dos Ladrões'));
});

test('não envia ficha se o ator mudar de usuário durante a montagem', async () => {
  const f = fixture();
  let finish;
  f.api.register({ id: 'aguarda', collect: () => new Promise(resolve => { finish = resolve; }) });
  const pending = f.request();
  await new Promise(resolve => setImmediate(resolve));
  f.mp.getUserByActor = () => 8;
  finish(null);
  await pending;
  assert.equal(f.sent.length, 0);
});

test('rejeita schema SQL inválido na instalação', () => {
  assert.throws(() => install({}, { router: {}, db: {}, schema: 'public"; DROP TABLE x;--', stageOf: () => 0 }), /schema inválido/);
});


test('Wheeler usa a chave estável da ficha e só responde ao dono do ator', async () => {
  const f = fixture();
  await f.identity('../invalid');
  assert.deepEqual(f.sent, []);
  f.mp.getUserByActor = () => -1;
  await f.identity('a01');
  assert.deepEqual(f.sent, []);
  f.mp.getUserByActor = () => 7;
  await f.identity('a02');
  assert.deepEqual(f.sent, [[7, {
    customPacketType: 'aetheriusWheelerIdentity', request: 'a02', actorId: 0x14, characterKey: 'character:1',
  }]]);
  globalThis.aetheriusGameplayCore = { identity: { lookup: () => ({ status: 'UNBOUND' }) } };
  f.api.characterLeft(0x14);
  await f.identity('a03');
  assert.equal(f.sent[1][1].characterKey, null);
});

test('nível máximo mostra barra cheia', async () => {
  const f = fixture({ level: 40, currentXp: 0, nextLevelXp: 0 });
  await f.request();
  assert.equal(f.sent[0][1].class.progressPercent, 100);
});
