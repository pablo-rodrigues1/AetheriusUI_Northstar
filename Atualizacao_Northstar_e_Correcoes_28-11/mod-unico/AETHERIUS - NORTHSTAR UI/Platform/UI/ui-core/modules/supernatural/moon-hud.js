(function () {
  'use strict';
  let display, timer, readyFrame, lastPhase = -1;
  const phases = [.5, .625, .75, .875, 0, .125, .25, .375];
  function litPath(p) {
    const cx = 50, cy = 50, r = 28;
    if (p === 0) return '';
    if (p === .5) return `M22,50a28,28 0 1,0 56,0a28,28 0 1,0 -56,0`;
    const rx = Math.abs(Math.cos(2 * Math.PI * p)) * r;
    const waxing = p < .5, gibbous = p > .25 && p < .75;
    return waxing
      ? `M50,22A28,28 0 0,1 50,78A${rx},28 0 0,${gibbous ? 1 : 0} 50,22Z`
      : `M50,22A28,28 0 0,0 50,78A${rx},28 0 0,${gibbous ? 0 : 1} 50,22Z`;
  }
  function hide() {
    if (readyFrame) cancelAnimationFrame(readyFrame);
    readyFrame = 0;
    if (display) { display.style.display = 'none'; display.classList.remove('sn-moon-ready'); }
    lastPhase = -1;
  }
  window.setMoonHud = function (value) {
    clearTimeout(timer);
    if (!value || value.v !== 1 || !Number.isInteger(value.phase) || value.phase < 0 || value.phase > 7 ||
        typeof value.full !== 'boolean' || value.full !== (value.phase === 0)) { hide(); return; }
    if (!display) {
      let ticks = '', lights = '';
      for (let k = 0; k < 8; k++) {
        const a = -Math.PI / 2 + k * Math.PI / 4;
        ticks += `<line class="sn-moon-tick" x1="${50 + Math.cos(a)*38}" y1="${50 + Math.sin(a)*38}" x2="${50 + Math.cos(a)*44}" y2="${50 + Math.sin(a)*44}"/>`;
        lights += `<path class="sn-moon-light" d="${litPath(phases[k])}" fill="#e9dfd2"/>`;
      }
      const template = document.createElement('template');
      template.innerHTML = `<div id="sn-moon-hud" aria-label="Fase da Lua de Masser"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="34" fill="none" stroke="#efe6da44" stroke-width="1"/>${ticks}<path d="M50 0l4 5-4 5-4-5z" fill="#d9a441"/><circle cx="50" cy="50" r="28" fill="#2a2622" stroke="#efe6da66" stroke-width=".8"/>${lights}<g class="sn-moon-full-only"><circle class="sn-moon-breathe" cx="50" cy="50" r="40" fill="none" stroke="#ffc35a" stroke-width="1.6"/><path d="M36 50q14-11 28 0q-14 11-28 0z" fill="#d9a441" opacity=".85"/><path d="M50 42q-2.5 8 0 16q2.5-8 0-16z" fill="#120c05"/></g></svg></div>`;
      display = template.content.firstElementChild;
      document.body.appendChild(display);
    }
    const immediate = display.style.display !== 'block';
    if (immediate) display.classList.remove('sn-moon-ready');
    if (lastPhase !== value.phase) {
      display.querySelectorAll('.sn-moon-tick').forEach((node, i) => node.classList.toggle('on', i === value.phase));
      display.querySelectorAll('.sn-moon-light').forEach((node, i) => node.classList.toggle('on', i === value.phase));
      display.classList.toggle('sn-moon-full', value.full);
      lastPhase = value.phase;
    }
    display.style.display = 'block';
    if (immediate) readyFrame = requestAnimationFrame(() => {
      readyFrame = requestAnimationFrame(() => { readyFrame = 0; display.classList.add('sn-moon-ready'); });
    });
    timer = setTimeout(hide, 3500);
  };
})();
