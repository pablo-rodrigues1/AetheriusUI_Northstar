'use strict';
function render(model){
  let root=document.getElementById('skyrobbery');
  if(!root){const style=document.createElement('style');style.textContent=`

  #skyrobbery{--gold:#e6e6e6;--mint:#e6e6e6;--muted:#b9bcb3;position:fixed;inset:0;z-index:2147482950;pointer-events:none;color:#e8e5dc;font:14px Georgia,serif;text-shadow:0 2px 5px #000}
  #skyrobbery *{box-sizing:border-box}
  #skyrobbery .panel{position:absolute;inset:5vh 5vw;padding:28px 32px;pointer-events:auto;display:flex;flex-direction:column;background:linear-gradient(120deg,#000000cc,#000000cc);border:1px solid #8f8f8f55;border-top:2px solid #e6e6e688;border-radius:8px;box-shadow:0 22px 70px #0009,inset 0 0 70px #e6e6e605}
  #skyrobbery .top{display:flex;gap:18px;align-items:center;flex-shrink:0;border-bottom:1px solid #8f8f8f33;padding:0 5px 18px}
  #skyrobbery .title{flex:1;min-width:0}#skyrobbery h2{color:#e8e5dc;font-size:32px;font-weight:normal;letter-spacing:.3px;margin:8px 0;overflow-wrap:anywhere}#skyrobbery small{color:#b9bcb3;font:12px Arial,sans-serif}#skyrobbery .top small{font-size:10px;letter-spacing:2.2px;color:var(--gold)}
  #skyrobbery .crest{width:64px;height:72px;flex-shrink:0;display:grid;place-items:center;color:var(--gold);border:1px solid #e6e6e655;background:linear-gradient(145deg,#e6e6e618,#080b0922);border-radius:8px 8px 22px 22px;margin-right:8px}#skyrobbery .crest svg{width:36px;height:36px;fill:none;stroke:currentColor;stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round}
  #skyrobbery button{font:inherit;color:inherit;background:#000000cc;border:1px solid #8f8f8f55;padding:8px 11px;border-radius:3px;cursor:pointer;transition:background .15s,border-color .15s;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:36px;white-space:nowrap}#skyrobbery button:hover{border-color:var(--mint);background:#e6e6e620;box-shadow:0 0 18px #e6e6e608}#skyrobbery button:focus-visible{outline:1px solid var(--mint);outline-offset:2px}
  #skyrobbery .items{overflow:auto;flex:1;min-height:0;margin:18px 0 0;padding-right:10px;scrollbar-width:thin;scrollbar-color:#8f8f8f55 transparent}#skyrobbery .item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 5px;border-bottom:1px solid #8f8f8f22}#skyrobbery .label{overflow-wrap:anywhere;flex:1;min-width:0}#skyrobbery .label>div{font-size:17px;margin-bottom:5px}#skyrobbery .controls{display:flex;gap:8px;flex-shrink:0}#skyrobbery .hint{position:absolute;left:50%;bottom:20vh;transform:translateX(-50%);padding:10px 18px;background:#000000cc;border:1px solid #e6e6e633;border-radius:5px;color:var(--mint)}
  @media(max-height:700px) and (min-width:701px){#skyrobbery .panel{inset:3vh 4vw;padding:18px 24px}#skyrobbery h2{font-size:27px}#skyrobbery .top{padding-bottom:12px}}
  @media(max-width:700px){#skyrobbery .panel{inset:2vh 2vw;padding:16px}#skyrobbery h2{font-size:24px}#skyrobbery .top{gap:10px;padding-bottom:12px}#skyrobbery .crest{width:42px;height:48px;margin-right:0}#skyrobbery .crest svg{width:25px;height:25px}#skyrobbery .item{flex-wrap:wrap}#skyrobbery .label{flex-basis:55%}#skyrobbery button{font-size:12px;padding:7px 9px}#skyrobbery .items{padding-right:2px}}
`;
    document.head.appendChild(style);root=document.createElement('div');root.id='skyrobbery';document.body.appendChild(root);
  }
  window.skyRobberyModel=model;
  const signature=JSON.stringify(model.session);if(root.dataset.signature===signature&&root.dataset.message===model.message&&root.dataset.hands===String(model.hands))return;
  const scroll=root.querySelector('.items')?.scrollTop||0;root.dataset.signature=signature;root.dataset.message=model.message;root.dataset.hands=String(model.hands);root.replaceChildren();
  const add=(tag,cls,text,parent=root)=>{const e=document.createElement(tag);e.className=cls;e.textContent=text||'';parent.appendChild(e);return e;};
  const send=(action,data={})=>window.skyRobberyPreviewSend?window.skyRobberyPreviewSend(action,data):window.skyrimPlatform?.sendMessage('sky-robbery',action,JSON.stringify(data));
  const button=(text,fn,parent)=>{const b=add('button','',text,parent);b.type='button';b.onclick=fn;return b;};
  if(model.message)add('div','hint',model.message);
  if(!model.session)return;
  const s=model.session,p=add('section','panel'),head=add('div','top','',p),title=add('div','title','',head);const crest=add('div','crest','',head);head.prepend(crest);const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d','M6 8h12l2 13H4L6 8zm3 0V6a3 3 0 0 1 6 0v2m-6 5h6');svg.appendChild(path);crest.appendChild(svg);add('small','','REVISTANDO',title);add('h2','',s.name,title);button('Fechar ×',()=>send('close'),head);
  const list=add('div','items','',p);
  if(!s.items.length)add('small','','Inventário vazio.',list);
  for(const row of s.items){const e=add('div','item','',list),label=add('div','label','',e);add('div','',row.name,label);add('small','',row.count+' un.'+(row.equipped?' · Equipado':''),label);const controls=add('div','controls','',e),take=n=>send('take',{session:s.id,item:row.key,count:n});button('Pegar 1',()=>take(1),controls);if(row.count>1)button('Tudo',()=>take(row.count),controls);}
  list.scrollTop=scroll;
}
module.exports={render};
