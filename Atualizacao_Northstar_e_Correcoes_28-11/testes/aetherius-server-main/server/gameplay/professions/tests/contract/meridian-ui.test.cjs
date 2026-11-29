const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("Meridian profession UI confirms selection and allows a warned change or cancellation", async () => {
  let definition;
  const calls = [];
  let listener;
  let eventListener;
  const ui = { registerModule(value) { definition = value; return () => {}; } };
  const window = { AetheriusUI: ui, crypto: { randomUUID: () => "test-id-00000000-0000-4000-8000-000000000001" } };
  const enabled = ["alchemist", "blacksmith", "cook", "tanner", "tailor", "artificer", "miner", "herbalist", "farmer", "hunter"];
  const availability = Object.fromEntries(enabled.map(id => [id, { available: true, reason: null }]));
  availability.enchanter = { available: false, reason: "PROFESSION_DISABLED" };
  const source = fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/professions-module.js"), "utf8");
  vm.runInNewContext(source, { window, Math, Date, String, Number, Promise });
  assert.equal(definition.id, "professions");
  assert.equal(definition.rootRoute, "/professions");
  assert.equal(definition.radialSlot, 7);

  const container = {
    classList: { add() {} },
    innerHTML: "",
    addEventListener(_type, callback) { listener = callback; },
    contains() { return true; },
    replaceChildren() { this.innerHTML = ""; },
  };
  const context = {
    async request(moduleId, action, payload) {
      calls.push({ moduleId, action, payload });
      if (action === "snapshot") return { ok: true, snapshot: { revision: 0, selectedProfession: null, status: null, rank: "novice", xp: 0,
        vigor: { current: 100, max: 100 }, professionAvailability: availability } };
      if (action === "change") return { ok: true, snapshot: { revision: 3, selectedProfession: "blacksmith", status: "active", rank: "novice", xp: 0,
        vigor: { current: 92.125, max: 100 }, professionAvailability: availability } };
      return { ok: true, snapshot: { revision: 1, selectedProfession: "miner", status: "active", rank: "novice", xp: 0,
        vigor: { current: 100, max: 100 }, professionAvailability: availability } };
    },
    subscribe(callback) { eventListener = callback; return () => { eventListener = null; }; },
  };
  const cleanup = definition.mount(container, context);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(container.innerHTML, /XP ACUMULADO<\/dt><dd>0 XP<\/dd>/);
  assert.match(container.innerHTML, /VIGOR ATUAL<\/dt><dd>100 \/ 100<\/dd>/);
  const card = id => container.innerHTML.match(new RegExp(`<button[^>]*data-profession="${id}"[^>]*>`))?.[0] || "";
  for (const id of enabled) {
    assert.ok(card(id), `${id} card should render`);
    assert.doesNotMatch(card(id), /\sdisabled(?:\s|>)/, `${id} should be available in canary`);
  }
  assert.match(card("enchanter"), /\sdisabled(?:\s|>)/);
  assert.match(container.innerHTML, /BLOQUEADA/);
  const click = target => listener({ target: { closest(selector) { return target(selector); } } });
  click(selector => selector === "[data-profession]" ? { dataset: { profession: "miner" } } : null);
  click(selector => selector === "[data-profession]" ? null : selector === "[data-action]" ? { dataset: { action: "confirm" } } : null);
  await new Promise(resolve => setImmediate(resolve));

  const selection = calls.find(call => call.action === "select");
  assert.deepEqual(Object.keys(selection.payload).sort(), ["expectedRevision", "professionId", "requestId"]);
  assert.equal(selection.moduleId, "professions");
  assert.equal(selection.payload.professionId, "miner");
  assert.equal(selection.payload.expectedRevision, 0);
  assert.match(selection.payload.requestId, /^profession-/);
  assert.match(container.innerHTML, /MINERADOR|Minerador|ESCOLHIDA/);
  eventListener({ kind: "event", action: "changed", payload: { revision: 2, snapshot: {
    revision: 2, selectedProfession: "miner", status: "active", rank: "novice", xp: 10,
    vigor: { current: 92.125, max: 100 }, professionAvailability: availability,
  } } });
  assert.match(container.innerHTML, /XP ACUMULADO<\/dt><dd>10 XP<\/dd>/);
  assert.match(container.innerHTML, /VIGOR ATUAL<\/dt><dd>92,125 \/ 100<\/dd>/);
  const action = name => click(selector => selector === "[data-action]" ? { dataset: { action: name } } : null);
  const choose = id => click(selector => selector === "[data-profession]" ? { dataset: { profession: id } } : null);
  assert.match(container.innerHTML, /TROCAR DE PROFISSÃO/);
  action("change-profession");
  assert.match(container.innerHTML, /Você perderá todo o XP e o rank/);
  action("confirm");
  choose("blacksmith");
  action("cancel-change");
  assert.equal(calls.some(call => call.action === "change"), false);
  assert.match(container.innerHTML, /10 XP/);
  action("change-profession");
  choose("blacksmith");
  action("confirm");
  await new Promise(resolve => setImmediate(resolve));
  const change = calls.find(call => call.action === "change");
  assert.deepEqual(Object.keys(change.payload).sort(), ["expectedRevision", "professionId", "requestId"]);
  assert.equal(change.payload.professionId, "blacksmith");
  assert.equal(change.payload.expectedRevision, 2);
  assert.match(container.innerHTML, /Ferreiro/);
  assert.match(container.innerHTML, /Novato, com 0 XP/);
  assert.match(container.innerHTML, /XP ACUMULADO<\/dt><dd>0 XP<\/dd>/);
  assert.match(container.innerHTML, /VIGOR ATUAL<\/dt><dd>92,125 \/ 100<\/dd>/);
  cleanup();
  assert.equal(container.innerHTML, "");
  assert.equal(eventListener, null);
});

