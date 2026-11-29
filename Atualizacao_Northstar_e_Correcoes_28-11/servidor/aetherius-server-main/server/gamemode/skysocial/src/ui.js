'use strict';
// Self-contained: serialized into the Skyrim Platform Chromium browser.
function render(model){
  if(window.skySocialUI?.pointerDown)return;
  let root=document.getElementById('skysocial');
  let theme=document.getElementById('skysocial-houses-theme');
  if(!theme){theme=document.createElement('style');theme.id='skysocial-houses-theme';document.head.appendChild(theme);}
  if(theme.dataset.version!=='aetherius-group-20261104-r2'){theme.textContent=`
#skysocial{--ink:#e8e5dc;--gold:#e6e6e6;--mint:#e6e6e6;--muted:#b9bcb3;position:fixed;inset:0;pointer-events:none;z-index:2147482900;color:var(--ink);font:14px Georgia,'Times New Roman',serif;text-shadow:0 2px 5px #000}
#skysocial *{box-sizing:border-box}#skysocial [hidden]{display:none!important}
#skysocial button,#skysocial input{font:inherit;color:inherit;background:#000000cc;border:1px solid #8f8f8f55;border-radius:3px;padding:8px 11px}
#skysocial button{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:36px;transition:background .15s,border-color .15s}
#skysocial button:hover,#skysocial button.sel{border-color:var(--mint);background:#e6e6e620;box-shadow:0 0 18px #e6e6e608}
#skysocial button:disabled{opacity:.4;cursor:default}#skysocial input{border-radius:4px;max-width:100%;width:110px}#skysocial input:focus{outline:1px solid var(--mint);outline-offset:2px}
#skysocial small{font:12px/1.6 Arial,sans-serif;color:var(--muted)}#skysocial h2{font-size:21px;font-weight:normal;color:var(--mint);margin:8px 0 14px}#skysocial h3{font-size:16px;font-weight:normal;color:var(--mint);margin:10px 0 14px}
#skysocial .ss-panel{background:linear-gradient(120deg,#000000cc,#000000cc);border:1px solid #8f8f8f55;border-top:2px solid #e6e6e688;border-radius:8px;box-shadow:0 22px 70px #0009,inset 0 0 70px #e6e6e605;padding:22px}
#skysocial svg{width:21px;height:24px;flex-shrink:0;color:var(--mint)}#skysocial .ss-symbol{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round;color:inherit}
#skysocial .ss-crest{width:64px;height:72px;display:grid;place-items:center;flex-shrink:0;color:var(--gold);border:1px solid #e6e6e655;background:linear-gradient(145deg,#e6e6e618,#080b0922);border-radius:8px 8px 22px 22px}
#skysocial .ss-crest .ss-symbol{width:36px;height:36px}#skysocial .ss-heading{flex:1;min-width:0}#skysocial .ss-heading h2{font-size:32px;color:var(--ink);letter-spacing:.3px;margin:8px 0;font-weight:normal;overflow-wrap:anywhere}
#skysocial .ss-eyebrow{font:10px Arial,sans-serif;letter-spacing:2.2px;color:var(--gold);margin-bottom:8px}
#skysocial .ss-party{position:absolute;left:2vw;bottom:5vh;display:grid;grid-template-columns:repeat(var(--cols),minmax(140px,190px));gap:4px 8px;max-width:38vw;pointer-events:auto}
#skysocial .ss-party-head{grid-column:1/-1;display:flex;align-items:center;gap:8px;color:var(--gold);font-size:12px}#skysocial .ss-party-head button{min-height:24px;font:12px Georgia;padding:3px 7px}
#skysocial .ss-member{padding:5px 8px;background:linear-gradient(120deg,#000000cc,#000000cc);border:1px solid #8f8f8f33;border-radius:4px;min-width:0}#skysocial .ss-name{display:flex;align-items:center;gap:6px;font-size:12px;margin:0}#skysocial .ss-name span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}#skysocial .ss-crown{color:var(--gold)}#skysocial .ss-raid .ss-member{padding:4px 7px}#skysocial .ss-raid .ss-name{font-size:11px}
#skysocial .ss-menu{position:absolute;left:50%;top:40%;transform:translate(-50%,-100%);width:265px;max-width:90vw;pointer-events:auto}
#skysocial .ss-menu button{display:flex;justify-content:flex-start;text-align:left;width:100%;margin-top:8px}#skysocial .ss-menu .ss-close{float:right;width:auto;min-height:28px;margin:0 0 8px 8px;padding:4px 8px}
#skysocial .ss-menu h2{font-size:19px;margin-top:4px}#skysocial .ss-create input{width:100%;margin:10px 0}
#skysocial .ss-popup{position:absolute;right:4vw;top:32vh;width:300px;max-width:92vw;pointer-events:auto}#skysocial .ss-popup button{display:flex;justify-content:flex-start;width:100%;text-align:left;margin-top:8px}#skysocial .ss-popup h2{font-size:21px}
#skysocial .ss-role{gap:12px;padding:12px!important}#skysocial .ss-role svg{width:30px;height:34px;padding:3px;border:1px solid #8f8f8f33;border-radius:5px 5px 12px 12px;background:#e6e6e608}
#skysocial .ss-group{position:absolute;inset:5vh 5vw;pointer-events:auto;display:flex;flex-direction:column;padding:28px 32px}
#skysocial .ss-group-top{display:flex;align-items:center;justify-content:space-between;gap:20px;border-bottom:1px solid #8f8f8f22;padding-bottom:18px;flex-shrink:0}
#skysocial .ss-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:16px 0 4px;flex-shrink:0}#skysocial .ss-stat{border:1px solid #8f8f8f33;border-radius:5px;background:linear-gradient(115deg,#e6e6e60c,transparent);padding:13px 16px;min-width:0}
#skysocial .ss-stat small{display:flex;align-items:center;gap:8px;letter-spacing:.4px}#skysocial .ss-stat-value{font-size:24px;color:#dce5da;margin-top:8px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#skysocial .ss-group-status{display:flex;justify-content:space-between;align-items:center;gap:12px;border-block:1px solid #8f8f8f33;padding:12px 0;margin:14px 0 0;flex-shrink:0}#skysocial .ss-group-status h3{margin:0;font-size:15px}
#skysocial .ss-roster{overflow:auto;flex:1;min-height:80px;margin:10px 0;padding-right:10px;scrollbar-width:thin;scrollbar-color:#8f8f8f55 transparent}
#skysocial .ss-roster-row{display:flex;align-items:center;gap:12px;padding:14px 5px;border-bottom:1px solid #8f8f8f22}
#skysocial .ss-avatar{width:34px;height:38px;display:grid;place-items:center;flex-shrink:0;border:1px solid #8f8f8f33;border-radius:5px 5px 12px 12px;color:var(--mint);background:#e6e6e608}#skysocial .ss-avatar svg{width:22px;height:28px}
#skysocial .ss-roster-details{flex:1;min-width:0;overflow-wrap:anywhere}#skysocial .ss-roster-name{font-size:17px;margin-bottom:5px}#skysocial .ss-roster-details small{font-size:11px}
#skysocial .ss-online{margin-left:auto;color:var(--gold);font:11px Arial,sans-serif;border:1px solid #e6e6e633;border-radius:20px;padding:5px 10px;background:#e6e6e608}
#skysocial .ss-roster-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}#skysocial .ss-roster-actions button{font-size:12px;padding:7px 9px}
#skysocial .ss-group-controls{border-top:1px solid #8f8f8f33;padding:14px 0;display:flex;flex-wrap:wrap;gap:10px;align-items:center;flex-shrink:0}#skysocial .ss-group input{width:180px;max-width:40vw}
#skysocial .ss-group-footer{display:flex;justify-content:space-between;gap:10px;align-items:center;border-top:1px solid #8f8f8f33;padding-top:14px;flex-shrink:0}#skysocial .ss-group-footer small{font-size:10px;letter-spacing:.3px}
#skysocial .ss-trade{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(940px,90vw);height:min(700px,86vh);pointer-events:auto;display:flex;flex-direction:column;padding:24px 28px}
#skysocial .ss-trade-top{display:flex;justify-content:space-between;align-items:center;gap:18px;border-bottom:1px solid #8f8f8f33;padding-bottom:16px;margin-bottom:16px;flex-shrink:0}#skysocial .ss-trade-top .ss-crest{width:48px;height:54px;border-radius:6px 6px 18px 18px}#skysocial .ss-trade-top .ss-crest svg{width:28px;height:28px}#skysocial .ss-trade-top h2{font-size:30px}
#skysocial .ss-columns{display:grid;grid-template-columns:1fr 1fr;gap:16px;min-height:0;flex:1}#skysocial .ss-column{display:flex;flex-direction:column;min-width:0;min-height:0;padding:12px 14px;border:1px solid #8f8f8f33;border-radius:5px;background:linear-gradient(115deg,#e6e6e60c,transparent)}
#skysocial .ss-column h3{margin:4px 0 10px}#skysocial .ss-items{overflow:auto;flex:1;min-height:42px;scrollbar-width:thin;scrollbar-color:#8f8f8f55 transparent}
#skysocial .ss-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;margin:5px 0;text-align:left;padding:9px 10px!important}#skysocial .ss-item span{overflow-wrap:anywhere}#skysocial .ss-item small{font-size:11px;white-space:nowrap}
#skysocial .ss-offer{flex:1;min-height:0;display:flex;flex-direction:column;padding:5px 0 10px;border-bottom:1px solid #8f8f8f22}#skysocial .ss-offer:last-child{border-bottom:0;padding-top:12px}
#skysocial .ss-gold{display:flex;gap:8px;align-items:center;margin:10px 0;font-size:13px}#skysocial .ss-bottom{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:14px;border-top:1px solid #8f8f8f33;padding-top:14px;flex-shrink:0}#skysocial .ss-trade>small{font-size:10px;margin-top:8px;letter-spacing:.3px}
#skysocial .ss-notice{position:absolute;left:50%;top:15vh;transform:translateX(-50%);padding:11px 18px;border-left:2px solid #e6e6e688;border-radius:4px;background:linear-gradient(120deg,#000000cc,#000000cc);color:var(--ink);max-width:70vw;text-align:center}
#skysocial .ss-debuff{position:absolute;right:3vw;bottom:23vh;max-width:280px;padding:10px 14px;border-left:2px solid #e6e6e688;border-radius:4px;background:linear-gradient(120deg,#000000cc,#000000cc);display:flex;gap:10px;align-items:center;font:12px/1.7 Arial,sans-serif;color:#c5c8bf}#skysocial .ss-debuff svg{color:var(--gold)}#skysocial .ss-debuff small{margin-left:5px}
#skysocial .ss-crosshair{position:absolute;left:50%;top:50%;width:5px;height:5px;border-radius:50%;background:#b7dbc3;box-shadow:0 0 5px #000;transform:translate(-50%,-50%)}
@media(max-height:800px){#skysocial .ss-raid .ss-member{padding:3px 6px}#skysocial .ss-trade{height:88vh;padding:18px 22px}#skysocial .ss-trade-top{padding-bottom:12px;margin-bottom:12px}#skysocial .ss-trade-top .ss-crest{width:42px;height:46px}#skysocial .ss-trade-top h2{font-size:26px}#skysocial .ss-column{padding:10px 12px}}
@media(max-height:700px) and (min-width:761px){#skysocial .ss-group{inset:3vh 4vw;padding:18px 24px}#skysocial .ss-heading h2{font-size:27px}#skysocial .ss-group-top{padding-bottom:12px}#skysocial .ss-stats{margin:10px 0 0}#skysocial .ss-stat{padding:9px 12px}#skysocial .ss-stat-value{font-size:20px}#skysocial .ss-group-status{margin-top:10px;padding:9px 0}#skysocial .ss-roster-row{padding:10px 5px}}
@media(max-width:760px){#skysocial .ss-group{inset:2vh 2vw;padding:16px}#skysocial .ss-heading h2{font-size:24px}#skysocial .ss-crest{width:42px;height:48px}#skysocial .ss-crest svg{width:25px;height:25px}#skysocial .ss-group-top{gap:12px}#skysocial .ss-stats{gap:6px}#skysocial .ss-stat{padding:10px}#skysocial .ss-stat-value{font-size:19px}#skysocial .ss-stat small{font-size:10px}#skysocial .ss-roster-row{flex-wrap:wrap;gap:10px}#skysocial .ss-roster-actions{width:100%;justify-content:flex-end}#skysocial .ss-group-status{flex-wrap:wrap}#skysocial .ss-group-controls{gap:8px}#skysocial .ss-roster{padding-right:5px}}
@media(max-width:600px){#skysocial .ss-trade{width:96vw;height:96vh;padding:14px}#skysocial .ss-columns{grid-template-columns:1fr;overflow:auto;min-height:0}#skysocial .ss-column{min-height:220px}#skysocial .ss-bottom{flex-wrap:wrap}#skysocial .ss-heading h2{font-size:22px}#skysocial .ss-stats .ss-symbol{display:none}}

#skysocial.ss-full-open .ss-party{display:none}
/* AetheriusUI_Core ce96e1d: neutral content, translucent workspace, green states. */
#skysocial{--ink:#f0f1f1;--muted:#b7bec2;--mint:#e6e6e6;--gold:#d4d8db;font-family:'Segoe UI',Arial,sans-serif;letter-spacing:.15px}
#skysocial button,#skysocial input{border:1px solid #ffffff30;border-radius:2px;background:#ffffff03;font-size:13px}
#skysocial button:hover{background:#ffffff0b;border-color:#ffffff60;box-shadow:none}
#skysocial button:focus-visible{outline:2px solid #e6e6e6;outline-offset:2px}
#skysocial h2,#skysocial h3{font-family:Georgia,serif;color:var(--ink)}
#skysocial .ss-panel{background:rgba(0,0,0,.73);border:0;border-radius:3px;box-shadow:0 22px 60px #0005}
#skysocial svg{color:var(--muted)}
#skysocial .ss-group{inset:auto;left:50%;top:50%;transform:translate(-50%,-50%);width:min(1160px,94vw);height:min(780px,88vh);padding:0;overflow:hidden}
#skysocial .ss-group-top{padding:20px 24px;gap:16px;border-bottom:1px solid #ffffff1c}
#skysocial .ss-group .ss-crest{width:42px;height:44px;background:none;border:0;border-radius:0;color:#d4d8db}
#skysocial .ss-group .ss-crest svg{width:35px;height:38px}
#skysocial .ss-group .ss-eyebrow{color:#d4d8db;font:11px 'Segoe UI',sans-serif;letter-spacing:2px;margin:0 0 5px}
#skysocial .ss-group .ss-heading h2{font-size:clamp(21px,2vw,28px);font-weight:normal;margin:0;color:var(--ink)}
#skysocial .ss-group .ss-leader-caption{font-size:12px;color:#d4d8db;max-width:24%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#skysocial .ss-group-name-row{display:flex;align-items:center;gap:12px;min-width:0}
#skysocial .ss-group-name-row h2{min-width:0;overflow-wrap:anywhere}
#skysocial .ss-group-name-row button{flex-shrink:0}
#skysocial .ss-group .ss-close{border:0;background:none;min-width:32px;min-height:32px;font-size:25px;padding:0;color:#d4d8db}
#skysocial .ss-group-body{display:grid;grid-template-columns:minmax(0,1fr) 276px;gap:24px;flex:1;min-height:0;padding:24px}
#skysocial .ss-roster-main{display:flex;flex-direction:column;min-width:0;min-height:0}
#skysocial .ss-group-status{border:0;margin:0 0 22px;padding:0;gap:8px}
#skysocial .ss-group-status h3{font-size:18px;display:flex;align-items:center;gap:8px}
#skysocial .ss-capacity{font:11px 'Segoe UI',sans-serif;border:1px solid #ffffff30;padding:3px 8px;border-radius:2px;white-space:nowrap}
#skysocial .ss-group .ss-link{border:0;background:none;padding:4px 0;min-height:28px;font-size:12px;color:#d4d8db}
#skysocial .ss-roster-labels{display:grid;grid-template-columns:minmax(0,1fr) 100px;gap:12px;padding:0 12px 12px;border-bottom:1px solid #ffffff1c;color:#d4d8db;font-size:11px;letter-spacing:1px}
#skysocial .ss-roster{margin:0;padding:0;flex:1;min-height:100px;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#ffffff40 transparent}
#skysocial .ss-roster-row{display:grid;grid-template-columns:minmax(0,1fr) 100px;gap:12px;width:100%;padding:15px 12px;min-height:70px;border:0;border-bottom:1px solid #ffffff1c;border-left:3px solid transparent;border-radius:0;text-align:left;justify-content:stretch;background:none}
#skysocial .ss-roster-row[aria-pressed=true]{border-left-color:#e6e6e6;background:#e6e6e61a}
#skysocial .ss-roster-row:hover{background:#ffffff08;border-color:transparent transparent #ffffff1c #ffffff50}
#skysocial .ss-roster-row[aria-pressed=true]:hover{border-left-color:#e6e6e6;background:#e6e6e620}
#skysocial .ss-roster-name{font:17px Georgia,serif;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#skysocial .ss-leader-tag{font:11px 'Segoe UI',sans-serif;color:#d4d8db;margin-left:8px}
#skysocial .ss-role-cell{display:flex;align-items:center;gap:8px;color:#b7bec2;font-size:11px}
#skysocial .ss-role-cell svg{width:27px;height:32px;color:#b7bec2}
#skysocial .ss-list-bottom{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:20px;border-top:1px solid #ffffff1c}
#skysocial .ss-list-bottom small{font:11px 'Segoe UI',sans-serif}
#skysocial .ss-group-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-left:auto}
#skysocial .ss-list-bottom{flex-wrap:wrap}
#skysocial .ss-group-controls{display:flex;flex-direction:column;align-items:stretch;gap:0;border:0;border-left:1px solid #ffffff1c;padding:0 0 0 24px;min-height:0;min-width:0;max-width:100%;overflow-x:hidden;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#ffffff40 transparent}
#skysocial .ss-group-controls>*,#skysocial .ss-group-controls button,#skysocial .ss-group-controls input{flex-shrink:0;min-width:0;max-width:100%}
#skysocial .ss-group-controls button{width:100%;white-space:normal;overflow-wrap:anywhere}
#skysocial .ss-group-controls .ss-selected>div{min-width:0}
#skysocial .ss-group-controls .ss-invite-block,#skysocial .ss-group-controls .ss-camp-actions,#skysocial .ss-group-controls .ss-roster-actions{width:100%;min-width:0;display:flex;flex-direction:column;align-items:stretch;flex-wrap:nowrap}
#skysocial .ss-selection-label{font-size:11px;letter-spacing:1px;color:#d4d8db;margin-bottom:17px}
#skysocial .ss-selected{display:flex;align-items:center;gap:14px;margin-bottom:20px}
#skysocial .ss-selected .ss-avatar{width:58px;height:58px;border:1px solid #ffffff30;border-radius:0;background:none;color:var(--muted)}
#skysocial .ss-selected .ss-avatar svg{width:34px;height:40px}
#skysocial .ss-selected-name{font:18px Georgia,serif;margin-bottom:5px;overflow-wrap:anywhere}
#skysocial .ss-roster-actions{display:flex;flex-direction:column;align-items:stretch;gap:8px}
#skysocial .ss-group .ss-primary{border-color:#e6e6e6;background:#e6e6e630;color:#f0f1f1}
#skysocial .ss-group .ss-primary:hover{background:#e6e6e648}
#skysocial .ss-selection-note{font-size:12px;line-height:1.7;color:#d4d8db;margin:10px 0 0}
#skysocial .ss-invite-block{border-top:1px solid #ffffff1c;margin-top:22px;padding-top:18px;display:flex;flex-direction:column;gap:8px}
#skysocial .ss-invite-block h3{font-size:18px;margin:0 0 4px}
#skysocial .ss-group .ss-invite-block input{width:100%;max-width:100%;min-height:36px}
#skysocial .ss-camp-actions{display:flex;flex-direction:column;gap:8px;margin-top:8px}
#skysocial .ss-name-form{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:12px;max-width:100%}
#skysocial .ss-group .ss-name-form input{width:min(280px,100%);max-width:100%;min-width:0}
#skysocial .ss-camp-requirements{font-size:11px;line-height:1.7;color:#b7bec2}
#skysocial .ss-group-footer{padding:14px 24px;border-top:1px solid #ffffff1c;font-size:11px;color:#d4d8db;min-height:52px}
#skysocial .ss-group-footer kbd{font:11px 'Segoe UI',sans-serif;border:1px solid #ffffff40;border-radius:2px;padding:3px 5px;margin-right:8px}
@media(max-height:740px){#skysocial .ss-group{height:94vh}#skysocial .ss-group-top{padding:12px 20px}#skysocial .ss-group-body{padding:18px 20px;gap:20px}#skysocial .ss-roster-row{min-height:60px;padding:12px}#skysocial .ss-selected{margin-bottom:12px}#skysocial .ss-invite-block{margin-top:14px;padding-top:12px}#skysocial .ss-group-status{margin-bottom:16px}#skysocial .ss-group-footer{padding:10px 20px;min-height:44px}}
@media(max-width:760px){#skysocial .ss-group{width:96vw;height:94vh}#skysocial .ss-group-body{display:flex;flex-direction:column;overflow-y:auto;padding:16px}#skysocial .ss-roster-main{min-height:270px;flex:1 0 auto}#skysocial .ss-roster{max-height:40vh}#skysocial .ss-group-controls{border-left:0;border-top:1px solid #ffffff1c;padding:18px 0 0;overflow-x:hidden;overflow-y:auto;flex-shrink:0}#skysocial .ss-leader-caption{display:none}#skysocial .ss-group .ss-heading h2{font-size:22px}#skysocial .ss-group-top{padding:12px 16px}#skysocial .ss-roster-labels,#skysocial .ss-roster-row{grid-template-columns:minmax(0,1fr) 85px}#skysocial .ss-list-bottom{flex-wrap:wrap}}
@media(prefers-reduced-motion:reduce){#skysocial button{transition:none}}
`;theme.dataset.version='aetherius-group-20261104-r2';}
  if(!root){
    root=document.createElement('div');root.id='skysocial';document.body.appendChild(root);
    window.skySocialUI={model:null,menu:null};
    root.addEventListener('pointerdown',()=>{window.skySocialUI.pointerDown=true;});
    document.addEventListener('pointerup',()=>{window.skySocialUI.pointerDown=false;});
    window.addEventListener?.('blur',()=>{window.skySocialUI.pointerDown=false;});
  }
  const ui=window.skySocialUI;
  const saved={};root.querySelectorAll('[data-keep]').forEach(el=>{saved[el.dataset.keep]={value:el.value,scrollTop:el.scrollTop,focused:document.activeElement===el,start:el.selectionStart,end:el.selectionEnd};});
  if(ui.model?.trade?.id!==model.trade?.id)for(const k of Object.keys(saved))delete saved[k];
  ui.model=model;ui.send=(action,data)=>{
    if(window.skySocialPreviewSend)return window.skySocialPreviewSend(action,data);
    window.skyrimPlatform?.sendMessage('sky-social',action,JSON.stringify(data||{}));
  };
  if(!ui.typingBound){
    ui.typingBound=true;
    const typing=()=>ui.send('ui-typing',{focused:!!document.activeElement&&['INPUT','TEXTAREA'].includes(document.activeElement.tagName)});
    root.addEventListener('focusin',typing);root.addEventListener('focusout',()=>setTimeout(typing,0));
  }
  if(model.closeMenu||model.trade||model.invitation||model.roleNeeded)ui.menu=null;delete model.closeMenu;
  if(model.openMenu){ui.menu=model.openMenu;delete model.openMenu;}
  if(ui.menu?.manage&&!model.group)ui.menu=null;
  if(ui.menu?.manage&&model.group&&!model.group.members.some(m=>m.id===ui.menu.selected))ui.menu.selected=(model.group.members.find(m=>m.id!==model.self)||model.group.members[0])?.id;
  // Server time changes every snapshot; keep hovered buttons and edited inputs alive.
  const signature=JSON.stringify({model,menu:ui.menu,debuff:model.leaveUntil>model.now},(key,value)=>key==='now'?undefined:value);
  if(ui.signature===signature&&root.children.length){for(const update of ui.timers||[])update();return;}
  ui.signature=signature;ui.timers=[];
  const ticking=(el,update)=>{const tick=()=>update(el);ui.timers.push(tick);tick();return el;};
  root.className=ui.menu?.manage||model.trade?'ss-full-open':'';
  root.replaceChildren();
  const add=(tag,cls,text,parent=root)=>{const el=document.createElement(tag);el.className=cls;if(text!==undefined)el.textContent=text;parent.appendChild(el);return el;};
  const icon=(role,parent)=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 40 48');svg.setAttribute('aria-label',role);const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',({dps:'M20 2 37 12v22L20 46 3 34V12ZM12 34 29 13l-2-5-5 2-13 24m9-7 8 7m-16-6 8 7',healer:'M20 2 37 12v22L20 46 3 34V12ZM17 13h6v8h8v6h-8v8h-6v-8H9v-6h8Z',tank:'M20 2 37 12v22L20 46 3 34V12ZM10 14l10-4 10 4v12c0 6-10 12-10 12s-10-6-10-12Zm10-4v28',lock:'M20 2 37 12v22L20 46 3 34V12ZM12 22h16v14H12Zm3 0v-6a5 5 0 0 1 10 0v6m-5 5v4'})[role]||'M20 2 37 12v22L20 46 3 34V12Z');path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.4');svg.appendChild(path);parent.appendChild(svg);};
  const button=(text,fn,parent,disabled=false)=>{const b=add('button','',text,parent);b.type='button';b.disabled=disabled;b.onclick=fn;return b;};
  const symbol=(name,parent)=>{const paths={crown:'M3 7l4 4 5-7 5 7 4-4-2 12H5L3 7zm3 15h12',members:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-4M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8m8 0a4 4 0 0 1 0 8',roles:'M5 3h14v18l-7-4-7 4V3m4 5h6m-6 4h6',trade:'M3 7h17m-5-4 5 4-5 4M21 17H4m5-4-5 4 5 4'};const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class','ss-symbol');svg.setAttribute('aria-hidden','true');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths[name]||paths.members);svg.appendChild(path);parent.appendChild(svg);return svg;};
  const stat=(parent,label,value,name)=>{const card=add('div','ss-stat','',parent),caption=add('small','','',card);symbol(name,caption);add('span','',label,caption);const text=add('div','ss-stat-value',value,card);text.title=value;};
  const clock=until=>{const n=Math.max(0,Math.ceil((until-ui.model.now)/1000));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');};
  ui.options=[];
  const options=(parent,rows)=>{ui.options=rows;rows.forEach(r=>{const b=button(r.label,r.run,parent);if(r.role){b.replaceChildren();b.classList.add('ss-role');icon(r.role,b);add('span','',r.label,b);}});add('small','','Clique para escolher · Esc fechar',parent);};

  const close=()=>{ui.menu=null;ui.send('cancel');render(ui.model);};
  const roleLabel=role=>({dps:'DPS',healer:'Healer',tank:'Tank'})[role]||'Escolhendo função';
  if(model.group){
    const g=model.group,panel=add('section','ss-party'+(g.raid?' ss-raid':''));panel.style.setProperty('--cols',g.raid?2:1);
    const header=add('div','ss-party-head','',panel);button(g.name||'Grupo',()=>ui.send('panel-open'),header);add('small','',(window.__aetheriusKeyLabels&&window.__aetheriusKeyLabels.group)||'G',header);
    for(const m of g.members){const row=add('div','ss-member','',panel),name=add('div','ss-name','',row);if(m.leader)add('b','ss-crown','♛',name);const label=add('span','',m.name,name);label.title='ID '+m.publicId;}
  }
  if(model.role==='healer')add('div','ss-crosshair','');
  if(model.leaveUntil>model.now){const d=add('aside','ss-debuff','');icon('lock',d);const text=add('div','','',d);add('span','','Não posso saquear equipamentos.',text);ticking(add('small','',undefined,text),el=>el.textContent=clock(model.leaveUntil));}
  if(model.message)add('div','ss-notice',model.message);
  if(model.invitation){const p=model.invitation,box=add('section','ss-popup ss-panel','');add('h2','',p.type==='party'?p.groupName||'Um novo caminho juntos':'Proposta de negociação',box);add('div','',p.name,box);ticking(add('small','',undefined,box),el=>el.textContent='Expira em '+clock(p.until));options(box,[{label:p.type==='party'?'Aceitar grupo':'Aceitar negociação',run:()=>ui.send('reply',{id:p.id,accept:true})},{label:p.type==='party'?'Recusar grupo':'Recusar negociação',run:()=>ui.send('reply',{id:p.id,accept:false})}]);}
  else if(model.roleNeeded){const box=add('section','ss-popup ss-panel','');add('h2','','Meu papel na batalha',box);options(box,[{label:'DPS',role:'dps',run:()=>ui.send('role',{role:'dps'})},{label:'Healer',role:'healer',run:()=>ui.send('role',{role:'healer'})},{label:'Tank',role:'tank',run:()=>ui.send('role',{role:'tank'})}]);}
  else if(ui.menu&&!model.trade){
    if(ui.menu.manage){
      /* SKYSOCIAL GROUP V2 */
      const g=model.group,leader=g.leader===model.self;
      if(!g.members.some(m=>m.id===ui.menu.selected))ui.menu.selected=(g.members.find(m=>m.id!==model.self)||g.members[0])?.id;
      const selected=g.members.find(m=>m.id===ui.menu.selected),leaderName=g.members.find(m=>m.id===g.leader)?.name||'Desconhecido';
      const redraw=()=>{ui.signature=null;render(ui.model);};
      const box=add('section','ss-group ss-panel',''),head=add('div','ss-group-top','',box),crest=add('div','ss-crest','',head);symbol('members',crest);
      box.setAttribute('aria-label',g.raid?'Painel da raide':'Painel do grupo');
      const title=add('div','ss-heading','',head);add('div','ss-eyebrow',g.raid?'AETHERIUS · RAIDE':'AETHERIUS · GRUPO',title);const nameRow=add('div','ss-group-name-row','',title);add('h2','',g.name||'Grupo',nameRow);
      if(leader){button('Mudar nome',()=>{ui.menu.editName=!ui.menu.editName;redraw();},nameRow).setAttribute('aria-expanded',String(!!ui.menu.editName));
        if(ui.menu.editName){const form=add('div','ss-name-form','',title),name=add('input','','',form);name.placeholder='Nome do grupo';name.setAttribute('aria-label','Nome do grupo');name.maxLength=40;name.dataset.keep='groupName';name.value=saved.groupName?.value??g.name??'';button('Salvar nome',()=>ui.send('group-name',{name:name.value}),form);}
      }
      add('span','ss-leader-caption',leaderName+' · Líder',head);
      const x=button('×',close,head);x.className='ss-close';x.setAttribute('aria-label','Fechar painel');
      const body=add('div','ss-group-body','',box),main=add('div','ss-roster-main','',body),status=add('div','ss-group-status','',main),caption=add('h3','',g.raid?'Sua raide':'Seu grupo',status);
      add('span','ss-capacity',g.members.filter(m=>m.online!==false).length+' / '+(g.raid?20:5),caption);
      button('Sair do grupo',()=>{ui.menu=null;ui.send('leave');render(ui.model);},status);
      const labels=add('div','ss-roster-labels','',main);add('span','','COMPANHEIRO',labels);add('span','','FUNÇÃO',labels);
      const list=add('div','ss-roster','',main);list.dataset.keep='roster';
      for(const m of g.members){const row=button('',()=>{ui.menu.selected=m.id;redraw();},list);row.className='ss-roster-row';row.setAttribute('aria-pressed',String(m.id===selected?.id));row.setAttribute('aria-label',m.name+' · '+roleLabel(m.role));
        const text=add('div','ss-roster-name','',row);add('span','',m.name,text);if(m.leader)add('span','ss-leader-tag','♛ Líder',text);
        const role=add('div','ss-role-cell','',row);icon(m.role,role);add('span','',roleLabel(m.role),role);
      }
      const bottom=add('div','ss-list-bottom','',main);add('small','','Selecione um companheiro para gerenciar.',bottom);
      const groupActions=add('div','ss-group-actions','',bottom);button('Mudar minha função',()=>{ui.menu=null;ui.send('role-menu');},groupActions);
      if(leader)button(g.raid?'Converter para grupo':'Converter para raide',()=>ui.send(g.raid?'party':'raid'),groupActions);
      const controls=add('aside','ss-group-controls','',body);
      add('div','ss-selection-label','COMPANHEIRO SELECIONADO',controls);
      const detail=add('div','ss-selected','',controls);icon(selected?.role,add('div','ss-avatar','',detail));const info=add('div','','',detail);add('div','ss-selected-name',selected?.name||'Nenhum companheiro',info);add('small','',roleLabel(selected?.role)+' · ID '+(selected?.publicId??'—'),info);
      if(leader&&selected&&selected.id!==model.self){const actions=add('div','ss-roster-actions','',controls);button('Promover a líder',()=>ui.send('leader-transfer',{target:selected.id}),actions,selected.online===false).className='ss-primary';button('Remover do grupo',()=>ui.send('kick',{target:selected.id}),actions);add('p','ss-selection-note','Ao promover, a liderança passa para '+selected.name+'.',controls);}
      else add('p','ss-selection-note',leader?'Você lidera este grupo. Selecione outro companheiro para gerenciar.':'Somente o líder pode gerenciar os companheiros.',controls);
      const invites=add('div','ss-invite-block','',controls);
      if(leader){add('h3','','Convidar jogador',invites);const id=add('input','','',invites);id.placeholder='ID do jogador';id.setAttribute('aria-label','ID do jogador próximo');id.type='number';id.min='1';id.dataset.keep='inviteId';id.value=saved.inviteId?.value||'';button('Enviar convite',()=>ui.send('party-invite-id',{publicId:Number(id.value)}),invites,g.members.length>=(g.raid?20:5));
      }
      const campActions=add('div','ss-camp-actions','',invites),camp=model.camp,requirements=model.campRequirements;
      if(leader){const mount=button(camp?'Desmontar acampamento':'Montar acampamento',()=>ui.send(camp?'camp-dismount':'camp-mount'),campActions,!camp&&(!requirements||!requirements.available));
        const needed=g.raid?15:5;mount.title=camp?'Recolher o acampamento do grupo':'Consumirá '+needed+' lenhas e '+needed+' pedras extraídas ao concluir a montagem.';
        if(!camp)add('small','ss-camp-requirements','Consumirá '+needed+' lenhas + '+needed+' pedras extraídas ao concluir a montagem. '+(requirements?(requirements.available?'':requirements.reason||'Materiais insuficientes.'):'Acampamento indisponível: módulo de tendas não conectado.'),campActions);
        if(g.raid&&camp)button('Editar acampamento',()=>ui.send('camp-edit-begin'),campActions);
      }
      if(camp)button('Liberar minha tenda',()=>ui.send('camp-release'),campActions,camp.claimed===null||camp.claimed===undefined);
      const footer=add('div','ss-group-footer','',box),hint=add('span','','',footer);add('kbd','',(window.__aetheriusKeyLabels&&window.__aetheriusKeyLabels.group)||'G',hint);add('span','','Painel do grupo',hint);const exit=button('',close,footer);add('kbd','','Esc',exit);add('span','','Voltar',exit);exit.className='ss-link';
    }else{
      const box=add('section','ss-menu ss-panel'+(ui.menu.create?' ss-create':''),'');if(Array.isArray(ui.menu.screen)&&ui.menu.screen.length>=2){box.style.left=Math.max(14,Math.min(86,ui.menu.screen[0]*100))+'%';box.style.top=Math.max(35,Math.min(85,(1-ui.menu.screen[1])*100))+'%';}
      button('✕',close,box).className='ss-close';const identity=model.identities?.find(m=>m.id===ui.menu.id);add('h2','',identity?.name||ui.menu.name||'Desconhecido',box);add('small','','ID '+(identity?.publicId||ui.menu.publicId||ui.menu.id),box);
      if(ui.menu.create){add('h3','','Nome do grupo',box);const name=add('input','','',box);name.maxLength=40;name.placeholder='Escolha um nome';name.dataset.keep='newGroupName';name.value=saved.newGroupName?.value||'';button('Enviar convite',()=>{if(!name.value.trim())return;ui.send('party-invite',{target:ui.menu.id,groupName:name.value});ui.menu=null;render(ui.model);},box);}
      else options(box,[{label:'Convidar para grupo',run:()=>{if(model.group){ui.send('party-invite',{target:ui.menu.id});ui.menu=null;}else{ui.menu={...ui.menu,create:true};ui.send('ui-focus');}render(ui.model);}},{label:'Negociação',run:()=>{ui.send('trade-invite',{target:ui.menu.id});ui.menu=null;render(ui.model);}},{label:'Apresentar-se',run:()=>{ui.send('introduce',{target:ui.menu.id});ui.menu=null;render(ui.model);}},{label:'Beber Sangue',run:()=>{ui.send('feed-start',{target:ui.menu.id,token:model.interaction?.token});ui.menu=null;render(ui.model);}}].filter(r=>(r.label!=='Beber Sangue'||model.interaction?.id===ui.menu.id&&model.interaction.canFeed===true)&&(r.label!=='Convidar para grupo'||!model.group||model.group.leader===model.self)&&(r.label!=='Apresentar-se'||(model.interaction?.id===ui.menu.id?model.interaction.canIntroduce:ui.menu.canIntroduce)!==false)));
    }
  }
  if(model.trade){
    const t=model.trade,box=add('section','ss-trade ss-panel',''),head=add('div','ss-trade-top','',box),crest=add('div','ss-crest','',head);symbol('trade',crest);const title=add('div','ss-heading','',head);add('div','ss-eyebrow','ENCONTROS · NEGOCIAÇÃO',title);add('h2','','Negociação',title);add('small','','Com '+t.peer+' · Só as ofertas são compartilhadas.',title);button('✕',()=>ui.send('cancel'),head);
    const cols=add('div','ss-columns','',box),left=add('div','ss-column','',cols),right=add('div','ss-column','',cols);add('h3','','Meu inventário',left);add('small','','Clique: +1 na oferta · Equipados ficam protegidos.',left);
    const search=add('input','','',left);search.type='search';search.placeholder='Buscar item';search.dataset.keep='search';search.value=saved.search?.value||'';search.style.width='100%';search.style.marginTop='8px';
    const list=add('div','ss-items','',left);list.dataset.keep='inventory';
    const draw=()=>{list.replaceChildren();for(const item of t.inventory.filter(r=>r.baseId!==15&&r.name.toLocaleLowerCase().includes(search.value.toLocaleLowerCase()))){const offered=t.own.find(r=>r.key===item.key)?.count||0;const b=button('',()=>ui.send('offer',{id:t.id,revision:t.revision,key:item.key,count:offered+1}),list,item.equipped||offered>=item.count);b.className='ss-item';add('span','',item.name,b);add('small','',item.equipped?'Equipado':item.count+' · Oferta '+offered,b);}};draw();search.oninput=draw;
    const gold=add('label','ss-gold','Septins',left),field=add('input','','',gold);field.type='number';field.min='0';field.step='1';field.dataset.keep='gold';field.max=String(t.inventory.filter(r=>r.baseId===15).reduce((n,r)=>n+r.count,0));field.value=saved.gold?.focused?saved.gold.value:String(t.ownGold);button('Oferecer',()=>ui.send('offer',{id:t.id,revision:t.revision,gold:Number(field.value)}),gold);
    add('small','','Disponível: '+field.max+' septins',left);
    for(const [own,items,label] of [[true,t.own,'Minha oferta'],[false,t.peerOffer,'Oferta de '+t.peer]]){const offer=add('div','ss-offer','',right);add('h3','',label,offer);const entries=add('div','ss-items','',offer);if(!items.length)add('small','','Nenhum item selecionado.',entries);for(const item of items){if(own){const b=button('',()=>ui.send('offer',{id:t.id,revision:t.revision,key:item.key,count:item.count-1}),entries);b.className='ss-item';add('span','',item.name,b);add('small','','× '+item.count+'  −',b);}else{const row=add('div','ss-item','',entries);add('span','',item.name,row);add('small','','× '+item.count,row);}}add('div','ss-gold',(own?t.ownGold:t.peerGold)+' septins',offer);}
    const foot=add('div','ss-bottom','',box),status=add('small','',undefined,foot),confirm=button(t.ownAccepted?'Confirmado':'Confirmar troca',()=>ui.send('confirm',{id:t.id,revision:t.revision}),foot);ticking(status,el=>{const wait=Math.max(0,Math.ceil((t.readyAt-ui.model.now)/1000));el.textContent=wait?'Conferindo ofertas… '+wait+'s':t.peerAccepted?'O outro jogador confirmou.':'Aguardando as duas confirmações.';confirm.disabled=wait>0||!!t.ownAccepted;});add('small','','Qualquer alteração reinicia os 10 segundos.',box);
  }
  root.querySelectorAll('[data-keep]').forEach(el=>{const old=saved[el.dataset.keep];if(!old)return;el.scrollTop=old.scrollTop;if(old.focused){el.focus();if(typeof old.start==='number'&&el.type!=='number')el.setSelectionRange?.(old.start,old.end);}});
}
module.exports={render};


