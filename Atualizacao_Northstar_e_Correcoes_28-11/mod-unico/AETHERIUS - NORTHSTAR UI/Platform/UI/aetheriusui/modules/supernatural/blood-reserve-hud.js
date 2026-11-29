(function () {
  'use strict';
  let display, timer, readyFrame, lastBlood;
  function hide() {
    if (readyFrame) cancelAnimationFrame(readyFrame);
    readyFrame = 0;
    if (display) { display.style.display = 'none'; display.classList.remove('sn-blood-ready'); }
  }
  window.setBloodReserveHud = function (value, options) {
    clearTimeout(timer);
    if (window.aetheriusVeilHudActive || value?.v !== 1 || !Number.isFinite(value.blood)) {
      hide();
      return;
    }
    if (!display) {
      const template = document.createElement('template');
      template.innerHTML = `<div id="sn-blood-reserve-hud" role="progressbar" aria-label="Reserva de Sangue" aria-valuemin="0" aria-valuemax="100"><svg viewBox="0 0 110 200"><defs><linearGradient id="sn-blood-g" x1="0" y1="1" x2=".8" y2="0"><stop stop-color="#520a1a"/><stop offset=".55" stop-color="#a21d35"/><stop offset="1" stop-color="#e05e67"/></linearGradient><clipPath id="sn-blood-v"><path d="M43 43 Q43 37 47 34 L63 34 Q67 37 67 43 L67 146 Q66 154 55 160 Q44 154 43 146Z"/></clipPath></defs><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M55 9l5 8-5 7-5-7z M55 25v7 M39 40l-5-9-8 6 4 19v62l-4 15 6 17 9 8 M71 40l5-9 8 6-4 19v62l4 15-6 17-9 8 M41 161l-8 5 8 3 5-6 M69 161l8 5-8 3-5-6 M37 171 Q55 183 73 171 M43 178 Q55 185 67 178 M55 183v7" stroke="#e8e0da" stroke-width="1.3"/><path d="M37 49l-5 6 M73 49l5 6 M37 143l-4-8 M73 143l4-8 M55 13v7 M55 190l-3 4 3 3 3-3z" stroke="#bc394b" stroke-width="1.5"/><path d="M40 42 Q40 35 46 31 H64 Q70 35 70 42 V145 Q70 155 55 164 Q40 155 40 145Z" fill="#140a0d" stroke="#e9e1db" stroke-width="1.5"/><g clip-path="url(#sn-blood-v)"><rect x="43" y="34" width="24" height="126" fill="#261014"/><g class="sn-blood-liquid"><rect x="43" y="34" width="24" height="126" fill="url(#sn-blood-g)"/><path d="M44 37h22 M47 42v108" stroke="#f5a3a0" opacity=".38"/></g></g><path d="M46 37h18 M45 43v80 M65 43v80 M44 146q2 10 11 14 9-4 11-14" stroke="#f4eae5" stroke-width=".7" opacity=".8"/><g class="sn-blood-pulse"><path class="sn-blood-heartbeat" d="M34 28 Q55 16 76 28 M34 159 Q55 177 76 159" stroke="#ff5369" stroke-width="2"/></g><g class="sn-blood-alarm" stroke="#e04d5d" stroke-width="1.3"><path d="M28 78l-4 6 4 6 4-6z M82 78l4 6-4 6-4-6z"/></g></g></svg></div>`;
      display = template.content.firstElementChild;
      // Aetherius (24/11): o estado da reserva escrito embaixo do frasco (antes só cor/animação).
      const label = document.createElement('span');
      label.className = 'sn-blood-label';
      label.setAttribute('aria-live', 'polite');
      display.appendChild(label);
      document.body.appendChild(display);
    }
    const blood = Math.max(0, Math.min(100, value.blood));
    const immediate = display.style.display !== 'block' || options?.immediate === true;
    if (immediate) {
      if (readyFrame) cancelAnimationFrame(readyFrame);
      display.classList.remove('sn-blood-ready');
    }
    // Natural fractional drain arrives every second. Avoid restarting the expensive
    // filter transition until the visible level changes meaningfully, while
    // projecting endpoints and critical/feral boundaries without delay.
    const boundaryChanged = lastBlood !== undefined && (
      (lastBlood <= 30) !== (blood <= 30) ||
      (lastBlood === 0) !== (blood === 0) ||
      (lastBlood === 100) !== (blood === 100)
    );
    if (immediate || boundaryChanged || Math.abs(blood - lastBlood) >= 0.5) {
      display.style.setProperty('--sn-blood-fill', String(blood / 100));
      display.style.setProperty('--sn-blood-glow', String(1 - blood / 100));
      display.classList.toggle('sn-blood-critical', blood <= 30);
      display.classList.toggle('sn-blood-feral', blood === 0);
      const text = blood === 0 ? 'FERAL' : blood <= 30 ? 'SEDE CRÍTICA' : '';
      const label = display.querySelector('.sn-blood-label');
      if (label && label.textContent !== text) label.textContent = text;
      lastBlood = blood;
    }
    const accessibleBlood = blood.toFixed(1);
    if (display.getAttribute('aria-valuenow') !== accessibleBlood) display.setAttribute('aria-valuenow', accessibleBlood);
    display.style.display = 'block';
    if (immediate) {
      readyFrame = requestAnimationFrame(() => {
        readyFrame = requestAnimationFrame(() => { readyFrame = 0; display.classList.add('sn-blood-ready'); });
      });
    }
    // Feral fica na tela enquanto durar; os outros estados somem depois de 3,5 s.
    if (blood > 0) timer = setTimeout(hide, 3500);
  };
})();
