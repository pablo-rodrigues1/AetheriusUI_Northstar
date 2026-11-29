import fs from 'node:fs';
import path from 'node:path';
import cp from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT = path.resolve(__dirname, '..');
const outArgIdx = process.argv.indexOf('--out');
const ENTREGA = outArgIdx >= 0 && process.argv[outArgIdx + 1]
  ? path.resolve(process.cwd(), process.argv[outArgIdx + 1])
  : path.join(ROOT, 'entrega');
const ALCHEMY = path.resolve(ROOT, '..', 'entregavel-alquimia-22-11-2026');
const LUA = path.resolve(ROOT, '..', 'ENTREGA_Lua_Psicodelica');
const LAMAE = path.join(ROOT, 'integration/modpack-extras/lamaes-gaze');
const OFF_SERVER = 'C:\\Code\\Aetherius - OFICIAL\\aetherius-server-main';
const OFF_CLIENT = 'C:\\Code\\Aetherius - OFICIAL\\aetherius-client-main';

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyFile(src, dst) {
  ensureDir(path.dirname(dst));
  fs.copyFileSync(src, dst);
}

function copyDir(src, dst, filter = null) {
  ensureDir(dst);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (filter && !filter(s, entry)) continue;
    if (entry.isDirectory()) copyDir(s, d, filter);
    else copyFile(s, d);
  }
}

function readForMerge(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  return { text: raw.replace(/\r\n/g, '\n'), eol };
}

function replaceOnce(text, target, replacement, label) {
  const normTarget = target.replace(/\r\n/g, '\n');
  const normRepl = replacement.replace(/\r\n/g, '\n');
  const idx = text.indexOf(normTarget);
  if (idx < 0) throw new Error(`Merge target not found [${label}]: ${normTarget.slice(0, 120)}`);
  if (text.indexOf(normTarget, idx + normTarget.length) >= 0) {
    throw new Error(`Merge target matched multiple times [${label}]: ${normTarget.slice(0, 120)}`);
  }
  return text.slice(0, idx) + normRepl + text.slice(idx + normTarget.length);
}

function writeMerged(dst, content, eol = '\n') {
  ensureDir(path.dirname(dst));
  const out = eol === '\r\n' ? content.replace(/\n/g, '\r\n') : content;
  fs.writeFileSync(dst, out, 'utf8');
}

