'use strict';
// Server-authoritative workshop minigames for the five artisans.
// Generalizes aetherius-server gamemode/professions/workshop.cjs (Tanner + Blacksmith) into two families:
//   precision: prepare → trace → rhythm → closing stage  (Tanner, Tailor, Artificer)
//   forge:     four stages of timed strikes               (Blacksmith, Cook)
// Closing stages differ per craft: Tanner finish timing, Tailor hem sequence, Artificer circular polish.
// The Cook's third stage is a heat-control game instead of strikes.
// Hit zones shrink with every hit inside a multi-hit stage and with the recipe tier.
const {randomInt, randomUUID} = require('node:crypto');

function fail(code, extra) { throw Object.assign(new Error(code), {code}, extra); }

// Closed outlines: each category has its own silhouette with rounded corners and cutouts.
const moldShapes = {
  tanner: {
    chest: [[.3,.15],[.4,.11],[.44,.2],[.5,.23],[.56,.2],[.6,.11],[.7,.15],[.81,.25],[.75,.39],[.69,.36],[.73,.76],[.68,.84],[.5,.88],[.32,.84],[.27,.76],[.31,.36],[.25,.39],[.19,.25]],
    boot: [[.28,.12],[.65,.12],[.67,.2],[.63,.3],[.64,.58],[.72,.65],[.86,.69],[.9,.75],[.88,.83],[.78,.87],[.22,.87],[.17,.83],[.16,.76],[.22,.69],[.27,.63],[.25,.4],[.29,.31],[.25,.2]],
    glove: [[.28,.87],[.24,.7],[.23,.46],[.17,.35],[.18,.28],[.22,.27],[.3,.37],[.3,.15],[.34,.1],[.38,.14],[.39,.29],[.43,.11],[.48,.1],[.51,.3],[.55,.14],[.6,.15],[.62,.36],[.68,.25],[.72,.27],[.7,.49],[.64,.68],[.62,.87]],
    hood: [[.5,.09],[.66,.12],[.77,.2],[.82,.33],[.8,.47],[.73,.58],[.76,.77],[.67,.86],[.55,.8],[.5,.74],[.45,.8],[.33,.86],[.24,.77],[.27,.58],[.2,.47],[.18,.33],[.23,.2],[.34,.12]],
    accessory: [[.14,.32],[.24,.28],[.4,.29],[.43,.25],[.57,.25],[.6,.29],[.76,.28],[.86,.32],[.9,.42],[.86,.5],[.89,.58],[.85,.68],[.6,.7],[.57,.75],[.43,.75],[.4,.7],[.15,.68],[.1,.58],[.14,.5],[.1,.42]]
  },
  tailor: {
    robe: [[.32,.12],[.42,.1],[.45,.18],[.5,.2],[.55,.18],[.58,.1],[.68,.12],[.88,.27],[.8,.4],[.71,.35],[.7,.56],[.79,.88],[.67,.91],[.5,.89],[.33,.91],[.21,.88],[.3,.56],[.29,.35],[.2,.4],[.12,.27]],
    boot: [[.3,.11],[.62,.11],[.66,.17],[.62,.28],[.65,.59],[.72,.64],[.83,.67],[.89,.73],[.89,.82],[.83,.87],[.19,.87],[.14,.82],[.15,.75],[.22,.7],[.29,.61],[.27,.4],[.31,.3],[.27,.17]],
    glove: [[.32,.88],[.29,.68],[.26,.47],[.18,.37],[.18,.31],[.22,.29],[.31,.38],[.32,.17],[.36,.12],[.4,.16],[.41,.3],[.46,.12],[.5,.12],[.53,.31],[.57,.17],[.62,.18],[.63,.37],[.68,.29],[.72,.31],[.7,.49],[.66,.68],[.64,.88]],
    hood: [[.5,.1],[.63,.12],[.74,.18],[.8,.29],[.81,.42],[.76,.53],[.68,.6],[.73,.79],[.63,.87],[.5,.76],[.37,.87],[.27,.79],[.32,.6],[.24,.53],[.19,.42],[.2,.29],[.26,.18],[.37,.12]],
    accessory: [[.12,.34],[.2,.29],[.32,.34],[.39,.27],[.44,.33],[.5,.18],[.56,.33],[.61,.27],[.68,.34],[.8,.29],[.88,.34],[.86,.48],[.8,.58],[.68,.63],[.5,.66],[.32,.63],[.2,.58],[.14,.48]]
  },
  artificer: {
    ring: [[.5,.08],[.59,.12],[.66,.21],[.64,.29],[.72,.34],[.79,.42],[.83,.53],[.82,.65],[.76,.76],[.65,.83],[.5,.87],[.35,.83],[.24,.76],[.18,.65],[.17,.53],[.21,.42],[.28,.34],[.36,.29],[.34,.21],[.41,.12]],
    necklace: [[.5,.1],[.62,.12],[.73,.18],[.81,.27],[.84,.38],[.81,.5],[.74,.6],[.64,.68],[.59,.69],[.56,.8],[.5,.89],[.44,.8],[.41,.69],[.36,.68],[.26,.6],[.19,.5],[.16,.38],[.19,.27],[.27,.18],[.38,.12]],
    backpack: [[.35,.12],[.39,.08],[.61,.08],[.65,.12],[.65,.19],[.77,.2],[.82,.27],[.84,.45],[.8,.5],[.84,.55],[.84,.8],[.78,.88],[.62,.9],[.58,.85],[.42,.85],[.38,.9],[.22,.88],[.16,.8],[.16,.55],[.2,.5],[.16,.45],[.18,.27],[.23,.2],[.35,.19]],
    device: [[.44,.08],[.56,.08],[.58,.18],[.66,.21],[.73,.15],[.82,.24],[.76,.31],[.79,.4],[.9,.43],[.9,.56],[.79,.59],[.76,.67],[.82,.75],[.73,.84],[.66,.78],[.58,.81],[.56,.91],[.44,.91],[.42,.81],[.34,.78],[.27,.84],[.18,.75],[.24,.67],[.21,.59],[.1,.56],[.1,.43],[.21,.4],[.24,.31],[.18,.24],[.27,.15],[.34,.21],[.42,.18]]
  }
};

