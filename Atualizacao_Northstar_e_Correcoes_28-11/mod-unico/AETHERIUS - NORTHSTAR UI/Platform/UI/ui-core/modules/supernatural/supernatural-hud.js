(function () {
  'use strict';
  let element, label, progress, ritual, timer;
  let blackout = false;
  const clock = ms => {
    const seconds = Math.floor(ms / 1000);
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  };

  function showRitual() {
    const now = performance.now();
    if (!ritual || now - ritual.at > 3500) {
      if (element) element.hidden = true;
      return;
    }
    if (!element) {
      element = document.createElement('section');
      element.className = 'sn-ritual-hud';
      label = document.createElement('div');
      progress = document.createElement('progress');
      progress.setAttribute('aria-label', 'Progresso do Ritual do Véu');
      element.append(label, progress);
      document.body.appendChild(element);
    }
    const remaining = Math.max(0, ritual.remainingMs - (now - ritual.at));
    const elapsed = ritual.durationMs - remaining;
    label.textContent = 'Ritual do Véu · ' + clock(elapsed) + ' decorridos · ' + clock(Math.ceil(remaining / 1000) * 1000) + ' restantes';
    progress.max = ritual.durationMs;
    progress.value = elapsed;
    element.hidden = false;
    timer = setTimeout(showRitual, 250);
  }

  function project(state) {
    const moon = state?.moon;
    const validMoon = moon?.v === 1 && Number.isInteger(moon.phase) && moon.phase >= 0 && moon.phase <= 7 &&
      typeof moon.full === "boolean" && moon.full === (moon.phase === 0);
    window.setMoonHud?.(validMoon ? moon : null);
    window.setVeilBondHud(validMoon ? null : state?.veil ?? null);
    window.setBloodReserveHud(validMoon ? null : state?.blood ?? null);
    const active = state?.ritual;
    ritual = active && typeof active.id === 'string' && active.durationMs === 300000 &&
      Number.isFinite(active.remainingMs) && active.remainingMs >= 0 && active.remainingMs <= active.durationMs
      ? { ...active, at: performance.now() } : null;
    clearTimeout(timer);
    showRitual();
    const duration = state?.blackoutMs;
    if (duration === null) {
      blackout = false; // The CEF owns the full fade after normal completion.
    } else if (Number.isFinite(duration) && duration >= 1000 && duration <= 1500) {
      if (!blackout) window.setVeilTerrorBlackout(duration);
      blackout = true;
    } else if (duration === 0 || !state) {
      window.setVeilTerrorBlackout(0);
      blackout = false;
    }
  }

  window.addEventListener('aetherius-hud-state', event => {
    try {
      const bytes = Uint8Array.from(atob(event.detail), char => char.charCodeAt(0));
      const packet = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (packet.type !== 'hud' || packet.source !== 'server' || !packet.state) return;
      if (packet.state.supernatural) project(packet.state.supernatural);
      else if (Object.keys(packet.state).length === 0) project(null);
    } catch { /* Malformed bridge message. */ }
  });
})();