test("Meridian profession UI fails closed when snapshot omits profession availability", async () => {
  let definition;
  let listener;
  const calls = [];
  const ui = { registerModule(value) { definition = value; return () => {}; } };
  const window = { AetheriusUI: ui, crypto: { randomUUID: () => "test-id-00000000-0000-4000-8000-000000000002" } };
  const source = fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/professions-module.js"), "utf8");
  vm.runInNewContext(source, { window, Math, Date, String, Number, Promise });
  const container = {
    classList: { add() {} },
    innerHTML: "",
    addEventListener(_type, callback) { listener = callback; },
    contains() { return true; },
    replaceChildren() { this.innerHTML = ""; },
  };
  const context = {
    async request(moduleId, action, payload) {
      calls.push({ moduleId, action, payload });
      return { ok: true, snapshot: { revision: 0, selectedProfession: null, status: null, rank: "novice", xp: 0 } };
    },
    subscribe() { return () => {}; },
  };
  const cleanup = definition.mount(container, context);
  await new Promise(resolve => setImmediate(resolve));
  const minerCard = container.innerHTML.match(/<button[^>]*data-profession="miner"[^>]*>/)?.[0] || "";
  assert.match(minerCard, /\sdisabled(?:\s|>)/);
  assert.match(minerCard, /O servidor não confirmou a disponibilidade/);
  listener({ target: { closest(selector) { return selector === "[data-profession]" ? { dataset: { profession: "miner" } } : null; } } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.some(call => call.action === "select"), false);
  cleanup();
});

test("the forge UI confirms production only after the server completes the timing steps", async () => {
  let module;
  let click;
  const calls = [];
  const window = {
    AetheriusUI: { registerModule(value) { module = value; } },
    setInterval() { return 1; },
    clearInterval() {},
  };
  const source = fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/professions-module.js"), "utf8");
  vm.runInNewContext(source, { window });
  const container = {
    classList: { add() {} },
    addEventListener(_name, listener) { click = listener; },
    removeEventListener() {},
    querySelector() { return null; },
    contains() { return true; },
    replaceChildren() { this.innerHTML = ""; },
  };
  const snapshot = {
    ok: true, profession: { rank: "novice" }, workshopId: "forge-session",
    recipes: [{ id: "iron-sword", name: "Iron Sword", requiredRank: "novice", hasIngredients: true }],
  };
  const context = {
    route: "/professions/blacksmith-workshop",
    async request(_moduleId, action, payload) {
      calls.push({ action, payload });
      if (action === "craftingWorkshopSnapshot") return snapshot;
      if (action === "craftingWorkshopCraft") return { ok: true };
      if (payload.action === "begin") return { ok: true, forge: {
        stage: "HEAT_FORGE", attemptId: "attempt-1", recipeId: "iron-sword", workflowId: "project-1",
        required: 2, completed: 0, cycleMs: 2500, targetMs: 1500, toleranceMs: 450, phaseMs: 0,
      } };
      if (payload.action === "strike") return { ok: true, forge: {
        stage: "FINAL_COMMIT", recipeId: "iron-sword", workflowId: "project-1",
      } };
      return { ok: true };
    },
  };
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const press = async (selector, dataset) => {
    click({ target: { closest: value => value === selector ? { dataset } : null } });
    await flush();
  };
  const close = module.mount(container, context);
  await flush();
  assert.match(container.innerHTML, /Iniciar Fabricação/);
  assert.doesNotMatch(container.innerHTML, /data-action="preview-item"/);
  assert.doesNotMatch(container.innerHTML, /Confirmar fabricação/);
  await press("[data-forge-action]", { forgeAction: "begin", recipeId: "iron-sword" });
  assert.match(container.innerHTML, /forge-zone/);
  assert.match(container.innerHTML, /data-workshop-art="HEAT_FORGE"/);
  assert.doesNotMatch(container.innerHTML, /Confirmar fabricação/);
  await press("[data-forge-action]", { forgeAction: "strike" });
  assert.equal(calls.at(-1).payload.attemptId, "attempt-1");
  assert.match(container.innerHTML, /data-workshop-art="COOL"/);
  assert.match(container.innerHTML, /Confirmar fabricação/);
  await press("[data-workshop-craft]", { workshopCraft: "iron-sword" });
  assert.equal(calls.find(call => call.action === "craftingWorkshopCraft").payload.workflowId, "project-1");
  close();
  assert.equal(calls.at(-1).payload.action, "close");
});

test("the Tanner workshop submits a compact mold and plays sewing and finishing before crafting", async () => {
  let module;
  let tick;
  let clock = 1000;
  const calls = [];
  const listeners = new Map();
  const window = {
    AetheriusUI: { registerModule(value) { module = value; } },
    setInterval(callback) { tick = callback; return 1; },
    clearInterval() { tick = null; },
    addEventListener(type, handler) { listeners.set(type, handler); },
    removeEventListener(type) { listeners.delete(type); },
  };
  const source = fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/professions-module.js"), "utf8");
  vm.runInNewContext(source, { window, Date: { now: () => clock } });
  const ui = { clock: {}, progress: { style: {} }, button: {}, empty: {}, trace: { setAttribute() {} } };
  const elements = {
    "[data-tanner-clock]": ui.clock, "[data-tanner-progress]": ui.progress,
    "[data-tanner-input]": ui.button, "[data-mold-trace]": ui.trace, "[data-workshop-empty]": ui.empty,
  };
  const recipeRows = ["Ferro rústico", "Couro rústico", "Elmo de pele"].map((name, index) => ({
    dataset: { recipeName: name, recipeCategory: index === 2 ? "processing" : "armor", recipeReady: String(index !== 1) },
  }));
  const filterButtons = ["all", "processing"].map(name => ({
    dataset: { workshopFilter: name }, setAttribute(_name, value) { this.pressed = value; },
  }));
  const container = {
    classList: { add() {} },
    addEventListener(type, handler) { listeners.set(type, handler); },
    removeEventListener(type) { listeners.delete(type); },
    contains() { return true; },
    querySelector(selector) { return elements[selector]; },
    querySelectorAll(selector) { return selector === "[data-select-recipe]" ? recipeRows : filterButtons; },
    replaceChildren() { this.innerHTML = ""; },
  };
  const workflow = (stage, stageIndex, challenge) => ({
    workflowId: "tanner-1", recipeId: "tanner.hide", stage, stageIndex, stageStartedAt: 1000, challenge,
  });
  let current = null;
  const context = {
    route: "/professions/tanner-workshop",
    async request(_module, action, payload) {
      calls.push({ action, payload });
      if (action === "tannerWorkshopSnapshot") return {
        ok: true, profession: { rank: "novice" }, workflow: current,
        recipes: [{ id: "tanner.leather", name: "Couro", recipeCategory: "material-processing", requiredRank: "novice", hasIngredients: false },
          { id: "tanner.strips", name: "Tiras de couro", recipeCategory: "material-processing", requiredRank: "novice", hasIngredients: true }],
        equipmentRecipes: [{ id: "tanner.hide", name: "Armadura de pele", recipeCategory: "equipment", requiredRank: "novice", hasIngredients: true },
          { id: "tanner.adept", name: "Armadura de couro", recipeCategory: "equipment", requiredRank: "adept", hasIngredients: true }],
      };
      if (action === "tannerWorkshopBegin") current = workflow("PREPARE_TABLE", 0, null);
      if (action === "tannerWorkshopAdvance") current = workflow("BUILD_MOLD", 1, {
        kind: "mold-trace", attempt: 1, minimumDurationMs: 10000, target: [[0.2, 0.2], [0.8, 0.8]],
      });
      if (payload.action === "mold") current = workflow("SEW", 2, {
        kind: "stitch-timing", windowStartedAt: clock, targetDelayMs: 1100, intervalMs: 2250, required: 8,
      });
      if (payload.action === "stitch") current = workflow("FINISH", 3, {
        kind: "finish-timing", stageStartedAt: clock, targetDelayMs: 1100, cycleMs: 2250,
      });
      if (payload.action === "finish") current = workflow("FINAL_COMMIT", 4, null);
      if (action === "tannerWorkshopCraft") current = null;
      return { ok: true, workflow: current };
    },
  };
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const press = async (selector, dataset) => {
    listeners.get("click")({ target: { closest: value => value === selector ? { dataset } : null } });
    await flush();
  };
  const close = module.mount(container, context);
  await flush();
  assert.match(container.innerHTML, /data-recipe-name="Couro" data-recipe-category="processing"\s+data-recipe-ready="false" title="Faltam materiais"/);
  assert.match(container.innerHTML, /data-recipe-name="Tiras de couro" data-recipe-category="processing"\s+data-recipe-ready="true" title="Materiais prontos"/);
  assert.match(container.innerHTML, /title="Requer ADEPTO"/);
  assert.match(container.innerHTML, /data-workshop-filter="armor"/);
  assert.match(container.innerHTML, /data-workshop-filter="processing"/);
  const enterSearch = value => listeners.get("input")({ target: { value, matches: () => true } });
  enterSearch("rustico");
  assert.deepEqual(recipeRows.map(row => row.hidden), [false, false, true]);
  listeners.get("click")({ target: { closest: selector => selector === "[data-workshop-filter]" ? filterButtons[1] : null } });
  assert.deepEqual(recipeRows.map(row => row.hidden), [true, true, true]);
  assert.equal(filterButtons[1].pressed, "true");
  enterSearch("não existe");
  assert.equal(ui.empty.hidden, false);
  enterSearch("");
  listeners.get("click")({ target: { closest: selector => selector === "[data-workshop-filter]" ? filterButtons[0] : null } });
  await press("[data-equipment-recipe]", { equipmentRecipe: "tanner.hide" });
  assert.match(container.innerHTML, /PREPARAR A MESA/);
  assert.match(container.innerHTML, /data-workshop-art="PREPARE_TABLE"/);
  await press("[data-action]", { action: "advance-equipment" });
  assert.match(container.innerHTML, /TRACE O MOLDE/);
  assert.match(container.innerHTML, /data-mold-start/);
  assert.match(container.innerHTML, /data-mold-direction/);
  assert.match(container.innerHTML, /data-mold-tolerance/);
  assert.match(container.innerHTML, /data-mold-coverage/);
  assert.match(container.innerHTML, /data-workshop-art="BUILD_MOLD"/);
  const svg = {
    getScreenCTM() { return { inverse() { return {}; } }; },
    createSVGPoint() { return { matrixTransform() { return { x: this.x - 40, y: this.y - 20 }; } }; },
  };
  tick();
  assert.equal(ui.button.disabled, true);
  for (let i = 0; i < 512; i += 1) {
    listeners.get("pointermove")({ buttons: 1, clientX: i % 2 ? 67.5432 : 130.9876, clientY: 91.2345,
      target: { closest: () => svg } });
    clock += 30;
  }
  tick();
  assert.equal(ui.button.disabled, false);
  await press("[data-action]", { action: "refresh" });
  assert.match(container.innerHTML, /400 pontos/);
  await press("[data-tanner-input]", { tannerInput: "mold" });
  const mold = calls.at(-1).payload;
  assert.equal(mold.path.length, 400);
  assert.equal(mold.path[0].x, 0.91);
  assert.equal(mold.path[0].y, 0.712);
  assert.equal(mold.path[0].t, 0);
  assert.equal(mold.path.at(-1).t, 11970);
  assert.ok(mold.path.every(point => Number.isInteger(point.t)));
  assert.ok(Buffer.byteLength(JSON.stringify(mold)) < 15 * 1024);
  assert.match(container.innerHTML, /COSTURA/);
  assert.match(container.innerHTML, /data-workshop-art="SEW"/);
  assert.doesNotMatch(container.innerHTML, /Finalizar e confirmar/);
  await press("[data-tanner-input]", { tannerInput: "stitch" });
  assert.match(container.innerHTML, /RETOQUES FINAIS/);
  assert.match(container.innerHTML, /data-workshop-art="FINISH"/);
  let prevented = false;
  listeners.get("keydown")({ code: "Space", preventDefault() { prevented = true; } });
  await flush();
  assert.equal(prevented, true);
  assert.equal(calls.at(-1).payload.action, "finish");
  assert.match(container.innerHTML, /Finalizar e confirmar/);
  await press("[data-action]", { action: "finish-equipment", recipeId: "tanner.hide" });
  assert.ok(calls.some(call => call.action === "tannerWorkshopCraft" && call.payload.recipeId === "tanner.hide"));
  close();
  assert.equal(listeners.has("keydown"), false);
  assert.equal(tick, null);
});

test('Tanner stretch and carving render their zones and submit raw timed strokes', async () => {
  for (const [kind, stage, action] of [['leather-stretch','PREPARE_TABLE','stretch'], ['leather-carve','FINISH','carve']]) {
    let module, clock = 1000;
    const listeners = new Map(), calls = [];
    const window = {AetheriusUI:{registerModule(value) {module = value;}}, setInterval() {return 1;}, clearInterval() {}, addEventListener() {}, removeEventListener() {}};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../integration/ui/modules/professions/professions-module.js'), 'utf8'), {window, Date:{now:() => clock}});
    const container = {classList:{add() {}}, addEventListener(k,v) {listeners.set(k,v);}, removeEventListener() {}, contains() {return true;}, querySelector() {return null;}, querySelectorAll() {return [];}, replaceChildren() {}};
    const target = {x1:.2,y1:.3,x2:.8,y2:.3,xm:.5,ym:.4,radius:.08,duration:800,tolerance:200};
    const challenge = {kind, attempt:1, attemptId:'attempt', targets:[target,target]};
    const workflow = {workflowId:'w', recipeId:'t.item', stage, stageIndex:stage === 'FINISH' ? 3 : 0, challenge};
    const context = {route:'/professions/tanner-workshop', async request(_m,a,p) {calls.push({a,p});
      if (a === 'tannerWorkshopSnapshot') return {ok:true, profession:{rank:'novice'}, equipmentRecipes:[{id:'t.item', name:'Peça', recipeCategory:'equipment', requiredRank:'novice', hasIngredients:true}], workflow};
      return {ok:true, workflow:{...workflow, stage:'FINAL_COMMIT', challenge:null}};
    }};
    const close = module.mount(container, context);
    await new Promise(resolve => setImmediate(resolve));
    assert.match(container.innerHTML, /data-leather-canvas/);
    assert.match(container.innerHTML, /Tolerância espacial 8\.0%/);
    const svg = {getScreenCTM() {return {inverse(){return {};}};}, createSVGPoint() {return {matrixTransform() {return {x:this.x,y:this.y};}};}, setPointerCapture() {}};
    const event = (x,y) => ({button:0, pointerId:1, clientX:x, clientY:y, target:{closest:selector => selector === '[data-leather-canvas]' ? svg : null}});
    for (let i=0; i<2; i++) {
      listeners.get('pointerdown')(event(20,30)); clock += 400;
      if (kind === 'leather-carve') listeners.get('pointermove')({...event(50,40), buttons:1});
      clock += 400;
      listeners.get('pointerup')(event(80,30)); clock += 200;
    }
    await new Promise(resolve => setImmediate(resolve));
    const sent = calls.find(call => call.p?.action === action);
    assert.equal(sent.a, 'tannerWorkshopInput');
    assert.equal(sent.p.attemptId, 'attempt');
    assert.deepEqual(JSON.parse(JSON.stringify(sent.p.strokes)), [
      {x1:.2,y1:.3,x2:.8,y2:.3,down:0,up:800, ...(kind === 'leather-carve' ? {xm:.5,ym:.4,mid:400} : {})},
      {x1:.2,y1:.3,x2:.8,y2:.3,down:1000,up:1800, ...(kind === 'leather-carve' ? {xm:.5,ym:.4,mid:1400} : {})}
    ]);
    close();
  }
});

test("Tailor and Artificer workshops play the precision minigames with their own names", async () => {
  for (const [profession, labels] of [
    ["tailor", ["ESTENDER O TECIDO", "RISQUE O MOLDE", "COSTURA · PASSADA", "BAINHA E ARREMATE"]],
    ["artificer", ["PREPARAR A BANCADA", "DESENHE O PROJETO", "ENCAIXE · PEÇA", "POLIMENTO"]],
  ]) {
    let module;
    const calls = [];
    const listeners = new Map();
    const window = {
      AetheriusUI: { registerModule(value) { module = value; } },
      setInterval() { return 1; }, clearInterval() {},
      addEventListener(type, handler) { listeners.set(type, handler); }, removeEventListener(type) { listeners.delete(type); },
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/professions-module.js"), "utf8"), { window });
    const container = {
      classList: { add() {}, toggle() {}, remove() {} }, addEventListener(type, handler) { listeners.set(type, handler); }, removeEventListener() {},
      contains() { return true; }, querySelector() { return null; }, querySelectorAll() { return []; }, replaceChildren() { this.innerHTML = ""; },
    };
    const stages = { tailor: ["SPREAD_CLOTH", "MARK_PATTERN", "STITCH_SEAMS", "HEM"], artificer: ["PREPARE_BENCH", "ENGRAVE_DESIGN", "SET_PIECES", "POLISH"] }[profession];
    const challenges = [null, { kind: "mold-trace", attempt: 1, minimumDurationMs: 10000, target: [[0.2, 0.2], [0.8, 0.8]] },
      { kind: "stitch-timing", windowStartedAt: Date.now(), targetDelayMs: 1100, intervalMs: 2250, required: 8 },
      { kind: "finish-timing", stageStartedAt: Date.now(), targetDelayMs: 1100, cycleMs: 3000 }];
    let index = -1;
    const workflow = () => index < 0 ? null : { workflowId: "w", recipeId: `${profession}.item`, stage: index < 4 ? stages[index] : "FINAL_COMMIT", stageIndex: index, stageStartedAt: Date.now(), challenge: challenges[index] || null };
    const context = {
      route: `/professions/${profession}-workshop`,
      async request(_module, action, payload) {
        calls.push({ action, payload });
        if (action === "craftingWorkshopSnapshot") return { ok: true, workshopId: "ws", profession: { rank: "novice" }, workflow: workflow(),
          recipes: [{ id: `${profession}.item`, name: "Peça", requiredRank: "novice", hasIngredients: true, preparation: { owned: 0, count: profession === "tailor" ? 2 : 1, exempt: false } }] };
        if (action === "craftingWorkshopBegin" || action === "craftingWorkshopAdvance" || action === "craftingWorkshopInput") index += 1;
        return { ok: true, workflow: workflow() };
      },
    };
    const flush = () => new Promise(resolve => setImmediate(resolve));
    const press = async (selector, dataset) => { listeners.get("click")({ target: { closest: value => value === selector ? { dataset } : null } }); await flush(); };
    const close = module.mount(container, context);
    await flush();
    await press("[data-equipment-recipe]", { equipmentRecipe: `${profession}.item` });
    assert.equal(calls.at(-1).payload.profession, profession);
    assert.match(container.innerHTML, new RegExp(labels[0]));
    assert.match(container.innerHTML, new RegExp(`0 / ${profession === "tailor" ? 2 : 1}`));
    assert.match(container.innerHTML, /recipe-missing/);
    await press("[data-action]", { action: "advance-equipment" });
    assert.match(container.innerHTML, new RegExp(labels[1]));
    index += 1;
    await press("[data-action]", { action: "refresh" });
    await press("[data-tanner-input]", { tannerInput: "stitch" });
    assert.match(container.innerHTML, new RegExp(labels[3]));
    assert.equal(calls.at(-1).action, "craftingWorkshopInput");
    close();
  }
});

test("the Cook workshop runs the four kitchen stages before serving", async () => {
  let module;
  let click;
  const calls = [];
  const window = { AetheriusUI: { registerModule(value) { module = value; } }, setInterval() { return 1; }, clearInterval() {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/professions-module.js"), "utf8"), { window });
  const container = { classList: { add() {} }, addEventListener(_n, l) { click = l; }, removeEventListener() {}, querySelector() { return null; }, contains() { return true; }, replaceChildren() { this.innerHTML = ""; } };
  const context = {
    route: "/professions/cook-workshop",
    async request(_m, action, payload) {
      calls.push({ action, payload });
      if (action === "craftingWorkshopSnapshot") return { ok: true, workshopId: "pot", profession: { rank: "novice" }, recipes: [{ id: "cook.stew", name: "Ensopado", requiredRank: "novice", hasIngredients: true }] };
      if (payload.action === "begin") return { ok: true, forge: { stage: "KINDLE_FIRE", attemptId: "a1", recipeId: "cook.stew", workflowId: "p1", required: 3, completed: 0, cycleMs: 2500, targetMs: 1500, toleranceMs: 450, phaseMs: 0 } };
      if (payload.action === "strike") return { ok: true, forge: { stage: "FINAL_COMMIT", recipeId: "cook.stew", workflowId: "p1" } };
      return { ok: true };
    },
  };
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const press = async (selector, dataset) => { click({ target: { closest: value => value === selector ? { dataset } : null } }); await flush(); };
  const close = module.mount(container, context);
  await flush();
  assert.match(container.innerHTML, /Começar a Cozinhar/);
  await press("[data-forge-action]", { forgeAction: "begin", recipeId: "cook.stew" });
  assert.match(container.innerHTML, /Acender o fogo/);
  assert.match(container.innerHTML, /Atiçar as brasas/);
  await press("[data-forge-action]", { forgeAction: "strike" });
  assert.match(container.innerHTML, /Servir o prato/);
  await press("[data-workshop-craft]", { workshopCraft: "cook.stew" });
  const served = calls.find(call => call.action === "craftingWorkshopCraft");
  assert.equal(served.payload.profession, "cook");
  assert.equal(served.payload.workflowId, "p1");
  close();
});

test("closing games render server zones: hem stitches, polish ring and the cooking gauge", async () => {
  const load = () => {
    let module;
    const window = { AetheriusUI: { registerModule(value) { module = value; } }, setInterval() { return 1; }, clearInterval() {}, addEventListener() {}, removeEventListener() {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/professions-module.js"), "utf8"), { window });
    return module;
  };
  const container = () => ({ classList: { add() {} }, addEventListener() {}, removeEventListener() {}, contains() { return true; },
    querySelector() { return null; }, querySelectorAll() { return []; }, replaceChildren() { this.innerHTML = ""; } });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const precision = async (profession, stage, challenge) => {
    const box = container();
    load().mount(box, { route: `/professions/${profession}-workshop`, async request() {
      return { ok: true, workshopId: "ws", profession: { rank: "adept" }, recipes: [{ id: "x.item", name: "Peça", requiredRank: "adept", hasIngredients: true }],
        workflow: { workflowId: "w", recipeId: "x.item", stage, stageIndex: 3, stageStartedAt: Date.now(), challenge } };
    } });
    await flush();
    return box.innerHTML;
  };
  const hem = await precision("tailor", "HEM", { kind: "hem-sequence", attempt: 1, startedAt: 0, timeLimitMs: 8400, minGapMs: 120,
    targets: [{ x: .1, y: .32, r: .058 }, { x: .26, y: .68, r: .052 }, { x: .42, y: .32, r: .047 }] });
  assert.match(hem, /BAINHA · PONTO INVISÍVEL/);
  assert.match(hem, /data-hem-canvas/);
  assert.match(hem, /r="5\.80"/);
  assert.match(hem, /PONTO 1\/3/);
  const polish = await precision("artificer", "POLISH", { kind: "polish-circles", attempt: 1, startedAt: 0, center: [.5, .5], radius: .3,
    thickness: .154, shrinkPerTurn: .9, floor: .5, turns: 7, minSpeed: .45, maxSpeed: 1.8, maxPoints: 600 });
  assert.match(polish, /POLIMENTO EM CÍRCULOS/);
  assert.match(polish, /stroke-width:15\.40/);
  assert.match(polish, /ZONA 77%/);
  assert.match(polish, /VOLTAS <b data-polish-turns>0<\/b>\/7/);

  const box = container();
  load().mount(box, { route: "/professions/cook-workshop", async request(_m, action) {
    if (action === "craftingWorkshopSnapshot") return { ok: true, workshopId: "pot", profession: { rank: "novice" }, recipes: [{ id: "cook.stew", name: "Ensopado", requiredRank: "novice", hasIngredients: true }],
      forge: { stage: "COOK", recipeId: "cook.stew", workflowId: "p", attemptId: "h1", heat: { kind: "heat-control", attemptId: "h1", attempt: 1, elapsedMs: 0, tickMs: 100, maxTicks: 220, doneTicks: 50,
        start: .3, center: .6, zoneHalf: .12, zoneShrink: .9, zoneFloor: .06, heatUp: .03, heatCool: .014, burnAt: .93, burnTicks: 12, drift: Array(220).fill(0) } } };
    return { ok: true };
  } });
  await flush();
  assert.match(box.innerHTML, /COZINHAR NO PONTO/);
  assert.match(box.innerHTML, /data-heat-hold/);
  assert.match(box.innerHTML, /AVIVAR O FOGO/);
});

// Northstar: o preview 3D via Meridian ("Visualizar Item", workshopPreviewToken) foi removido sem substituto.

test("Ferreiro v2 UI renders exact SVG hammer circles, filters bellows pumps, avoids soft-locks and exposes unmount", async () => {
  let module, clock = 10000, tickFn = null, cleared = false;
  const winListeners = new Map(), boxListeners = new Map(), calls = [];
  const window = {
    AetheriusUI: { registerModule(v) { module = v; } },
    setInterval(fn) { tickFn = fn; return 7; },
    clearInterval() { cleared = true; },
    addEventListener(t, fn) { if (!winListeners.has(t)) winListeners.set(t, new Set()); winListeners.get(t).add(fn); },
    removeEventListener(t, fn) { winListeners.get(t)?.delete(fn); },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/professions-module.js"), "utf8"),
    { window, Date: { now: () => clock } });
  const container = {
    classList: { add() {}, remove() {} }, innerHTML: "",
    addEventListener(t, fn) { if (!boxListeners.has(t)) boxListeners.set(t, new Set()); boxListeners.get(t).add(fn); },
    removeEventListener(t, fn) { boxListeners.get(t)?.delete(fn); },
    contains() { return true; }, querySelector() { return null; }, querySelectorAll() { return []; },
    replaceChildren() { this.innerHTML = ""; },
  };
  let stage = "SHAPE_METAL", rejectNext = true;
  const hammerChallenge = {
    kind: "forge-hammer", attemptId: "h-1", startedAt: 10000, maxMs: 15000,
    targets: [{ x: .2, y: .4, radius: .1, force: 500, tolerance: 180 }, { x: .5, y: .4, radius: .09, force: 500, tolerance: 162 }]
  };
  const bellowsChallenge = {
    kind: "forge-bellows", attemptId: "b-1", startedAt: 10000, tickMs: 100, maxTicks: 10,
    start: .2, center: .6, zoneHalf: .12, zoneShrink: .9, floor: .5, doneTicks: 40, minGapMs: 200, maxPumps: 200
  };
  const context = {
    route: "/professions/blacksmith-workshop",
    async request(_m, action, payload) {
      calls.push({ action, payload });
      if (action === "craftingWorkshopSnapshot") {
        const forgeGame = stage === "SHAPE_METAL" ? hammerChallenge : bellowsChallenge;
        return { ok: true, workshopId: "ws-f", profession: { rank: "novice" },
          recipes: [{ id: "blacksmith.iron-sword", name: "Espada", requiredRank: "novice", hasIngredients: true }],
          forge: { workflowId: "wf", recipeId: "blacksmith.iron-sword", stage, stageIndex: stage === "SHAPE_METAL" ? 2 : 0, attemptId: forgeGame.attemptId, forgeGame } };
      }
      if (payload.action === "hammer" && rejectNext) { rejectNext = false; return { ok: false, message: "Erro sem rotacionar attemptId" }; }
      return { ok: true, forge: { workflowId: "wf", recipeId: "blacksmith.iron-sword", stage: "FINAL_COMMIT", stageIndex: 4 } };
    }
  };
  const flush = () => new Promise(r => setImmediate(r));
  const close = module.mount(container, context);
  assert.equal(typeof close.unmount, "function");
  await flush();
  assert.match(container.innerHTML, /forge-v2-blade-svg/);
  assert.match(container.innerHTML, /viewBox="0 0 100 100"/);
  assert.match(container.innerHTML, /r="10\.00"/);

  const svgMock = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 }) };
  const fireDown = x => { for (const fn of boxListeners.get("pointerdown") || []) fn({ button: 0, clientX: x, clientY: 80, preventDefault() {}, target: { closest: s => s === "[data-forge-board]" ? svgMock : null } }); };
  const fireUp = () => { for (const fn of winListeners.get("pointerup") || []) fn({}); };

  // Trigger server rejection WITHOUT attemptId change: must recover cleanly instead of locking on "Validando tentativa..."
  fireDown(40); clock += 500; fireUp();
  fireDown(100); clock += 500; fireUp();
  await flush();
  assert.doesNotMatch(container.innerHTML, /Validando tentativa/);
  assert.match(container.innerHTML, /forge-v2-blade-svg/);

  // pointercancel clears held stroke so subsequent stroke still works
  fireDown(40);
  for (const fn of winListeners.get("pointercancel") || []) fn({});
  // Exceeding maxMs on last hit resets cleanly in client without sending invalid payload
  const sentBefore = calls.length;
  fireDown(40); clock += 500; fireUp();
  fireDown(100); clock += 20000; fireUp();
  await flush();
  assert.equal(calls.length, sentBefore);
  assert.match(container.innerHTML, /Tempo esgotado/);
  assert.match(container.innerHTML, /forge-v2-blade-svg/);

  // Bellows race: pump at boundary must not send pump.t >= elapsedMs
  stage = "HEAT_FORGE";
  for (const fn of boxListeners.get("click") || []) fn({ target: { closest: s => s === "[data-action]" ? { dataset: { action: "refresh" } } : null } });
  await flush();
  for (const fn of boxListeners.get("click") || []) fn({ target: { closest: s => s === "[data-forge-bellows]" ? {} : null } });
  clock += 1000;
  for (const fn of boxListeners.get("click") || []) fn({ target: { closest: s => s === "[data-forge-bellows]" ? {} : null } });
  await flush();
  const bellowsCall = calls.find(c => c.payload?.action === "bellows");
  assert.ok(bellowsCall);
  assert.ok(bellowsCall.payload.pumps.every(p => p.t < bellowsCall.payload.elapsedMs));

  close.unmount();
  assert.equal(cleared, true);
  assert.equal((winListeners.get("pointercancel") || new Set()).size, 0);
  assert.equal((winListeners.get("pointerup") || new Set()).size, 0);
  assert.equal((boxListeners.get("pointerdown") || new Set()).size, 0);
});

test("Curtidor v2 UI recovers from errors, leaves L free, and unmounts all pointer listeners", async () => {
  let module, clock = 5000, cleared = false;
  const winListeners = new Map(), boxListeners = new Map(), calls = [];
  const window = {
    AetheriusUI: { registerModule(v) { module = v; } },
    setInterval() { return 3; }, clearInterval() { cleared = true; },
    addEventListener(t, fn) { if (!winListeners.has(t)) winListeners.set(t, new Set()); winListeners.get(t).add(fn); },
    removeEventListener(t, fn) { winListeners.get(t)?.delete(fn); },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/professions-module.js"), "utf8"),
    { window, Date: { now: () => clock } });
  const container = {
    classList: { add() {}, remove() {} }, innerHTML: "",
    addEventListener(t, fn) { if (!boxListeners.has(t)) boxListeners.set(t, new Set()); boxListeners.get(t).add(fn); },
    removeEventListener(t, fn) { boxListeners.get(t)?.delete(fn); },
    contains() { return true; }, querySelector() { return null; }, querySelectorAll() { return []; }, replaceChildren() { this.innerHTML = ""; },
  };
  const target = { x1: .2, y1: .3, x2: .8, y2: .3, radius: .11, duration: 800, tolerance: 250 };
  const workflow = { workflowId: "w", recipeId: "t.hide", stage: "PREPARE_TABLE", stageIndex: 0,
    challenge: { kind: "leather-stretch", attempt: 1, attemptId: "a1", maxMs: 20000, targets: [target, target] } };
  const context = {
    route: "/professions/tanner-workshop",
    async request(_m, action, payload) {
      calls.push({ action, payload });
      if (action === "tannerWorkshopSnapshot") return { ok: true, profession: { rank: "novice" },
        equipmentRecipes: [{ id: "t.hide", name: "Peça", recipeCategory: "equipment", requiredRank: "novice", hasIngredients: true }], workflow };
      return { ok: false, code: "INVALID_WORKSHOP_INPUT", message: "Recusado sem girar attempt" };
    }
  };
  const flush = () => new Promise(r => setImmediate(r));
  const close = module.mount(container, context);
  assert.equal(typeof close.unmount, "function");
  await flush();
  const svg = { getScreenCTM: () => ({ inverse: () => ({}) }), createSVGPoint: () => ({ matrixTransform() { return { x: this.x, y: this.y }; } }) };
  const pDown = (id, x = 20) => { for (const fn of boxListeners.get("pointerdown") || []) fn({ button: 0, pointerId: id, clientX: x, clientY: 30, preventDefault() {}, target: { closest: s => s === "[data-leather-canvas]" ? svg : null } }); };
  const pUp = (id, x = 80) => { for (const fn of boxListeners.get("pointerup") || []) fn({ pointerId: id, clientX: x, clientY: 30, target: { closest: s => s === "[data-leather-canvas]" ? svg : null } }); };

  // 0 ms click fails locally; a complete valid sequence still reaches the rejecting server and recovers.
  pDown(1); pUp(1);
  assert.match(container.innerHTML, /Duração/);
  assert.equal(calls.some(c => c.payload?.action === "stretch"), false);
  pDown(1); clock += 800; pUp(1);
  pDown(1); clock += 800; pUp(1);
  await flush();
  const stretchCall = calls.find(c => c.payload?.action === "stretch");
  assert.ok(stretchCall.payload.strokes[0].up > stretchCall.payload.strokes[0].down);
  assert.doesNotMatch(container.innerHTML, /Validando a peça/);
  assert.match(container.innerHTML, /data-leather-canvas/);

  // L is free and an unrelated pointer cannot replace the active drag.
  pDown(1);
  let prevented = false;
  for (const fn of winListeners.get("keydown") || []) fn({ code: "KeyL", preventDefault() { prevented = true; }, target: {} });
  assert.equal(prevented, false);
  pDown(2); clock += 800; pUp(2);
  pUp(1);
  pDown(1); clock += 800; pUp(1);
  await flush();
  assert.equal(calls.filter(c => c.payload?.action === "stretch").length, 2);

  close.unmount();
  assert.equal(cleared, true);
  for (const evt of ["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture", "click"]) {
    assert.equal((boxListeners.get(evt) || new Set()).size, 0, `container ${evt} leaked`);
  }
  for (const evt of ["pointerup", "pointercancel", "blur", "keydown"]) {
    assert.equal((winListeners.get(evt) || new Set()).size, 0, `window ${evt} leaked`);
  }
});

test("Moldes UI prevents premature 400-point exhaustion at high pointer frequency and checks lastT <= maxMs", async () => {
  let module, tickFn, clock = 1000;
  const listeners = new Map();
  const window = {
    AetheriusUI: { registerModule(v) { module = v; } },
    setInterval(fn) { tickFn = fn; return 1; }, clearInterval() {},
    addEventListener(t, fn) { listeners.set(t, fn); }, removeEventListener() {},
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/professions-module.js"), "utf8"),
    { window, Date: { now: () => clock } });
  const ui = { clock: {}, progress: { style: {} }, button: {}, trace: { setAttribute() {} }, points: {}, coverage: {}, empty: {} };
  const map = { "[data-tanner-clock]": ui.clock, "[data-tanner-progress]": ui.progress, "[data-tanner-input]": ui.button,
    "[data-mold-trace]": ui.trace, "[data-mold-points]": ui.points, "[data-mold-coverage]": ui.coverage, "[data-workshop-empty]": ui.empty };
  const container = {
    classList: { add() {} }, addEventListener(t, fn) { listeners.set(t, fn); }, removeEventListener() {},
    contains() { return true; }, querySelector: s => map[s] || null, querySelectorAll() { return []; }, replaceChildren() {},
  };
  const close = module.mount(container, {
    route: "/professions/tailor-workshop",
    async request() {
      return { ok: true, workshopId: "ws", profession: { rank: "novice" },
        recipes: [{ id: "tailor.item", name: "Peça", requiredRank: "novice", hasIngredients: true }],
        workflow: { workflowId: "w", recipeId: "tailor.item", stage: "MARK_PATTERN", stageIndex: 1, stageStartedAt: 1000,
          challenge: { kind: "mold-trace", attempt: 1, minimumDurationMs: 10000, maximumDurationMs: 60000, target: [[.1,.1],[.9,.1],[.9,.9],[.1,.9],[.1,.1]] } } };
    }
  });
  await new Promise(r => setImmediate(r));
  const svg = { getScreenCTM: () => ({ inverse: () => ({}) }), createSVGPoint: () => ({ matrixTransform() { return { x: this.x, y: this.y }; } }) };
  // 500 high-frequency moves at 10 ms/move (5 seconds total): must NOT fill 400 points before 10 s!
  for (let i = 0; i < 500; i++) {
    listeners.get("pointermove")({ buttons: 1, clientX: 10 + (i % 80), clientY: 10 + Math.floor(i / 80) * 10, target: { closest: s => s === "[data-mold-canvas]" ? svg : null } });
    clock += 10;
  }
  assert.ok(Number(ui.points.textContent.split(" ")[0]) < 400);
  // Finish drawing at 55 s then wait past 60 s wall-clock: Validate stays enabled because lastT <= 60000
  for (let i = 0; i < 20; i++) {
    clock += 2500;
    listeners.get("pointermove")({ buttons: 1, clientX: 10 + (i % 2 ? 3 : 6), clientY: 50, target: { closest: s => s === "[data-mold-canvas]" ? svg : null } });
  }
  clock += 15000;
  tickFn();
  assert.equal(ui.button.disabled, false);
  close();
});

test("Ferreiro: the hammer played through the UI is accepted by the real engine, and a wrong force restarts for free", async () => {
  const engine = require("../../integration/host/workshop-engine.cjs");
  let module, clock = 1_000_000;
  const winListeners = new Map(), boxListeners = new Map();
  const window = {
    AetheriusUI: { registerModule(v) { module = v; } }, setInterval() { return 1; }, clearInterval() {},
    addEventListener(t, fn) { if (!winListeners.has(t)) winListeners.set(t, new Set()); winListeners.get(t).add(fn); },
    removeEventListener(t, fn) { winListeners.get(t)?.delete(fn); },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/professions-module.js"), "utf8"),
    { window, Date: { now: () => clock } });
  const container = {
    classList: { add() {}, remove() {} }, innerHTML: "",
    addEventListener(t, fn) { if (!boxListeners.has(t)) boxListeners.set(t, new Set()); boxListeners.get(t).add(fn); },
    removeEventListener(t, fn) { boxListeners.get(t)?.delete(fn); },
    contains() { return true; }, querySelector() { return null; }, querySelectorAll() { return []; }, replaceChildren() { this.innerHTML = ""; },
  };
  // Real engine as the server, already at SHAPE_METAL (heated session).
  const session = { heated: true };
  const w = engine.begin({ profession: "blacksmith", recipeId: "blacksmith.iron-sword", requiredRank: "apprentice" }, clock, session);
  while (w.stage !== "SHAPE_METAL") {
    const c = w.challenge, at = c.cycleStartedAt + Math.ceil((clock + 400 - c.cycleStartedAt) / c.cycleMs) * c.cycleMs + c.targetMs;
    engine.input(w, { action: "strike", expectedStage: w.stage, attemptId: c.attemptId }, at); clock = at;
  }
  const errors = [];
  const context = {
    route: "/professions/blacksmith-workshop",
    async request(_m, action, payload) {
      if (action === "craftingWorkshopSnapshot") return { ok: true, workshopId: "ws", profession: { rank: "apprentice" },
        recipes: [{ id: "blacksmith.iron-sword", name: "Espada", requiredRank: "apprentice", hasIngredients: true }], forge: engine.forgeView(w, clock) };
      try { engine.input(w, { ...payload, expectedStage: w.stage }, clock); return { ok: true, forge: engine.forgeView(w, clock) }; }
      catch (error) { errors.push(error.code); return { ok: false, code: error.code, message: error.code, forge: engine.forgeView(w, clock) }; }
    }
  };
  const flush = () => new Promise(r => setImmediate(r));
  module.mount(container, context);
  await flush();
  assert.equal(w.stage, "SHAPE_METAL");
  // The board is 200×200 px; client coordinates map 1:1 onto the [0,1] space the server checks.
  const board = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 }) };
  const strike = async (target, holdMs, dx = 0) => {
    for (const fn of boxListeners.get("pointerdown")) fn({ button: 0, clientX: (target.x + dx) * 200, clientY: target.y * 200, preventDefault() {}, target: { closest: s => s === "[data-forge-board]" ? board : null } });
    clock += holdMs;
    for (const fn of winListeners.get("pointerup")) fn({});
    clock += 250;
    await flush();
  };

  // A strike that is too strong is caught at once: feedback, sequence restarts locally, nothing is sent.
  const first = w.challenge;
  await strike(first.targets[0], first.targets[0].force);
  await strike(first.targets[1], first.targets[1].force + first.targets[1].tolerance + 120);
  assert.match(container.innerHTML, /Golpe 2 forte demais/);
  assert.deepEqual(errors, []);
  // An off-point strike is reported the same way.
  await strike(first.targets[0], first.targets[0].force, .3);
  assert.match(container.innerHTML, /Golpe 1 fora do ponto/);

  // Every point with the right force: the real engine accepts and advances to COOL.
  for (const target of w.challenge.targets) await strike(target, target.force);
  assert.equal(w.stage, "COOL");
  assert.deepEqual(errors, []);
});