function moldKind(recipe) {
  const profession = recipe.profession;
  const category = String(recipe.recipeCategory || '').toLowerCase();
  const name = String(recipe.name || recipe.displayName || recipe.output?.name || recipe.recipeId || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const patterns = profession === 'artificer' ? [
    ['backpack', /backpack|mochila/], ['device', /device|dispositivo|gear|engrenagem|lantern|lanterna|dwemer/],
    ['necklace', /necklace|amulet|colar|amuleto|pendant|pingente/], ['ring', /ring|anel/]
  ] : [
    ['boot', /boot|bota|sapato|shoe/], ['glove', /glove|gauntlet|bracer|luva|manopla|bracadeira/],
    ['hood', /hood|helm|helmet|capuz|elmo/], ['accessory', /accessory|acessorio|belt|cinto|circlet|diadema|coroa/],
    [profession === 'tanner' ? 'chest' : 'robe', /chest|armor|armadura|peitoral|cuirass|robe|tunica|manto|vest/]
  ];
  // Broad catalog categories (equipment, common-apparel, jewelry) need the item's name to choose a silhouette.
  return patterns.find(([, re]) => re.test(category))?.[0] || patterns.find(([, re]) => re.test(name))?.[0]
    || (profession === 'artificer' ? (category === 'jewelry' ? 'ring' : 'device') : profession === 'tanner' ? 'chest' : 'robe');
}

function moldContour(profession, kind, detailed) {
  const outline = moldShapes[profession][kind];
  const points = [];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    points.push(a);
    // A small notch adds a distinct detailed variant without crossing the outline.
    if (detailed && i % 4 === 1) {
      points.push([+(a[0] * .55 + b[0] * .45 + (b[1]-a[1]) * .16).toFixed(4), +(a[1] * .55 + b[1] * .45 - (b[0]-a[0]) * .16).toFixed(4)]);
    } else if (outline.length < 18) points.push([(a[0]+b[0])/2, (a[1]+b[1])/2]);
  });
  return [...points, points[0]];
}

// Compatibility exports for consumers using the default silhouette.
const contours = Object.freeze({tanner: moldContour('tanner', 'chest', false), tailor: moldContour('tailor', 'robe', false), artificer: moldContour('artificer', 'ring', false)});

const profiles = Object.freeze({
  tanner: {family: 'precision', stages: ['PREPARE_TABLE', 'BUILD_MOLD', 'SEW', 'FINISH'], closing: 'leather-carve',
    traceMaterial: {itemKey: 'Skyrim.esm|0800E4', editorId: 'LeatherStrips', start: 2, failure: 1, retry: 2},
    needsWorkflow: recipe => recipe.recipeCategory === 'equipment'},
  tailor: {family: 'precision', stages: ['SPREAD_CLOTH', 'MARK_PATTERN', 'STITCH_SEAMS', 'HEM'], closing: 'hem-sequence',
    traceMaterial: {itemKey: 'Skyrim.esm|034CD6', editorId: 'RuinsLinenPile01', start: 2, failure: 1, retry: 2},
    needsWorkflow: () => true},
  artificer: {family: 'precision', stages: ['PREPARE_BENCH', 'ENGRAVE_DESIGN', 'SET_PIECES', 'POLISH'], closing: 'polish-circles',
    traceMaterial: {itemKey: 'Skyrim.esm|033760', editorId: 'Charcoal', start: 1, failure: 1, retry: 1},
    needsWorkflow: () => true},
  blacksmith: {family: 'forge', stages: ['HEAT_FORGE', 'MELT_METAL', 'SHAPE_METAL', 'COOL'],
    sessionFuel: null, special: {}, needsWorkflow: () => true},
  cook: {family: 'forge', stages: ['KINDLE_FIRE', 'PREPARE_INGREDIENTS', 'COOK', 'SEASON'],
    // One firewood lights the fire for the whole station session, like forge.heated.
    sessionFuel: {itemKey: 'Skyrim.esm|06F993', editorId: 'Firewood01', count: 1}, special: {COOK: 'heat-control', SEASON: 'season-balance'}, needsWorkflow: () => true}
});

const ranks = ['novice', 'apprentice', 'adept', 'expert', 'master'];
// Hit-zone scale by recipe tier: harder recipes demand more precision.
const tierScale = Object.freeze({novice: 1, apprentice: .88, adept: .77, expert: .67, master: .58});

