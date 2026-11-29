/* Componente visual de laboratório. Nenhum vínculo a estado/servidor. */
(function(global){
 'use strict';
 let nextId=0;
 function createVeilSeal(assetUrl){
  const prefix='veil-seal-'+(++nextId), el=document.createElement('div');
  el.className='veil-seal';el.setAttribute('aria-hidden','true');
  const href=String(assetUrl || 'witch-gauge-reference.png').replace(/[&"<>]/g, c=>({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;'}[c]));
  el.innerHTML=`<svg viewBox="0 0 786 620" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
   <defs>
    <radialGradient id="${prefix}-glow"><stop offset="0" stop-color="#f3c5ff" stop-opacity=".95"/><stop offset=".26" stop-color="#c23bff" stop-opacity=".72"/><stop offset="1" stop-color="#7b20df" stop-opacity="0"/></radialGradient>
    <clipPath id="${prefix}-left"><path d="M0 0H320 L322 232 343 253 349 351 393 392 V506H0Z"/></clipPath><clipPath id="${prefix}-right"><path d="M786 0H466 L464 232 443 253 437 351 393 392 V506H786Z"/></clipPath>
    <clipPath id="${prefix}-crystal"><path d="M393 96 L467 163 464 232 443 253 437 351 393 392 349 351 343 253 322 232 319 163 Z"/></clipPath>
    <clipPath id="${prefix}-fill"><rect class="veil-fill-clip" x="300" y="96" width="186" height="296"/></clipPath>
   </defs>
   <g transform="translate(0 50)">
    <g class="veil-ambient"><ellipse cx="393" cy="235" rx="290" ry="250" fill="url(#${prefix}-glow)"/></g>
    <g class="veil-left" clip-path="url(#${prefix}-left)"><image class="metal" href="${href}" x="0" y="0" width="786" height="506"/><image class="metal veil-metal-overload" href="${href}" x="0" y="0" width="786" height="506"/><path class="veil-eyes" d="M233 287 Q272 268 314 287 Q272 307 233 287Z"/></g>
    <g class="veil-right" clip-path="url(#${prefix}-right)"><image class="metal" href="${href}" x="0" y="0" width="786" height="506"/><image class="metal veil-metal-overload" href="${href}" x="0" y="0" width="786" height="506"/><path class="veil-eyes" d="M553 287 Q514 268 472 287 Q514 307 553 287Z"/></g>
    <g class="light" clip-path="url(#${prefix}-crystal)"><image href="${href}" x="0" y="0" width="786" height="506" clip-path="url(#${prefix}-fill)"/></g>
    <g class="veil-crystal-glow" clip-path="url(#${prefix}-crystal)"><image href="${href}" x="0" y="0" width="786" height="506" clip-path="url(#${prefix}-fill)"/></g>
    <g class="veil-energy" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <g class="veil-bolts" stroke="#dba2ff" stroke-width="13"><path d="M381 121l-50 38 25 29-82 33 27 23-92 37 31 22-100 48 M405 120l50 39-25 29 82 33-27 23 92 37-31 22 100 48 M371 250l-62 32 23 21-75 44 19 21-77 41 M415 250l62 32-23 21 75 44-19 21 77 41"/><path d="M283 219l-47-35-24 19-65-27 M503 219l47-35 24 19 65-27" stroke-width="7"/></g>
      <g class="veil-demon-effects" stroke="#dca4ff" stroke-width="12"><path d="M178 116 Q107 35 61 -24 Q80 66 141 165 M608 116 Q679 35 725 -24 Q706 66 645 165"/><path d="M74 225l-25-13 M712 225l25-13 M105 372l-18 21 M681 372l18 21 M189 48l-11-28 M597 48l11-28" stroke-width="13"/></g>
      <g class="veil-particles" fill="#ecc6ff" stroke="none"><circle cx="54" cy="127" r="8"/><circle cx="732" cy="127" r="8"/><circle cx="113" cy="323" r="6"/><circle cx="673" cy="323" r="6"/><circle cx="188" cy="-5" r="6"/><circle cx="598" cy="-5" r="6"/><circle cx="280" cy="424" r="7"/><circle cx="506" cy="424" r="7"/></g>
    </g>
    <path class="fracture" d="M392 108l-12 56 20 34-16 52 10 26-9 46 8 61 M339 170l16 26-9 29 18 14 M448 150l-15 28 10 31-15 28 M126 237l34 9 17-12 23 8 M660 237l-34 9-17-12-23 8 M215 334l28-14 20 14-6 24 M571 334l-28-14-20 14 6 24" fill="none" stroke="#e5ddeb" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M393 204l12 20-12 34-12-34z M393 190v-15 M393 271v15" fill="none" stroke="#f3e2ff" stroke-width="3" opacity=".8"/>
   </g></svg>`;
  let first=true, lastValue=100, readyFrame=0, gain=null;
  function applyValue(input, options){
   const n=Number(input);if(!Number.isFinite(n))return false;
   const value=Math.max(0,Math.min(300,n));
   const immediate=first || options?.immediate===true;
   if(immediate){el.classList.remove('veil-transition-ready');if(readyFrame)global.cancelAnimationFrame?.(readyFrame);}
   // One composited transition per delivered value; repeated updates do no work.
   if(first || value!==lastValue || immediate){
    el.style.setProperty('--veil-duration',Number.isFinite(options?.durationMs)?Math.max(20,Math.min(1000,options.durationMs))+'ms':Math.abs(value-lastValue)>=1?'1500ms':'1100ms');
    el.style.setProperty('--veil-fill',String(Math.min(value,100)/100));
    el.style.setProperty('--veil-charge',String(Math.max(0,Math.min(1,(value-100)/100))));
    el.style.setProperty('--veil-open',String(Math.max(0,Math.min(1,(value-200)/100))));
    el.dataset.overload=value>200?'demon':value>100?'charged':'normal';
    el.dataset.stage=value===0?'5':value<=30?'4':value<=50?'3':value<=70?'2':'1';
    lastValue=value;
   }
   if(immediate){
    first=false;
    // The initial projection paints once without transitions before enabling them.
    if(typeof global.requestAnimationFrame==='function'){
     readyFrame=global.requestAnimationFrame(()=>{readyFrame=global.requestAnimationFrame(()=>{readyFrame=0;el.classList.add('veil-transition-ready');});});
    }else el.classList.add('veil-transition-ready');
   }
   return true;
  }
  function cancelGain(){if(gain){global.clearTimeout(gain.timer);gain=null;}}
  function setValue(input, options){
   const value=Number(input);if(!Number.isFinite(value))return false;
   const target=Math.max(0,Math.min(300,value)), immediate=first||options?.immediate===true;
   if(immediate){cancelGain();return applyValue(target,options);}
   if(global.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches){cancelGain();return applyValue(target,{immediate:true});}
   if(gain){
    if(target>lastValue){gain.target=target;return true;}
    cancelGain();return applyValue(target,options);
   }
   if(target-lastValue>=2){
    const stepMs=Number.isFinite(options?.stepMs)?Math.max(20,Math.min(1000,options.stepMs)):100;
    const job=gain={target,stepMs,timer:null};
    function tick(){if(gain!==job)return;if(global.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches){gain=null;applyValue(job.target,{immediate:true});return;}const next=Math.min(job.target,lastValue+1);applyValue(next,{durationMs:job.stepMs});if(next>=job.target){gain=null;return;}job.timer=global.setTimeout(tick,job.stepMs);}
    job.timer=global.setTimeout(tick,stepMs);return true;
   }
   return applyValue(target,options);
  }
  el.style.setProperty('--veil-fill','1');el.dataset.stage='1';el.dataset.overload='normal';return {element:el,setValue,cancelGain};
 }
 global.createVeilSeal=createVeilSeal;
})(window);
