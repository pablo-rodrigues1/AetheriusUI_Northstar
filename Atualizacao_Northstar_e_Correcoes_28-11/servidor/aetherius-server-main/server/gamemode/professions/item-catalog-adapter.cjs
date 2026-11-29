'use strict';
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

const RANKS = ['novice', 'apprentice', 'adept', 'expert', 'master'];
const PROFESSION_FILES = Object.freeze({
  blacksmith: 'Ferreiro',
  tanner: 'Curtidor',
  tailor: 'Alfaiate',
  artificer: 'Artifice',
  cook: 'Cozinheiro',
});
const TIER_FILES = Object.freeze({
  novice: 'Novato',
  apprentice: 'Aprendiz',
  adept: 'Adepto',
  expert: 'Especialista',
  master: 'Mestre',
});

/**
 * Maps an item from config/catalogo-itens/ to a valid policy catalogTag declared in
 * CRAFTING_WORKFLOWS[profession].rankUnlockTags (src/domain/profession-workflows.ts).
 */
function mapPolicyCatalogTag(row) {
  const profession = row.profession;
  const rank = row.requiredRank;
  const kind = row.itemKind;
  const slot = row.slot;
  const family = row.family;
  const hasGuild = Array.isArray(row.requiredMemberships) && row.requiredMemberships.length > 0;
  const label = `${row.displayName || ''} ${row.output?.editorId || ''}`;

  if (profession === 'blacksmith') {
    if (rank === 'novice') {
      if (kind === 'ammunition') return { catalogTag: 'blacksmith.iron-arrows' };
      if (kind === 'tool' || slot === 'pickaxe') return { catalogTag: 'blacksmith.iron-pickaxe' };
      if (kind === 'maintenance-kit') return { catalogTag: 'blacksmith.iron-maintenance-kit' };
      return { catalogTag: 'blacksmith.iron-equipment' };
    }
    if (rank === 'apprentice') {
      if (hasGuild) return { catalogTag: 'blacksmith.guild-heavy-armor' };
      return { catalogTag: kind === 'ammunition' ? 'blacksmith.iron-arrows' : 'blacksmith.iron-equipment' };
    }
    if (rank === 'adept') {
      if (kind === 'ammunition') return { catalogTag: 'blacksmith.steel-arrows' };
      if (kind === 'maintenance-kit') return { catalogTag: 'blacksmith.steel-maintenance-kit' };
      return { catalogTag: 'blacksmith.steel-equipment' };
    }
    if (rank === 'expert') {
      return { catalogTag: kind === 'maintenance-kit' ? 'blacksmith.steel-plate-maintenance-kit' : 'blacksmith.steel-plate-equipment' };
    }
    if (kind === 'ammunition') return { catalogTag: 'blacksmith.cultural-arrows' };
    if (kind === 'maintenance-kit') return { catalogTag: 'blacksmith.cultural-maintenance-kit' };
    if (family === 'dwemer') return { catalogTag: 'blacksmith.dwemer-equipment' };
    if (family === 'orcish') return { catalogTag: 'blacksmith.orcish-equipment' };
    return { catalogTag: 'blacksmith.nordic-equipment' };
  }

  if (profession === 'tanner') {
    if (rank === 'novice') {
      if (kind === 'processing') return { catalogTag: 'tanner.leather-processing' };
      if (kind === 'maintenance-kit') return { catalogTag: 'tanner.animal-hide-maintenance-kit' };
      return { catalogTag: 'tanner.animal-hide-equipment' };
    }
    if (rank === 'apprentice') {
      return { catalogTag: hasGuild ? 'tanner.guild-light-armor' : 'tanner.animal-hide-equipment' };
    }
    if (rank === 'adept') {
      return { catalogTag: kind === 'maintenance-kit' ? 'tanner.leather-maintenance-kit' : 'tanner.leather-equipment' };
    }
    if (rank === 'expert') {
      if (kind === 'ammunition') return { catalogTag: 'tanner.elven-arrows' };
      if (kind === 'maintenance-kit') return { catalogTag: 'tanner.elven-maintenance-kit' };
      return { catalogTag: 'tanner.elven-equipment' };
    }
    if (family === 'dwemer') return { catalogTag: 'tanner.dwemer-equipment' };
    if (family === 'orcish') return { catalogTag: 'tanner.orcish-equipment' };
    return { catalogTag: 'tanner.nordic-equipment' };
  }

  if (profession === 'tailor') {
    if (rank === 'novice') return { catalogTag: 'tailor.common-clothes' };
    if (rank === 'apprentice') {
      if (hasGuild) return { catalogTag: 'tailor.guild-clothes' };
      if (slot === 'cloak') return { catalogTag: 'tailor.cloaks' };
      if (/hood|capuz|cowl|hat|chap[eé]u/i.test(label)) return { catalogTag: 'tailor.hoods' };
      return { catalogTag: 'tailor.fur-accessories' };
    }
    if (rank === 'adept') return { catalogTag: 'tailor.elaborate-clothes' };
    if (rank === 'expert') return { catalogTag: 'tailor.noble-clothes' };
    return { catalogTag: 'tailor.masterwork-clothes' };
  }

  if (profession === 'artificer') {
    if (rank === 'novice') {
      if (kind === 'torch') return { catalogTag: 'artificer.torches' };
      if (kind === 'mask-bandana') return { catalogTag: 'artificer.bandanas-masks' };
      if (kind === 'bag') return { catalogTag: 'artificer.satchels' };
      if (/lantern/i.test(`${kind || ''} ${slot || ''} ${label}`)) return { catalogTag: 'artificer.lanterns' };
      return { catalogTag: 'artificer.hoes' };
    }
    if (rank === 'apprentice') {
      return { catalogTag: kind === 'backpack' || slot === 'backpack' ? 'artificer.backpacks' : 'artificer.rings' };
    }
    if (rank === 'adept') {
      return { catalogTag: slot === 'insignia' ? 'artificer.heraldry-insignia' : 'artificer.necklaces-amulets' };
    }
    if (rank === 'expert') return { catalogTag: 'artificer.tiaras' };
    return { catalogTag: 'artificer.masterwork-utility' };
  }

  // cook
  const isBeverage = kind === 'beverage';
  if (rank === 'novice') return { catalogTag: isBeverage ? 'cook.simple-ferments' : 'cook.simple-meals' };
  if (rank === 'apprentice') {
    if (!isBeverage) return { catalogTag: 'cook.vegetable-stews' };
    return { catalogTag: /mead|hidromel/i.test(label) ? 'cook.hydromel' : 'cook.wine' };
  }
  if (rank === 'adept') return { catalogTag: isBeverage ? 'cook.distillates' : 'cook.meat-stews' };
  if (rank === 'expert') return { catalogTag: isBeverage ? 'cook.aged-drinks' : 'cook.other-culinary' };
  if (row.catalogTag === 'cook.skooma-illegal' || row.catalogTag === 'cook.skooma' || /skooma/i.test(label)) {
    return { catalogTag: 'cook.skooma', contentTag: 'cook.skooma' };
  }
  return { catalogTag: 'cook.rare-recipes' };
}

