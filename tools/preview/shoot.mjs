#!/usr/bin/env node
// Gera screenshots dos menus CEF (Northstar e oficial, lado a lado) sem abrir o jogo.
//   node tools/preview/shoot.mjs [saida=preview-out] [modulo ...]
// Sobe o servidor de preview, abre cada módulo num Chrome headless e grava <modulo>-northstar.png e
// <modulo>-oficial.png. Os dados de cada módulo vêm de tools/preview/fixtures.js.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
const [outArg, ...mods] = process.argv.slice(2);
const out = path.resolve(outArg || 'preview-out');
const modules = mods.length ? mods : Object.keys(await import('./fixtures.js'));
const PORT = 8771;
const SIZE = /^\d{3,4},\d{3,4}$/.test(process.env.PREVIEW_SIZE || '') ? process.env.PREVIEW_SIZE : '1600,900';
const profiles = [];

fs.mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, [path.join(HERE, 'server.mjs'), String(PORT)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
try {
  for (const mod of modules) {
    for (const [name, extra] of [['northstar', ''], ['oficial', '&base=oficial']]) {
      const file = path.join(out, `${mod}-${name}.png`);
      const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'northstar-preview-'));
      profiles.push(profile);
      fs.rmSync(file, { force: true });
      execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--user-data-dir=' + profile, '--hide-scrollbars', '--window-size=' + SIZE,
        '--virtual-time-budget=4000', `--screenshot=${file}`, `http://127.0.0.1:${PORT}/preview/?module=${mod}${extra}`], { stdio: 'ignore' });
      for (let i = 0; i < 150 && !fs.existsSync(file); i++) await new Promise(r => setTimeout(r, 100));
      if (!fs.existsSync(file)) throw new Error('Screenshot não criado: ' + file);
      console.log(file);
    }
  }
} finally {
  server.kill();
  await new Promise(r => setTimeout(r, 2000));
  for (const profile of profiles) {
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
    catch { console.warn('Perfil temporário ainda em uso: ' + profile); }
  }
}





