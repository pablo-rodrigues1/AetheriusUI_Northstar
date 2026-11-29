#!/usr/bin/env node
// (Re)gera a pasta de integração "Atualizacao_Northstar_e_Correcoes_28-11" a partir do overlay, dos docs, do mod
// único montado, de mod-src/, mod-src-src/, i18n/ e do addon do servidor. Pode ser rodado quantas vezes for preciso:
// apaga e refaz a pasta.
//   node tools/montar-integracao.mjs [--out <pasta>] [--mod <mod montado>] [--scam <scam_native.node>] [--sem-check]
// --sem-check pula o `git apply --check` dos patches contra o oficial (só leitura, nada é escrito lá).
// Variável AETHERIUS_OFICIAL sobrescreve a pasta oficial (padrão C:\Code\Aetherius - OFICIAL).
// Termina com código 1 se a auditoria de segredos achar algo de alto risco fora da lista de exceções.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const NOME = 'Atualizacao_Northstar_e_Correcoes_28-11';
const OUT = path.resolve(arg('--out') || path.join(ROOT, NOME));
const CHECK = !process.argv.includes('--sem-check');
const OVERLAY = path.join(ROOT, 'overlay');
const OFICIAL = process.env.AETHERIUS_OFICIAL || 'C:\\Code\\Aetherius - OFICIAL';
const MODELOS = path.join(ROOT, 'tools', 'integracao'); // textos fixos da pasta (READMEs, SQL de referência)
const base = JSON.parse(fs.readFileSync(path.join(OVERLAY, '.base.json'), 'utf8'));
const remover = JSON.parse(fs.readFileSync(path.join(OVERLAY, '.remover.json'), 'utf8'));
const REPO_GITHUB = { 'aetherius-client-main': 'aetherius-client', 'aetherius-server-main': 'aetherius-server', 'aetherius-launcher-main': 'aetherius-launcher' };