const defaults = Object.freeze({
  shrinkPerHit: .9, shrinkFloor: .5,
  traceMinimumMs: 10000, traceMaximumMs: 60000, traceCoverage: .9, traceRadius: .055, traceMaxOutside: .1,
  rhythmIntervalMs: 2250, rhythmToleranceMs: 650, rhythmMaxErrors: 5, rhythmSmall: 8, rhythmLarge: 10,
  finishCycleMs: 3000, finishToleranceMs: 450,
  strikeCycleMs: 2500, strikeToleranceMs: 450, strikeRequired: 3, strikeMinGapMs: 300,
  // Hem: alternate stitches on both edges of the cloth, in order, against the clock.
  hemPoints: 6, hemRadius: .075, hemMsPerPoint: 1400, hemMinGapMs: 120,
  // Polish: rub in circles inside a ring at a steady speed.
  polishTurns: 5, polishRadius: .3, polishThickness: .2, polishMinSpeed: .45, polishMaxSpeed: 1.8, polishMaxPoints: 450,
  // Heat: keep the pot temperature inside the zone until the dish is done.
  heatTickMs: 100, heatMaxTicks: 220, heatDoneTicks: 50, heatStart: .3, heatCenter: .6, heatHalf: .12,
  heatUp: .03, heatCool: .014, heatNoise: .01, heatBurnAt: .93, heatBurnTicks: 12, heatMaxInputs: 400,
  latencyMs: 500,
  // Season: pull the flavour point toward a jar's corner; holding longer pours more.
  seasonRadius: .085, seasonStep: .16, seasonHoldUnitMs: 400, seasonMinHoldMs: 80, seasonMaxHoldMs: 1600, seasonMaxPinches: 8, seasonNoise: .15, seasonMaxMs: 45000
});

const round = (value, places = 4) => Math.round(value * 10 ** places) / 10 ** places;
function profileOf(profession) { return profiles[profession] || fail('PROFESSION_NOT_IN_WORKSHOP'); }
function tierOf(recipe) { return ranks.includes(recipe.requiredRank) ? recipe.requiredRank : 'novice'; }
function shrink(hits, cfg) { return Math.max(cfg.shrinkFloor, cfg.shrinkPerHit ** hits); }
function zone(w, cfg, hits = 0) { return tierScale[w.tier] * shrink(hits, cfg); }

function hemTargets(w, cfg) {
  const count = cfg.hemPoints + ranks.indexOf(w.tier);
  return Array.from({length: count}, (_, i) => ({
    x: round(.1 + .8 * i / (count - 1) + (randomInt(0, 41) - 20) / 1000, 3),
    y: i % 2 ? .68 : .32,
    r: round(cfg.hemRadius * zone(w, cfg, i), 4)
  }));
}