/**
 * Computes workshop UI filter group, label and crafting rhythm profile for a catalog entry.
 */
function mapUiCategory(row) {
  const profession = row.profession;
  const kind = row.itemKind;
  const slot = row.slot;
  const craftingProfile = slot === 'body' || slot === 'shield' ? 'large' : 'small';

  if (profession === 'blacksmith') {
    if (kind === 'maintenance-kit') return { recipeCategory: 'kit', categoryGroup: 'kits', categoryLabel: 'Consumível', craftingProfile };
    if (kind === 'tool') return { recipeCategory: 'tool', categoryGroup: 'tools', categoryLabel: 'Ferramenta', craftingProfile };
    if (kind === 'ammunition') return { recipeCategory: 'ammunition', categoryGroup: 'weapons', categoryLabel: 'Munição', craftingProfile };
    if (kind === 'weapon') return { recipeCategory: 'equipment', categoryGroup: 'weapons', categoryLabel: 'Arma', craftingProfile };
    if (kind === 'hardware') return { recipeCategory: 'heavy-armor', categoryGroup: 'tools', categoryLabel: 'Ferragem', craftingProfile };
    if (kind === 'shield') return { recipeCategory: 'heavy-armor', categoryGroup: 'armor', categoryLabel: 'Escudo', craftingProfile };
    return { recipeCategory: 'heavy-armor', categoryGroup: 'armor', categoryLabel: 'Armadura Pesada', craftingProfile };
  }

  if (profession === 'tanner') {
    if (kind === 'processing') return { recipeCategory: 'material-processing', categoryGroup: 'processing', categoryLabel: 'Processamento de Material', craftingProfile, tannerCraftingProfile: craftingProfile };
    if (kind === 'maintenance-kit') return { recipeCategory: 'kit', categoryGroup: 'kits', categoryLabel: 'Consumível', craftingProfile, tannerCraftingProfile: craftingProfile };
    if (kind === 'ammunition') return { recipeCategory: 'equipment', categoryGroup: 'accessories', categoryLabel: 'Munição', craftingProfile, tannerCraftingProfile: craftingProfile };
    if (kind === 'shield') return { recipeCategory: 'equipment', categoryGroup: 'armor', categoryLabel: 'Escudo', craftingProfile, tannerCraftingProfile: craftingProfile };
    return { recipeCategory: 'equipment', categoryGroup: 'armor', categoryLabel: 'Armadura Leve', craftingProfile, tannerCraftingProfile: craftingProfile };
  }

  if (profession === 'tailor') {
    if (kind === 'accessory') return { recipeCategory: 'fur-accessory', categoryGroup: 'accessories', categoryLabel: 'Acessório', craftingProfile };
    const rankLabels = { novice: 'Vestimenta Comum', apprentice: 'Vestimenta', adept: 'Vestimenta Elaborada', expert: 'Vestimenta Nobre', master: 'Obra-prima' };
    return {
      recipeCategory: ['adept', 'expert', 'master'].includes(row.requiredRank) ? 'elaborate-apparel' : 'common-apparel',
      categoryGroup: 'clothes',
      categoryLabel: rankLabels[row.requiredRank] || 'Vestimenta',
      craftingProfile,
    };
  }

  if (profession === 'artificer') {
    if (kind === 'jewelry') return { recipeCategory: 'jewelry', categoryGroup: 'jewelry', categoryLabel: 'Joia', craftingProfile };
    if (kind === 'backpack' || slot === 'backpack') return { recipeCategory: 'backpack', categoryGroup: 'gear', categoryLabel: 'Mochila', craftingProfile };
    if (kind === 'bag' || kind === 'mask-bandana') return { recipeCategory: 'device', categoryGroup: 'gear', categoryLabel: kind === 'bag' ? 'Bolsa' : 'Acessório', craftingProfile };
    return { recipeCategory: 'device', categoryGroup: 'devices', categoryLabel: 'Dispositivo', craftingProfile };
  }

  // cook
  if (kind === 'beverage') return { recipeCategory: 'drink', categoryGroup: 'drinks', categoryLabel: 'Bebida', craftingProfile };
  return { recipeCategory: 'culinary', categoryGroup: 'meals', categoryLabel: 'Refeição', craftingProfile };
}

