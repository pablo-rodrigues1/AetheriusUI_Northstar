#!/usr/bin/env node
// Monta o mod único "AETHERIUS - NORTHSTAR UI" a partir dos mods instalados no MO2, na ordem do AGENTS.md
// (o último vence), mais o pacote CEF/bridge da Northstar. Gera mod/MANIFEST.md e mod/manifest.json com a origem
// de cada arquivo e os conflitos, e northstar-manifest.json (caminho, tamanho, SHA-256 e versão) dentro do mod.
//   node tools/build-mod.mjs [--mods C:\modOrganizer\Mods] [--cef <pasta do pacote CEF>] [--out <pasta>]
//                            [--version X.Y.Z] [--zip]
// --zip grava dist/release/AETHERIUS-NORTHSTAR-UI-<versão>.zip (raiz = Data, pronto para "Instalar mod" no MO2)
// e dist/release/SHA256SUMS.txt.
// Os arquivos dos mods não são versionados (mod/* e dist/ estão no .gitignore), só o manifesto.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const MODS = arg('--mods') || 'C:\\modOrganizer\\Mods';
const OUT = path.resolve(arg('--out') || path.join(ROOT, 'mod', 'AETHERIUS - NORTHSTAR UI'));
const VERSION = arg('--version') || fs.readFileSync(path.join(ROOT, 'tools', 'mod-version.txt'), 'utf8').trim();
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/.test(VERSION)) { console.error('versão inválida: ' + VERSION); process.exit(1); }
// Pacote CEF/bridge (AetheriusUIBridge.dll, renderer SkyrimPlatformCEF.exe.hidden, skymp5-client.js, frontend e
// módulos do ui-core, ui-core-manifest.json), na forma gerada pelo package.cjs e instalada no perfil de teste.
// Lido do instalado no momento do build, para nunca regredir a DLL que outro worker tenha acabado de instalar.
const CEF = arg('--cef') || path.join(MODS, 'AETHERIUS - NORTHSTAR UI CORE CEF TESTE');
const CEF_LAYER = 'Northstar CEF (ui-core)';
// Configuração local, tokens e contas nunca entram no pacote (ficam no mod CLIENT TESTE ou na máquina do jogador).
const LOCAL = /(^|\/)skymp5-client-settings\.txt|\.local\.json$|\.bak(-[^/]*)?$|(^|\/)(PluginsDev|logs?)\//i;

// Ordem de prioridade: o último sobrescreve os anteriores e nunca é sobrescrito.
export const ORDER = [
  'SkyHUD',
  'Scaleform Translation Plus Plus NG',
  'Map Menu Extension',
  'Tween Menu Overhaul',
  'Show Player In Menus',
  'Character Menu SE',
  'Infinity UI',
  'Compass Navigation Overhaul',
  'LoreBox - Item and Spell Tooltips',
  // A camada Wheeler precede Norden, menus e fonte, que mantêm prioridade.
  'Wheeler - Northstar',
  'Norden UI',
  'AETHERIUS - MENU E LOGO',
  "Sovngarde - Mist's Font Replacer",
];
// Arquivos próprios da Northstar (versionados em mod-src/) entram por último e vencem todos.
const OWN = 'Northstar (mod-src)';
const OWN_DIR = path.join(ROOT, 'mod-src');
const WHEELER_DIR = path.join(OWN_DIR, 'Wheeler - Northstar');
// Metadados do MO2 e símbolos de depuração não entram no mod.
const SKIP = /(^|\/)meta\.ini$|\.pdb$/i;
// Arquivos dos mods que a Northstar substitui por outro mecanismo e não entram no pacote.
// O botão "CHARACTER" do Character Menu SE dá lugar ao PERSONAGEM da Aetherius (mod-src), que abre o mesmo menu.
// HABILIDADES (StatsMenu/constelações) sai do TAB por decisão do dev (28/11); a bridge também fecha o StatsMenu.
const EXCLUDE = new Set(['interface/tweenoptions/charactermenu.json', 'interface/tweenoptions/skills.json']);

function* walk(dir, base = dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p, base);
    else yield path.relative(base, p).replace(/\\/g, '/');
  }
}
const hash = file => createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 12);
const sha256 = buf => createHash('sha256').update(buf).digest('hex');