const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const posix = p => p.replace(/\\/g, '/');
function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}
const write = (rel, text) => { const p = path.join(OUT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const copy = (src, rel) => { const p = path.join(OUT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.copyFileSync(src, p); };
const mdLink = (text, href) => `[${text}](${encodeURI(href)})`;

if (OUT.toLowerCase().startsWith(path.resolve(OFICIAL).toLowerCase())) throw new Error('a saída não pode ficar no oficial');
// Limpa arquivo a arquivo (uma pasta aberta no Explorer não pode ser removida no Windows).
if (fs.existsSync(OUT)) for (const f of walk(OUT)) fs.rmSync(f, { force: true });

// ---------------------------------------------------------------- categorias
// Ordem importa: a primeira regra que casar decide a pasta.
const CATEGORIAS = [
  ['perfis-mo2', r => r.startsWith('aetherius-client-main/client/profiles/')],
  ['testes', r => /(^|\/)(unit|tests)\//.test(r) || /\.test\.(c?js|ts|cpp)$/.test(r)],
  ['bridge-skse', r => r.startsWith('aetherius-client-main/client/ui-core/native/')],
  ['skyrim-platform', r => r.startsWith('aetherius-server-main/skyrim-platform/') || r.startsWith('aetherius-client-main/client/meridian/')],
  ['cliente', r => r.startsWith('aetherius-client-main/') || r.startsWith('aetherius-launcher-main/')],
  ['servidor', r => r.startsWith('aetherius-server-main/')],
];
const categoria = rel => CATEGORIAS.find(([, test]) => test(rel))[0];

// ---------------------------------------------------------------- docs que explicam cada arquivo
// Primeiro as regras explícitas; depois os docs que citam o nome do arquivo (os mais citados primeiro).
const REGRAS_DOC = [
  [/professions_(native|guard)|professions|catalogo-itens|receitas-sem-cobj|world-defaults|mining-local/, ['PROFISSOES-PONTE.md']],
  [/herbalism/, ['COLETA-ERVAS.md']],
  [/character[-_]sheet|faction|characterSheetService/, ['CHARACTER-MENU.md']],
  [/political[-_]map|map-corruption|corruption-cells|nativeMapControl|politicalMapService/, ['MAPA.md']],
  [/skyui_settings/, ['LENTIDAO-INVENTARIO-MAGIA.md']],
  [/ActionListener|NorthstarItemGuard/, ['INVENTARIO-NATIVO.md']],
  [/skyrim-platform\/|meridian\/SkyrimPlatform|host\.(h|cpp)|aetheriusHostService|aetherius-host|isolation\.html|bootstrap\.js|native\/CMakeLists|package\.cjs|sign-release|diagnose-cef/, ['BASE-CEF.md']],
  [/admin-panel/, ['ENTRADA-CEF-RETESTE.md']],
  [/tweenoptions/, ['MOD-UNICO.md']],
  [/modules\/(house|party|shop)/, ['FASE-6.4.md']],
  [/theme\.css|components\.css|styles\.css|chargen\.css|launcher-theme|residences\/style|admin\.css|page-theme|\.css$/, ['DESIGN-NORDEN.md']],
  [/profiles\//, ['PERFIS-MO2.md']],
  [/skyinventory|skydeath|skyrobbery|skysocial|supernatural|werewolf|keybinds|Voiptoggle|emoteControl|uiSound|helmetToggle|bookReader|aetheriusDiagnostics|events\/|browserService/, ['REMOCAO-MERIDIAN-PRISMA.md']],
];
const DOCS_IGNORADOS = /^(REVISAO-|RETOMADA|INTEGRACAO|PROTOCOLO)|\.log$/;
const docsTexto = fs.readdirSync(path.join(ROOT, 'docs')).filter(f => f.endsWith('.md') && !DOCS_IGNORADOS.test(f))
  .map(f => [f, fs.readFileSync(path.join(ROOT, 'docs', f), 'utf8')]);
function docsDe(rel) {
  const out = [];
  for (const [re, docs] of REGRAS_DOC) if (re.test(rel)) out.push(...docs);
  const nome = path.posix.basename(rel);
  const citados = docsTexto.map(([f, t]) => [f, t.split(nome).length - 1]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  for (const [f] of citados) out.push(f);
  return [...new Set(out)].slice(0, 3);
}

// ---------------------------------------------------------------- diff contra o oficial
function gitDiff(a, b, rel) {
  // a ou b podem ser null (arquivo novo / removido). O cabeçalho é reescrito com o caminho relativo ao
  // repositório, para aplicar com `git apply` na raiz do repositório oficial.
  const tmpEmpty = path.join(os.tmpdir(), 'northstar-vazio');
  fs.writeFileSync(tmpEmpty, '');
  const r = spawnSync('git', ['-c', 'core.autocrlf=false', 'diff', '--no-index', '--no-color', '--binary', '--', a ?? tmpEmpty, b ?? tmpEmpty],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0 && r.status !== 1) throw new Error(`git diff falhou em ${rel}: ${r.stderr}`);
  if (!r.stdout) return '';
  const lines = r.stdout.split('\n');
  const body = lines.slice(lines.findIndex(l => l.startsWith('@@') || l.startsWith('GIT binary patch')));
  const head = [`diff --git a/${rel} b/${rel}`];
  if (!a) head.push('new file mode 100644');
  if (!b) head.push('deleted file mode 100644');
  head.push(`--- ${a ? 'a/' + rel : '/dev/null'}`, `+++ ${b ? 'b/' + rel : '/dev/null'}`);
  return head.concat(body).join('\n');
}
const contaNorthstar = (texto, soAdicionadas) => texto.split('\n')
  .filter(l => (!soAdicionadas || (l.startsWith('+') && !l.startsWith('+++'))) && /northstar/i.test(l)).length;

// ---------------------------------------------------------------- arquivos do overlay
const registros = [];
const patchesPorRepo = {};
const normalizados = [];
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'northstar-integracao-'));
for (const file of walk(OVERLAY)) {
  const rel = posix(path.relative(OVERLAY, file));
  if (rel === '.base.json' || rel === '.remover.json' || rel.endsWith('/.gitkeep')) continue;
  const [repo, ...resto] = rel.split('/');
  const relRepo = resto.join('/');
  const oficial = path.join(OFICIAL, rel);
  const existe = fs.existsSync(oficial);
  const cat = categoria(rel);
  const destinoPasta = `${cat}/${rel}`;
  // Fim de linha: vários arquivos do overlay foram salvos com CRLF, e o oficial usa LF. Sem normalizar, o
  // patch viraria uma reescrita do arquivo inteiro. A cópia e o patch seguem o fim de linha do oficial.
  let fonte = file;
  if (existe) {
    const atual = fs.readFileSync(file);
    if (!fs.readFileSync(oficial).includes(13) && atual.includes(13)) {
      fonte = path.join(TMP, rel);
      fs.mkdirSync(path.dirname(fonte), { recursive: true });
      fs.writeFileSync(fonte, atual.toString('utf8').replace(/\r\n/g, '\n'));
      normalizados.push(rel);
    }
  }
  copy(fonte, destinoPasta);
  let estado, drift = '', patch = '', marcadas;
  if (!existe) {
    estado = 'novo';
    if (rel in base && base[rel] !== null) drift = 'removido do oficial depois da cópia';
    marcadas = contaNorthstar(fs.readFileSync(file, 'utf8'), false);
    patch = gitDiff(null, file, relRepo);
  } else {
    const hOf = sha(oficial);
    estado = hOf === sha(fonte) ? 'igual ao oficial' : 'alterado';
    if (!(rel in base)) drift = 'base não registrada no .base.json (comparado com o oficial atual)';
    else if (base[rel] === null) drift = 'surgiu no oficial depois da cópia';
    else if (base[rel] !== hOf) drift = 'o oficial mudou depois da cópia';
    if (estado === 'alterado') {
      patch = gitDiff(oficial, fonte, relRepo);
      write(`patches/${rel}.patch`, patch + '\n');
    }
    marcadas = contaNorthstar(patch, true);
  }
  if (patch) (patchesPorRepo[repo] ??= []).push(patch);
  let reaplicar;
  if (estado === 'novo') reaplicar = drift ? 'conferir: ' + drift : 'não: arquivo inteiro';
  else if (estado === 'igual ao oficial') reaplicar = 'não: idêntico ao oficial';
  else if (drift && !drift.startsWith('base não')) reaplicar = `SIM: ${drift}; reaplicar o diff à mão (${marcadas} linha(s) "Northstar")`;
  else reaplicar = `só se o oficial passar de v0.51.0: aplicar o patch; em conflito, reaplicar o diff (${marcadas} linha(s) "Northstar")`;
  registros.push({ categoria: cat, repositorio: REPO_GITHUB[repo], destino: relRepo, pasta: destinoPasta, estado,
    docs: docsDe(rel), linhasNorthstar: marcadas, drift: drift || null, reaplicar,
    patch: estado === 'alterado' ? `patches/${rel}.patch` : null });
}
for (const rel of remover) {
  const [repo, ...resto] = rel.split('/');
  const relRepo = resto.join('/');
  const oficial = path.join(OFICIAL, rel);
  const existe = fs.existsSync(oficial);
  if (existe) (patchesPorRepo[repo] ??= []).push(gitDiff(oficial, null, relRepo));
  registros.push({ categoria: 'removidos', repositorio: REPO_GITHUB[repo], destino: relRepo, pasta: null,
    estado: existe ? 'removido' : 'removido (já não existe no oficial)', docs: ['BASE-CEF.md'], linhasNorthstar: 0,
    drift: null, reaplicar: 'apagar o arquivo no oficial', patch: null });
}
registros.sort((a, b) => a.categoria.localeCompare(b.categoria) || a.repositorio.localeCompare(b.repositorio) || a.destino.localeCompare(b.destino));
for (const [repo, list] of Object.entries(patchesPorRepo)) write(`patches/${repo}.patch`, list.join('\n') + '\n');
copy(path.join(OVERLAY, '.remover.json'), 'patches/remover.json');
fs.rmSync(TMP, { recursive: true, force: true });

// `git apply --check` dos patches combinados, rodado na pasta oficial em modo só-leitura.
const checks = {};
if (CHECK) for (const repo of Object.keys(patchesPorRepo)) {
  const r = spawnSync('git', ['apply', '--check', '--whitespace=nowarn', path.join(OUT, 'patches', `${repo}.patch`)],
    { cwd: path.join(OFICIAL, repo), encoding: 'utf8' });
  checks[repo] = r.status === 0 ? 'ok' : `falhou: ${(r.stderr || '').trim().split('\n').slice(0, 5).join(' | ')}`;
}

// ---------------------------------------------------------------- mod único, fontes próprias e binários
// Decisão do dev (29/11): a pasta leva TODOS os artefatos: o mod único montado completo (com os arquivos de
// terceiros, publicados com autorização dos autores; ver docs/LICENCAS-MOD-UNICO.md), os SWFs, ícones e o
// Wheeler adaptado de mod-src/, as fontes de mod-src-src/, as traduções e o addon do servidor compilado.
// Configuração local, tokens e contas continuam fora (a auditoria abaixo confere).
const MOD = path.resolve(arg('--mod') || path.join(ROOT, 'mod', 'AETHERIUS - NORTHSTAR UI'));
const SCAM = path.resolve(arg('--scam') || 'C:/Code/_deps/northstar-srv/aetherius-server-main/build/dist/server/scam_native.node');
const MOD_DESTINO = 'mod-unico/AETHERIUS - NORTHSTAR UI';
const LOCAL_PROIBIDO = /(^|\/)(skymp5-client-settings\.txt|[^/]*\.local\.json|\.env[^/]*|[^/]*\.bak[^/]*|[^/]*\.log|[^/]*\.pdb)$/i;
const avisos = [];
const modIncluidos = [];
const modExcluidos = [];
// Caminhos locais da máquina de desenvolvimento viram marcadores (dados pessoais fora do repositório público).
const CAMINHO_LOCAL = /[A-Za-z]:[\/]+Users[\/]+[^\/\s'"]+[\/]+orca[\/]+projects[\/]+AetheriusUI_Northstar/g;
const ehTexto = file => { const b = fs.readFileSync(file); return !b.subarray(0, 8192).includes(0) && /\.(md|txt|json|ini|as|patch|cfg|toml|ya?ml)$|LICENSE$/i.test(file); };
const incluiMod = (src, rel) => {
  if (LOCAL_PROIBIDO.test(rel)) { modExcluidos.push([rel, 'configuração local, log, backup ou símbolo de depuração']); return; }
  if (ehTexto(src)) {
    let texto = fs.readFileSync(src, 'utf8');
    // Os .md de mod-src-src descem dois níveis a mais na pasta (Atualizacao…/mod-unico/): corrige os links relativos.
    if (rel.startsWith('mod-src-src/') && rel.endsWith('.md') && texto.includes('](../../')) {
      texto = texto.replace(/\]\(\.\.\/\.\.\//g, '](../../../../');
      write('mod-unico/' + rel, texto.replace(CAMINHO_LOCAL, '<raiz-do-repositorio>'));
      modIncluidos.push(rel);
      return;
    }
    CAMINHO_LOCAL.lastIndex = 0;
    if (CAMINHO_LOCAL.test(texto)) { write('mod-unico/' + rel, texto.replace(CAMINHO_LOCAL, '<raiz-do-repositorio>')); modIncluidos.push(rel); return; }
  }
  copy(src, 'mod-unico/' + rel);
  modIncluidos.push(rel);
};
if (fs.existsSync(MOD)) for (const f of walk(MOD)) incluiMod(f, 'AETHERIUS - NORTHSTAR UI/' + posix(path.relative(MOD, f)));
else avisos.push('mod único montado não encontrado em ' + MOD + ' (rode node tools/build-mod.mjs)');
// A camada Wheeler (79 MB) já está inteira no mod montado; não duplicar. A origem fica em mod-src/ do repositório.
let wheelerArquivos = 0;
for (const f of walk(path.join(ROOT, 'mod-src'))) {
  const rel = posix(path.relative(path.join(ROOT, 'mod-src'), f));
  if (rel.startsWith('Wheeler - Northstar/')) { wheelerArquivos++; continue; }
  incluiMod(f, 'mod-src/' + rel);
}
modExcluidos.push([`mod-src/Wheeler - Northstar/ (${wheelerArquivos} arquivos)`, 'duplicado: a camada Wheeler já está no mod montado (SKSE/Plugins/wheeler.dll, dmenu.dll, wheeler/, dmenu/, DBWR_*_KID.ini); a origem para remontar fica em mod-src/ na raiz do repositório e o patch em mod-src-src/wheeler']);
for (const f of walk(path.join(ROOT, 'mod-src-src'))) incluiMod(f, 'mod-src-src/' + posix(path.relative(path.join(ROOT, 'mod-src-src'), f)));
for (const f of walk(path.join(ROOT, 'i18n'))) incluiMod(f, 'i18n/' + posix(path.relative(path.join(ROOT, 'i18n'), f)));
if (fs.existsSync(SCAM)) copy(SCAM, 'binarios/servidor/scam_native.node');
else avisos.push('scam_native.node não encontrado em ' + SCAM + ' (use --scam <arquivo>)');
for (const t of ['build-mod.mjs', 'mod-version.txt', 'sync-overlay.mjs', 'montar-integracao.mjs', 'integracao-auditoria-permitidos.json']) copy(path.join(ROOT, 'tools', t), `ferramentas/${t}`);
copy(path.join(ROOT, 'tools', 'cef-renderer', 'CMakeLists.txt'), 'skyrim-platform/northstar-cef-renderer/CMakeLists.txt');
if (fs.existsSync(path.join(ROOT, 'mod', 'MANIFEST.md'))) copy(path.join(ROOT, 'mod', 'MANIFEST.md'), 'mod-unico/MANIFEST-ultima-montagem.md');

// Licenças dos repositórios oficiais (os arquivos do overlay são obras derivadas e seguem a mesma licença).
const LICENCAS = [
  ['aetherius-client-main/LICENSE', 'licencas/aetherius-client-GPL-3.0.txt'],
  ['aetherius-server-main/LICENSE', 'licencas/aetherius-server-GPL-3.0.txt'],
  ['aetherius-server-main/server/LICENSE', 'licencas/aetherius-server-server-AGPL-3.0.txt'],
];
for (const [src, dst] of LICENCAS) if (fs.existsSync(path.join(OFICIAL, src))) copy(path.join(OFICIAL, src), dst);

// ---------------------------------------------------------------- textos fixos e guias
for (const f of walk(MODELOS)) copy(f, posix(path.relative(MODELOS, f)));
for (const doc of ['INTEGRACAO.md', 'PROTOCOLO.md']) {
  const src = path.join(ROOT, 'docs', doc);
  // Na raiz da pasta os links relativos para outros docs ganham "../docs/" (os que já começam com ../ servem nos dois lugares).
  if (fs.existsSync(src)) write(doc, fs.readFileSync(src, 'utf8').replace(/\]\((?!https?:|#|\.\.\/|\/|mailto:)([^)\s]+)\)/g, '](../docs/$1)'));
}

// ---------------------------------------------------------------- ARQUIVOS.md / arquivos.json
const linkDoc = d => mdLink(d.replace(/\.md$/, ''), `../docs/${d}`);
const contagem = {};
for (const r of registros) contagem[r.categoria] = (contagem[r.categoria] || 0) + 1;
let md = `# Arquivos da integração\n\nGerado por \`node tools/montar-integracao.mjs\` em ${new Date().toISOString().slice(0, 16).replace('T', ' ')} (UTC).\n` +
  `Base de comparação: \`${posix(OFICIAL)}\` (espelho do GitHub \`main\`, v0.51.0). A mesma tabela, em JSON, está em \`arquivos.json\`.\n\n` +
  '- **Destino:** caminho no repositório oficial (a raiz é a do repositório GitHub).\n' +
  '- **Estado:** `novo` (não existe no oficial), `alterado` (tem patch em `patches/`), `removido` (apagar no oficial).\n' +
  '- **Northstar:** linhas com a palavra "Northstar" no diff (alterados) ou no arquivo (novos). Servem para localizar as mudanças ao reaplicar sobre uma versão mais nova.\n' +
  '- **Reaplicar:** o que fazer se o oficial tiver mudado. Enquanto o oficial for a v0.51.0, basta aplicar o patch combinado do repositório.\n\n';
md += '| Pasta | Arquivos |\n|---|---|\n' + Object.entries(contagem).map(([c, n]) => `| \`${c}/\` | ${n} |`).join('\n') + '\n\n';
if (CHECK) md += '`git apply --check` dos patches combinados contra o oficial: ' + Object.entries(checks).map(([r, s]) => `\`${r}\` ${s}`).join('; ') + '\n\n';
for (const cat of Object.keys(contagem)) {
  md += `## ${cat}\n\n| Repositório | Destino | Estado | Por quê | Northstar | Reaplicar |\n|---|---|---|---|---|---|\n`;
  for (const r of registros.filter(x => x.categoria === cat)) {
    const destino = r.pasta ? mdLink(`\`${r.destino}\``, r.pasta) : `\`${r.destino}\``;
    const estado = r.patch ? mdLink(r.estado, r.patch) : r.estado;
    md += `| ${r.repositorio} | ${destino} | ${estado} | ${r.docs.map(linkDoc).join(', ') || '—'} | ${r.linhasNorthstar} | ${r.reaplicar} |\n`;
  }
  md += '\n';
}
if (normalizados.length) md += `## Fim de linha\n\n${normalizados.length} arquivo(s) do overlay estavam com CRLF e o oficial usa LF. ` +
  'A cópia nesta pasta e o patch usam LF, como o oficial:\n\n' + normalizados.map(r => `- \`${r}\``).join('\n') + '\n';
write('ARQUIVOS.md', md);
write('arquivos.json', JSON.stringify({ geradoEm: new Date().toISOString(), baseOficial: 'GitHub main v0.51.0', checks, arquivos: registros }, null, 2) + '\n');

let modMd = '# Mod único: conteúdo desta pasta\n\nGerado por `node tools/montar-integracao.mjs`. Hashes de cada binário: [`../MANIFESTO.md`](../MANIFESTO.md).\n\n';
const grupos = {};
for (const r of modIncluidos) { const g = r.split('/').slice(0, 2).join('/'); grupos[g] = (grupos[g] || 0) + 1; }
modMd += '## Incluídos\n\n| Pasta | Arquivos |\n|---|---|\n' + Object.entries(grupos).map(([g, n]) => `| \`${g}\` | ${n} |`).join('\n') + '\n\n';
modMd += '## Excluídos\n\n' + (modExcluidos.length ? '| Arquivo | Motivo |\n|---|---|\n' + modExcluidos.map(([f, m]) => `| \`${f}\` | ${m} |`).join('\n')
  : 'Nenhum arquivo de configuração local, log, backup ou símbolo de depuração foi encontrado.') + '\n';
write('mod-unico/CONTEUDO.md', modMd);

// ---------------------------------------------------------------- MANIFESTO dos binários
// Todo arquivo binário da pasta, com SHA-256 e onde instalar. O GitHub recusa arquivos acima de 100 MB.
const LIMITE = 95 * 1024 * 1024;
const BINARIO = /\.(dll|exe|hidden|node|swf|pex|esp|esm|esl|bsa|ba2|ttf|otf|woff2?|dds|png|jpe?g|gif|ico|webp|nif|hkx|tri|wav|xwm|fuz|bik|zip|7z)$/i;
const ICONE = /\.(svg|png|dds|jpe?g|gif|ico|webp)$/i; // muitos: hashes só no JSON
const destinoDe = rel => {
  if (rel.startsWith(MOD_DESTINO + '/')) { const r = rel.slice(MOD_DESTINO.length + 1); return `MO2: \`Mods/AETHERIUS - NORTHSTAR UI/${r}\` (= \`Data/${r}\`)`; }
  if (rel === 'binarios/servidor/scam_native.node') return 'servidor: `runtime/server/scam_native.node` (addon do servidor, no lugar do oficial)';
  if (rel.startsWith('mod-unico/mod-src/')) return 'fonte do mod único; já incluído no mod montado';
  return 'ver o README da pasta';
};
const binarios = [];
let total = 0, maior = 0;
for (const f of walk(OUT)) {
  const rel = posix(path.relative(OUT, f));
  const tam = fs.statSync(f).size;
  total += tam;
  maior = Math.max(maior, tam);
  if (tam > LIMITE) avisos.push(`arquivo acima de 95 MB (limite do GitHub): ${rel} (${(tam / 1048576).toFixed(1)} MiB)`);
  if (BINARIO.test(rel) || (ICONE.test(rel) && rel.startsWith('mod-unico/'))) binarios.push({ rel, tam, sha: sha(f), destino: destinoDe(rel) });
}
const PRINCIPAIS = [
  [`${MOD_DESTINO}/SKSE/Plugins/AetheriusUIBridge.dll`, 'bridge SKSE da Northstar (host CEF, profissões, ficha, mapa, SkyUI settings)'],
  [`${MOD_DESTINO}/Platform/Distribution/RuntimeDependencies/SkyrimPlatformCEF.exe.hidden`, 'renderer CEF recompilado (uint32, isolamento dos iframes)'],
  [`${MOD_DESTINO}/Platform/Plugins/skymp5-client.js`, 'cliente skymp5 da Northstar (webpack)'],
  ['binarios/servidor/scam_native.node', 'addon C++ do servidor com as guardas de inventário (`ActionListener.cpp` do overlay)'],
  [`${MOD_DESTINO}/SKSE/Plugins/wheeler.dll`, 'Wheeler adaptado (patch em `mod-unico/mod-src-src/wheeler`)'],
  [`${MOD_DESTINO}/SKSE/Plugins/dmenu.dll`, 'dMenu (dependência do Wheeler)'],
  [`${MOD_DESTINO}/Interface/tweenmenu.swf`, 'Tween Menu com os quadros `aetherius_*` (botões do TAB)'],
  [`${MOD_DESTINO}/Interface/resources/faction_icons.swf`, 'ícones de facção Aetherius no Character Menu'],
  [`${MOD_DESTINO}/Interface/lvlWidget.swf`, 'losango de nível da classe (fonte: `mod-unico/mod-src-src/stb-widget/lvlWidget.as`)'],
];
const versaoMod = fs.existsSync(path.join(ROOT, 'tools', 'mod-version.txt')) ? fs.readFileSync(path.join(ROOT, 'tools', 'mod-version.txt'), 'utf8').trim() : '?';
let man = `# MANIFESTO dos binários\n\nGerado por \`node tools/montar-integracao.mjs\` em ${new Date().toISOString().slice(0, 16).replace('T', ' ')} (UTC). ` +
  'SHA-256 de cada binário da pasta e onde instalar. Lista completa em `manifesto-binarios.json`; o mod único também traz o próprio `northstar-manifest.json` (todos os arquivos).\n\n' +
  `- Mod único: versão ${versaoMod}. Tamanho da pasta: ${(total / 1048576).toFixed(1)} MiB; maior arquivo: ${(maior / 1048576).toFixed(1)} MiB (o GitHub recusa arquivos acima de 100 MB).\n` +
  '- **Não alterados pela Northstar** (continuam os do mod oficial `AETHERIUS - SKYRIM PLATFORM CEF`): `SkyrimPlatform.dll`, `SkyrimPlatformImpl.dll` e as DLLs do CEF. A tentativa de recompilar a `SkyrimPlatformImpl.dll` causou crash e foi revertida; ela não vai na pasta.\n\n' +
  '## Principais\n\n| Arquivo | O que é | Bytes | SHA-256 | Onde instalar |\n|---|---|---:|---|---|\n';
for (const [rel, oque] of PRINCIPAIS) {
  const p = path.join(OUT, rel);
  if (!fs.existsSync(p)) { avisos.push('binário principal ausente: ' + rel); man += `| \`${rel}\` | ${oque} | — | **AUSENTE** | — |\n`; continue; }
  man += `| \`${rel}\` | ${oque} | ${fs.statSync(p).size} | \`${sha(p)}\` | ${destinoDe(rel)} |\n`;
}
man += '\n## Todos os binários (ícones e texturas só no JSON)\n\n| Arquivo | Bytes | SHA-256 | Onde instalar |\n|---|---:|---|---|\n' +
  binarios.filter(b => !ICONE.test(b.rel)).map(b => `| \`${b.rel}\` | ${b.tam} | \`${b.sha}\` | ${b.destino} |`).join('\n') +
  `\n\nÍcones e texturas (SVG, PNG, DDS etc.): ${binarios.filter(b => ICONE.test(b.rel)).length} arquivos, com SHA-256 em \`manifesto-binarios.json\`.\n`;
write('MANIFESTO.md', man);
write('manifesto-binarios.json', JSON.stringify(binarios, null, 2) + '\n');

// ---------------------------------------------------------------- auditoria de segredos
const EXCLUIR_NOME = /(\.local\.json|\.env(\..*)?|\.pem|\.key|\.pfx|\.p12|id_rsa.*)$/i;
const ALTO = [
  ['atribuição de segredo', /(password|passwd|pwd|secret|api[_-]?key|token|senha)["']?\s*[:=]\s*["'][^"'\s]{8,}["']/i],
  ['string de conexão com senha', /(postgres(ql)?|mysql|mongodb(\+srv)?|redis):\/\/[^\s'"/]*:[^\s'"@/]+@/i],
  ['chave privada', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['token de serviço', /\b(ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{20,}|\bsk-[A-Za-z0-9]{20,}|\bxox[abp]-[A-Za-z0-9-]{10,}|\bAKIA[0-9A-Z]{16}\b/],
  ['e-mail', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/],
  ['IP não local', /\b(?!(?:127|10|0)\.)(?!192\.168\.)(?!172\.(?:1[6-9]|2\d|3[01])\.)(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\b/],
  ['caminho de usuário', /[A-Za-z]:[\\/]+Users[\\/]+(?!Public)[^\\/\s'"]+/i],
];
const MENCOES = /password|secret|token|senha|\.local\.json/gi;
const GENERICO = /noreply@anthropic\.com|@example\.(com|org)|@users\.noreply\.github\.com/;
// Números de versão com 4 partes (1.6.1170.0, células de tabela de versões) não são IPs.
const ehVersao = linha => /(version|versão|v)\s*[:=]?\s*["']?\d+\.\d+\.\d+\.\d+|\d+\.\d+\.\d+\.\d+["']?\s*\)?\s*(;|,)?\s*(\/\/.*)?$/i.test(linha) ||
  /SKSE|runtime|REL::Version|Version\{|\bversion\b|\|\s*\d+(\.\d+){3}\w*\s*\|/i.test(linha);
const altos = [];
let mencoes = 0;
const porArquivo = {};
for (const f of walk(OUT)) {
  const rel = posix(path.relative(OUT, f));
  // A própria lista de exceções repete os trechos aceitos.
  if (rel.startsWith('licencas/') || rel === 'AUDITORIA.md' || rel === 'ferramentas/integracao-auditoria-permitidos.json' || rel === 'AUDITORIA-SEGREDOS-E-LICENCAS.md') continue;
  if (EXCLUIR_NOME.test(rel)) { altos.push({ rel, linha: 0, tipo: 'arquivo proibido', texto: rel }); continue; }
  const bytes = fs.readFileSync(f);
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  if (BINARIO.test(rel) || (!utf16 && bytes.subarray(0, 8192).includes(0))) continue; // binário: vai para o MANIFESTO
  const texto = utf16 ? bytes.subarray(2).toString('utf16le') : bytes.toString('utf8');
  texto.split('\n').forEach((l, i) => {
    const m = l.match(MENCOES);
    if (m) { mencoes += m.length; porArquivo[rel] = (porArquivo[rel] || 0) + m.length; }
    for (const [tipo, re] of ALTO) {
      if (!re.test(l)) continue;
      if (tipo === 'e-mail' && GENERICO.test(l)) continue;
      if (tipo === 'e-mail' && /@[\w-]+\.(js|ts|cjs|mjs|json|css|html|md|cpp|h|txt|swf|dll|esp|esm)\b|@\d|@types\/|@[a-z-]+\/[a-z-]+/i.test(l) && !/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.(com|net|org|br|io|dev)\b/i.test(l)) continue;
      if (tipo === 'IP não local' && ehVersao(l)) continue;
      altos.push({ rel, linha: i + 1, tipo, texto: l.trim().slice(0, 160) });
    }
  });
}
const PERMITIDOS = fs.existsSync(path.join(MODELOS, '..', 'integracao-auditoria-permitidos.json'))
  ? JSON.parse(fs.readFileSync(path.join(MODELOS, '..', 'integracao-auditoria-permitidos.json'), 'utf8')) : [];
const permitido = a => PERMITIDOS.find(p => a.rel.endsWith(p.arquivo) && a.texto.includes(p.contem));
const pendentes = altos.filter(a => !permitido(a));
let aud = '# Auditoria de segredos (gerada)\n\nGerada por `node tools/montar-integracao.mjs` a cada montagem. A auditoria revisada à mão, com o que foi excluído e por quê, está em [`AUDITORIA-SEGREDOS-E-LICENCAS.md`](AUDITORIA-SEGREDOS-E-LICENCAS.md).\n\n';
aud += `- Arquivos varridos: ${[...walk(OUT)].length}\n- Menções às palavras \`password|secret|token|senha|.local.json\` (nomes de variáveis, campos e textos; revisadas): ${mencoes} em ${Object.keys(porArquivo).length} arquivo(s)\n`;
aud += `- Achados de alto risco: ${altos.length}; aceitos na lista revisada (\`tools/integracao-auditoria-permitidos.json\`): ${altos.length - pendentes.length}; **pendentes: ${pendentes.length}**\n\n`;
if (altos.length) aud += '| Arquivo | Linha | Tipo | Trecho | Situação |\n|---|---|---|---|---|\n' + altos.map(a => {
  const p = permitido(a);
  return `| \`${a.rel}\` | ${a.linha} | ${a.tipo} | \`${a.texto.replace(/\|/g, '\\|').replace(/`/g, "'")}\` | ${p ? 'aceito: ' + p.motivo : '**PENDENTE**'} |`;
}).join('\n') + '\n';
aud += '\n## Menções por arquivo\n\n' + Object.entries(porArquivo).sort((a, b) => b[1] - a[1]).map(([f, n]) => `- \`${f}\`: ${n}`).join('\n') + '\n';
write('AUDITORIA.md', aud);

const resumo = Object.entries(contagem).map(([c, n]) => `${c} ${n}`).join(', ');
console.log(`pasta: ${OUT} (${(total / 1048576).toFixed(1)} MiB; maior arquivo ${(maior / 1048576).toFixed(1)} MiB)\narquivos do overlay: ${resumo}\n` +
  `fim de linha CRLF→LF: ${normalizados.length}\nmod único e fontes: ${modIncluidos.length} incluídos, ${modExcluidos.length} excluídos\nbinários no MANIFESTO: ${binarios.length}`);
for (const a of avisos) console.log('AVISO: ' + a);
if (CHECK) for (const [r, s] of Object.entries(checks)) console.log(`git apply --check ${r}: ${s}`);
console.log(`auditoria: ${altos.length} achado(s) de alto risco, ${pendentes.length} pendente(s)`);
if (pendentes.length) { for (const a of pendentes) console.log(`  PENDENTE ${a.tipo}: ${a.rel}:${a.linha} ${a.texto}`); process.exitCode = 1; }