/**
 * Loads all 25 artisan JSON files from <root>/config/catalogo-itens/.
 * Returns null if config/catalogo-itens/ is not present so callers can fall back to legacy catalogs.
 */
/**
 * Northstar (27/11): config/receitas-sem-cobj.json lista os itens sem receita nativa (COBJ), que a
 * AetheriusUIBridge cria em memória. ITEM_AND_RECIPE_ENABLED = false tira o item e a receita do jogo.
 * Lido ao carregar o catálogo (reinício do servidor), sem recompilar. Arquivo ausente ou inválido = nada
 * desligado. Devolve o conjunto de recipeIds desligados.
 */
function loadDisabledNoCobjRecipes(root) {
  const file = join(root, 'config', 'receitas-sem-cobj.json');
  if (!existsSync(file)) return new Set();
  try {
    const doc = JSON.parse(readFileSync(file, 'utf8'));
    return new Set((doc.itens || []).filter(i => i && i.ITEM_AND_RECIPE_ENABLED === false).map(i => i.recipeId));
  } catch (error) {
    console.error(`[professions] receitas-sem-cobj.json inválido, ignorado: ${error.message}`);
    return new Set();
  }
}

function loadItemCatalogRecipes(root) {
  const dir = join(root, 'config', 'catalogo-itens');
  if (!existsSync(join(dir, 'Ferreiro_Novato.json'))) return null;

  const recipes = [];
  const skippedIssues = [];
  const stats = { total: 0, enabled: 0, loaded: 0, disabled: 0, disabledNoCobj: 0, missingStation: 0, missingInputs: 0 };
  const disabledNoCobj = loadDisabledNoCobjRecipes(root);

  for (const [profession, profLabel] of Object.entries(PROFESSION_FILES)) {
    for (const rank of RANKS) {
      const filePath = join(dir, `${profLabel}_${TIER_FILES[rank]}.json`);
      if (!existsSync(filePath)) continue;
      const doc = JSON.parse(readFileSync(filePath, 'utf8'));
      for (const row of doc.recipes || []) {
        stats.total += 1;
        if (!row.enabled) {
          stats.disabled += 1;
          continue;
        }
        if (disabledNoCobj.has(row.recipeId)) {
          stats.disabledNoCobj += 1;
          continue;
        }
        stats.enabled += 1;
        if (!row.station || !row.station.stableFormKey) {
          stats.missingStation += 1;
          skippedIssues.push({ entry: row.recipeId, code: 'RECIPE_STATION_MISSING' });
          continue;
        }
        if (!Array.isArray(row.inputs) || row.inputs.length === 0) {
          stats.missingInputs += 1;
          skippedIssues.push({ entry: row.recipeId, code: 'RECIPE_INPUTS_MISSING' });
          continue;
        }
        const policyTag = mapPolicyCatalogTag(row);
        const ui = mapUiCategory(row);
        stats.loaded += 1;
        recipes.push({
          ...row,
          profession,
          requiredRank: row.requiredRank || rank,
          catalogTag: policyTag.catalogTag,
          ...(policyTag.contentTag ? { contentTag: policyTag.contentTag } : {}),
          ...ui,
        });
      }
    }
  }
  return { recipes, skippedIssues, stats };
}