const missing = ORDER.filter(m => !fs.existsSync(m === 'Wheeler - Northstar' ? WHEELER_DIR : path.join(MODS, m)));
if (!fs.existsSync(path.join(CEF, 'ui-core-manifest.json'))) missing.push(CEF + ' (sem ui-core-manifest.json)');
if (missing.length) { console.error('mods ausentes em ' + MODS + ':\n  ' + missing.join('\n  ')); process.exit(1); }

// O pacote CEF precisa bater com o próprio ui-core-manifest.json (o mesmo que a bridge e o launcher conferem):
// um arquivo trocado à mão sem atualizar o manifesto quebraria a checagem no jogador.
const cefManifest = JSON.parse(fs.readFileSync(path.join(CEF, 'ui-core-manifest.json'), 'utf8'));
const cefListed = new Set(cefManifest.files.map(f => f.path.toLowerCase()));
const cefErrors = cefManifest.files.flatMap(f => {
  const p = path.join(CEF, f.path);
  if (!fs.existsSync(p)) return [`ausente: ${f.path}`];
  const b = fs.readFileSync(p);
  return b.length === f.size && sha256(b) === f.sha256 ? [] : [`hash/tamanho difere do ui-core-manifest: ${f.path}`];
}).concat([...walk(CEF)].filter(r => !SKIP.test(r) && !LOCAL.test(r) && r !== 'ui-core-manifest.json' && !cefListed.has(r.toLowerCase())).map(r => `fora do ui-core-manifest: ${r}`));
if (cefErrors.length) { console.error('pacote CEF inconsistente em ' + CEF + ':\n  ' + cefErrors.join('\n  ')); process.exit(1); }
const CEF_KEY = ['SKSE/Plugins/AetheriusUIBridge.dll', 'Platform/Distribution/RuntimeDependencies/SkyrimPlatformCEF.exe.hidden', 'Platform/Plugins/skymp5-client.js'];
const cefKey = CEF_KEY.map(rel => {
  const p = path.join(CEF, rel);
  if (!fs.existsSync(p)) { console.error('pacote CEF sem ' + rel); process.exit(1); }
  const b = fs.readFileSync(p);
  return { path: rel, size: b.length, sha256: sha256(b), mtime: fs.statSync(p).mtime.toISOString() };
});

// O Windows não diferencia maiúsculas: "Interface/x" e "interface/x" são o mesmo arquivo.
// Mantém a grafia do primeiro mod que criou o caminho.
const files = new Map(); // chave minúscula -> { path, winner, hash, overridden: [{mod, hash}] }
// O pacote CEF entra depois dos mods de terceiros e antes do mod-src: arquivos próprios continuam vencendo.
const sources = [...ORDER.map(mod => [mod, mod === 'Wheeler - Northstar' ? WHEELER_DIR : path.join(MODS, mod)]), [CEF_LAYER, CEF], ...(fs.existsSync(OWN_DIR) ? [[OWN, OWN_DIR]] : [])];
const dirOf = new Map(sources);
for (const [mod, dir] of sources) {
  for (const rel of walk(dir)) {
    if (SKIP.test(rel) || LOCAL.test(rel) || EXCLUDE.has(rel.toLowerCase()) || (mod === OWN && rel.toLowerCase().startsWith('wheeler - northstar/'))) continue;
    const key = rel.toLowerCase();
    const h = hash(path.join(dir, rel));
    const prev = files.get(key);
    if (prev) { prev.overridden.push({ mod: prev.winner, hash: prev.hash }); prev.winner = mod; prev.hash = h; prev.src = rel; }
    else files.set(key, { path: rel, src: rel, winner: mod, hash: h, overridden: [] });
  }
}

// Limpa a saída arquivo a arquivo: uma pasta aberta no Explorer ou num terminal não pode ser removida no Windows.
if (fs.existsSync(OUT)) for (const rel of walk(OUT)) fs.rmSync(path.join(OUT, rel), { force: true });
for (const f of files.values()) {
  const dst = path.join(OUT, f.path);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(path.join(dirOf.get(f.winner), f.src), dst);
}

