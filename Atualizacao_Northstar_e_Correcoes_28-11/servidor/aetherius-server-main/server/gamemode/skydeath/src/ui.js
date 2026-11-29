'use strict';
function renderHud(model) {
  let root=document.getElementById('skydeath-hud');
  if(!root){
    let style=document.getElementById('skydeath-style');
    if(!style){style=document.createElement('style');style.id='skydeath-style';document.head.appendChild(style);}
    style.textContent=`
    #skydeath-hud{--gold:#e6e6e6;--mint:#e6e6e6;--muted:#b9bcb3;position:fixed;right:3vw;top:50%;transform:translateY(-50%);width:290px;z-index:2147483000;pointer-events:none;color:#e8e5dc;font-family:Georgia,'Times New Roman',serif;text-shadow:0 2px 5px #000}
    #skydeath-hud *{box-sizing:border-box}
    #skydeath-hud .sd-message,#skydeath-hud .sd-action{background:linear-gradient(120deg,#000000cc,#000000cc);border:1px solid #8f8f8f55;border-top:2px solid #e6e6e688;border-radius:8px;box-shadow:0 22px 70px #0009,inset 0 0 70px #e6e6e605}
    #skydeath-hud .sd-action{display:flex;align-items:center;gap:13px;margin:14px 0;padding:14px 16px}
    #skydeath-hud .sd-key{min-width:36px;height:36px;display:flex;align-items:center;justify-content:center;flex-shrink:0;border:1px solid #e6e6e688;border-radius:4px;background:linear-gradient(100deg,#e6e6e620,#e6e6e608);color:#dce5da;font:12px Georgia,serif}
    #skydeath-hud .sd-label{font-size:17px;font-weight:normal;letter-spacing:.3px}
    #skydeath-hud small{display:block;color:#b9bcb3;font:12px/1.7 Arial,sans-serif;margin-top:5px}
    #skydeath-hud .sd-message{padding:16px 18px}
    #skydeath-hud .sd-clock{font:24px Georgia,serif;color:#dce5da;font-variant-numeric:tabular-nums;margin:0 0 8px}
    #skydeath-hud .sd-note{border-left:2px solid #e6e6e688;padding:10px 14px;background:#e6e6e608;color:#c5c8bf;font:12px/1.7 Arial,sans-serif;margin-top:12px}
    @media(max-width:900px){#skydeath-hud{width:245px}#skydeath-hud .sd-label{font-size:15px}}
    `;
    root=document.createElement('aside');root.id='skydeath-hud';document.body.appendChild(root);
  }
  root.replaceChildren();root.hidden=model.phase==='ALIVE'&&!model.aidTarget;if(root.hidden)return;
  const now=model.now||Date.now(),add=(tag,cls,text,parent=root)=>{const el=document.createElement(tag);el.className=cls;el.textContent=text;parent.appendChild(el);return el;};
  const clock=until=>{const n=Math.max(0,Math.ceil((until-now)/1000));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');};
  const action=(key,label,message)=>{const row=add('div','sd-action','');add('span','sd-key',key,row);const text=add('div','', '',row);add('div','sd-label',label,text);if(message)add('small','',message,text);};
  if(model.phase==='DOWNED'){
    const box=add('div','sd-message','');add('div','sd-clock',clock(model.downedUntil),box);add('small','','Estou gravemente ferido! Posso ver a luz!',box);
    if(now>=model.giveUpAt)action('MD','Desistir','Não consigo mais resistir.');
    else add('small','sd-note','Posso desistir em '+clock(model.giveUpAt)+'.');
  } else if(model.phase==='GHOST') {
    const box=add('div','sd-message','');add('div','sd-clock',clock(model.ghostUntil),box);add('small','','Estou entre dois mundos.',box);
    if(now<(model.noticeUntil||model.boundaryNoticeUntil||0))add('small','sd-note','Eu não lembro de nada! A causa da minha morte foi esquecida. Estou entre dois mundos!');
  } else if(model.aidTarget){const keys=window.__aetheriusKeyLabels||{};action(keys.aid||'E','Erguer','Ainda posso ajudá-lo.');action(keys.loot||'H','Saquear','Posso recolher seus pertences.');}
}
function renderWeakness(model){
 let root=document.getElementById('skydeath-weakness');
 if(!root){
  const style=document.createElement('style');style.textContent=`
  #skydeath-weakness{position:fixed;right:3vw;bottom:14vh;z-index:2147482999;pointer-events:none;display:flex;gap:12px;align-items:center;max-width:280px;padding:13px 16px;border:1px solid #8f8f8f55;border-top:2px solid #e6e6e688;border-radius:8px;color:#e8e5dc;background:linear-gradient(120deg,#000000cc,#000000cc);box-shadow:0 22px 70px #0009,inset 0 0 70px #e6e6e605;font:12px/1.7 Arial,sans-serif;text-shadow:0 2px 5px #000}
  #skydeath-weakness,#skydeath-weakness *{box-sizing:border-box}
  #skydeath-weakness[hidden]{display:none}
  #skydeath-weakness svg{width:39px;height:45px;padding:5px;flex-shrink:0;color:#e6e6e6;border:1px solid #e6e6e655;border-radius:6px 6px 14px 14px;background:linear-gradient(145deg,#e6e6e618,#080b0922)}
  #skydeath-weakness strong{font:15px Georgia,serif;font-weight:normal;letter-spacing:.3px}
  #skydeath-weakness .sd-w-time{color:#dce5da;font-variant-numeric:tabular-nums}
  #skydeath-weakness .sd-w-stats{font-size:10px;color:#b9bcb3}
  #skydeath-weakness.sd-w-new svg{animation:sd-w-pulse .7s ease-out 3}
  @keyframes sd-w-pulse{50%{filter:drop-shadow(0 0 7px #e6e6e6);transform:scale(1.08)}}
  `;
  document.head.appendChild(style);root=document.createElement('aside');root.id='skydeath-weakness';document.body.appendChild(root);
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 40 48');svg.setAttribute('aria-label','Ferimentos profundos');
  const path=document.createElementNS(ns,'path');path.setAttribute('d','M20 2 37 12v22L20 46 3 34V12ZM20 10l-7 9 8 3-5 7 8 7M10 13h5m10 22h5M9 37l5-3m12-20 5-3');path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.4');svg.appendChild(path);root.appendChild(svg);
  const text=document.createElement('div');text.innerHTML='<strong>Estou me recuperando.</strong><div class="sd-w-stats">Vida · Magicka · Stamina −50%</div><div class="sd-w-time"></div>';root.appendChild(text);
 }
 const left=Math.max(0,Math.ceil(((model.until||0)-model.now)/1000));root.hidden=left===0;
 if(root.hidden)return;
 root.className=model.now-(model.startedAt||0)<2400?'sd-w-new':'';
 root.querySelector('.sd-w-time').textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
}
module.exports={renderHud,renderWeakness};