function generatePatch(officialFile, mergedFile, patchFile, displayPath) {
  ensureDir(path.dirname(patchFile));
  const res = cp.spawnSync('git', ['diff', '--no-index', '-U3', officialFile, mergedFile], {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  let diff = res.stdout || '';
  diff = diff
    .replaceAll(officialFile.replaceAll('\\', '/'), `a/${displayPath}`)
    .replaceAll(mergedFile.replaceAll('\\', '/'), `b/${displayPath}`)
    .replaceAll(officialFile, `a/${displayPath}`)
    .replaceAll(mergedFile, `b/${displayPath}`);
  fs.writeFileSync(patchFile, diff, 'utf8');
}

// ---------------------------------------------------------------------------
// 0. Clean entrega/
// ---------------------------------------------------------------------------
fs.rmSync(ENTREGA, { recursive: true, force: true });
ensureDir(ENTREGA);

const DST_SERVER = path.join(ENTREGA, 'aetherius-server-main');
const DST_CLIENT = path.join(ENTREGA, 'aetherius-client-main');
const DST_MODPACK = path.join(ENTREGA, 'modpack-cliente');
const DST_PATCHES = path.join(ENTREGA, 'patches');
const DST_DOCS = path.join(ENTREGA, 'docs');

// ---------------------------------------------------------------------------
// 1. Professions server runtime + gameplay package
// ---------------------------------------------------------------------------
for (const file of [
  'catalog.cjs', 'install.cjs', 'inventory.cjs', 'item-catalog-adapter.cjs',
  'journal.cjs', 'staff.cjs', 'workshop-engine.cjs', 'workshop.cjs', 'world.cjs',
]) {
  copyFile(
    path.join(ROOT, 'integration/host', file),
    path.join(DST_SERVER, 'server/gamemode/professions', file),
  );
}

for (const dir of ['src', 'dist', 'config', 'integration', 'migrations', 'scripts', 'tests']) {
  copyDir(
    path.join(ROOT, dir),
    path.join(DST_SERVER, 'server/gameplay/professions', dir),
  );
}
copyDir(
  path.join(ROOT, 'artifacts/catalogs'),
  path.join(DST_SERVER, 'server/gameplay/professions/artifacts/catalogs'),
);
for (const meta of ['package.json', 'package-lock.json', 'tsconfig.json']) {
  copyFile(
    path.join(ROOT, meta),
    path.join(DST_SERVER, 'server/gameplay/professions', meta),
  );
}

// ---------------------------------------------------------------------------
// 2. Alchemy & Lua Psicodelica server modules + data plugins
// ---------------------------------------------------------------------------
copyDir(
  path.join(ALCHEMY, 'server-module'),
  path.join(DST_SERVER, 'server/gameplay/alchemy'),
);
copyDir(
  path.join(LUA, '02_Servidor/gamemode_cacadores'),
  path.join(DST_SERVER, 'server/gamemode/cacadores'),
);
copyFile(
  path.join(ALCHEMY, 'server-data/GuildAlchemy.esp'),
  path.join(DST_SERVER, 'data/GuildAlchemy.esp'),
);
copyFile(
  path.join(LUA, '01_Mod_MO2/AETHERIUS - CACADORES/AETHERIUS - CACADORES.esp'),
  path.join(DST_SERVER, 'data/AETHERIUS - CACADORES.esp'),
);
copyFile(
  path.join(LAMAE, 'PAN_LamaesGaze.esp'),
  path.join(DST_SERVER, 'data/PAN_LamaesGaze.esp'),
);
copyFile(
  path.join(ALCHEMY, 'server-integration/server/ts/systems/aetheriusBookReader.ts'),
  path.join(DST_SERVER, 'server/ts/systems/aetheriusBookReader.ts'),
);

// Merge aetheriusAlchemyUi.ts: point resolveAlchemyPackage to server/gameplay/alchemy + hook settleExternalCraft
{
  let uiTs = fs.readFileSync(
    path.join(ALCHEMY, 'server-integration/server/ts/systems/aetheriusAlchemyUi.ts'),
    'utf8',
  );
  uiTs = replaceOnce(
    uiTs,
    `  const candidates = [\n    process.env.AETHERIUS_ALCHEMY_MODULE_PATH,\n    path.resolve(__dirname, "../../../../Alquimia/ModAlquimia/GuildaAlquimista/server/src/index.cjs"),\n    "E:/Aetherius Lore/Alquimia/ModAlquimia/GuildaAlquimista/server/src/index.cjs",\n  ].filter((p): p is string => Boolean(p));`,
    `  const candidates = [\n    process.env.AETHERIUS_ALCHEMY_MODULE_PATH,\n    path.resolve(__dirname, "../../gameplay/alchemy/src/index.cjs"),\n    path.resolve(__dirname, "../../../server/gameplay/alchemy/src/index.cjs"),\n    path.resolve(process.cwd(), "server/gameplay/alchemy/src/index.cjs"),\n    path.resolve(__dirname, "../../../../Alquimia/ModAlquimia/GuildaAlquimista/server/src/index.cjs"),\n    "E:/Aetherius Lore/Alquimia/ModAlquimia/GuildaAlquimista/server/src/index.cjs",\n  ].filter((p): p is string => Boolean(p));`,
    'aetheriusAlchemyUi.ts resolveAlchemyPackage',
  );
  uiTs = replaceOnce(
    uiTs,
    `    async settleActivity(ctx: any, { terminal, expectedXp }: { terminal: string; expectedXp?: number }) {\n      if (terminal === "committed") {\n        const st = stateFor(ctx.characterId);\n        st.revision += 1;\n        st.crafts += 1;\n        if (Number.isFinite(Number(expectedXp)) && Number(expectedXp) > 0) {\n          st.xp = Math.round(((st.xp || 0) + Number(expectedXp)) * 10) / 10;\n        }\n      }\n    },`,
    `    async settleActivity(ctx: any, { operationId, terminal, expectedXp }: { operationId?: string; terminal: string; expectedXp?: number }) {\n      if (terminal === "committed") {\n        const st = stateFor(ctx.characterId);\n        st.revision += 1;\n        st.crafts += 1;\n        if (Number.isFinite(Number(expectedXp)) && Number(expectedXp) > 0) {\n          st.xp = Math.round(((st.xp || 0) + Number(expectedXp)) * 10) / 10;\n        }\n        const bridge = (globalThis as any).aetheriusProfessionsBridge;\n        if (bridge && typeof bridge.settleExternalCraft === "function" && ctx?.actorId) {\n          try {\n            const snap = await bridge.getServerSnapshot?.(ctx);\n            if (snap?.ok && snap.snapshot?.selectedProfession === "alchemist") {\n              await bridge.settleExternalCraft(ctx.actorId, {\n                professionId: "alchemist",\n                requiredRank: String(snap.snapshot.rank || "novice"),\n                operationId: operationId || undefined,\n              });\n            }\n          } catch {\n            /* fallback silencioso caso o governador de mundo esteja em audit/desligado */\n          }\n        }\n      }\n    },`,
    'aetheriusAlchemyUi.ts settleActivity',
  );
  writeMerged(path.join(DST_SERVER, 'server/ts/systems/aetheriusAlchemyUi.ts'), uiTs);
}

// ---------------------------------------------------------------------------
// 3. Shared server files merged cleanly on top of Official
// ---------------------------------------------------------------------------
// 3.1 phase0-basic.js
{
  const off = path.join(OFF_SERVER, 'server/gamemode/phase0-basic.js');
  let txt = fs.readFileSync(off, 'utf8');
  txt = replaceOnce(
    txt,
    `if (typeof mp !== 'undefined') require(path.join(gamemodeDir, 'werewolf-service')).install(mp);`,
    `if (typeof mp !== 'undefined') require(path.join(gamemodeDir, 'werewolf-service')).install(mp);\n// Lua Psicodélica (Sistema Caçadores): colaterais da droga (debilidade, ressaca, olhos, 1% de lobisomem). Depois do lobisomem.\nif (typeof mp !== 'undefined') { try { require(path.join(gamemodeDir, 'cacadores', 'lua-psicodelica-service')).install(mp); } catch (err) { console.error('[lua-psicodelica] não iniciou:', err?.message || err); } }`,
    'phase0-basic.js lua-psicodelica',
  );
  txt = replaceOnce(
    txt,
    `    await moduleRegistry.bootAll();\n    globalThis.aetheriusProfessionsBridge?.attachHooks();`,
    `    await moduleRegistry.bootAll();\n    globalThis.aetheriusProfessionsBridge?.attachHooks();\n    globalThis.aetheriusAlchemyActivateHook?.();`,
    'phase0-basic.js alchemy',
  );
  const dst = path.join(DST_SERVER, 'server/gamemode/phase0-basic.js');
  writeMerged(dst, txt);
  generatePatch(off, dst, path.join(DST_PATCHES, 'aetherius-server-phase0-basic.patch'), 'server/gamemode/phase0-basic.js');
}

// 3.1b server/gamemode/werewolf-service.js (suporte a { force, durationMs } para Lua Psicodelica)
{
  const off = path.join(OFF_SERVER, 'server/gamemode/werewolf-service.js');
  const { text: raw, eol } = readForMerge(off);
  let txt = raw;
  txt = replaceOnce(
    txt,
    `  function start(id, { animate, spell = BEAST_SPELLS[0] }) {\n    if (disposed || sessions.has(id) || !online(id) || !alive(id)) return false;\n    if (spell ? !knows(id, spell) : !canBecomeBeast(id)) {`,
    `  // force: quem decide é o servidor (Lua Psicodélica, Sistema Caçadores) e pula SÓ a conferência do poder.\n  // Não mexe em maldição, keyword nem progressão: este serviço nunca mexeu.\n  function start(id, { animate, spell = BEAST_SPELLS[0], force = false, durationMs: forcedMs = null }) {\n    if (disposed || sessions.has(id) || !online(id) || !alive(id)) return false;\n    if (!force && (spell ? !knows(id, spell) : !canBecomeBeast(id))) {`,
    'werewolf-service.js start',
  );
  txt = replaceOnce(
    txt,
    `    const session = { original, phase: animate ? 'turning' : 'beast', startedAt: at, changeAt: at + (animate ? turnMs : 0),\n      until: at + (animate ? turnMs : 0) + durationMs, confirmed: !animate };`,
    `    const ms = force && Number.isFinite(forcedMs) && forcedMs >= 10000 && forcedMs <= 3600000 ? forcedMs : durationMs;\n    const session = { original, durationMs: ms, phase: animate ? 'turning' : 'beast', startedAt: at, changeAt: at + (animate ? turnMs : 0),\n      until: at + (animate ? turnMs : 0) + ms, confirmed: !animate };`,
    'werewolf-service.js session',
  );
  txt = replaceOnce(
    txt,
    `    session.until = now() + durationMs;`,
    `    session.until = now() + (session.durationMs || durationMs);`,
    'werewolf-service.js becomeBeast',
  );
  txt = replaceOnce(
    txt,
    `  const api = { sessions, tick, start, finish, isBeast, name, animation, turnMs, BEAST_RACE, BEAST_SPELLS, dispose() {`,
    `  const api = { sessions, tick, start, finish, isBeast, name, animation, turnMs, BEAST_RACE, BEAST_SPELLS, supportsForce: true, dispose() {`,
    'werewolf-service.js api',
  );
  const dst = path.join(DST_SERVER, 'server/gamemode/werewolf-service.js');
  writeMerged(dst, txt, eol);
  generatePatch(off, dst, path.join(DST_PATCHES, 'aetherius-server-werewolf-service.patch'), 'server/gamemode/werewolf-service.js');
}

// 3.1c server/config/plugin-slots.lock.json (slots 311, 312, 126 para Lamae, Miggy e CACADORES)
{
  const off = path.join(OFF_SERVER, 'server/config/plugin-slots.lock.json');
  const { text: raw, eol } = readForMerge(off);
  const parsed = JSON.parse(raw);
  const extras = [
    { filename: 'PAN_LamaesGaze.esp', kind: 'light', slot: 311 },
    { filename: "Miggyluv's Eyes.esp", kind: 'light', slot: 312 },
    { filename: 'AETHERIUS - CACADORES.esp', kind: 'regular', slot: 126 },
  ];
  const existing = new Set((parsed.plugins || []).map(p => p.filename));
  for (const entry of extras) {
    if (!existing.has(entry.filename)) parsed.plugins.push(entry);
  }
  const dst = path.join(DST_SERVER, 'server/config/plugin-slots.lock.json');
  writeMerged(dst, JSON.stringify(parsed, null, 2) + '\n', eol);
  generatePatch(off, dst, path.join(DST_PATCHES, 'aetherius-server-plugin-slots.patch'), 'server/config/plugin-slots.lock.json');
}

// 3.2 server/ts/systems/aetheriusUiSystem.ts
{
  const off = path.join(OFF_SERVER, 'server/ts/systems/aetheriusUiSystem.ts');
  let txt = fs.readFileSync(off, 'utf8');
  if (txt.includes('private alchemyGamemodeLoadedHandler:')) {
    txt = txt.replace(', "workshopPreviewToken"', '');
  } else {
    txt = replaceOnce(
      txt,
      `import { registerShopCatalog } from "./aetheriusShop";`,
      `import { registerShopCatalog } from "./aetheriusShop";\nimport { registerAlchemyUiSystem } from "./aetheriusAlchemyUi";`,
      'aetheriusUiSystem import',
    );
    txt = replaceOnce(
      txt,
      `  private inventoryService: AetheriusInventoryService | undefined;`,
      `  private inventoryService: AetheriusInventoryService | undefined;\n  private alchemyDisconnectHandler: ((actorId: number) => void) | undefined;\n  private alchemyGamemodeLoadedHandler: (() => void) | undefined;`,
      'aetheriusUiSystem fields',
    );
    txt = replaceOnce(
      txt,
      `const actions = ["snapshot", "select", "staffSetCareerStatus", "staffRefreshProgression", "tannerWorkshopSnapshot", "tannerWorkshopBegin", "tannerWorkshopAdvance", "tannerWorkshopInput", "tannerWorkshopCraft", "craftingWorkshopSnapshot", "craftingWorkshopBegin", "craftingWorkshopAdvance", "craftingWorkshopCraft", "workshopPreviewToken"];`,
      `const actions = ["snapshot", "select", "staffSetCareerStatus", "staffRefreshProgression", "tannerWorkshopSnapshot", "tannerWorkshopBegin", "tannerWorkshopAdvance", "tannerWorkshopInput", "tannerWorkshopCraft", "craftingWorkshopSnapshot", "craftingWorkshopBegin", "craftingWorkshopAdvance", "craftingWorkshopInput", "craftingWorkshopCraft", "forgeWorkshopAction"];`,
      'aetheriusUiSystem actions',
    );
    txt = replaceOnce(
      txt,
      `    this.registerExternalModule("shop", registerShopCatalog);`,
      `    const alchemyHooks = registerAlchemyUiSystem(this.router, host, actorId => this.characterOf(actorId));\n    this.alchemyDisconnectHandler = alchemyHooks.onDisconnect;\n    this.alchemyGamemodeLoadedHandler = alchemyHooks.onGamemodeLoaded;\n    this.registerExternalModule("shop", registerShopCatalog);`,
      'aetheriusUiSystem registerAlchemy',
    );
    txt = replaceOnce(
      txt,
      `    ctx.gm.on("gamemodeLoaded", () => {\n      this.bootstrapGameplay(ctx);`,
      `    ctx.gm.on("gamemodeLoaded", () => {\n      // A carga do gamemode chama server.clear(), apagando properties criadas antes dela.\n      this.alchemyGamemodeLoadedHandler?.();\n      this.bootstrapGameplay(ctx);`,
      'aetheriusUiSystem gamemodeLoaded',
    );
    txt = replaceOnce(
      txt,
      `    if (actorId) { this.classStore?.actorLeft(actorId); this.inventoryService?.forget(actorId); }`,
      `    if (actorId) {\n      this.alchemyDisconnectHandler?.(actorId);\n      this.classStore?.actorLeft(actorId);\n      this.inventoryService?.forget(actorId);\n    }`,
      'aetheriusUiSystem userDisconnected',
    );
    txt = replaceOnce(
      txt,
      `    this.send(ctx, userId, { customPacketType: PACKET_MESSAGE, envelope: this.makeEvent(sessionId, "status", { message: "Sessão Aetherius UI pronta." }) });\n  }`,
      `    this.send(ctx, userId, { customPacketType: PACKET_MESSAGE, envelope: this.makeEvent(sessionId, "status", { message: "Sessão Aetherius UI pronta." }) });\n    (globalThis as { aetheriusSyncToxicityHud?: (actorId: number) => void }).aetheriusSyncToxicityHud?.(actorId);\n  }`,
      'aetheriusUiSystem issueSession',
    );
  }
  const dst = path.join(DST_SERVER, 'server/ts/systems/aetheriusUiSystem.ts');
  writeMerged(dst, txt);
  generatePatch(off, dst, path.join(DST_PATCHES, 'aetherius-server-aetheriusUiSystem.patch'), 'server/ts/systems/aetheriusUiSystem.ts');
}

// 3.3 server/ts/systems/aetheriusInventoryReadModel.ts
{
  const off = path.join(OFF_SERVER, 'server/ts/systems/aetheriusInventoryReadModel.ts');
  let txt = fs.readFileSync(off, 'utf8');
  if (txt.includes('description: craftedDesc || reason')) {
    txt = txt.replace(', previewToken: magic ? null : `native-preview:${item.key}`', '');
  } else {
    txt = replaceOnce(
      txt,
      `      const row: any = { id: \`\${magic ? "ability" : "native"}:\${baseId.toString(16)}:\${index}\`, key: baseId.toString(16), name: magic ? meta.name : (entry.name || meta.name).slice(0, 180), category, count: magic ? 1 : entry.count, equipped: magic ? [] : [entry.worn ? "right" : null, entry.wornLeft ? "left" : null].filter(Boolean), favorite: false, effects: [], actions: [], equip: { kind: magic ? "spell" : meta.type === "WEAP" ? "oneHand" : meta.type === "SCRL" ? "scroll" : "item" }, ...(!magic ? { weight: meta.weight, value: meta.value, damage: meta.damage } : {}) };`,
      `      const displayName = magic ? meta.name : (entry.name || meta.name).slice(0, 180);\n      const craftedSpec = !magic && meta.type === "ALCH"\n        ? (globalThis as { aetheriusGetCraftedAlchemySpec?: (b: number, n: string) => unknown }).aetheriusGetCraftedAlchemySpec?.(baseId, displayName)\n        : undefined;\n      const craftedDesc = craftedSpec\n        ? (globalThis as { aetheriusFormatCraftedAlchemyDescription?: (s: unknown) => string }).aetheriusFormatCraftedAlchemyDescription?.(craftedSpec)\n        : undefined;\n      const row: any = { id: \`\${magic ? "ability" : "native"}:\${baseId.toString(16)}:\${index}\`, key: baseId.toString(16), name: displayName, category, count: magic ? 1 : entry.count, equipped: magic ? [] : [entry.worn ? "right" : null, entry.wornLeft ? "left" : null].filter(Boolean), favorite: false, effects: [], actions: [], equip: { kind: magic ? "spell" : meta.type === "WEAP" ? "oneHand" : meta.type === "SCRL" ? "scroll" : "item" }, ...(craftedDesc ? { description: craftedDesc, customAlchemy: true, customName: (craftedSpec as { name?: string } | undefined)?.name || displayName } : {}), ...(!magic ? { weight: meta.weight, value: meta.value, damage: meta.damage } : {}) };`,
      'aetheriusInventoryReadModel row',
    );
    txt = replaceOnce(
      txt,
      `      return { schemaVersion: 1, revision: model.revision, item, description: reason, previewToken: magic ? null : \`native-preview:\${item.key}\` };`,
      `      const spec = (globalThis as { aetheriusGetCraftedAlchemySpec?: (b: number, n: string) => unknown }).aetheriusGetCraftedAlchemySpec?.(parseInt(item.key, 16), item.name);\n      const craftedDesc = spec\n        ? (globalThis as { aetheriusFormatCraftedAlchemyDescription?: (s: unknown) => string }).aetheriusFormatCraftedAlchemyDescription?.(spec)\n        : null;\n      return { schemaVersion: 1, revision: model.revision, item, description: craftedDesc || reason };`,
      'aetheriusInventoryReadModel details',
    );
  }
  const dst = path.join(DST_SERVER, 'server/ts/systems/aetheriusInventoryReadModel.ts');
  writeMerged(dst, txt);
  generatePatch(off, dst, path.join(DST_PATCHES, 'aetherius-server-aetheriusInventoryReadModel.patch'), 'server/ts/systems/aetheriusInventoryReadModel.ts');
}

// 3.4 server/ts/systems/aetheriusInventoryService.ts (additive merge on top of Official!)
{
  const off = path.join(OFF_SERVER, 'server/ts/systems/aetheriusInventoryService.ts');
  let txt = fs.readFileSync(off, 'utf8');
  if (txt.includes('const isPoisonAlch = craftedSpec')) {
    txt = txt
      .replace(', previewToken: magic || row!.bound === true ? null : `native-preview:${row!.key}`', '')
      .replace(', previewToken: `native-preview:${key}`', '');
  } else {
    txt = replaceOnce(
      txt,
      `import type { CharacterRef } from "./aetheriusClassStore";`,
      `import type { CharacterRef } from "./aetheriusClassStore";\nimport { openBookInClient } from "./aetheriusBookReader";`,
      'invSvc import',
    );
    txt = replaceOnce(
      txt,
      `  applyPoison: ["itemId", "targetItemId"],`,
      `  applyPoison: ["itemId", "targetItemId"],\n  openAlchemyKit: ["itemId"],`,
      'invSvc MUTATIONS',
    );
    txt = replaceOnce(
      txt,
      `  private async details(actorId: number, input: unknown) {\n    const payload = this.object(input, ["itemId", "expectedRevision", "textOffset"]);\n    const model = await this.model(actorId);\n    if (payload.expectedRevision !== model.revision) fail("REVISION_CONFLICT", "Seleção desatualizada; atualize o menu.");\n    const row = [...model.items, ...model.abilities].find(r => r.id === payload.itemId);\n    if (!row) fail("ITEM_NOT_OWNED", "Item não pertence ao personagem da sessão.");\n    const magic = row!.id.startsWith("ability:");\n    return { schemaVersion: 1, revision: model.revision, item: this.publicRow(row!), description: row!.description || "", previewToken: magic || row!.bound === true ? null : \`native-preview:\${row!.key}\`, text: "", textOffset: 0, nextTextOffset: null as number | null };\n  }`,
      `  private manuscriptTextFor(row: Row): string {\n    return (globalThis as { aetheriusGetAlchemyManuscriptText?: (baseId: number, name: string) => string | undefined })\n      .aetheriusGetAlchemyManuscriptText?.(row.baseId, row.name) || "";\n  }\n\n  private async details(actorId: number, input: unknown) {\n    const payload = this.object(input, ["itemId", "expectedRevision", "textOffset"]);\n    const model = await this.model(actorId);\n    if (payload.expectedRevision !== model.revision) fail("REVISION_CONFLICT", "Seleção desatualizada; atualize o menu.");\n    const row = [...model.items, ...model.abilities].find(r => r.id === payload.itemId);\n    if (!row) fail("ITEM_NOT_OWNED", "Item não pertence ao personagem da sessão.");\n    const magic = row!.id.startsWith("ability:");\n    const manuscriptText = !magic ? this.manuscriptTextFor(row!) : "";\n    return { schemaVersion: 1, revision: model.revision, item: this.publicRow(row!), description: row!.description || "", text: manuscriptText, textOffset: 0, nextTextOffset: null as number | null };\n  }`,
      'invSvc details',
    );
    txt = replaceOnce(
      txt,
      `      const favoriteId = \`item:\${key}\`;\n      const actions: string[] = [];\n      if (writable && baseId !== GOLD) {\n        actions.push("setFavorite");\n        const torch = this.carriableLight(meta);\n        if (["WEAP", "ARMO", "AMMO"].includes(meta.type) || torch) actions.push("equip");\n        if (meta.type === "SCRL") actions.push("equipScroll");\n        if (equipped.length && (["WEAP", "ARMO", "AMMO", "SCRL"].includes(meta.type) || torch)) actions.push("unequip");\n        if ((meta.type === "ALCH" && !(flags & 0x20000)) || meta.type === "INGR") actions.push("consume");\n        if (meta.type === "ALCH" && (flags & 0x20000)) actions.push("applyPoison");\n        const spell = this.tomeSpell(meta);\n        if (spell !== null && !known.has(spell)) actions.push("learnTome");\n        else if (meta.type === "BOOK") actions.push("read");\n        if (meta.type !== "KEYM") actions.push("drop");\n        if (meta.type !== "KEYM") actions.push("destroy");\n      }\n      const row: Row = {\n        id: nth === 1 ? \`native:\${key}\` : \`native:\${key}:\${nth}\`, key, baseId, name: String(entry.name || meta.name).slice(0, 180), category, count: entry.count,\n        equipped, favorite: favorites.has(favoriteId), favoriteId, effects: [], actions, equip, previewToken: \`native-preview:\${key}\`,\n        weight: meta.weight, value: meta.value, damage: meta.damage,\n        armor: meta.type === "ARMO" ? entry.armor : undefined,\n        armorType: meta.armorType,\n        ...enchantmentPresentation(meta.type, meta.fields, entry),\n      };`,
      `      const craftedSpec = meta.type === "ALCH"\n        ? (globalThis as {\n            aetheriusGetCraftedAlchemySpec?: (b: number, n: string) => {\n              name?: string;\n              poison?: boolean;\n              effects?: Array<{ effectKey?: string; name?: string; magnitude?: number; duration?: number; area?: number; removed?: boolean }>;\n            };\n          }).aetheriusGetCraftedAlchemySpec?.(baseId, String(entry.name || meta.name).slice(0, 180))\n        : undefined;\n      const isPoisonAlch = craftedSpec ? Boolean(craftedSpec.poison) : Boolean(flags & 0x20000);\n      const favoriteId = \`item:\${key}\`;\n      const actions: string[] = [];\n      if (writable && baseId !== GOLD) {\n        actions.push("setFavorite");\n        const torch = this.carriableLight(meta);\n        if (["WEAP", "ARMO", "AMMO"].includes(meta.type) || torch) actions.push("equip");\n        if (meta.type === "SCRL") actions.push("equipScroll");\n        if (equipped.length && (["WEAP", "ARMO", "AMMO", "SCRL"].includes(meta.type) || torch)) actions.push("unequip");\n        if ((meta.type === "ALCH" && !isPoisonAlch) || meta.type === "INGR") actions.push("consume");\n        if (meta.type === "ALCH" && isPoisonAlch) actions.push("applyPoison");\n        const spell = this.tomeSpell(meta);\n        if (spell !== null && !known.has(spell)) actions.push("learnTome");\n        else if (meta.type === "BOOK") actions.push("read");\n        if ((globalThis as any).aetheriusIsPortableAlchemyKit?.(baseId)) actions.push("openAlchemyKit");\n        if (meta.type !== "KEYM") actions.push("drop");\n        if (meta.type !== "KEYM") actions.push("destroy");\n      }\n      const craftedDesc = craftedSpec\n        ? (globalThis as { aetheriusFormatCraftedAlchemyDescription?: (spec: unknown) => string }).aetheriusFormatCraftedAlchemyDescription?.(craftedSpec)\n        : undefined;\n      const displayName = String(entry.name || meta.name).slice(0, 180);\n      const manuscriptDesc = !craftedDesc && meta.type === "BOOK"\n        ? (globalThis as { aetheriusGetAlchemyManuscriptDescription?: (baseId: number, name: string) => string | undefined })\n            .aetheriusGetAlchemyManuscriptDescription?.(baseId, displayName)\n        : undefined;\n      const fixedPotionDesc = !craftedDesc && meta.type === "ALCH"\n        ? (globalThis as { aetheriusGetFixedPotionDescription?: (baseId: number) => string | undefined })\n            .aetheriusGetFixedPotionDescription?.(baseId)\n        : undefined;\n      const itemDesc = craftedDesc || fixedPotionDesc || manuscriptDesc;\n      const row: Row = {\n        id: nth === 1 ? \`native:\${key}\` : \`native:\${key}:\${nth}\`, key, baseId, name: displayName, category, count: entry.count,\n        equipped, favorite: favorites.has(favoriteId), favoriteId, effects: [], actions, equip,\n        weight: meta.weight, value: meta.value, damage: meta.damage,\n        armor: meta.type === "ARMO" ? entry.armor : undefined,\n        armorType: meta.armorType,\n        ...(itemDesc ? { description: itemDesc, customAlchemy: true, customName: craftedSpec?.name || displayName } : {}),\n        ...enchantmentPresentation(meta.type, meta.fields, entry),\n      };`,
      'invSvc row build',
    );
    txt = replaceOnce(
      txt,
      `      case "consume": {\n        const row = item();\n        const before = this.countOf(actorId, row.baseId);\n        await this.consume(actorId, characterId, row, p.operationId, true);\n        await this.settle(() => this.countOf(actorId, row.baseId) < before);\n        return {};\n      }`,
      `      case "consume": {\n        const row = item();\n        const before = this.countOf(actorId, row.baseId);\n        const message = await this.consume(actorId, characterId, row, p.operationId, true);\n        await this.settle(() => this.countOf(actorId, row.baseId) < before);\n        return message ? { message } : {};\n      }`,
      'invSvc consume case',
    );
    txt = replaceOnce(
      txt,
      `      case "read": {\n        // Abre o livro do jogo (BookMenu) no cliente; o bridge fecha o radial quando ele abre.\n        const row = item();\n        this.papyrus("Actor", "EquipItem", actorId, [this.espm(row.baseId), false, true]);\n        return { itemId: row.id };\n      }\n      case "applyPoison": {\n        // O jogo pergunta e aplica na arma empunhada, como no inventário vanilla.\n        const row = item();\n        const armed = model.items.some(r => r.equipped.length && r.category === "weapons" && r.equip.kind !== "ammo");\n        if (!armed) fail("ACTION_UNAVAILABLE", "Empunhe uma arma para aplicar o veneno.");\n        this.papyrus("Actor", "EquipItem", actorId, [this.espm(row.baseId), false, true]);\n        return { itemId: row.id };\n      }`,
      `      case "read": {\n        // Abre o livro do jogo (BookMenu) no cliente (inclusive manuscritos via texto customizado).\n        const row = item();\n        const manuscriptText = this.manuscriptTextFor(row);\n        if (openBookInClient(this.host, actorId, row.baseId, manuscriptText || undefined)) {\n          return { itemId: row.id };\n        }\n        if (manuscriptText) {\n          const text = manuscriptText.slice(0, 8000);\n          return {\n            itemId: row.id,\n            text,\n            nextTextOffset: manuscriptText.length > text.length ? text.length : null,\n          };\n        }\n        this.papyrus("Actor", "EquipItem", actorId, [this.espm(row.baseId), false, true]);\n        return { itemId: row.id };\n      }\n      case "applyPoison": {\n        // O jogo pergunta e aplica na arma empunhada, como no inventário vanilla.\n        const row = item();\n        const armed = model.items.some(r => r.equipped.length && r.category === "weapons" && r.equip.kind !== "ammo");\n        if (!armed) fail("ACTION_UNAVAILABLE", "Empunhe uma arma para aplicar o veneno.");\n        const craftedPayload = this.craftedPotionPacket(row);\n        if (craftedPayload) {\n          this.removeNamedItemFromHost(actorId, row.baseId, row.name, 1);\n          const userId = this.host.getUserByActor(actorId);\n          if (typeof userId === "number" && userId >= 0) this.host.sendCustomPacket(userId, craftedPayload);\n          return { itemId: row.id };\n        }\n        this.papyrus("Actor", "EquipItem", actorId, [this.espm(row.baseId), false, true]);\n        return { itemId: row.id };\n      }\n      case "openAlchemyKit": {\n        item();\n        const openFn = (globalThis as any).aetheriusOpenPortableAlchemy;\n        if (typeof openFn !== "function") fail("ACTION_UNAVAILABLE", "Sistema de alquimia portatil indisponivel.");\n        const res = await openFn(actorId);\n        if (!res || !res.ok) fail("ACTION_UNAVAILABLE", res?.error || "Nao foi possivel abrir o Kit Alquimico Portatil.");\n        return { openedAlchemyKit: true };\n      }`,
      'invSvc read/applyPoison/openAlchemyKit',
    );
    txt = replaceOnce(
      txt,
      `        if (row!.id.startsWith("ability:")) {\n          this.papyrus("Actor", "EquipSpell", actorId, [this.espm(row!.baseId), row!.equip.kind === "power" ? 2 : 1]);\n        } else if (row!.actions.includes("consume")) {\n          await this.consume(actorId, characterId, row!, p.operationId);\n        } else if (row!.actions.includes("equip") || row!.actions.includes("equipScroll")) {\n          await this.equipItem(actorId, row!, "auto");\n        } else {\n          fail("ACTION_UNAVAILABLE", "Este favorito não pode ser usado por atalho.");\n        }\n        return { itemId: row!.id };`,
      `        let message: string | void;\n        if (row!.id.startsWith("ability:")) {\n          this.papyrus("Actor", "EquipSpell", actorId, [this.espm(row!.baseId), row!.equip.kind === "power" ? 2 : 1]);\n        } else if (row!.actions.includes("consume")) {\n          message = await this.consume(actorId, characterId, row!, p.operationId);\n        } else if (row!.actions.includes("equip") || row!.actions.includes("equipScroll")) {\n          await this.equipItem(actorId, row!, "auto");\n        } else {\n          fail("ACTION_UNAVAILABLE", "Este favorito não pode ser usado por atalho.");\n        }\n        return message ? { itemId: row!.id, message } : { itemId: row!.id };`,
      'invSvc activateHotkey',
    );
    txt = replaceOnce(
      txt,
      `  private async consume(actorId: number, characterId: string, row: Row, operationId: string, fromInventory = false): Promise<void> {\n    // Aetherius (05/11): poção (ALCH sem a flag de comida 0x2) com abSilent=true não era bebida pelo jogo\n    // (comida e ingrediente funcionavam; \`player.equipitem\` no console também). Poção vai sem o silencioso.\n    const meta = this.record(row.baseId);\n    const flags = meta.type === "ALCH" ? this.potionFlags(meta) : 0;\n    const potion = meta.type === "ALCH" && !(flags & 0x2);\n    // Aetherius (06/11): pelo inventário da UI a poção é bebida como comida, sem animação, sem a mensagem\n    // de "equipada" e com o inventário (e a pose da bolsa) aberto: o servidor tira 1 do inventário e o\n    // bridge do client aplica os efeitos na hora (CastSpellImmediate). Venenos (0x20000) não chegam aqui.\n    // Atalhos 1–9 continuam no EquipItem, com a animação de beber.\n    if (potion && fromInventory) {\n      await this.removeItems(actorId, characterId, row.baseId, 1, "Poção bebida pela UI", \`consume:\${operationId}\`);\n      // A VM do servidor não tem Form.SendModEvent: vai por customPacket e o client repassa ao bridge.\n      try {\n        const userId = this.host.getUserByActor(actorId);\n        if (typeof userId === "number" && userId >= 0)\n          this.host.sendCustomPacket(userId, JSON.stringify({ customPacketType: "aetheriusApplyPotion", desc: String(this.host.getDescFromId(row.baseId)) }));\n      } catch (error) {\n        console.error("[AetheriusUI] poção removida mas efeito não enviado", actorId.toString(16), row.baseId.toString(16), error);\n      }\n      return;\n    }\n    this.papyrus("Actor", "EquipItem", actorId, [this.espm(row.baseId), false, !potion]);\n  }`,
      `  private static readonly HEAL_EFFECT_KEYS = new Set(["Skyrim.esm|03EB15", "Skyrim.esm|03EB18"]);

    private craftedPotionData(row: Row, healMultiplier = 1): { packet: string; effectKeys: string[] } | null {
      const spec = (globalThis as {
        aetheriusGetCraftedAlchemySpec?: (b: number, n: string) => {
          name?: string;
          poison?: boolean;
          effects?: Array<{ effectKey?: string; magnitude?: number; duration?: number; area?: number; removed?: boolean }>;
        };
      }).aetheriusGetCraftedAlchemySpec?.(row.baseId, row.name);
      if (!spec || !Array.isArray(spec.effects)) return null;
      const effectKeys: string[] = [];
      const effects = spec.effects
        .filter(e => !e.removed)
        .map(e => {
          const [plugin, hex] = String(e.effectKey || "").split("|");
          const localFormId = parseInt(hex, 16);
          const normKey = \`\${plugin}|\${String(hex || "").toUpperCase().padStart(6, "0")}\`;
          if (plugin && Number.isFinite(localFormId) && localFormId > 0) effectKeys.push(normKey);
          const rawMag = Number(e.magnitude || 0);
          const isHeal = !spec.poison && AetheriusInventoryService.HEAL_EFFECT_KEYS.has(normKey);
          const magnitude = isHeal && healMultiplier < 1 ? Math.max(0.1, Math.round(rawMag * healMultiplier * 10) / 10) : rawMag;
          return {
            plugin,
            localFormId,
            magnitude,
            duration: Math.max(0, Math.round(Number(e.duration || 0))),
            area: Math.max(0, Math.round(Number(e.area || 0))),
          };
        })
        .filter(e => e.plugin && Number.isFinite(e.localFormId) && e.localFormId > 0);
      if (effects.length === 0) return null;
      return {
        packet: JSON.stringify({
          customPacketType: "aetheriusApplyCraftedPotion",
          name: spec.name || row.name,
          poison: Boolean(spec.poison),
          effects,
        }),
        effectKeys,
      };
    }

    private craftedPotionPacket(row: Row): string | null {
      return this.craftedPotionData(row, 1)?.packet || null;
    }

    private vanillaPotionDetails(baseId: number, healMultiplier = 1): {
      effectKeys: string[];
      fallbackTier: number;
      scaledPacket: string | null;
      name: string;
    } {
      const out: {
        effectKeys: string[];
        fallbackTier: number;
        scaledPacket: string | null;
        name: string;
      } = { effectKeys: [], fallbackTier: 1, scaledPacket: null, name: "" };
      try {
        const lookup = this.host.lookupEspmRecordById?.(baseId);
        const rec = lookup?.record;
        if (!rec) return out;
        let goldValue = 0;
        const fields: Array<{ type: string; data: Uint8Array }> = rec.fields || [];
        const effects: Array<{ plugin: string; localFormId: number; magnitude: number; duration: number; area: number }> = [];
        let pendingEffId = 0;
        for (const f of fields) {
          const b = Buffer.from(f.data);
          if (f.type === "FULL" && b.length > 0) {
            out.name = b.toString("utf8").replace(/\\0+$/, "");
          } else if (f.type === "ENIT" && b.length >= 4) {
            goldValue = b.readInt32LE(0);
          } else if (f.type === "EFID" && b.length >= 4) {
            const rawId = b.readUInt32LE(0);
            pendingEffId = typeof lookup.toGlobalRecordId === "function" ? Number(lookup.toGlobalRecordId(rawId)) || rawId : rawId;
          } else if (f.type === "EFIT" && b.length >= 12 && pendingEffId > 0) {
            const effDesc = String(this.host.getDescFromId?.(pendingEffId) || "");
            const effLook = this.host.lookupEspmRecordById?.(pendingEffId);
            const plugin = effLook?.pluginName || "";
            const localFormId = Number(effLook?.localFormId || (pendingEffId & 0x00ffffff));
            if (plugin && localFormId > 0) {
              const hex = localFormId.toString(16).toUpperCase().padStart(6, "0");
              const normKey = \`\${plugin}|\${hex}\`;
              out.effectKeys.push(normKey);
              const rawMag = b.readFloatLE(0);
              const area = b.readUInt32LE(4);
              const dur = b.readUInt32LE(8);
              const isHeal = AetheriusInventoryService.HEAL_EFFECT_KEYS.has(normKey);
              const magnitude = isHeal && healMultiplier < 1 ? Math.max(0.1, Math.round(rawMag * healMultiplier * 10) / 10) : rawMag;
              effects.push({ plugin, localFormId, magnitude, duration: dur, area });
            } else if (effDesc) {
              out.effectKeys.push(effDesc);
            }
            pendingEffId = 0;
          }
        }
        out.fallbackTier = goldValue >= 600 ? 5 : goldValue >= 300 ? 4 : goldValue >= 150 ? 3 : goldValue >= 60 ? 2 : 1;
        if (healMultiplier < 1 && effects.length > 0) {
          out.scaledPacket = JSON.stringify({
            customPacketType: "aetheriusApplyCraftedPotion",
            name: out.name || "Poção",
            poison: false,
            effects,
          });
        }
      } catch {
        // Fallback para tier 1 se registro não puder ser inspecionado.
      }
      return out;
    }

    private removeNamedItemFromHost(actorId: number, baseId: number, name: string, count: number): boolean {
      const inv = this.host.get(actorId, "inventory");
      const entries: Array<Record<string, unknown>> = Array.isArray(inv?.entries) ? inv.entries.map((e: any) => ({ ...e })) : [];
      const targetName = String(name || "").slice(0, 120);
      const idx = entries.findIndex(e =>
        Number(e.baseId) === baseId &&
        String(e.name || "").slice(0, 120) === targetName &&
        Number(e.count || 0) >= count &&
        !e.worn && !e.wornLeft
      );
      if (idx < 0) return false;
      const next = Number(entries[idx].count || 0) - count;
      if (next > 0) entries[idx].count = next;
      else entries.splice(idx, 1);
      this.host.set(actorId, "inventory", { entries });
      return true;
    }

    private ingredientTasteMessage(name: string): string {
      const cleanName = String(name || "o ingrediente").trim();
      const lower = cleanName.toLowerCase();
      if (/raiz|root|tub[eé]rculo|bulbo/.test(lower)) {
        return \`Você prova \${cleanName}: tem um gosto terroso.\`;
      }
      if (/flor|folha|erva|musgo|lavanda|trigo|l[ií]rio|camp[âa]nula|cardos?/.test(lower)) {
        return \`Você prova \${cleanName}: tem um sabor herbáceo e leve.\`;
      }
      if (/cogumelo|fungo|amanita|coroa|chap[eé]u|banquinho|orelha|mora/.test(lower)) {
        return \`Você prova \${cleanName}: tem um gosto úmido de fungo.\`;
      }
      if (/sal|p[oó]|cinza|farinha|pedra|cristal|gema|min[eé]rio/.test(lower)) {
        return \`Você prova \${cleanName}: tem um sabor mineral áspero.\`;
      }
      if (/carne|cora[çc][aã]o|olho|garra|dente|ovo|asa|asa de|bico|cauda|pele|escamas?|peixe|carpa|salm[ãa]o|abelha|borboleta|vagalume|lib[eé]lula/.test(lower)) {
        return \`Você prova \${cleanName}: tem um sabor orgânico marcante, sem efeito aparente.\`;
      }
      return \`Você prova \${cleanName}: o sabor não revela nenhum efeito evidente.\`;
    }

    private async consume(actorId: number, characterId: string, row: Row, operationId: string, fromInventory = false): Promise<string | void> {
      // Aetherius (05/11): poção (ALCH sem a flag de comida 0x2) com abSilent=true não era bebida pelo jogo
      // (comida e ingrediente funcionavam; \`player.equipitem\` no console também). Poção vai sem o silencioso.
      const meta = this.record(row.baseId);
      const flags = meta.type === "ALCH" ? this.potionFlags(meta) : 0;
      const potion = meta.type === "ALCH" && !(flags & 0x2);
      if (meta.type === "INGR") {
        await this.removeItems(actorId, characterId, row.baseId, 1, "Ingrediente provado", \`consume:\${operationId}\`);
        const tasteMessage = this.ingredientTasteMessage(row.name || meta.name);
        try {
          const userId = this.host.getUserByActor(actorId);
          if (typeof userId === "number" && userId >= 0) {
            this.host.sendCustomPacket(userId, JSON.stringify({ customPacketType: "aetheriusNotification", text: tasteMessage }));
          }
        } catch {
          // Notificação nativa é best-effort; a UI do inventário também recebe tasteMessage.
        }
        return tasteMessage;
      }
      // Aetherius (06/11): pelo inventário da UI a poção é bebida como comida, sem animação, sem a mensagem
      // de "equipada" e com o inventário (e a pose da bolsa) aberto: o servidor tira 1 do inventário e o
      // bridge do client aplica os efeitos na hora (CastSpellImmediate). Venenos (0x20000) não chegam aqui.
      // Atalhos 1–9 continuam no EquipItem, com a animação de beber.
      if (potion && (globalThis as any).aetheriusIsWhiteHoney?.(row.baseId)) {
        if (!this.removeNamedItemFromHost(actorId, row.baseId, row.name, 1)) {
          await this.removeItems(actorId, characterId, row.baseId, 1, "Elixir de Purificação bebido pela UI", \`consume:\${operationId}\`);
        }
        (globalThis as any).aetheriusConsumeWhiteHoney?.(actorId);
        (globalThis as any).aetheriusPurifyPsychedelicMoon?.(actorId);
        try {
          const userId = this.host.getUserByActor(actorId);
          if (typeof userId === "number" && userId >= 0) {
            this.host.sendCustomPacket(userId, JSON.stringify({
              customPacketType: "aetheriusDispelAllSpells",
            }));
            this.host.sendCustomPacket(userId, JSON.stringify({
              customPacketType: "aetheriusApplyCraftedPotion",
              name: row.name || "Elixir de Purificação",
              poison: false,
              effects: [
                { plugin: "GuildAlchemy.esp", localFormId: 0x810, magnitude: 9999, duration: 0, area: 0 },
                { plugin: "Skyrim.esm", localFormId: 0x109ADD, magnitude: 0, duration: 0, area: 0 },
              ],
            }));
            this.host.sendCustomPacket(userId, JSON.stringify({
              customPacketType: "aetheriusAlchemySound",
              kind: "potion",
              learned: false,
            }));
          }
        } catch (error) {
          console.error("[AetheriusUI] Elixir de Purificação consumido mas pacote de limpeza falhou", actorId.toString(16), error);
        }
        return;
      }

      const toxState = potion ? (globalThis as any).aetheriusGetActorToxicityState?.(actorId) : null;
      if (potion && toxState?.blocked) {
        fail("ACTION_UNAVAILABLE", "Toxicidade em colapso! Beba um Elixir de Purificação ou aguarde desintoxicar.");
      }
      const healMult = typeof toxState?.healMultiplier === "number" ? toxState.healMultiplier : 1;

      const craftedData = potion ? this.craftedPotionData(row, healMult) : null;
      if (potion && craftedData) {
        if (!this.removeNamedItemFromHost(actorId, row.baseId, row.name, 1)) {
          await this.removeItems(actorId, characterId, row.baseId, 1, "Poção alquímica bebida pela UI", \`consume:\${operationId}\`);
        }
        (globalThis as any).aetheriusApplyPotionToxicity?.(actorId, craftedData.effectKeys, 1);
        try {
          const userId = this.host.getUserByActor(actorId);
          if (typeof userId === "number" && userId >= 0) this.host.sendCustomPacket(userId, craftedData.packet);
        } catch (error) {
          console.error("[AetheriusUI] poção alquímica removida mas efeito não enviado", actorId.toString(16), row.baseId.toString(16), error);
        }
        return;
      }
      if (potion && fromInventory) {
        const vanillaInfo = this.vanillaPotionDetails(row.baseId, healMult);
        await this.removeItems(actorId, characterId, row.baseId, 1, "Poção bebida pela UI", \`consume:\${operationId}\`);
        (globalThis as any).aetheriusApplyPotionToxicity?.(actorId, vanillaInfo.effectKeys, vanillaInfo.fallbackTier, row.baseId);
        (globalThis as any).aetheriusConsumePsychedelicMoon?.(actorId, row.baseId);
        // A VM do servidor não tem Form.SendModEvent: vai por customPacket e o client repassa ao bridge.
        try {
          const userId = this.host.getUserByActor(actorId);
          if (typeof userId === "number" && userId >= 0) {
            if (vanillaInfo.scaledPacket) {
              this.host.sendCustomPacket(userId, vanillaInfo.scaledPacket);
            } else {
              this.host.sendCustomPacket(userId, JSON.stringify({ customPacketType: "aetheriusApplyPotion", desc: String(this.host.getDescFromId(row.baseId)) }));
            }
          }
        } catch (error) {
          console.error("[AetheriusUI] poção removida mas efeito não enviado", actorId.toString(16), row.baseId.toString(16), error);
        }
        return;
      }
      if (potion) {
        const vanillaInfo = this.vanillaPotionDetails(row.baseId, 1);
        (globalThis as any).aetheriusApplyPotionToxicity?.(actorId, vanillaInfo.effectKeys, vanillaInfo.fallbackTier, row.baseId);
      }
      this.papyrus("Actor", "EquipItem", actorId, [this.espm(row.baseId), false, !potion]);
    }`,
      'invSvc consume',
    );
  }
  const dst = path.join(DST_SERVER, 'server/ts/systems/aetheriusInventoryService.ts');
  writeMerged(dst, txt);
  generatePatch(off, dst, path.join(DST_PATCHES, 'aetherius-server-aetheriusInventoryService.patch'), 'server/ts/systems/aetheriusInventoryService.ts');
}

// 3.5 server/ts/systems/spawn.ts
{
  const off = path.join(OFF_SERVER, 'server/ts/systems/spawn.ts');
  const { text: raw, eol } = readForMerge(off);
  let txt = raw;
  txt = replaceOnce(
    txt,
    `          this.log("Respawn point set to start point", actorId.toString(16));\n        }`,
    `          this.log("Respawn point set to start point", actorId.toString(16));\n        }\n        (globalThis as any).aetheriusSyncToxicityHud?.(actorId);`,
    'spawn.ts',
  );
  const dst = path.join(DST_SERVER, 'server/ts/systems/spawn.ts');
  writeMerged(dst, txt, eol);
  generatePatch(off, dst, path.join(DST_PATCHES, 'aetherius-server-spawn.patch'), 'server/ts/systems/spawn.ts');
}

// ---------------------------------------------------------------------------
// 4. Client UI Core + Shared Client TS/JS merged on top of Official
// ---------------------------------------------------------------------------
copyDir(
  path.join(ROOT, 'integration/ui/modules/professions'),
  path.join(DST_CLIENT, 'client/ui-core/modules/professions'),
);

// 4.1 client/ui-core/modules.json & client/ui-core/frontend/modules-config.js
{
  const off = path.join(OFF_CLIENT, 'client/ui-core/modules.json');
  const parsed = JSON.parse(fs.readFileSync(off, 'utf8'));
  const profEntry = {
    id: 'professions',
    slot: 7,
    route: '/professions',
    sdkMajor: 1,
    styles: [
      'modules/professions/professions-module.css',
      'modules/professions/alchemy/alchemy-module.css',
    ],
    scripts: [
      'modules/professions/professions-module.js',
      'modules/professions/alchemy/alchemy-module.js',
    ],
  };
  parsed.modules = parsed.modules.filter(m => m.id !== 'professions');
  parsed.modules.push(profEntry);
  const jsonContent = JSON.stringify(parsed, null, 2) + '\n';
  const dstJson = path.join(DST_CLIENT, 'client/ui-core/modules.json');
  writeMerged(dstJson, jsonContent);
  generatePatch(off, dstJson, path.join(DST_PATCHES, 'aetherius-client-modules-json.patch'), 'client/ui-core/modules.json');

  const offCfg = path.join(OFF_CLIENT, 'client/ui-core/frontend/modules-config.js');
  const cfgContent = `// Generated from the installed-module manifest during packaging.\nwindow.AetheriusUIInstalledModules = Object.freeze(${JSON.stringify(parsed)});\n`;
  const dstCfg = path.join(DST_CLIENT, 'client/ui-core/frontend/modules-config.js');
  writeMerged(dstCfg, cfgContent);
  generatePatch(offCfg, dstCfg, path.join(DST_PATCHES, 'aetherius-client-modules-config.patch'), 'client/ui-core/frontend/modules-config.js');
}

// 4.2 client/ui-core/frontend/shell.js
{
  const off = path.join(OFF_CLIENT, 'client/ui-core/frontend/shell.js');
  let txt = fs.readFileSync(off, 'utf8');
  txt = replaceOnce(
    txt,
    `    if (packet && packet.type === 'professionWorkshop') {\n      if (['blacksmith','cook','tanner','tailor','artificer'].includes(packet.profession)) openDirect('professions','/professions/'+packet.profession+'-workshop');\n      return;\n    }`,
    `    if (packet && packet.type === 'professionWorkshop') {\n      if (['blacksmith','cook','tanner','tailor','artificer','alchemist'].includes(packet.profession)) {\n        window.__aetheriusAlchemyPendingView = typeof packet.view === 'string' ? packet.view : '';\n        window.__aetheriusAlchemyPortable = Boolean(packet.portable);\n        Promise.resolve(openDirect('professions','/professions/'+packet.profession+'-workshop')).then(function () {\n          if (state.kind === 'workspace') requestNativeFocus(true);\n        });\n      }\n      return;\n    }`,
    'shell.js professionWorkshop',
  );
  const dst = path.join(DST_CLIENT, 'client/ui-core/frontend/shell.js');
  writeMerged(dst, txt);
  generatePatch(off, dst, path.join(DST_PATCHES, 'aetherius-client-shell.patch'), 'client/ui-core/frontend/shell.js');
}

// 4.3 client/ui-core/modules/inventory/inventory-module.js (additive merge preserving cleanDescription + survivalLine!)
{
  const off = path.join(OFF_CLIENT, 'client/ui-core/modules/inventory/inventory-module.js');
  let txt = fs.readFileSync(off, 'utf8');
  txt = replaceOnce(
    txt,
    `applyPoison:'APLICAR VENENO',recharge:'RECARREGAR'`,
    `applyPoison:'APLICAR VENENO',openAlchemyKit:'ABRIR KIT',recharge:'RECARREGAR'`,
    'invMod labels',
  );
  txt = replaceOnce(
    txt,
    `  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));`,
    `  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));\n  const rowTitle = r => String(r?.customName || r?.name || '');`,
    'invMod rowTitle',
  );
  txt = replaceOnce(
    txt,
    `&&r.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))&&(filter==='all'||filter==='favorite'&&r.favorite||filter==='equipped'&&r.equipped.length))\n          .sort((a,b)=>(sort==='name'?a.name.localeCompare(b.name,'pt-BR'):sort==='type'?(spellsMode?magicType(a).localeCompare(magicType(b),'pt-BR'):typeName(a).localeCompare(typeName(b),'pt-BR')):spellsMode?magicValue(a,sort)-magicValue(b,sort):((a[sort]||0)-(b[sort]||0)))*sortDirection||a.name.localeCompare(b.name,'pt-BR'));`,
    `&&rowTitle(r).toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))&&(filter==='all'||filter==='favorite'&&r.favorite||filter==='equipped'&&r.equipped.length))\n          .sort((a,b)=>(sort==='name'?rowTitle(a).localeCompare(rowTitle(b),'pt-BR'):sort==='type'?(spellsMode?magicType(a).localeCompare(magicType(b),'pt-BR'):typeName(a).localeCompare(typeName(b),'pt-BR')):spellsMode?magicValue(a,sort)-magicValue(b,sort):((a[sort]||0)-(b[sort]||0)))*sortDirection||rowTitle(a).localeCompare(rowTitle(b),'pt-BR'));`,
    'invMod items filter/sort',
  );
  txt = replaceOnce(
    txt,
    `<section class="inv-item-card"><h3>\${esc(r.name)}\${refineMark(r)}</h3>`,
    `<section class="inv-item-card"><h3>\${esc(rowTitle(r))}\${refineMark(r)}</h3>`,
    'invMod detailsHtml title',
  );
  txt = replaceOnce(
    txt,
    `data-select="\${esc(row.id)}" title="\${esc(row.name)}"><span class="inv-item-name"><span class="inv-equipped-mark \${handMark(row)?'is-spell':''}" aria-label="\${row.equipped.length?'Equipado'+(handNames(row)?' na '+esc(handNames(row)):''):''}">\${equippedMark(row)}</span><span class="inv-item-icon inv-icon-\${row.category}">\${icon(itemIcon(row))}</span><span class="inv-item-text">\${esc(row.name)}\${refineMark(row)}`,
    `data-select="\${esc(row.id)}" title="\${esc(rowTitle(row))}"><span class="inv-item-name"><span class="inv-equipped-mark \${handMark(row)?'is-spell':''}" aria-label="\${row.equipped.length?'Equipado'+(handNames(row)?' na '+esc(handNames(row)):''):''}">\${equippedMark(row)}</span><span class="inv-item-icon inv-icon-\${row.category}">\${icon(itemIcon(row))}</span><span class="inv-item-text">\${esc(rowTitle(row))}\${refineMark(row)}`,
    'invMod row title',
  );
  txt = replaceOnce(
    txt,
    `<p>\${esc(r.name)}</p><label>QUANTIDADE<input data-focus="quantity" type="number" value="1" min="1" max="\${r.count}"`,
    `<p>\${esc(rowTitle(r))}</p><label>QUANTIDADE<input data-focus="quantity" type="number" value="1" min="1" max="\${r.count}"`,
    'invMod modal destroy',
  );
  txt = replaceOnce(
    txt,
    `Escolha a mão para \${esc(r?.name)}.`,
    `Escolha a mão para \${esc(rowTitle(r))}.`,
    'invMod modal hand',
  );
  txt = replaceOnce(
    txt,
    `options.map(i=>button(i.name,'chooseTarget'`,
    `options.map(i=>button(rowTitle(i),'chooseTarget'`,
    'invMod modal target',
  );
  txt = replaceOnce(
    txt,
    `else content=\`<p>\${esc(r?.name)} · disponível \${num(r?.count)}</p>`,
    `else content=\`<p>\${esc(rowTitle(r))} · disponível \${num(r?.count)}</p>`,
    'invMod modal qty',
  );
  txt = replaceOnce(
    txt,
    `        if(!spellsMode&&['weapons','apparel','potions','food','scrolls'].includes(r?.category)&&window.AetheriusItemDescription?.available){`,
    `        if(r?.customAlchemy&&r?.description){\n          detail.description=r.description;\n          detail.enchantmentDescription='';\n        }else if(!spellsMode&&['weapons','apparel','potions','food','scrolls'].includes(r?.category)&&window.AetheriusItemDescription?.available){`,
    'invMod select customAlchemy',
  );
  txt = replaceOnce(
    txt,
    `        if(r.actions.includes('read'))return mutate('read');\n        return equipSelected(hand,true);`,
    `        if(r.actions.includes('read'))return mutate('read');\n        if(r.actions.includes('openAlchemyKit'))return mutate('openAlchemyKit');\n        return equipSelected(hand,true);`,
    'invMod primaryAction',
  );
  txt = replaceOnce(
    txt,
    `        feedback('');\n        if(was?.command==='read'&&detail?.text){modal={kind:'book',text:plainBook(detail.text),next:detail.nextTextOffset,itemId:selected};render();}`,
    `        feedback(typeof outcome.message==='string'?outcome.message:'');\n        if(was?.command==='read'){\n          let bookText=outcome.text??detail?.text,nextOffset=outcome.text!==undefined?(outcome.nextTextOffset??null):(detail?.nextTextOffset??null);\n          if(!bookText&&current()?.customAlchemy){try{const d=await request('itemDetails',{itemId:selected,expectedRevision:state.revision,textOffset:0});if(disposed)return;bookText=d?.text;nextOffset=d?.nextTextOffset??null;}catch(_){}}\n          if(bookText){modal={kind:'book',text:plainBook(bookText),next:nextOffset,itemId:selected};render();}\n        }`,
    'invMod finish',
  );
  const dst = path.join(DST_CLIENT, 'client/ui-core/modules/inventory/inventory-module.js');
  writeMerged(dst, txt);
  generatePatch(off, dst, path.join(DST_PATCHES, 'aetherius-client-inventory-module.patch'), 'client/ui-core/modules/inventory/inventory-module.js');
}

// 4.4 client/src/services/services/bookReaderService.ts
copyFile(
  path.join(ALCHEMY, 'client-integration/aetherius-client-main/client/src/services/services/bookReaderService.ts'),
  path.join(DST_CLIENT, 'client/src/services/services/bookReaderService.ts'),
);

// 4.5 client/src/index.ts (preserving registered services)
{
  const off = path.join(OFF_CLIENT, 'client/src/index.ts');
  let txt = fs.readFileSync(off, 'utf8');
  txt = replaceOnce(
    txt,
    `import { LastInvService } from "./services/services/lastInvService";\nimport { ActivationService } from "./services/services/activationService";`,
    `import { LastInvService } from "./services/services/lastInvService";\nimport { BookReaderService } from "./services/services/bookReaderService";\nimport { ActivationService } from "./services/services/activationService";`,
    'client index.ts import',
  );
  txt = replaceOnce(
    txt,
    `      new LastInvService(sp, controller),\n      new ActivationService(sp, controller),`,
    `      new LastInvService(sp, controller),\n      new BookReaderService(sp, controller),\n      new ActivationService(sp, controller),`,
    'client index.ts init',
  );
  const dst = path.join(DST_CLIENT, 'client/src/index.ts');
  writeMerged(dst, txt);
  generatePatch(off, dst, path.join(DST_PATCHES, 'aetherius-client-index.patch'), 'client/src/index.ts');
}

// 4.6 client/src/services/services/activationService.ts
{
  const off = path.join(OFF_CLIENT, 'client/src/services/services/activationService.ts');
  let txt = fs.readFileSync(off, 'utf8');
  txt = replaceOnce(
    txt,
    `import { ActivateEvent, Actor } from "skyrimPlatform";\nimport { ClientListener, CombinedController, Sp } from "./clientListener";\nimport { MsgType } from "../../messages";\nimport { getInventory } from "../../sync/inventory";\n\n// TODO: refactor this out\nimport { localIdToRemoteId } from "../../view/worldViewMisc";\n\nimport { LastInvService } from "./lastInvService";`,
    `import { ActivateEvent, Actor, FormType } from "skyrimPlatform";\nimport { ClientListener, CombinedController, Sp } from "./clientListener";\nimport { MsgType } from "../../messages";\nimport { getInventory } from "../../sync/inventory";\nimport { formType } from "../../aetherius/socialTents";\n\n// TODO: refactor this out\nimport { localIdToRemoteId } from "../../view/worldViewMisc";\n\nimport { LastInvService } from "./lastInvService";\nimport { BookReaderService } from "./bookReaderService";`,
    'activationService imports',
  );
  txt = replaceOnce(
    txt,
    `        const openState = e.target.getOpenState();`,
    `        try {\n            const bookReader = this.controller.lookupListener(BookReaderService);\n            if (bookReader && bookReader.handleWorldActivate(e, caster, target)) {\n                return;\n            }\n        } catch { /* BookReader opcional: segue ativacao padrao se ausente */ }\n\n        try {\n            const base = e.target.getBaseObject();\n            const t = base ? formType(base) : 0;\n            if ((t === FormType.Container || t === FormType.Furniture) && !e.target.isActivationBlocked()) {\n                e.target.blockActivation(true);\n            }\n            const researchAimedUntil = Number(this.sp.storage["aetheriusResearchAimedUntil"]) || 0;\n            if (t === FormType.Furniture && researchAimedUntil > Date.now() && caster === localIdToRemoteId(0x14)) {\n                logTrace(this, "Ignoring Furniture activation while aiming at research book", target.toString(16));\n                return;\n            }\n        } catch { /* ignore */ }\n\n        const openState = e.target.getOpenState();`,
    'activationService body',
  );
  const dst = path.join(DST_CLIENT, 'client/src/services/services/activationService.ts');
  writeMerged(dst, txt);
  generatePatch(off, dst, path.join(DST_PATCHES, 'aetherius-client-activationService.patch'), 'client/src/services/services/activationService.ts');
}

// 4.7 client/src/services/services/aetheriusUiService.ts (preserve Official equipQueue, controlHold 14/11, setChargenCancelable!)
{
  const off = path.join(OFF_CLIENT, 'client/src/services/services/aetheriusUiService.ts');
  const alchFile = fs.readFileSync(
    path.join(ALCHEMY, 'client-integration/aetherius-client-main/client/src/services/services/aetheriusUiService.ts'),
    'utf8',
  );
  // Extract the exact new blocks from Alchemy's aetheriusUiService.ts using line anchors so zero code is duplicated or mistyped
  const alchLines = alchFile.split('\n');
  const sliceRange = (start1, end1) => alchLines.slice(start1 - 1, end1).join('\n');

  // Verify anchors inside alchFile by searching dynamically instead of magic line numbers
  const extractBetween = (startNeedle, endNeedle, includeStart = true, includeEnd = false) => {
    const s = alchFile.indexOf(startNeedle);
    if (s < 0) throw new Error('Start needle not found: ' + startNeedle);
    const e = alchFile.indexOf(endNeedle, s);
    if (e < 0) throw new Error('End needle not found: ' + endNeedle);
    return alchFile.slice(includeStart ? s : s + startNeedle.length, includeEnd ? e + endNeedle.length : e);
  };

  let txt = fs.readFileSync(off, 'utf8');
  txt = replaceOnce(
    txt,
    `import { logTrace } from "../../logging";`,
    `import { logTrace } from "../../logging";\nimport { getScreenResolution } from "../../view/formView";`,
    'uiSvc import',
  );
  txt = replaceOnce(
    txt,
    `const MODIFIER_SCANCODES = [0x2a, 0x36, 0x1d, 0x9d, 0x38, 0xb8];`,
    `const MODIFIER_SCANCODES = [0x2a, 0x36, 0x1d, 0x9d, 0x38, 0xb8];\n` +
      extractBetween('const DEFAULT_ACTIVATE_SCANCODE', '// SkyDeath (server/gamemode/skydeath)').trimEnd(),
    'uiSvc consts',
  );
  txt = replaceOnce(
    txt,
    `  private sentMenuLock: string | null | undefined;`,
    `  private sentMenuLock: string | null | undefined;\n` +
      extractBetween('  private alchemyGuardUntil = 0;', '  private diagnose(status: string)').trimEnd(),
    'uiSvc fields',
  );
  txt = replaceOnce(
    txt,
    `    this.controller.on("update", () => { this.container.update(); this.updateControlHold(); this.updateMenuLock(); this.closeInventoryOnRequest(); this.flushBridge(); this.notifyInventoryChange(); });`,
    `    this.controller.on("update", () => { this.container.update(); this.updateControlHold(); this.updateMenuLock(); this.closeInventoryOnRequest(); this.flushBridge(); this.notifyInventoryChange(); this.updateAlchemyGuard(); this.updateResearchBlip(); this.updateResearchSession(); });`,
    'uiSvc update hook',
  );
  txt = replaceOnce(
    txt,
    `    this.controller.emitter.on("queryKeyCodeBindings", (e: any) => this.onKeys(e));`,
    `    this.controller.emitter.on("queryKeyCodeBindings", (e: any) => this.onKeys(e));\n` +
      extractBetween('    this.sp.hooks.sendAnimationEvent.add({', '    logTrace(this, "adapter inicializado').trimEnd(),
    'uiSvc anim hook',
  );
  txt = replaceOnce(
    txt,
    `      this.emotes.onFocusChanged(focused);\n      this.controller.emitter.emit("aetheriusUiFocusChanged", focused);\n      return;\n    }`,
    `      this.emotes.onFocusChanged(focused);\n      this.controller.emitter.emit("aetheriusUiFocusChanged", focused);\n      if (this.alchemyPoseActive && focused) {\n        this.alchemyFocusSeen = true;\n        this.alchemyFocusLostSince = 0;\n      }\n      return;\n    }\n` +
      extractBetween('    if (event.eventName === "AetheriusAlchemy.WorkbenchActivated") {', '    if (event.eventName !== FROM_VIEW || !this.sessionId) return;').trimEnd(),
    'uiSvc onModEvent',
  );
  txt = replaceOnce(
    txt,
    `    if (content.customPacketType === "aetheriusEquipInstance") {\n      const health: unknown = content.health, slot: unknown = content.slot;\n      if (typeof content.desc === "string" && /^[0-9a-fA-F]{1,8}(:[^:|]{1,260})?$/.test(content.desc) &&\n          (health === null || (typeof health === "number" && Number.isFinite(health) && health > 0 && health < 10)) &&\n          (slot === 0 || slot === 1 || slot === 2) && this.equipQueue.length < 16)\n        this.equipQueue.push({ text: \`\${content.desc}|\${health === null ? "" : health}\`, slot });\n      return;\n    }`,
    `    if (content.customPacketType === "aetheriusEquipInstance") {\n      const health: unknown = content.health, slot: unknown = content.slot;\n      if (typeof content.desc === "string" && /^[0-9a-fA-F]{1,8}(:[^:|]{1,260})?$/.test(content.desc) &&\n          (health === null || (typeof health === "number" && Number.isFinite(health) && health > 0 && health < 10)) &&\n          (slot === 0 || slot === 1 || slot === 2) && this.equipQueue.length < 16)\n        this.equipQueue.push({ text: \`\${content.desc}|\${health === null ? "" : health}\`, slot });\n      return;\n    }\n` +
      extractBetween('    if (content.customPacketType === "aetheriusApplyCraftedPotion") {', '    // Aetherius (06/11): dono do baú').trimEnd(),
    'uiSvc craftedPotion packet',
  );
  txt = replaceOnce(
    txt,
    `    if (content.customPacketType === "aetheriusContainerInfo") { this.container.onInfo(content); return; }\n    if (content.customPacketType === "aetheriusProfessionOpen") {\n      if (this.sessionId && typeof content.profession === "string" && ["blacksmith", "cook", "tanner", "tailor", "artificer"].includes(content.profession)) this.sendToView({type:"professionWorkshop",profession:content.profession});\n      return;\n    }`,
    `    if (content.customPacketType === "aetheriusContainerInfo") { this.container.onInfo(content); return; }\n` +
      extractBetween('    if (content.customPacketType === "aetheriusAlchemySyncGrants") {', '    // Aetherius: amolador/bancada abrem').trimEnd(),
    'uiSvc alchemy packets + professionOpen',
  );
  txt = replaceOnce(
    txt,
    `  private onKeys(e: { isDown: (keys: number[]) => boolean }) {`,
    extractBetween('  private getActivateKeyScancode(): number {', '  private onKeys(').trimEnd() +
      `\n\n  private onKeys(e: { isDown: (keys: number[]) => boolean }) {`,
    'uiSvc activateKey helper',
  );
  txt = replaceOnce(
    txt,
    `      if (!MODIFIER_SCANCODES.some(code => e.isDown([code]))) this.activateHotkey(slot);\n    }\n  }`,
    `      if (!MODIFIER_SCANCODES.some(code => e.isDown([code]))) this.activateHotkey(slot);\n    }\n` +
      extractBetween('    const activateCode = this.getActivateKeyScancode();', '  private activateHotkey(slot: number)').trimEnd(),
    'uiSvc onKeys research + research methods',
  );
  txt = replaceOnce(
    txt,
    `  private releaseFocus(reason: string) {`,
    extractBetween('  private startAlchemyPose() {', '  private releaseFocus(reason: string) {').trimEnd() +
      `\n\n  private releaseFocus(reason: string) {`,
    'uiSvc pose + guard methods',
  );
  txt = replaceOnce(
    txt,
    `  resetSession() {\n    this.releaseFocus("session-reset");\n    this.nativeMap.reset();\n    this.emotes.reset();\n    this.container.reset();`,
    `  resetSession() {\n    this.releaseFocus("session-reset");\n` +
      extractBetween('    this.stopAlchemyPose();', '    this.nativeMap.reset();').trimEnd() +
      `\n    this.nativeMap.reset();\n    this.emotes.reset();\n    this.container.reset();`,
    'uiSvc resetSession',
  );
  txt = replaceOnce(
    txt,
    `  private potionQueue: string[] = [];\n  private equipQueue: { text: string; slot: number }[] = [];\n\n  private flushBridge(): void {\n    if (this.equipQueue.length) {\n      try {\n        const player = Game.getPlayer();\n        if (player) for (const e of this.equipQueue.splice(0)) player.sendModEvent("AetheriusUI.EquipInstance", e.text, e.slot);\n      } catch { /* tenta no próximo update */ }\n    }`,
    `  private potionQueue: string[] = [];\n  private equipQueue: { text: string; slot: number }[] = [];\n  private craftedPotionQueue: string[] = [];\n  private dispelSpellsPending = false;\n  private pendingAlchemyGrants: {\n    ensure: Array<{ plugin: string; localFormId: number }>;\n    remove: Array<{ plugin: string; localFormId: number }>;\n    alchemySkill?: number;\n  } | null = null;\n\n  private flushBridge(): void {\n    if (this.pendingAlchemyGrants) {\n      try {\n        const player = Game.getPlayer();\n        if (player) {\n          const sync = this.pendingAlchemyGrants;\n          this.pendingAlchemyGrants = null;\n          for (const item of sync.remove) {\n            const perk = this.sp.Perk.from(this.sp.Game.getFormFromFile(item.localFormId, item.plugin));\n            if (perk && player.hasPerk(perk)) player.removePerk(perk);\n          }\n          for (const item of sync.ensure) {\n            const perk = this.sp.Perk.from(this.sp.Game.getFormFromFile(item.localFormId, item.plugin));\n            if (perk && !player.hasPerk(perk)) player.addPerk(perk);\n          }\n          if (typeof sync.alchemySkill === "number" && Number.isFinite(sync.alchemySkill)) {\n            if (player.getBaseActorValue("Alchemy") !== sync.alchemySkill) {\n              player.setActorValue("Alchemy", sync.alchemySkill);\n            }\n          }\n        }\n      } catch { /* tenta novamente no próximo update */ }\n    }\n    if (this.equipQueue.length) {\n      try {\n        const player = Game.getPlayer();\n        if (player) for (const e of this.equipQueue.splice(0)) player.sendModEvent("AetheriusUI.EquipInstance", e.text, e.slot);\n      } catch { /* tenta no próximo update */ }\n    }`,
    'uiSvc flushBridge equip + grants',
  );
  txt = replaceOnce(
    txt,
    `    if (this.potionQueue.length) {\n      try {\n        const player = Game.getPlayer();\n        if (player) for (const desc of this.potionQueue.splice(0)) player.sendModEvent("AetheriusUI.ApplyPotion", desc, 0);\n      } catch { /* tenta no próximo update */ }\n    }`,
    `    if (this.potionQueue.length) {\n      try {\n        const player = Game.getPlayer();\n        if (player) for (const desc of this.potionQueue.splice(0)) player.sendModEvent("AetheriusUI.ApplyPotion", desc, 0);\n      } catch { /* tenta no próximo update */ }\n    }\n` +
      extractBetween('    if (this.dispelSpellsPending) {', '    if (!this.bridgeQueue.length) return;').trimEnd(),
    'uiSvc flushBridge craftedPotion/sound/notify',
  );
  const dst = path.join(DST_CLIENT, 'client/src/services/services/aetheriusUiService.ts');
  writeMerged(dst, txt);
  generatePatch(off, dst, path.join(DST_PATCHES, 'aetherius-client-aetheriusUiService.patch'), 'client/src/services/services/aetheriusUiService.ts');
}

// ---------------------------------------------------------------------------
// 5. Client MO2 modpack assets (SKSE/ESP/meshes/textures) & docs
// ---------------------------------------------------------------------------
for (const entry of [
  'GuildAlchemy.esp',
  'SKSE/Plugins/GuildAlchemy.dll',
  'SKSE/Plugins/GuildAlchemy.json',
  'meshes/cacador/luapsicodelica_capsula.nif',
  'textures/cacador/enblightglow.dds',
  'textures/cacador/luapsicodelica_capsula.dds',
  'textures/cacador/luapsicodelica_capsula_g.dds',
]) {
  copyFile(path.join(ALCHEMY, 'client-mod', entry), path.join(DST_MODPACK, entry));
}
copyFile(
  path.join(LUA, '01_Mod_MO2/AETHERIUS - CACADORES/AETHERIUS - CACADORES.esp'),
  path.join(DST_MODPACK, 'AETHERIUS - CACADORES.esp'),
);
if (fs.existsSync(LAMAE)) {
  copyDir(LAMAE, DST_MODPACK);
}
// Espelha os arquivos prontos de UI Core também em modpack-cliente/Platform/UI/aetheriusui/
// para uso direto no MO2 sem precisar rodar ui-core/scripts/package.cjs.
copyDir(
  path.join(DST_CLIENT, 'client/ui-core/modules/professions'),
  path.join(DST_MODPACK, 'Platform/UI/aetheriusui/modules/professions'),
);
copyFile(
  path.join(DST_CLIENT, 'client/ui-core/modules/inventory/inventory-module.js'),
  path.join(DST_MODPACK, 'Platform/UI/aetheriusui/modules/inventory/inventory-module.js'),
);
copyFile(
  path.join(DST_CLIENT, 'client/ui-core/frontend/shell.js'),
  path.join(DST_MODPACK, 'Platform/UI/aetheriusui/shell.js'),
);
copyFile(
  path.join(DST_CLIENT, 'client/ui-core/frontend/modules-config.js'),
  path.join(DST_MODPACK, 'Platform/UI/aetheriusui/modules-config.js'),
);
copyFile(path.join(ROOT, 'README.md'), path.join(DST_DOCS, 'README_PROFISSOES.md'));
copyFile(path.join(ROOT, 'docs/CATALOGO_DE_ITENS.md'), path.join(DST_DOCS, 'CATALOGO_DE_ITENS.md'));
copyFile(path.join(ROOT, 'docs/DECISOES_DO_USUARIO_2026-11-05.md'), path.join(DST_DOCS, 'DECISOES_DO_USUARIO_2026-11-05.md'));
copyFile(path.join(ROOT, 'docs/MINING_CATALOG.md'), path.join(DST_DOCS, 'MINING_CATALOG.md'));
copyFile(path.join(ROOT, 'docs/ORIGEM_DO_CODIGO.md'), path.join(DST_DOCS, 'ORIGEM_DO_CODIGO.md'));
copyFile(path.join(ROOT, 'integration/proposed/workshop-artisans.md'), path.join(DST_DOCS, 'workshop-artisans.md'));
copyFile(path.join(ROOT, 'docs/GUIA_DE_INTEGRACAO.md'), path.join(ENTREGA, 'GUIA_DE_INTEGRACAO.md'));
copyFile(path.join(ALCHEMY, 'docs/ADR-PROPOSTA-ALQUIMIA-VOKRII.md'), path.join(DST_DOCS, 'ADR-PROPOSTA-ALQUIMIA-VOKRII.md'));
copyFile(path.join(LUA, 'GUIA_INTEGRACAO.md'), path.join(DST_DOCS, 'lua-psicodelica/GUIA_INTEGRACAO.md'));
copyFile(path.join(LUA, '02_Servidor/REGISTROS_PLUGIN_necessarios.md'), path.join(DST_DOCS, 'lua-psicodelica/REGISTROS_PLUGIN_necessarios.md'));
copyDir(
  path.join(LUA, '04_Documentacao'),
  path.join(DST_DOCS, 'lua-psicodelica'),
  (srcPath) => !srcPath.endsWith('.png'),
);
for (const sqlFile of ['0013_gc_professions_uuid_v2.sql', '0014_gc_profession_world.sql']) {
  const srcSql = path.join(OFF_SERVER, 'server/gameplay/core/database/migrations', sqlFile);
  if (fs.existsSync(srcSql)) copyFile(srcSql, path.join(DST_DOCS, 'migrations-referencia', sqlFile));
}

console.log('Unified deliverable built at:', ENTREGA);