// Traduções pt-BR (i18n/pt-BR, UTF-8, "chave<TAB>texto") substituem o conteúdo do arquivo de mesmo nome em
// Interface/translations. O jogo roda com sLanguage padrão (ENGLISH), então os *_english.txt levam o texto em
// pt-BR. Saída em UTF-16 LE com BOM e CRLF, o formato que o Scaleform lê.
const I18N = path.join(ROOT, 'i18n', 'pt-BR');
const i18nReport = [];
if (fs.existsSync(I18N)) {
  for (const name of fs.readdirSync(I18N)) {
    const f = files.get(('Interface/translations/' + name).toLowerCase());
    if (!f) { i18nReport.push(`- \`${name}\`: **sem arquivo original no pacote**`); continue; }
    const keys = text => text.split(/\r?\n/).map(l => l.split('\t')[0]).filter(k => k.startsWith('$'));
    const text = fs.readFileSync(path.join(I18N, name), 'utf8').replace(/^﻿/, '');
    const dst = path.join(OUT, f.path);
    const original = new Set(keys(fs.readFileSync(dst).toString('utf16le').replace(/^﻿/, '')));
    const translated = new Set(keys(text));
    const missing = [...original].filter(k => !translated.has(k));
    const extra = [...translated].filter(k => !original.has(k));
    fs.writeFileSync(dst, Buffer.from('﻿' + text.replace(/\r?\n/g, '\r\n'), 'utf16le'));
    f.overridden.push({ mod: f.winner, hash: f.hash });
    f.winner = 'Northstar (i18n pt-BR)';
    f.hash = hash(dst);
    i18nReport.push(`- \`${name}\`: ${translated.size} chaves` + (missing.length ? `; **faltam**: ${missing.join(', ')}` : '') + (extra.length ? `; **sobrando**: ${extra.join(', ')}` : ''));
  }
}

const list = [...files.values()].sort((a, b) => a.path.localeCompare(b.path));
const conflicts = list.filter(f => f.overridden.some(o => o.hash !== f.hash));
const plugins = list.filter(f => /\.(esp|esm|esl)$/i.test(f.path) && !f.path.includes('/'));
const perMod = Object.fromEntries([...dirOf.keys()].map(m => [m, list.filter(f => f.winner === m).length]));

// Nenhuma camada pode sobrescrever o pacote CEF, ou o ui-core-manifest.json deixaria de bater.
const cefLost = cefManifest.files.filter(f => files.get(f.path.toLowerCase())?.winner !== CEF_LAYER).map(f => f.path);
if (cefLost.length) { console.error('arquivos do pacote CEF sobrescritos por outra camada:\n  ' + cefLost.join('\n  ')); process.exit(1); }

// Manifesto do pacote, dentro do mod: caminho, tamanho e SHA-256 de cada arquivo, versão e hashes-chave do CEF.
const generated = new Date().toISOString();
const MANIFEST_NAME = 'northstar-manifest.json';
const shipped = list.map(f => {
  const b = fs.readFileSync(path.join(OUT, f.path));
  return { path: f.path, size: b.length, sha256: sha256(b), source: f.winner };
});
const northstar = {
  name: 'AETHERIUS - NORTHSTAR UI',
  version: VERSION,
  generated,
  cef: { source: path.basename(CEF), uiCoreManifestGenerated: cefManifest.generated, distribution: cefManifest.distribution, key: cefKey },
  order: [...dirOf.keys()],
  totals: { files: shipped.length, bytes: shipped.reduce((s, f) => s + f.size, 0) },
  files: shipped,
};
fs.writeFileSync(path.join(OUT, MANIFEST_NAME), JSON.stringify(northstar, null, 1) + '\n');
// meta.ini só para o MO2 mostrar a versão na pasta montada; não vai para o zip (o MO2 cria o próprio).
fs.writeFileSync(path.join(OUT, 'meta.ini'), `[General]\r\nversion=${VERSION}\r\ngameName=SkyrimSE\r\nmodid=0\r\ncomments=Northstar ${VERSION} (${generated})\r\n`);

