#!/usr/bin/env node
// Troca o verde Aetherius (tema 2) pelo destaque monocromático do Norden UI em arquivos do overlay.
//   node tools/norden-recolor.mjs <arquivo> [...]
// Hex do verde → #e6e6e6 (destaque) ou #ffffff (destaque forte); rgba do verde mantém o alfa.
// O creme do tema 2 (texto #f2ede4 e fios rgba(242,237,228)) vira o cinza-claro/branco do Norden.
import fs from 'node:fs';

const HEX = { '4fc787': 'e6e6e6', '5fd197': 'e6e6e6', '69cf99': 'e6e6e6', '78dda1': 'e6e6e6', '8fd08f': 'e6e6e6', '8ec5a3': 'e6e6e6', '91c5a4': 'e6e6e6', '8b968d': '8f8f8f', '7fe0ad': 'ffffff',
  'f2ede4': 'dedede', 'f6f1e4': 'dedede', 'f2eee4': 'dedede' };
const CREAM = /rgba\(\s*242\s*,\s*237\s*,\s*228\s*,/gi;
const RGB = /rgba\(\s*(79\s*,\s*199\s*,\s*135|95\s*,\s*209\s*,\s*151|105\s*,\s*207\s*,\s*153|120\s*,\s*221\s*,\s*161|142\s*,\s*197\s*,\s*163)\s*,/gi;

for (const file of process.argv.slice(2)) {
  // Sobrenatural conserva a paleta do módulo oficial por decisão do desenvolvedor.
  if (/(?:^|[\\/])modules[\\/]supernatural(?:[\\/]|$)/i.test(file)) {
    console.log(`skip (paleta oficial) ${file}`);
    continue;
  }
  const before = fs.readFileSync(file, 'utf8');
  let n = 0;
  const after = before
    // Também #rrggbbaa (alfa no fim), que o tema usa em fundos translúcidos; o alfa é mantido.
    .replace(new RegExp('#(' + Object.keys(HEX).join('|') + ')((?:[0-9a-f]{2})?)\\b', 'gi'), (m, h, a) => { n++; return '#' + HEX[h.toLowerCase()] + a; })
    .replace(RGB, () => { n++; return 'rgba(230, 230, 230,'; })
    .replace(CREAM, () => { n++; return 'rgba(255, 255, 255,'; });
  if (n) fs.writeFileSync(file, after);
  console.log(`${String(n).padStart(3)} ${file}`);
}