function setChallenge(w, now, cfg) {
  const p = profileOf(w.profession), role = w.stageIndex;
  if (w.stage === 'FINAL_COMMIT') { w.challenge = null; return; }
  if (p.family === 'forge') {
    if (w.profession === 'blacksmith' && w.stage === 'HEAT_FORGE') {
      w.challenge = {kind: 'forge-bellows', attemptId: randomUUID(), startedAt: now, tickMs: 100, maxTicks: 400,
        start: randomInt(200, 251) / 1000, center: randomInt(560, 641) / 1000,
        zoneHalf: round(.12 * zone(w, cfg)), zoneShrink: cfg.shrinkPerHit, floor: cfg.shrinkFloor,
        doneTicks: 40, minGapMs: 200, maxPumps: 200};
      return;
    }
    if (w.profession === 'blacksmith' && w.stage === 'SHAPE_METAL') {
      w.challenge = {kind: 'forge-hammer', attemptId: randomUUID(), startedAt: now,
        targets: Array.from({length: 4}, (_, i) => ({x: round(.2 + i * .2, 3), y: round(.4 + randomInt(-10, 11) / 100, 3),
          radius: round(.1 * zone(w, cfg, i)), force: randomInt(400, 701), tolerance: Math.round(180 * zone(w, cfg, i))})), maxMs: 15000};
      return;
    }
    if (w.profession === 'blacksmith' && w.stage === 'COOL') {
      w.challenge = {kind: 'forge-quench', attemptId: randomUUID(), startedAt: now, maxMs: 12000,
        dips: Array.from({length: 3}, (_, i) => ({duration: randomInt(1000, 1501), tolerance: Math.round(300 * zone(w, cfg, i))}))};
      return;
    }
    if (p.special[w.stage] === 'season-balance') {
      const corners = {salt: [.5, .1], herbs: [.1, .86], spice: [.9, .86]};
      const inside = () => {
        let a = randomInt(0, 1001) / 1000, b = randomInt(0, 1001) / 1000;
        if (a + b > 1) { a = 1 - a; b = 1 - b; }
        // Keep points away from the edges so every corner stays reachable.
        a = .15 + a * .7; b = .15 + b * .7;
        const s = Math.min(1, a + b) > .85 ? .85 / (a + b) : 1;
        a *= s; b *= s;
        return [round(corners.salt[0] + a * (corners.herbs[0] - corners.salt[0]) + b * (corners.spice[0] - corners.salt[0]), 3),
          round(corners.salt[1] + a * (corners.herbs[1] - corners.salt[1]) + b * (corners.spice[1] - corners.salt[1]), 3)];
      };
      const start = inside();
      let target = inside();
      for (let i = 0; i < 20 && Math.hypot(target[0] - start[0], target[1] - start[1]) < .25; i++) target = inside();
      w.challenge = {kind: 'season-balance', attemptId: randomUUID(), attempt: w.attempt, startedAt: now, corners, start, target,
        radius: round(cfg.seasonRadius * zone(w, cfg)), step: cfg.seasonStep, holdUnitMs: cfg.seasonHoldUnitMs,
        minHoldMs: cfg.seasonMinHoldMs, maxHoldMs: cfg.seasonMaxHoldMs, maxPinches: cfg.seasonMaxPinches, maxMs: cfg.seasonMaxMs,
        noise: Array.from({length: cfg.seasonMaxPinches}, () => round((randomInt(0, 2001) - 1000) / 1000 * cfg.seasonNoise, 3))};
      return;
    }
    if (p.special[w.stage] === 'heat-control') {
      const maxTicks = cfg.heatMaxTicks;
      w.challenge = {kind: 'heat-control', attemptId: randomUUID(), attempt: w.attempt, startedAt: now, tickMs: cfg.heatTickMs, maxTicks,
        doneTicks: cfg.heatDoneTicks, start: cfg.heatStart, center: cfg.heatCenter, zoneHalf: round(cfg.heatHalf * zone(w, cfg)),
        zoneShrink: cfg.shrinkPerHit, zoneFloor: round(cfg.heatHalf * zone(w, cfg) * cfg.shrinkFloor), heatUp: cfg.heatUp, heatCool: cfg.heatCool,
        burnAt: cfg.heatBurnAt, burnTicks: cfg.heatBurnTicks,
        drift: Array.from({length: maxTicks}, () => round((randomInt(0, 2001) - 1000) / 1000 * cfg.heatNoise, 5))};
      return;
    }
    w.challenge = {kind: 'strike-timing', attemptId: randomUUID(), cycleMs: cfg.strikeCycleMs,
      targetMs: randomInt(900, 1801), toleranceMs: Math.round(cfg.strikeToleranceMs * zone(w, cfg, w.completed)), cycleStartedAt: now,
      required: cfg.strikeRequired, completed: w.completed, misses: w.misses};
    return;
  }
  if (w.profession === 'tanner' && (role === 0 || role === 3)) {
    const prepare = role === 0, count = prepare ? 4 : 5;
    const offset = randomInt(-20, 21) / 1000;
    w.challenge = {kind: prepare ? 'leather-stretch' : 'leather-carve', attempt: w.attempt, attemptId: randomUUID(), startedAt: now,
      maxMs: 20000, targets: Array.from({length: count}, (_, i) => {
        const y = round((i + 1) / (count + 1) * .7 + .15 + offset, 3);
        const from = prepare ? (i % 2 ? .78 : .22) : (i % 2 ? .68 : .32);
        const to = prepare ? 1 - from : (i % 2 ? .32 : .68);
        return {x1: from, y1: y, x2: to, y2: round(prepare ? y : y + (i % 2 ? -.04 : .04), 3),
          ...(!prepare ? {xm: .5, ym: round(y + (i % 2 ? .07 : -.07), 3)} : {}),
          radius: round((prepare ? .11 : .085) * zone(w, cfg, i)), duration: prepare ? 800 : 650,
          tolerance: Math.round((prepare ? 250 : 200) * zone(w, cfg, i))};
      })};
    return;
  }
  if (role === 1) w.challenge = {kind: 'mold-trace', category: w.moldKind, target: moldContour(w.profession, w.moldKind, ranks.indexOf(w.tier) >= 2), minimumDurationMs: cfg.traceMinimumMs,
    maximumDurationMs: cfg.traceMaximumMs, radius: round(cfg.traceRadius * zone(w, cfg)), coverage: cfg.traceCoverage,
    maxOutside: cfg.traceMaxOutside, attempt: w.attempt, startedAt: now};
  else if (role === 2) w.challenge = {kind: 'stitch-timing', intervalMs: cfg.rhythmIntervalMs, targetDelayMs: randomInt(700, 1501),
    toleranceMs: Math.round(cfg.rhythmToleranceMs * zone(w, cfg, w.completed)),
    windowStartedAt: now, required: w.requiredBeats, completed: w.completed, errors: w.errors, maxErrors: cfg.rhythmMaxErrors};
  else if (role === 3 && p.closing === 'hem-sequence') {
    const targets = hemTargets(w, cfg);
    w.challenge = {kind: 'hem-sequence', attempt: w.attempt, startedAt: now, targets, timeLimitMs: targets.length * cfg.hemMsPerPoint, minGapMs: cfg.hemMinGapMs};
  } else if (role === 3 && p.closing === 'polish-circles') {
    w.challenge = {kind: 'polish-circles', attempt: w.attempt, startedAt: now, center: [.5, .5], radius: cfg.polishRadius,
      thickness: round(cfg.polishThickness * zone(w, cfg)), shrinkPerTurn: cfg.shrinkPerHit, floor: cfg.shrinkFloor,
      turns: cfg.polishTurns + ranks.indexOf(w.tier), minSpeed: cfg.polishMinSpeed, maxSpeed: cfg.polishMaxSpeed, maxPoints: cfg.polishMaxPoints};
  } else if (role === 3) w.challenge = {kind: 'finish-timing', cycleMs: cfg.finishCycleMs, targetDelayMs: randomInt(800, 2201),
    toleranceMs: Math.round(cfg.finishToleranceMs * zone(w, cfg)), stageStartedAt: now, attempt: w.attempt};
  else w.challenge = null;
}

function transition(w, now, cfg) {
  w.stageIndex++; w.stage = w.stages[w.stageIndex]; w.stageStartedAt = now;
  w.completed = 0; w.misses = 0; w.attempt = 1;
  setChallenge(w, now, cfg);
}

/** session: the station session object; carries `heated` across projects (forge family). */
function begin(recipe, now, session = {}, settings = {}) {
  const cfg = {...defaults, ...settings}, p = profileOf(recipe.profession);
  const w = {workflowId: randomUUID(), profession: recipe.profession, recipeId: recipe.recipeId, family: p.family, tier: tierOf(recipe),
    stages: [...p.stages, 'FINAL_COMMIT'], stageIndex: 0, stage: p.stages[0], stageStartedAt: now, attempt: 1,
    requiredBeats: recipe.tannerCraftingProfile === 'large' || recipe.craftingProfile === 'large' ? cfg.rhythmLarge : cfg.rhythmSmall,
    completed: 0, errors: 0, misses: 0, lastInputAt: 0, challenge: null};
  if (p.family === 'precision') { w.moldKind = moldKind(recipe); w.traceMaterialExempt = settings.traceMaterialExempt === true; }
  // A lit forge or fire skips the first stage for the rest of the station session.
  if (p.family === 'forge' && session.heated) { w.stageIndex = 1; w.stage = w.stages[1]; }
  setChallenge(w, now, cfg);
  return w;
}