/**
 * Loads the 5 Herbalista_<Grau>.json files from <root>/config/catalogo-itens/.
 * Returns null if not present.
 */
function loadHerbalistTiers(root) {
  const dir = join(root, 'config', 'catalogo-itens');
  if (!existsSync(join(dir, 'Herbalista_Novato.json'))) return null;

  const tiers = {};
  const tierWeights = {};
  for (const rank of RANKS) {
    const filePath = join(dir, `Herbalista_${TIER_FILES[rank]}.json`);
    if (!existsSync(filePath)) continue;
    const doc = JSON.parse(readFileSync(filePath, 'utf8'));
    tiers[rank] = (doc.ingredients || [])
      .filter(item => item.eligible === true && item.weight > 0)
      .map(item => ({
        stableFormKey: item.stableFormKey,
        editorId: item.editorId,
        name: item.name,
        weight: item.weight,
      }));
    if (doc.harvest?.bonusRoll?.tierWeights) {
      tierWeights[rank] = doc.harvest.bonusRoll.tierWeights;
    }
  }
  return { tiers, tierWeights };
}

function pickWeighted(items, getWeight, random) {
  let total = 0;
  for (const item of items) total += getWeight(item);
  if (total <= 0) return null;
  const roll = random();
  let cursor = (typeof roll === 'number' && Number.isFinite(roll) ? Math.max(0, Math.min(0.999999999999, roll)) : 0) * total;
  for (const item of items) {
    cursor -= getWeight(item);
    if (cursor < 0) return item;
  }
  return items[items.length - 1] || null;
}

/**
 * Selects one bonus ingredient key for a Herbalist of `rank` in two weighted steps:
 * (1) pick a tier using tierWeights[rank], (2) pick an eligible item in that tier by item.weight.
 */
function pickHerbalistBonusIngredient(herbalistTiers, rank, random) {
  const weights = herbalistTiers?.tierWeights?.[rank];
  if (!weights) return null;
  const eligibleTiers = Object.entries(weights)
    .filter(([tier, w]) => w > 0 && Array.isArray(herbalistTiers.tiers?.[tier]) && herbalistTiers.tiers[tier].length > 0)
    .map(([tier, weight]) => ({ tier, weight }));
  if (!eligibleTiers.length) return null;
  const chosenTier = pickWeighted(eligibleTiers, entry => entry.weight, random);
  if (!chosenTier) return null;
  const chosenItem = pickWeighted(herbalistTiers.tiers[chosenTier.tier], item => item.weight, random);
  return chosenItem ? (chosenItem.key || chosenItem.stableFormKey) : null;
}

module.exports = {
  RANKS,
  PROFESSION_FILES,
  TIER_FILES,
  mapPolicyCatalogTag,
  mapUiCategory,
  loadItemCatalogRecipes,
  loadHerbalistTiers,
  pickWeighted,
  pickHerbalistBonusIngredient,
};