test("Meridian profession UI delegates /professions/alchemist-workshop to AetheriusAlchemyWorkshop and keeps Enchanter closed", () => {
  let definition;
  let mountedCtx = null;
  const ui = {
    registerModule(value) { definition = value; return () => {}; },
    getRegisteredModuleIds() { return ["professions"]; },
  };
  const window = {
    AetheriusUI: ui,
    crypto: { randomUUID: () => "test-id-00000000-0000-4000-8000-000000000009" },
  };
  const alchSource = fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/alchemy/alchemy-module.js"), "utf8");
  const profSource = fs.readFileSync(path.join(__dirname, "../../integration/ui/modules/professions/professions-module.js"), "utf8");
  vm.runInNewContext(profSource, { window, Math, Date, String, Number, Promise });
  vm.runInNewContext(alchSource, { window, Math, Date, String, Number, Promise });

  assert.ok(definition.subroutes.includes("/professions/alchemist-workshop"));
  assert.ok(definition.assets.includes("modules/professions/alchemy/alchemy-module.css"));
  assert.equal(typeof window.AetheriusAlchemyWorkshop?.mount, "function");

  const origMount = window.AetheriusAlchemyWorkshop.mount;
  let cleanupCalled = false;
  window.AetheriusAlchemyWorkshop = {
    mount(container, context) {
      mountedCtx = context;
      container.innerHTML = "alchemist-mounted";
      return () => { cleanupCalled = true; };
    },
  };
  const container = { innerHTML: "", replaceChildren() { this.innerHTML = ""; } };
  const unmount = definition.mount(container, { route: "/professions/alchemist-workshop", request: async () => ({ ok: true }) });
  assert.equal(mountedCtx?.route, "/professions/alchemist-workshop");
  assert.equal(container.innerHTML, "alchemist-mounted");
  unmount();
  assert.equal(cleanupCalled, true);
  assert.equal(typeof origMount, "function");
});