/** One 100 ms tick of the pot. The client runs the same step to draw the gauge; the server replays it. */
function stepHeat(state, c, tick, on) {
  const temp = Math.min(1, Math.max(0, state.temp + (on ? c.heatUp : -c.heatCool) + c.drift[tick]));
  let {done, half, over} = state;
  if (Math.abs(temp - c.center) <= half) {
    done++;
    if (done % Math.ceil(c.doneTicks / 4) === 0) half = Math.max(c.zoneFloor, half * c.zoneShrink);
  }
  over = temp >= c.burnAt ? over + 1 : 0;
  return {temp, done, half, over, burnt: over >= c.burnTicks, cooked: done >= c.doneTicks};
}

function simulateHeat(c, inputs) {
  let state = {temp: c.start, done: 0, half: c.zoneHalf, over: 0}, on = false, k = 0;
  for (let tick = 0; tick < c.maxTicks; tick++) {
    while (k < inputs.length && inputs[k].t <= tick * c.tickMs) on = inputs[k++].on;
    state = stepHeat(state, c, tick, on);
    if (state.burnt) return {...state, doneAtMs: null};
    if (state.cooked) return {...state, doneAtMs: (tick + 1) * c.tickMs};
  }
  return {...state, doneAtMs: null};
}

// The bellows warms the air reservoir, which decays slowly and heats the metal with delay.
function stepForgeBellows(state, c, pumps) {
  const air = Math.min(1, state.air + pumps * .32) * .96;
  const temp = Math.max(0, Math.min(1, state.temp + air * .012 - .0025));
  let {done} = state;
  const half = c.zoneHalf * Math.max(c.floor, c.zoneShrink ** Math.floor(done / 10));
  if (Math.abs(temp - c.center) <= half) done++;
  return {air, temp, done};
}

function simulateForgeBellows(c, pumps, ticks) {
  let state = {air: 0, temp: c.start, done: 0}, k = 0;
  for (let tick = 0; tick < ticks; tick++) {
    let count = 0;
    while (k < pumps.length && pumps[k].t <= tick * c.tickMs) { k++; count++; }
    state = stepForgeBellows(state, c, count);
    if (state.done >= c.doneTicks) return {...state, doneAtMs: (tick + 1) * c.tickMs};
  }
  return {...state, doneAtMs: null};
}

/** One pinch: the flavour point moves toward the jar's corner by a dose set by the hold time and the drawn variation. */
function stepSeason(point, c, jar, holdMs, index) {
  const corner = c.corners[jar];
  const dose = Math.min(.9, Math.max(.2, holdMs / c.holdUnitMs) * c.step * (1 + c.noise[index]));
  return [point[0] + (corner[0] - point[0]) * dose, point[1] + (corner[1] - point[1]) * dose];
}

function simulateSeason(c, pinches) {
  let point = [...c.start];
  pinches.forEach((pinch, i) => { point = stepSeason(point, c, pinch.jar, pinch.up - pinch.down, i); });
  return {point, distance: Math.hypot(point[0] - c.target[0], point[1] - c.target[1])};
}

/** Counts full turns rubbed inside the ring at a valid speed and in one direction. */
function simulatePolish(c, path) {
  let accumulated = 0, direction = 0, turns = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], dt = b.t - a.t;
    if (dt < 15) continue;
    const thickness = c.thickness * Math.max(c.floor, c.shrinkPerTurn ** turns);
    const ra = Math.hypot(a.x - c.center[0], a.y - c.center[1]), rb = Math.hypot(b.x - c.center[0], b.y - c.center[1]);
    if (Math.abs(ra - c.radius) > thickness / 2 || Math.abs(rb - c.radius) > thickness / 2) continue;
    let delta = Math.atan2(b.y - c.center[1], b.x - c.center[0]) - Math.atan2(a.y - c.center[1], a.x - c.center[0]);
    if (delta > Math.PI) delta -= 2 * Math.PI;
    if (delta < -Math.PI) delta += 2 * Math.PI;
    const speed = Math.abs(delta) / (2 * Math.PI) / (dt / 1000);
    if (speed < c.minSpeed || speed > c.maxSpeed) continue;
    const sign = Math.sign(delta);
    if (!direction) direction = sign;
    if (sign !== direction) continue;
    accumulated += Math.abs(delta);
    turns = Math.floor(accumulated / (2 * Math.PI));
  }
  return {turns, accumulated};
}

function timeline(list, max, key) {
  if (!Array.isArray(list) || !list.length || list.length > max) return null;
  let last = -1;
  for (const item of list) {
    if (!item || !Number.isInteger(item.t) || item.t < 0 || item.t < last) return null;
    if (key === 'point' && (!Number.isFinite(item.x) || !Number.isFinite(item.y) || item.x < 0 || item.x > 1 || item.y < 0 || item.y > 1)) return null;
    if (key === 'toggle' && typeof item.on !== 'boolean') return null;
    last = item.t;
  }
  return last;
}

/** A failed closing game is free: the stage restarts with a new challenge. */
function retry(w, now, cfg, code) {
  w.attempt++; w.stageStartedAt = now; setChallenge(w, now, cfg);
  fail(code, {charges: []});
}

/**
 * Applies one player input. Returns {charges:[{itemKey,count,reason}], heated?:true} for the host to
 * settle in the same inventory transaction it already uses for the Tanner mold (chargeMold).
 * Throws {code} on rejected input; failed games throw after updating the retry state.
 */
