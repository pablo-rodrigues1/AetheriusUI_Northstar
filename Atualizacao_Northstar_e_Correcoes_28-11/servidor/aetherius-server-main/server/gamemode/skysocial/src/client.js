'use strict';
const {render}=require('./ui');
function neighbor(ctx){
  const sp=ctx.sp,s=ctx.value;if(!s||!sp.storage||!ctx.refr)return;
  const local=ctx.refr.getFormID();if(typeof sp.storage.skySocialActors!=='object'||!sp.storage.skySocialActors)sp.storage.skySocialActors={};
  sp.storage.skySocialActors[local]={id:s.id,publicId:s.publicId,at:Date.now()};
}
function owner(ctx,render){
  const model=ctx.value;if(!model||!ctx.sp.storage)return;
  const sp=ctx.sp,now=Date.now();sp.storage.skySocialModel=model;
  if(!sp.browser||now-(ctx.state.lastRender||0)<150)return;
  ctx.state.lastRender=now;
  const local={...model,now:model.now+(now-(ctx.state.receivedAt||now))};
  if(model.trade){
    const names=ctx.state.itemNames||(ctx.state.itemNames={});
    const translated=row=>{
      if(row.customName||row.baseId===15)return {...row};
      try{if(!names[row.baseId])names[row.baseId]=sp.Game.getFormEx(ctx.getFormIdInClientFormat(row.baseId))?.getName?.();}catch{}
      return {...row,name:names[row.baseId]||row.name};
    };
    const inventory=model.trade.inventory.map(translated);
    local.trade={...model.trade,inventory,peerOffer:model.trade.peerOffer.map(translated),own:model.trade.own.map(row=>({...row,name:inventory.find(r=>r.key===row.key)?.name||row.name}))};
  }
  if(ctx.state.lastServerNow!==model.now){ctx.state.lastServerNow=model.now;ctx.state.receivedAt=now;local.now=model.now;}
  const phase=sp.storage.skyDeathInputState?.phase||'ALIVE';
  if(phase!=='ALIVE'){local.closeMenu=true;local.trade=null;local.invitation=null;local.roleNeeded=false;sp.storage.skySocialMenu=false;sp.storage.skySocialLocalPanel=false;sp.storage.skySocialGroupPanel=false;}
  if(sp.storage.skySocialGroupPanel===true&&!model.group){local.closeMenu=true;sp.storage.skySocialMenu=false;sp.storage.skySocialLocalPanel=false;sp.storage.skySocialGroupPanel=false;}
  if(local.trade||local.invitation||local.roleNeeded){sp.storage.skySocialMenu=false;sp.storage.skySocialLocalPanel=false;sp.storage.skySocialGroupPanel=false;}
  if(phase==='ALIVE'&&model.interaction&&ctx.state.interactionToken!==model.interaction.token){
    ctx.state.interactionToken=model.interaction.token;ctx.state.serverMenu=true;
    local.openMenu={...model.interaction};
    try{const id=ctx.getFormIdInClientFormat(model.interaction.id),form=sp.Game.getFormEx(id),ref=sp.ObjectReference?.from(form)||form;if(ref&&sp.worldPointToScreenPoint)local.openMenu.screen=sp.worldPointToScreenPoint([ref.getPositionX(),ref.getPositionY(),ref.getPositionZ()+100])[0];}catch{}
    sp.storage.skySocialMenu=true;
  }else if(ctx.state.serverMenu&&!model.interaction){ctx.state.serverMenu=false;if(sp.storage.skySocialGroupPanel!==true){local.closeMenu=true;sp.storage.skySocialMenu=false;sp.storage.skySocialLocalPanel=false;}}
  // Skyrim Platform returns a function for an unset storage key.
  if(model.feeding){local.closeMenu=true;local.roleNeeded=false;sp.storage.skySocialMenu=false;sp.storage.skySocialLocalPanel=false;sp.storage.skySocialGroupPanel=false;}
  const focused=!!local.trade||!!local.invitation||!!local.roleNeeded||sp.storage.skySocialMenu===true;
  if(sp.storage.skySocialFocused!==focused){sp.storage.skySocialFocused=focused;sp.browser.setFocused(focused);}
  sp.browser.executeJavaScript('('+render.toString()+')('+JSON.stringify(local)+');');
}
function input(ctx,render){
  const sp=ctx.sp,generation=(typeof sp.storage.skySocialGeneration==='number'?sp.storage.skySocialGeneration:0)+1;sp.storage.skySocialGeneration=generation;
  const active=()=>sp.storage.skySocialGeneration===generation;
  const alive=()=>typeof sp.storage.skyDeathInputState!=='object'||!sp.storage.skyDeathInputState||sp.storage.skyDeathInputState.phase==='ALIVE';
  const send=(action,data={})=>ctx.sendEvent(action,JSON.stringify(data));
  // Stop hostile local effects as well as their authoritative server damage.
  // Aetherius (25/11): a magia de alguém do grupo chega a este jogo pela cópia local do conjurador
  // (castSpellImmediate mira o jogador) e o dano é aplicado aqui, fora do veto do servidor. O dispel
  // no aviso não desfaz o dano já aplicado (instantâneo ou o primeiro quadro da concentração). Então:
  // guarda a vida no primeiro aviso e, no quadro seguinte, tira os feitiços dessa cópia do jogador e
  // devolve só o que caiu nesse intervalo (1–2 quadros, antes do envio da vida, que é a cada 2 s).
  let friendlyMagic=null;
  sp.on('magicEffectApply',e=>{
    if(!active()||e.target?.getFormID?.()!==0x14||!e.caster||!e.effect)return;
    const model=sp.storage.skySocialModel;
    if(!model?.group||e.caster.getFormID()===0x14)return;
    const caster=ctx.getFormIdInServerFormat(e.caster.getFormID());
    if(!model.group.members.some(m=>m.id===caster))return;
    if(!e.effect.isEffectFlagSet?.(1)&&!e.effect.isEffectFlagSet?.(4))return;
    try{e.activeEffect?.dispel?.();}catch{}
    try{
      const player=sp.Game.getPlayer();if(!player)return;
      if(!friendlyMagic)friendlyMagic={health:player.getActorValue('Health'),casters:new Set()};
      friendlyMagic.casters.add(e.caster.getFormID());
    }catch{}
  });
  sp.on('update',()=>{
    if(!friendlyMagic)return;
    const pending=friendlyMagic;friendlyMagic=null;
    if(!active())return;
    try{
      const player=sp.Game.getPlayer();if(!player||player.isDead())return;
      for(const id of pending.casters){
        const clone=sp.Actor.from(sp.Game.getFormEx(id));if(!clone)continue;
        for(const hand of [0,1]){const spell=clone.getEquippedSpell(hand);if(spell)player.dispelSpell(spell);}
      }
      const lost=pending.health-player.getActorValue('Health');
      if(lost>0)player.restoreActorValue('Health',lost);
    }catch{}
  });
  let lastX=0,lastAim=0,xDown=false,gDown=false,escapeDown=false;
  const paint=extra=>{if(sp.storage.skySocialModel&&sp.browser)sp.browser.executeJavaScript('('+render.toString()+')('+JSON.stringify({...sp.storage.skySocialModel,...extra})+');');};
  const target=()=>{
    const p=sp.Game.getPlayer(),ref=sp.Game.getCurrentCrosshairRef?.();if(!p||!ref||ref.getFormID()===p.getFormID())return;
    let entry=sp.storage.skySocialActors?.[ref.getFormID()];
    if(!entry||Date.now()-entry.at>2000){
      const id=ctx.getFormIdInServerFormat?.(ref.getFormID());
      if(!Number.isSafeInteger(id)||id<=0)return;
      entry={id,name:ref.getDisplayName?.()||'',at:Date.now()};
    }
    const distance=Math.hypot(p.getPositionX()-ref.getPositionX(),p.getPositionY()-ref.getPositionY(),p.getPositionZ()-ref.getPositionZ());
    const phase=sp.storage.skyDeathAidTarget;if(phase?.id===entry.id&&Date.now()-phase.at<750)return;
    let screen=null;try{screen=sp.worldPointToScreenPoint?.([ref.getPositionX(),ref.getPositionY(),ref.getPositionZ()+100])?.[0];}catch{}
    return {...entry,distance,screen};
  };
  // Aetherius (06/11): digitando num painel (F7, UI CORE), as letras chegavam aqui pelo teclado físico ("helmet" disparou atalhos). Ignora as teclas de ação enquanto outro painel tem o teclado.
  const uiTyping=()=>{try{if(sp.storage.skySocialFocused===true)return false;return sp.browser?.isFocused?.()===true||sp.storage?.aetheriusUiFocused===true;}catch{return false;}};
  const interact=()=>{
    if(uiTyping())return;
    if(!alive()||Date.now()-lastX<200||sp.Ui?.isMenuOpen?.('Console')||sp.Ui?.isMenuOpen?.('Loading Menu'))return;lastX=Date.now();
    if(sp.storage.skySocialFocused===true)return;
    const t=target();if(!t||t.distance>180)return;
    sp.storage.skySocialLastInteraction={at:Date.now(),target:t.id,distance:t.distance};send('interact',{target:t.id});
  };
  sp.on('browserMessage',e=>{
    if(!active()||e.arguments?.[0]!=='sky-social')return;
    const [_,action,raw]=e.arguments;if(typeof action!=='string'||typeof raw!=='string'||raw.length>16384)return;
    if(action==='ui-typing'){try{sp.storage.skySocialTyping=JSON.parse(raw).focused===true;}catch{}return;}
    if(action==='ui-focus'){sp.storage.skySocialLocalPanel=true;sp.storage.skySocialMenu=true;sp.browser?.setFocused(true);sp.storage.skySocialFocused=true;return;}
    if(action==='panel-open'){paint({openMenu:{manage:true}});sp.storage.skySocialLocalPanel=true;sp.storage.skySocialGroupPanel=true;sp.storage.skySocialMenu=true;sp.browser?.setFocused(true);sp.storage.skySocialFocused=true;return;}
    if(action==='role-menu'){send('role-prompt');sp.storage.skySocialMenu=false;sp.storage.skySocialLocalPanel=false;sp.storage.skySocialGroupPanel=false;return;}
    if(action!=='aim'){sp.storage.skySocialMenu=false;sp.storage.skySocialLocalPanel=false;sp.storage.skySocialGroupPanel=false;}
    if(['group-name','raid','party','kick','leader-transfer','party-invite-id'].includes(action)){sp.storage.skySocialMenu=true;sp.storage.skySocialLocalPanel=true;sp.storage.skySocialGroupPanel=true;}
    if(action==='cancel'){paint({closeMenu:true});sp.browser?.setFocused(false);sp.storage.skySocialFocused=false;}
    try{send(action,JSON.parse(raw));}catch(error){sp.printConsole('SkySocial: '+String(error));}
  });
  const manage=()=>{
    if(uiTyping()||!alive()||!sp.storage.skySocialModel?.group||sp.storage.skySocialFocused===true||sp.Ui?.isMenuOpen?.('Console')||sp.Ui?.isMenuOpen?.('Loading Menu'))return;
    paint({openMenu:{manage:true}});sp.storage.skySocialLocalPanel=true;sp.storage.skySocialGroupPanel=true;sp.storage.skySocialMenu=true;sp.browser?.setFocused(true);sp.storage.skySocialFocused=true;
  };
  const dismiss=()=>{
    if(sp.storage.skySocialFocused!==true)return;
    send('cancel');paint({closeMenu:true});sp.storage.skySocialMenu=false;sp.storage.skySocialLocalPanel=false;sp.storage.skySocialGroupPanel=false;sp.browser?.setFocused(false);sp.storage.skySocialFocused=false;
  };
  // Aetherius (12/11): X e G remapeáveis no launcher; o cliente publica em sp.storage.aetheriusKeybinds.
  const keyOf=(action,fallback)=>{const v=sp.storage.aetheriusKeybinds?.[action];return Number.isInteger(v)&&v>0&&v<264&&v!==256&&v!==257?v:fallback;};
  const KEY_INTERACT=keyOf('interact',45),KEY_GROUP=keyOf('group',34);
  sp.on('buttonEvent',e=>{
    if(!active()||!e.isDown||!alive()||e.device!==0)return;
    if(e.code===KEY_INTERACT)interact();
    if(e.code===KEY_GROUP)manage();
    if(e.code===1)dismiss();
  });
  sp.on('update',()=>{
    if(!active())return;
    const x=sp.Input.isKeyPressed(KEY_INTERACT),g=sp.Input.isKeyPressed(KEY_GROUP),esc=sp.Input.isKeyPressed(1);
    if(x&&!xDown)interact();
    if(g&&!gDown)manage();
    if(esc&&!escapeDown)dismiss();
    xDown=x;gDown=g;escapeDown=esc;
    if(alive()&&Date.now()-lastAim>200){const t=target(),p=sp.Game.getPlayer(),m=sp.storage.skySocialModel;lastAim=Date.now();const casting=!!(p?.getAnimationVariableBool?.('IsCastingRight')||p?.getAnimationVariableBool?.('IsCastingLeft'));const ally=m?.role==='healer'&&t&&t.distance<=2000&&m.group?.members?.some(a=>a.id===t.id);send('aim',{target:ally?t.id:m?.self,casting});}
  });
}
module.exports={neighbor:'('+neighbor.toString()+')(ctx);',owner:'('+owner.toString()+')(ctx,'+render.toString()+');',input:'('+input.toString()+')(ctx,'+render.toString()+');'};
