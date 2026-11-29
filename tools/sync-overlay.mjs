#!/usr/bin/env node
// Overlay da Northstar sobre os repositórios oficiais (somente leitura).
//   node tools/sync-overlay.mjs copy <repo>/<caminho>   copia do oficial para overlay/ e registra o hash base
//   node tools/sync-overlay.mjs status                  lista arquivos do overlay e avisa drift do oficial
//   node tools/sync-overlay.mjs aceitar <repo>/<caminho> drift revisado: a versão atual do oficial vira a base
//                                                        (o que precisava vir dela já foi trazido à mão)
//   node tools/sync-overlay.mjs aplicar <repo> <destino>  cópia de build: oficial + overlay, sem os arquivos de
//                                                        overlay/.remover.json (nunca aponte para o oficial)
// Variável AETHERIUS_OFICIAL sobrescreve a pasta oficial.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OVERLAY = path.join(ROOT, 'overlay');
const BASE_FILE = path.join(OVERLAY, '.base.json');
const REMOVE_FILE = path.join(OVERLAY, '.remover.json'); // arquivos do oficial que a Northstar apaga
const OFICIAL = process.env.AETHERIUS_OFICIAL || 'C:\\Code\\Aetherius - OFICIAL';
const REPOS = ['aetherius-server-main', 'aetherius-client-main', 'aetherius-launcher-main'];

const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const loadBase = () => (fs.existsSync(BASE_FILE) ? JSON.parse(fs.readFileSync(BASE_FILE, 'utf8')) : {});
const saveBase = base => fs.writeFileSync(BASE_FILE, JSON.stringify(base, null, 2) + '\n');

function copy(rel) {
  rel = rel.replace(/\\/g, '/');
  if (!REPOS.includes(rel.split('/')[0])) throw new Error(`caminho deve começar com: ${REPOS.join(', ')}`);
  const src = path.join(OFICIAL, rel);
  const dst = path.join(OVERLAY, rel);
  const base = loadBase();
  if (fs.existsSync(dst)) throw new Error(`já existe no overlay: ${rel}`);
  if (fs.existsSync(src)) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    base[rel] = hash(src);
  } else {
    base[rel] = null; // arquivo novo, inexistente no oficial
  }
  saveBase(base);
  console.log(`${base[rel] ? 'copiado' : 'registrado como novo'}: ${rel}`);
}

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name !== '.gitkeep' && p !== BASE_FILE && p !== REMOVE_FILE) yield p;
  }
}

function status() {
  const base = loadBase();
  let drift = 0;
  for (const file of walk(OVERLAY)) {
    const rel = path.relative(OVERLAY, file).replace(/\\/g, '/');
    const src = path.join(OFICIAL, rel);
    let state;
    if (!(rel in base)) state = 'SEM BASE (use copy)';
    else if (base[rel] === null) state = fs.existsSync(src) ? 'DRIFT: surgiu no oficial' : 'novo';
    else if (!fs.existsSync(src)) state = 'DRIFT: removido do oficial';
    else if (hash(src) !== base[rel]) state = 'DRIFT: oficial mudou';
    else state = hash(file) === base[rel] ? 'igual ao oficial' : 'alterado';
    if (state.startsWith('DRIFT') || state.startsWith('SEM')) drift++;
    console.log(`${state.padEnd(28)} ${rel}`);
  }
  const removed = fs.existsSync(REMOVE_FILE) ? JSON.parse(fs.readFileSync(REMOVE_FILE, 'utf8')) : [];
  for (const rel of removed) console.log(`${(fs.existsSync(path.join(OFICIAL, rel)) ? 'removido' : 'removido (já sumiu do oficial)').padEnd(28)} ${rel}`);
  if (drift) { console.log(`\n${drift} arquivo(s) exigem atenção.`); process.exitCode = 1; }
}

function accept(rel) {
  rel = rel.replace(/\\/g, '/');
  const base = loadBase();
  if (!(rel in base)) throw new Error(`não está no overlay: ${rel}`);
  const src = path.join(OFICIAL, rel);
  // Sumiu do oficial: passa a contar como arquivo novo da Northstar.
  base[rel] = fs.existsSync(src) ? hash(src) : null;
  saveBase(base);
  console.log(`aceito: ${rel}`);
}

function apply(repo, dest) {
  if (!REPOS.includes(repo) || !dest) throw new Error('uso: aplicar <repo> <destino>');
  dest = path.resolve(dest);
  if (dest.toLowerCase().startsWith(path.resolve(OFICIAL).toLowerCase())) throw new Error('destino não pode ficar no oficial');
  fs.cpSync(path.join(OFICIAL, repo), dest, { recursive: true, filter: src => !/[\/](node_modules|\.git)$/.test(src) });
  const prefix = repo + '/';
  let n = 0;
  for (const file of walk(path.join(OVERLAY, repo))) {
    const rel = path.relative(path.join(OVERLAY, repo), file);
    fs.mkdirSync(path.dirname(path.join(dest, rel)), { recursive: true });
    fs.copyFileSync(file, path.join(dest, rel));
    n++;
  }
  const removed = fs.existsSync(REMOVE_FILE) ? JSON.parse(fs.readFileSync(REMOVE_FILE, 'utf8')) : [];
  for (const rel of removed.filter(r => r.startsWith(prefix))) fs.rmSync(path.join(dest, rel.slice(prefix.length)), { force: true });
  console.log(`aplicado em ${dest}: ${n} arquivo(s) do overlay, ${removed.filter(r => r.startsWith(prefix)).length} removido(s)`);
}

const [cmd, arg, arg2] = process.argv.slice(2);
try {
  if (cmd === 'copy' && arg) copy(arg);
  else if (cmd === 'status') status();
  else if (cmd === 'aceitar' && arg) accept(arg);
  else if (cmd === 'aplicar' && arg) apply(arg, arg2);
  else console.log('uso: sync-overlay.mjs copy <repo>/<caminho> | status | aceitar <repo>/<caminho> | aplicar <repo> <destino>');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