function input(w, payload, now, settings = {}) {
  const cfg = {...defaults, ...settings}, p = profileOf(w?.profession);
  if (!w || payload.expectedStage !== w.stage) fail('WORKSHOP_STAGE_CHANGED');
  if (w.stage === 'FINAL_COMMIT') fail('WORKSHOP_ALREADY_READY');
  const charges = [];
  const c = w.challenge;

  if (c?.kind === 'forge-bellows') {
    if (payload.action !== 'bellows') fail('INVALID_WORKSHOP_INPUT');
    if (payload.attemptId !== c.attemptId) fail('WORKSHOP_ATTEMPT_STALE');
    const {pumps, elapsedMs} = payload;
    if (!Array.isArray(pumps) || pumps.length > c.maxPumps || !Number.isInteger(elapsedMs) || elapsedMs < c.tickMs ||
        elapsedMs > c.maxTicks * c.tickMs || elapsedMs % c.tickMs !== 0) fail('INVALID_WORKSHOP_INPUT');
    let last = -c.minGapMs;
    for (const pump of pumps) {
      if (!pump || !Number.isInteger(pump.t) || pump.t < 0 || pump.t >= elapsedMs || pump.t - last < c.minGapMs) fail('INVALID_WORKSHOP_INPUT');
      last = pump.t;
    }
    if (now - c.startedAt + cfg.latencyMs < elapsedMs) fail('WORKSHOP_TOO_EARLY');
    const result = simulateForgeBellows(c, pumps, elapsedMs / c.tickMs);
    if (result.doneAtMs === null) retry(w, now, cfg, 'FORGE_NOT_HEATED');
    transition(w, now, cfg);
    return {charges, heated: true};
  }

  if (p.family === 'forge' && (c?.kind === 'forge-hammer' || c?.kind === 'forge-quench')) {
    const hammer = c.kind === 'forge-hammer';
    if (payload.action !== (hammer ? 'hammer' : 'quench')) fail('INVALID_WORKSHOP_INPUT');
    if (payload.attemptId !== c.attemptId) fail('WORKSHOP_ATTEMPT_STALE');
    const entries = hammer ? payload.hits : payload.dips;
    const expected = hammer ? c.targets : c.dips;
    if (!Array.isArray(entries) || entries.length !== expected.length) fail('INVALID_WORKSHOP_INPUT');
    let last = 0, ok = true;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i], target = expected[i];
      if (!e || !Number.isInteger(e.down) || !Number.isInteger(e.up) || e.down < last || e.up <= e.down || e.up > 600000 ||
          (hammer && (!Number.isFinite(e.x) || !Number.isFinite(e.y) || e.x < 0 || e.x > 1 || e.y < 0 || e.y > 1))) fail('INVALID_WORKSHOP_INPUT');
      if (e.up > c.maxMs || Math.abs(e.up - e.down - (hammer ? target.force : target.duration)) > target.tolerance ||
          (hammer && Math.hypot(e.x - target.x, e.y - target.y) > target.radius)) ok = false;
      last = e.up;
    }
    if (now - c.startedAt + cfg.latencyMs < last) fail('WORKSHOP_TOO_EARLY');
    if (!ok) retry(w, now, cfg, hammer ? 'FORGE_HAMMER_MISSED' : 'FORGE_QUENCH_MISSED');
    transition(w, now, cfg);
    return {charges};
  }

  if (p.family === 'forge' && c?.kind === 'season-balance') {
    if (payload.action !== 'season') fail('INVALID_WORKSHOP_INPUT');
    if (payload.attemptId !== c.attemptId) fail('WORKSHOP_ATTEMPT_STALE');
    const pinches = payload.pinches;
    if (!Array.isArray(pinches) || !pinches.length || pinches.length > c.maxPinches) fail('INVALID_WORKSHOP_INPUT');
    let last = 0;
    for (const pinch of pinches) {
      if (!pinch || !Object.hasOwn(c.corners, pinch.jar) || !Number.isInteger(pinch.down) || !Number.isInteger(pinch.up)
        || pinch.down < last || pinch.up - pinch.down < c.minHoldMs || pinch.up - pinch.down > c.maxHoldMs || pinch.up > c.maxMs) fail('INVALID_WORKSHOP_INPUT');
      last = pinch.up;
    }
    if (now - c.startedAt + cfg.latencyMs < last) fail('WORKSHOP_TOO_EARLY');
    if (simulateSeason(c, pinches).distance > c.radius) retry(w, now, cfg, 'SEASON_MISSED');
    transition(w, now, cfg);
    return {charges};
  }

  if (p.family === 'forge' && c?.kind === 'heat-control') {
    if (payload.action !== 'cook') fail('INVALID_WORKSHOP_INPUT');
    if (payload.attemptId !== c.attemptId) fail('WORKSHOP_ATTEMPT_STALE');
    if (timeline(payload.inputs, cfg.heatMaxInputs, 'toggle') === null) fail('INVALID_WORKSHOP_INPUT');
    const result = simulateHeat(c, payload.inputs);
    if (result.burnt) retry(w, now, cfg, 'DISH_BURNT');
    if (result.doneAtMs === null) retry(w, now, cfg, 'DISH_NOT_READY');
    // The replayed cooking time cannot be shorter than the time that really passed.
    if (now - c.startedAt + cfg.latencyMs < result.doneAtMs) fail('WORKSHOP_TOO_EARLY');
    transition(w, now, cfg);
    return {charges};
  }

  if (p.family === 'forge') {
    if (payload.action !== 'strike') fail('INVALID_WORKSHOP_INPUT');
    if (!c || payload.attemptId !== c.attemptId) fail('WORKSHOP_ATTEMPT_STALE');
    if (now - w.lastInputAt < cfg.strikeMinGapMs) fail('WORKSHOP_TOO_EARLY');
    w.lastInputAt = now;
    const phase = (now - c.cycleStartedAt) % c.cycleMs;
    if (Math.abs(phase - c.targetMs) <= c.toleranceMs) w.completed++; else w.misses++;
    if (w.completed >= c.required) {
      const lit = w.stageIndex === 0;
      if (lit && p.sessionFuel) charges.push({itemKey: p.sessionFuel.itemKey, count: p.sessionFuel.count, reason: 'session-fuel'});
      transition(w, now, cfg);
      return {charges, heated: lit || undefined};
    }
    // Misses are free: crafting-base stays tolerant; only the attempt token rotates and the zone narrows on hits.
    setChallenge(w, now, cfg); w.challenge.cycleStartedAt = c.cycleStartedAt;
    return {charges};
  }

  const role = w.stageIndex;
  if (w.profession === 'tanner' && (c?.kind === 'leather-stretch' || c?.kind === 'leather-carve')) {
    const prepare = c.kind === 'leather-stretch';
    if (payload.action !== (prepare ? 'stretch' : 'carve')) fail('INVALID_WORKSHOP_INPUT');
    if (payload.attemptId !== c.attemptId) fail('WORKSHOP_ATTEMPT_STALE');
    if (!Array.isArray(payload.strokes) || payload.strokes.length !== c.targets.length) fail('INVALID_WORKSHOP_INPUT');
    let last = 0, ok = true;
    for (let i = 0; i < c.targets.length; i++) {
      const s = payload.strokes[i], target = c.targets[i];
      if (!s || !Number.isInteger(s.down) || !Number.isInteger(s.up) || s.down < last || s.up <= s.down || s.up > 600000 ||
          !['x1','y1','x2','y2', ...(prepare ? [] : ['xm','ym'])].every(k => Number.isFinite(s[k]) && s[k] >= 0 && s[k] <= 1) ||
          (!prepare && (!Number.isInteger(s.mid) || s.mid < s.down || s.mid > s.up))) fail('INVALID_WORKSHOP_INPUT');
      if (s.up > c.maxMs || Math.hypot(s.x1-target.x1, s.y1-target.y1) > target.radius || Math.hypot(s.x2-target.x2, s.y2-target.y2) > target.radius ||
          (!prepare && Math.hypot(s.xm-target.xm, s.ym-target.ym) > target.radius) || Math.abs(s.up-s.down-target.duration) > target.tolerance) ok = false;
      last = s.up;
    }
    if (now - c.startedAt + cfg.latencyMs < last) fail('WORKSHOP_TOO_EARLY');
    if (!ok) retry(w, now, cfg, prepare ? 'LEATHER_STRETCH_MISSED' : 'LEATHER_CARVE_MISSED');
    transition(w, now, cfg);
    return {charges};
  }
  if (role === 0) {
    transition(w, now, cfg);
    return {charges};
  }
  if (role === 1) {
    if (!['mold', 'trace'].includes(payload.action)) fail('INVALID_WORKSHOP_INPUT');
    const last = timeline(payload.path, 400, 'point');
    if (last !== null && now - c.startedAt + cfg.latencyMs < last) fail('WORKSHOP_TOO_EARLY');
    if (now - w.stageStartedAt < cfg.traceMinimumMs) fail('WORKSHOP_TOO_EARLY');
    if (w.retryCost && !w.traceMaterialExempt) charges.push({itemKey: p.traceMaterial.itemKey, count: w.retryCost, reason: 'trace-retry'});
    w.retryCost = 0;
    if (last === null || !traceCovers(payload.path, c.target, c)) {
      if (!w.traceMaterialExempt) charges.push({itemKey: p.traceMaterial.itemKey, count: p.traceMaterial.failure, reason: 'trace-failure'});
      w.attempt++; w.stageStartedAt = now; w.retryCost = p.traceMaterial.retry; setChallenge(w, now, cfg);
      fail('INVALID_MOLD_TRACE', {charges});
    }
    transition(w, now, cfg);
    return {charges};
  }
  if (role === 2) {
    if (!['stitch', 'beat'].includes(payload.action)) fail('INVALID_WORKSHOP_INPUT');
    const elapsed = now - c.windowStartedAt;
    if (elapsed < 50) fail('WORKSHOP_TOO_EARLY');
    if (Math.abs(elapsed - c.targetDelayMs) <= c.toleranceMs) w.completed++; else w.errors++;
    if (w.errors > cfg.rhythmMaxErrors) { w.completed = 0; w.errors = 0; w.attempt++; }
    if (w.completed >= w.requiredBeats) { w.errors = 0; transition(w, now, cfg); } else setChallenge(w, now, cfg);
    return {charges};
  }
  if (role === 3 && c?.kind === 'hem-sequence') {
    if (payload.action !== 'hem') fail('INVALID_WORKSHOP_INPUT');
    const last = timeline(payload.clicks, c.targets.length, 'point');
    if (last === null || payload.clicks.length !== c.targets.length) fail('INVALID_WORKSHOP_INPUT');
    if (now - c.startedAt + cfg.latencyMs < last) fail('WORKSHOP_TOO_EARLY');
    const ok = last <= c.timeLimitMs && payload.clicks.every((click, i) =>
      Math.hypot(click.x - c.targets[i].x, click.y - c.targets[i].y) <= c.targets[i].r
      && (i === 0 || click.t - payload.clicks[i - 1].t >= c.minGapMs));
    if (!ok) retry(w, now, cfg, 'HEM_MISSED');
    transition(w, now, cfg);
    return {charges};
  }
  if (role === 3 && c?.kind === 'polish-circles') {
    if (payload.action !== 'polish') fail('INVALID_WORKSHOP_INPUT');
    const last = timeline(payload.path, c.maxPoints, 'point');
    if (last === null) fail('INVALID_WORKSHOP_INPUT');
    if (now - c.startedAt + cfg.latencyMs < last) fail('WORKSHOP_TOO_EARLY');
    if (simulatePolish(c, payload.path).turns < c.turns) retry(w, now, cfg, 'POLISH_INCOMPLETE');
    transition(w, now, cfg);
    return {charges};
  }
  if (role === 3) {
    if (payload.action !== 'finish') fail('INVALID_WORKSHOP_INPUT');
    const phase = (now - w.stageStartedAt) % c.cycleMs;
    if (Math.abs(phase - c.targetDelayMs) <= c.toleranceMs) transition(w, now, cfg);
    else { w.attempt++; w.stageStartedAt = now; setChallenge(w, now, cfg); }
    return {charges};
  }
  fail('INVALID_WORKSHOP_INPUT');
}

