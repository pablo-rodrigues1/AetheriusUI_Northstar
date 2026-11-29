#!/usr/bin/env node
// Gera (ou atualiza) a lista de TODOS os itens do catálogo das profissões que não têm receita nativa
// (COBJ) no load order. A bridge cria essas receitas em memória para o menu de criação do jogo.
// O mesmo arquivo é a configuração: ITEM_AND_RECIPE_ENABLED = false tira o item e a receita do jogo
// (menu nativo, oficina e servidor). Basta editar o JSON e reiniciar o servidor; nada é recompilado.
//   node tools/gerar-receitas-sem-cobj.mjs
// Ao gerar de novo, os valores de ITEM_AND_RECIPE_ENABLED já editados são preservados.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OFICIAL = process.env.AETHERIUS_OFICIAL || 'C:\\Code\\Aetherius - OFICIAL';
const REL = 'aetherius-server-main/server/gameplay/professions/config';
const SRC = path.join(OFICIAL, REL, 'catalogo-itens');
const OVERLAY_SRC = path.join(ROOT, 'overlay', REL, 'catalogo-itens');
const OUT = path.join(ROOT, 'overlay', REL, 'receitas-sem-cobj.json');
const RANKS = ['Novato', 'Aprendiz', 'Adepto', 'Especialista', 'Mestre'];

const previous = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { itens: [] };
const kept = new Map((previous.itens || []).map(i => [i.recipeId, i.ITEM_AND_RECIPE_ENABLED]));

const itens = [];
for (const file of fs.readdirSync(SRC).filter(f => f.endsWith('.json') && !f.startsWith('_')).sort()) {
  const overlayFile = path.join(OVERLAY_SRC, file);
  const doc = JSON.parse(fs.readFileSync(fs.existsSync(overlayFile) ? overlayFile : path.join(SRC, file), 'utf8'));
  for (const r of doc.recipes || []) {
    if (r.inputsSource === 'vanilla-cobj') continue;
    itens.push({
      recipeId: r.recipeId,
      ITEM_AND_RECIPE_ENABLED: kept.has(r.recipeId) ? kept.get(r.recipeId) !== false : r.enabled !== false,
      profissao: doc.professionLabel || doc.profession,
      grau: doc.rankLabel || r.requiredRank,
      nome: r.displayName,
      item: r.output?.editorId || null,
      itemFormKey: r.output?.stableFormKey || null,
      estacao: r.station?.editorId || null,
      origemDosMateriais: r.inputsSource || null,
      materiais: (r.inputs || []).map(i => `${i.count}x ${i.editorId || i.itemKey}`),
      ...(r.enabled === false ? { desativadoNoCatalogo: r.disabledReason || true } : {}),
      // Sem materiais ou sem estação, a receita não pode existir no menu nativo nem na oficina.
      ...(!r.station?.stableFormKey || !(r.inputs || []).length ? { semReceitaPossivel: true } : {}),
    });
  }
}
itens.sort((a, b) => a.profissao.localeCompare(b.profissao) || RANKS.indexOf(a.grau) - RANKS.indexOf(b.grau) || a.recipeId.localeCompare(b.recipeId));

const resumo = {};
for (const i of itens) {
  const k = resumo[i.profissao] ||= { total: 0, ativos: 0, desativados: 0, semReceitaPossivel: 0 };
  k.total++;
  i.ITEM_AND_RECIPE_ENABLED ? k.ativos++ : k.desativados++;
  if (i.semReceitaPossivel) k.semReceitaPossivel++;
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({
  schemaVersion: 1,
  descricao: 'Itens do catálogo das profissões SEM receita nativa (COBJ). A AetheriusUIBridge cria a receita em memória. ' +
    'Para tirar um item e a receita do jogo, mude ITEM_AND_RECIPE_ENABLED para false e reinicie o servidor (sem recompilar). ' +
    'Gerado por tools/gerar-receitas-sem-cobj.mjs; edições de ITEM_AND_RECIPE_ENABLED são preservadas ao gerar de novo.',
  geradoEm: new Date().toISOString(),
  resumo,
  itens,
}, null, 2) + '\n');
console.log(`${itens.length} itens sem receita nativa → ${OUT}`);
for (const [p, r] of Object.entries(resumo)) console.log(`  ${p}: ${r.total} (ativos ${r.ativos}, desativados ${r.desativados}, sem receita possível ${r.semReceitaPossivel})`);
