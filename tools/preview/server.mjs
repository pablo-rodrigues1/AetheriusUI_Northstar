#!/usr/bin/env node
// Servidor de preview dos menus CEF sem abrir o jogo.
//   node tools/preview/server.mjs [porta=8770]
//   http://127.0.0.1:8770/preview/?module=class              (overlay da Northstar sobre o oficial)
//   http://127.0.0.1:8770/preview/?module=class&base=oficial (só o oficial, para comparar)
// /ui/<caminho> serve client/ui-core/<caminho>; /oficial/ui/<caminho> ignora o overlay.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OFICIAL = process.env.AETHERIUS_OFICIAL || 'C:\\Code\\Aetherius - OFICIAL';
const UI_OVERLAY = path.join(ROOT, 'overlay', 'aetherius-client-main', 'client', 'ui-core');
const UI_OFICIAL = path.join(OFICIAL, 'aetherius-client-main', 'client', 'ui-core');
const PREVIEW = path.join(ROOT, 'tools', 'preview');
const PORT = Number(process.argv[2]) || 8770;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.webp': 'image/webp', '.jpg': 'image/jpeg' };

function resolve(urlPath) {
  const rel = decodeURIComponent(urlPath).replace(/^\/+/, '');
  const inside = (base, p) => { const full = path.resolve(base, p); return full.startsWith(base) ? full : null; };
  if (rel === 'preview' || rel.startsWith('preview/')) return [inside(PREVIEW, rel.slice(8) || 'index.html')];
  if (rel.startsWith('client/')) return [inside(path.join(ROOT, 'overlay', 'aetherius-client-main', 'client'), rel.slice(7)), inside(path.join(OFICIAL, 'aetherius-client-main', 'client'), rel.slice(7))];
  if (rel.startsWith('oficial-client/')) return [inside(path.join(OFICIAL, 'aetherius-client-main', 'client'), rel.slice(15))];
  if (rel.startsWith('oficial/ui/')) return [inside(UI_OFICIAL, rel.slice(11))];
  if (rel.startsWith('ui/')) return [inside(UI_OVERLAY, rel.slice(3)), inside(UI_OFICIAL, rel.slice(3))];
  return [];
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = resolve(url.pathname).find(f => f && fs.existsSync(f) && fs.statSync(f).isFile());
  if (!file) { res.writeHead(404); res.end('não encontrado: ' + url.pathname); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`preview em http://127.0.0.1:${PORT}/preview/?module=class`));