// Evaluate the actual polyline, including the space BETWEEN input events. Low FPS must
// not turn a straight, valid segment into a jump; interpolation must not follow the target.
function traceSamples(path) {
  if (!Array.isArray(path) || path.length < 2 || timeline(path, 400, 'point') === null) return null;
  const samples = [path[0]];
  let activeMs = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], distance = Math.hypot(b.x - a.x, b.y - a.y), dt = b.t - a.t;
    // Bound missing input; a pause/teleport cannot fabricate seconds of drawing.
    if (distance > .25 || dt > 1000 || (distance > .001 && dt <= 0)) return null;
    if (distance > .001) activeMs += dt;
    const steps = Math.max(1, Math.ceil(distance / .01));
    for (let j = 1; j <= steps; j++) {
      const u = j / steps;
      samples.push({x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, t: a.t + dt * u});
    }
  }
  return {samples, activeMs};
}

function traceCovers(path, contour, cfg) {
  const sampled = traceSamples(path);
  if (!sampled) return false;
  const last = timeline(path, 400, 'point');
  if (last === null || path[0].t !== 0 || last < cfg.minimumDurationMs || last > cfg.maximumDurationMs) return false;
  const lengths = contour.slice(1).map((p, i) => Math.hypot(p[0] - contour[i][0], p[1] - contour[i][1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  const {samples, activeMs} = sampled;
  let progress = 0, outside = 0, reachedAt = null;
  for (let pointIndex = 0; pointIndex < samples.length; pointIndex++) {
    const point = samples[pointIndex];
    const step = pointIndex ? Math.hypot(point.x - samples[pointIndex - 1].x, point.y - samples[pointIndex - 1].y) : 0;
    // Bound advance by physical step + local radius so narrow features never skip across fingers.
    const maxAdvance = Math.min(.08, Math.max(.03, (step * 2 + cfg.radius * 2.4) / total));
    let bestNear = Infinity, bestFwd = Infinity, position = 0, offset = 0;
    for (let i = 0; i < lengths.length; i++) {
      const a = contour[i], b = contour[i + 1], len = lengths[i];
      const u = Math.max(0, Math.min(1, ((point.x-a[0])*(b[0]-a[0])+(point.y-a[1])*(b[1]-a[1])) / (len*len)));
      const d = Math.hypot(point.x-a[0]-u*(b[0]-a[0]), point.y-a[1]-u*(b[1]-a[1]));
      const candidate = (offset + u * len) / total;
      if (candidate >= progress - .08 && candidate <= progress + maxAdvance && d < bestNear) bestNear = d;
      if (candidate >= progress - .025 && candidate <= progress + maxAdvance && d < bestFwd) { bestFwd = d; position = candidate; }
      offset += len;
    }
    if (bestNear > cfg.radius) outside++;
    if (bestFwd <= cfg.radius) {
      progress = Math.max(progress, position);
      if (reachedAt === null && progress >= cfg.coverage * .9) reachedAt = point.t;
    }
  }
  return progress >= cfg.coverage && outside / samples.length <= cfg.maxOutside
    && activeMs >= cfg.minimumDurationMs && reachedAt !== null && reachedAt >= cfg.minimumDurationMs * .7;
}

/** Read model for the forge-family client. */
function forgeView(w, now) {
  if (!w) return null;
  const c = w.challenge;
  const base = {workflowId: w.workflowId, recipeId: w.recipeId, stage: w.stage, stageIndex: w.stageIndex, tier: w.tier};
  if (c?.kind === 'forge-hammer' || c?.kind === 'forge-quench' || c?.kind === 'forge-bellows' || c?.kind === 'season-balance') return {...base, attemptId: c.attemptId, forgeGame: {...c}};
  if (c?.kind === 'heat-control') return {...base, attemptId: c.attemptId, heat: {...c, elapsedMs: now - c.startedAt}};
  return {...base, ...(c ? {attemptId: c.attemptId, cycleMs: c.cycleMs, targetMs: c.targetMs, toleranceMs: c.toleranceMs,
    phaseMs: (now - c.cycleStartedAt) % c.cycleMs, required: c.required, completed: c.completed, misses: c.misses} : {})};
}

module.exports = {profiles, contours, defaults, tierScale, begin, input, forgeView, traceCovers, traceSamples, stepHeat, simulateHeat, stepForgeBellows, simulateForgeBellows, simulatePolish, stepSeason, simulateSeason,
  needsWorkflow: recipe => profileOf(recipe.profession).needsWorkflow(recipe),
  tannerStages: [...profiles.tanner.stages, 'FINAL_COMMIT'], forgeStages: [...profiles.blacksmith.stages, 'FINAL_COMMIT']};
