(async function () {
  'use strict';
  const ui = window.AetheriusUI, config = window.AetheriusUIInstalledModules;
  if (!ui || !config || config.schemaVersion !== 1 || !Array.isArray(config.modules) || config.modules.length > 32) return;
  const ids = new Set();
  const catalog = new Map(ui.catalog.map(item => [item.id, item]));
  function loadAsset(file, stylesheet, owned) {
    return new Promise((resolve, reject) => {
      const node = document.createElement(stylesheet ? 'link' : 'script');
      if (stylesheet) { node.rel = 'stylesheet'; node.href = './' + file; }
      else { node.src = './' + file; node.async = false; }
      const timer = setTimeout(() => { node.remove(); reject(new Error('Tempo excedido ao carregar módulo.')); }, 10000);
      node.onload = () => { clearTimeout(timer); resolve(); };
      node.onerror = () => { clearTimeout(timer); reject(new Error('Asset local do módulo indisponível.')); };
      owned.push(node); document.head.appendChild(node);
    });
  }
  function validAssetPath(file, prefix, extension) {
    return typeof file === 'string' && file.startsWith(prefix) && file.endsWith(extension) &&
      /^[a-zA-Z0-9_./-]+$/.test(file) && !file.split('/').some(part => !part || part === '.' || part === '..');
  }
  async function loadModuleEntry(entry) {
    const owned = [];
    const registeredBefore = entry && ui.getRegisteredModuleIds().includes(entry.id);
    try {
      const destination = catalog.get(entry.id);
      if (!destination || ids.has(entry.id) || destination.slot !== entry.slot || destination.route !== entry.route || entry.sdkMajor !== 1) throw new Error('Manifesto de módulo incompatível.');
      ids.add(entry.id);
      if (!Array.isArray(entry.scripts) || !entry.scripts.length || !Array.isArray(entry.styles) || entry.scripts.length + entry.styles.length > 16) throw new Error('Lista de assets inválida.');
      const prefix = 'modules/' + entry.id + '/';
      for (const file of entry.styles) {
        if (!validAssetPath(file, prefix, '.css')) throw new Error('Asset fora do módulo local.');
      }
      for (const file of entry.scripts) {
        if (!validAssetPath(file, prefix, '.js')) throw new Error('Asset fora do módulo local.');
      }
      const stylePromises = entry.styles.map(file => loadAsset(file, true, owned));
      for (const file of entry.scripts) {
        await loadAsset(file, false, owned);
      }
      await Promise.all(stylePromises);
      if (!ui.getRegisteredModuleIds().includes(entry.id)) throw new Error('O módulo não registrou seu adapter.');
    } catch (error) {
      if (!registeredBefore && owned.length && entry && typeof entry.id === 'string') await ui.unregisterModule(entry.id);
      owned.forEach(node => node.remove());
      console.warn('[AetheriusUI] Installed module failed', entry && entry.id, error.message);
    }
  }
  // `spells` compartilha `window.AetheriusInventoryViews` registrado por `inventory`.
  // Carrega todos os módulos independentes em paralelo e encadeia `spells` após `inventory`.
  const deferredSpells = [];
  const tasks = [];
  let inventoryPromise = Promise.resolve();
  for (const entry of config.modules) {
    if (entry && entry.id === 'inventory') {
      inventoryPromise = loadModuleEntry(entry);
      tasks.push(inventoryPromise);
    } else if (entry && entry.id === 'spells') {
      deferredSpells.push(entry);
    } else {
      tasks.push(loadModuleEntry(entry));
    }
  }
  for (const entry of deferredSpells) {
    tasks.push(inventoryPromise.then(() => loadModuleEntry(entry)));
  }
  await Promise.all(tasks);
}());