fs.writeFileSync(path.join(ROOT, 'mod', 'manifest.json'), JSON.stringify({ version: VERSION, order: [...dirOf.keys()], cef: northstar.cef, files: list.map(({ src, ...f }) => f) }, null, 1) + '\n');
const md = [
  '# AETHERIUS - NORTHSTAR UI — manifesto',
  '',
  'Gerado por `node tools/build-mod.mjs`. Não editar à mão.',
  '',
  `Versão: **${VERSION}**. Total: ${list.length} arquivos (${(northstar.totals.bytes / 1048576).toFixed(1)} MiB). Conflitos reais (conteúdo diferente): ${conflicts.length}.`,
  `Caminho, tamanho e SHA-256 de cada arquivo: \`${MANIFEST_NAME}\` na raiz do mod.`,
  '',
  '## Pacote CEF/bridge',
  '',
  `Origem: \`${path.basename(CEF)}\` (ui-core-manifest de ${cefManifest.generated}, ${cefManifest.files.length} arquivos conferidos).`,
  '',
  '| Arquivo | Tamanho | SHA-256 | Modificado |',
  '|---|---:|---|---|',
  ...cefKey.map(k => `| \`${k.path}\` | ${k.size} | \`${k.sha256}\` | ${k.mtime} |`),
  '',
  '## Ordem (o último vence)',
  '',
  '| # | Mod | Arquivos vencedores |',
  '|---|---|---|',
  ...[...dirOf.keys()].map((m, i) => `| ${i + 1} | ${m} | ${perMod[m]} |`),
  '',
  '## Plugins (precisam constar na load order do servidor e dos perfis)',
  '',
  ...(plugins.length ? plugins.map(p => `- \`${p.path}\` (${p.winner})`) : ['- nenhum']),
  '',
  '## Traduções pt-BR (i18n/pt-BR)',
  '',
  ...(i18nReport.length ? i18nReport : ['- nenhuma']),
  '',
  '## Conflitos',
  '',
  '| Arquivo | Vencedor | Sobrescritos |',
  '|---|---|---|',
  ...conflicts.map(f => `| \`${f.path}\` | ${f.winner} | ${f.overridden.filter(o => o.hash !== f.hash).map(o => o.mod).join(', ')} |`),
  '',
].join('\n');
fs.writeFileSync(path.join(ROOT, 'mod', 'MANIFEST.md'), md);
console.log(`${list.length} arquivos em ${OUT}; ${conflicts.length} conflitos; plugins: ${plugins.map(p => p.path).join(', ') || 'nenhum'}`);
console.log(`versão ${VERSION}; CEF de ${CEF}:\n` + cefKey.map(k => `  ${k.sha256}  ${k.path}`).join('\n'));

// Zip de release: a raiz do zip é a raiz do mod (Interface/, SKSE/, Platform/, plugins), como o MO2 espera no
// "Instalar mod". Escritor mínimo (deflate + diretório central, nomes em UTF-8), sem dependências.
if (process.argv.includes('--zip')) {
  const REL = path.join(ROOT, 'dist', 'release');
  fs.mkdirSync(REL, { recursive: true });
  const zipName = `AETHERIUS-NORTHSTAR-UI-${VERSION}.zip`;
  const d = new Date(generated);
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const rel of [...list.map(f => f.path), MANIFEST_NAME]) {
    const data = fs.readFileSync(path.join(OUT, rel));
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const [method, body] = comp.length < data.length ? [8, comp] : [0, data];
    const name = Buffer.from(rel, 'utf8');
    const crc = zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8); local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(method, 10); cen.writeUInt16LE(dosTime, 12); cen.writeUInt16LE(dosDate, 14);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(body.length, 20); cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
    parts.push(local, name, body); central.push(cen, name);
    offset += 30 + name.length + body.length;
  }
  const cenBuf = Buffer.concat(central);
  if (offset + cenBuf.length > 0xffffffff || list.length + 1 > 0xffff) { console.error('zip excede os limites sem ZIP64'); process.exit(1); }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(list.length + 1, 8); end.writeUInt16LE(list.length + 1, 10);
  end.writeUInt32LE(cenBuf.length, 12); end.writeUInt32LE(offset, 16);
  const zip = Buffer.concat([...parts, cenBuf, end]);
  fs.writeFileSync(path.join(REL, zipName), zip);
  // SHA256SUMS.txt no formato do sha256sum (" *" = binário), com o zip e o manifesto do pacote.
  fs.copyFileSync(path.join(OUT, MANIFEST_NAME), path.join(REL, `northstar-manifest-${VERSION}.json`));
  const sums = [zipName, `northstar-manifest-${VERSION}.json`].map(n => `${sha256(fs.readFileSync(path.join(REL, n)))} *${n}`);
  fs.writeFileSync(path.join(REL, 'SHA256SUMS.txt'), sums.join('\n') + '\n');
  console.log(`zip: ${path.join(REL, zipName)} (${(zip.length / 1048576).toFixed(1)} MiB)\n` + sums.join('\n'));
}
