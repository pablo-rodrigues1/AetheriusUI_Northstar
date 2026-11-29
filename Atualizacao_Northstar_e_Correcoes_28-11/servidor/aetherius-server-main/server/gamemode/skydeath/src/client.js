'use strict';
const { renderHud,renderWeakness } = require('./ui');
// Estas funções são serializadas pelo SkyMP; não podem depender de closures.
function updateActor(ctx) {
  const a=ctx.sp.Actor.from(ctx.refr);if(!a)return;
  if(a.is3DLoaded&&!a.is3DLoaded()){ctx.state.skyDeathVisual=null;ctx.state.skyDeathShaderReload=true;return;}
  const s=ctx.value||{phase:'ALIVE',cycle:0},ghost=s.phase==='GHOST',now=Date.now();
  // Caído, a vida fica em 1 nos dois sentidos: golpes, queda e dano contínuo (fogo, veneno, sangramento)
  // aplicados pelo próprio jogo abaixo de 1 voltam para 1. Antes só baixava e a vida ia ficando negativa.
  if(s.phase==='DOWNED'&&a.damageActorValue&&!a.isDead?.()){const health=a.getActorValue('health');if(health>1)a.damageActorValue('health',health-1);else if(health<1&&a.restoreActorValue)a.restoreActorValue('health',1-health);}
  if(ghost&&a.isDead())return;
  const cell=a.getParentCell?.()?.getFormID(),key=s.phase+':'+s.cycle+':'+(s.ghostColor||'red');
  const first=ctx.state.skyDeathVisual===undefined,changed=ctx.state.skyDeathVisual!==key,refresh=ghost&&(cell!==ctx.state.skyDeathShaderCell||ctx.state.skyDeathShaderReload||!ctx.state.skyDeathShader);
  // Aetherius: vivo, a aparência é de outros sistemas (modos fantasma/invisível do painel da
  // staff); o SkyDeath só a corrige no espírito e nas transições de fase.
  if(!changed&&(!ghost||a.isGhost())&&!refresh)return;
  ctx.state.skyDeathVisual=key;
  if(changed||(ghost&&(!a.isGhost()||cell!==ctx.state.skyDeathShaderCell))){a.setGhost(ghost);a.setAlpha(ghost?s.ghostAlpha:1,false);}
  const E=ctx.sp.EffectShader||ctx.sp.Effectshader;
  const native=true,colors={red:0xfe68c,blue:0x3b6cb,green:0xfe68d,white:0xd2057,pink:0xd2057,violet:0x103129};
  const shaderFile='Skyrim.esm',color=s.ghostColor||'red',desired=ghost?(colors[color]||colors.red):null;
  if(E&&ctx.sp.Game.getFormFromFile){
    const apply=ghost&&(refresh||ctx.state.skyDeathShader!==desired||ctx.state.skyDeathShaderFile!==shaderFile);
    const previous=ctx.state.skyDeathShader;
    // Uma reconexão pode perder o contexto enquanto o material anterior ainda existe.
    if(first&&!ghost&&!previous)for(const id of new Set(Object.values(colors)))E.from(ctx.sp.Game.getFormFromFile(id,shaderFile))?.stop(a);
    if(ctx.state.skyDeathShader&&(!ghost||apply)){
      const oldFile=ctx.state.skyDeathShaderFile||(ctx.state.skyDeathShader<0x1000?'SkyDeath-Ghosts.esp':'Skyrim.esm');
      E.from(ctx.sp.Game.getFormFromFile(ctx.state.skyDeathShader,oldFile))?.stop(a);ctx.state.skyDeathShader=null;
    }
    if(apply){
      const shader=E.from(ctx.sp.Game.getFormFromFile(desired,shaderFile));
      if(shader){
        if(previous!==desired)shader.stop(a);
        // SkyDeath-Ghosts.esp define as membranas antes do cache de materiais do motor.
        // Duração negativa mantém o material até Stop, sem empilhar fades periódicos.
        shader.play(a,-1);ctx.state.skyDeathShader=desired;ctx.state.skyDeathShaderFile=shaderFile;ctx.state.skyDeathShaderCell=cell;ctx.state.skyDeathShaderAt=now;ctx.state.skyDeathShaderReload=false;
      }
    }
  }
  if(a.getFormID?.()===0x14)ctx.sp.storage.skyDeathShaderDiagnostic={api:!!E,form:ctx.state.skyDeathShader||null,color:s.ghostColor,native,at:now};
  if(changed){a.setDontMove(s.phase==='DOWNED');a.blockActivation?.(s.phase==='DOWNED');ctx.sp.Debug.sendAnimationEvent(a,s.phase==='DOWNED'?'bleedoutStart':'bleedoutStop');}
}
function aidNeighbor(ctx) {
  const s=ctx.value || {},sp=ctx.sp,now=Date.now(),raw=sp.storage?.skyDeathAidTarget;
  const stored=raw&&typeof raw==='object'&&Number.isSafeInteger(raw.id)?raw:null;
  if(!sp.storage || !Number.isSafeInteger(s.actorId))return;
  const clear=()=>{if(stored?.id===s.actorId)sp.storage.skyDeathAidTarget=null;};
  if(s.phase!=='DOWNED'||sp.storage.skyDeathInputState?.phase!=='ALIVE'){clear();return;}
  const player=sp.Game?.getPlayer?.(),target=ctx.refr;
  if(!player || !target || player.getFormID?.()===target.getFormID?.() || !player.is3DLoaded?.() || !target.is3DLoaded?.()){clear();return;}
  const place=a=>a.getWorldSpace?.()?.getFormID() || a.getParentCell?.()?.getFormID();
  if(!place(player) || place(player)!==place(target)){clear();return;}
  const distance=Math.hypot(player.getPositionX()-target.getPositionX(),player.getPositionY()-target.getPositionY(),player.getPositionZ()-target.getPositionZ());
  if(distance>(s.aidRadius || 180)){clear();return;}
  const aimed=sp.Game.getCurrentCrosshairRef?.()?.getFormID()===target.getFormID();
  if(!stored || now-stored.at>750 || stored.id===s.actorId || (aimed&&!stored.aimed) || (aimed===!!stored.aimed && distance<stored.distance))
    sp.storage.skyDeathAidTarget={id:s.actorId,cycle:s.cycle,distance,aimed,at:now};
}
function updateOwner(ctx, renderHud) {
  const s = ctx.value || { phase: 'ALIVE', cycle: 0 };
  ctx.sp.storage.skyDeathInputState = { phase: s.phase, cycle: s.cycle, giveUpAt:s.giveUpAt || 0 };
  const key = s.phase + ':' + s.cycle;
  if (ctx.state.skyDeathControls !== key) {
    ctx.state.skyDeathControls = key;
    if(s.phase!=='ALIVE' && ctx.sp.browser)ctx.sp.browser.setFocused(false);
    // Flags: movimento, combate, câmera, olhar, furtividade, menu, ativar, diário, POV.
    ctx.sp.Game.enablePlayerControls(true, true, true, true, true, true, true, true, 0);
  }
  if (s.phase === 'DOWNED' || s.phase === 'GHOST') {
    // DontMove também impede a rotação do jogador; MovementControls basta aqui.
    ctx.sp.Actor.from(ctx.refr)?.setDontMove(false);
    ctx.sp.browser?.setFocused(false);
    ctx.sp.Game.enablePlayerControls(s.phase==='GHOST',false,true,true,false,false,false,false,0);
    ctx.sp.Game.disablePlayerControls(s.phase!=='GHOST',true,false,false,true,true,s.phase!=='GHOST',true,0);
    if(s.phase==='GHOST')ctx.sp.Game.enablePlayerControls(true,false,true,true,false,false,true,false,0);
    // O estado Bleedout (11) ignora o mouse mesmo com Looking habilitado.
    // Trocar somente a câmera mantém o grafo ajoelhado e o movimento bloqueado.
    if(ctx.sp.Game.getCameraState?.()===11)ctx.sp.Game.forceThirdPerson();
  }
  const now = Date.now();
  if (now - (ctx.state.skyDeathPromptAt || 0) < 500) return;
  ctx.state.skyDeathPromptAt = now;
  const returning=s.reanimation&&!ctx.state.skyDeathSoulDone&&now-(ctx.state.skyDeathSoulStart||s.reanimation.at)<8000;
  if(s.phase==='ALIVE'&&!returning&&ctx.sp.Game.isActivateControlsEnabled?.()===false&&!ctx.sp.Ui?.isMenuOpen?.('Loading Menu')){
    ctx.sp.Actor.from(ctx.refr)?.setDontMove(false);ctx.sp.Actor.from(ctx.refr)?.blockActivation?.(false);ctx.sp.Game.setPlayerAIDriven?.(false);ctx.sp.Game.enablePlayerControls(true,true,true,true,true,true,true,true,0);
  }
  const aid=ctx.sp.storage.skyDeathAidTarget;
  const aidTarget=s.phase==='ALIVE' && aid && now-aid.at<=750 ? {id:aid.id,cycle:aid.cycle,distance:aid.distance}:null;
  const model = { phase:s.phase,color:s.ghostColor,now,downedUntil:s.downedUntil || 0,giveUpAt:s.giveUpAt || 0,
    ghostUntil:s.ghostUntil || 0,cemetery:s.cemetery?.label || '',boundaryNoticeUntil:s.boundaryNoticeUntil || 0,
    canGiveUp:s.phase==='DOWNED' && !!s.giveUpAt && now>=s.giveUpAt,aidTarget };
  // O CEF pode recarregar a página ao reconectar: reenviar a cada 2s recupera o HUD.
  const signature = JSON.stringify(model);
  if (ctx.sp.browser && (signature !== ctx.state.skyDeathHud || now - (ctx.state.skyDeathHudAt || 0) > 2000)) {
    ctx.sp.browser.executeJavaScript('(' + renderHud.toString() + ')(' + signature + ');');
    ctx.state.skyDeathHud = signature; ctx.state.skyDeathHudAt = now;
  }
}
function travelOwner(ctx) {
  const s=ctx.value,t=s?.travel;
  if(!t||!ctx.sp.ObjectReference||!ctx.sp.Game.getFormFromFile)return;
  const now=Date.now(),age=now-t.since;
  if(age<9000||age>60000)return;
  if(ctx.sp.storage.skyDeathPlayerTravelActive && now-ctx.sp.storage.skyDeathPlayerTravelActive.at<60000)return;
  const key=s.cycle+':'+t.since;
  if(ctx.state.skyDeathTravelDone===key)return;
  const desc=t.point.worldOrCellDesc,sep=desc.indexOf(':');
  const target=ctx.sp.Game.getFormFromFile(parseInt(desc.slice(0,sep),16),desc.slice(sep+1));
  if(!target)return;
  const cell=ctx.refr.getParentCell(),world=ctx.refr.getWorldSpace();
  if((cell&&cell.getFormID()===target.getFormID())||(world&&world.getFormID()===target.getFormID())) {
    ctx.state.skyDeathTravelDone=key;return;
  }
  if(!t.point.markerDesc||now-(ctx.state.skyDeathTravelAttemptAt||0)<5000)return;
  ctx.state.skyDeathTravelAttemptAt=now;
  const markerDesc=t.point.markerDesc,colon=markerDesc.indexOf(':');
  const marker=ctx.sp.ObjectReference.from(ctx.sp.Game.getFormFromFile(parseInt(markerDesc.slice(0,colon),16),markerDesc.slice(colon+1)));
  if(!marker)return;
  // MoveTo nativo contorna o bloqueio temporário do MoveRefrToPosition após LoadGame.
  // O destino e a janela de tempo vêm exclusivamente do servidor.
  ctx.refr.moveTo(marker,t.point.pos[0]-marker.getPositionX(),t.point.pos[1]-marker.getPositionY(),t.point.pos[2]-marker.getPositionZ(),false).catch(error=>ctx.sp.printConsole('SkyDeath: '+String(error)));
}
function input(ctx) {
  const previousGeneration = ctx.sp.storage.skyDeathInputGeneration;
  const generation = typeof previousGeneration === 'number' ? previousGeneration + 1 : 1;
  ctx.sp.storage.skyDeathInputGeneration = generation;
  // Aetherius (12/11): Erguer (E) e Saquear (H) remapeáveis no launcher (sp.storage.aetheriusKeybinds).
  const KEY_AID=(v=>Number.isInteger(v)&&v>0&&v<264&&v!==256&&v!==257?v:18)(ctx.sp.storage.aetheriusKeybinds?.aid),KEY_LOOT=(v=>Number.isInteger(v)&&v>0&&v<264&&v!==256&&v!==257?v:35)(ctx.sp.storage.aetheriusKeybinds?.loot);
  ctx.sp.storage.skyDeathLootKey = 'H';
  let aidAt=-Infinity,giveUpAt=-Infinity;
  // Aetherius (06/11): digitando num painel (F7, UI CORE), as letras chegavam aqui pelo teclado físico ("helmet" disparou atalhos). Ignora as teclas de ação enquanto outro painel tem o teclado.
  const sp=ctx.sp;const uiTyping=()=>{try{if(false)return false;return sp.browser?.isFocused?.()===true||sp.storage?.aetheriusUiFocused===true;}catch{return false;}};
  // Aetherius (06/11): saqueando o caído (ContainerMenu), o E é "pegar item" e também levantava a pessoa.
  const inMenu=()=>{try{return sp.Utility?.isInMenuMode?.()===true||['ContainerMenu','InventoryMenu','BarterMenu','GiftMenu','Dialogue Menu'].some(n=>sp.Ui?.isMenuOpen?.(n)===true);}catch{return false;}};
  const sendAid=action=>{
    if(uiTyping()||inMenu())return;
    const now=Date.now(),s=ctx.sp.storage.skyDeathInputState,target=ctx.sp.storage.skyDeathAidTarget;
    if(s?.phase!=='ALIVE'||!target||now-target.at>750||now-aidAt<500)return;
    if(!Number.isSafeInteger(target.id)||!Number.isSafeInteger(target.cycle))return;
    aidAt=now;ctx.sendEvent(action,target.cycle,target.id);
  };
  ctx.sp.on('buttonEvent', e => {
    if (!e.isDown || ctx.sp.storage.skyDeathInputGeneration !== generation) return;
    // ctx.get é proibido em event sources; o updateOwner fornece esta ponte.
    const s = ctx.sp.storage.skyDeathInputState;
    if (!s) return;
    const now=Date.now();
    if(s.phase==='DOWNED' && e.device===1 && e.code===1 && s.giveUpAt && now>=s.giveUpAt && now-giveUpAt>=500) {
      giveUpAt=now;ctx.sendEvent('give-up',s.cycle);
    }
    if(e.device===0 && e.code===KEY_AID)sendAid('aid');
    if(e.device===0 && e.code===KEY_LOOT)sendAid('loot');
  });
  let eWasPressed=false,vWasPressed=false;
  ctx.sp.on('update', () => {
    if (ctx.sp.storage.skyDeathInputGeneration !== generation) return;
    const ePressed=ctx.sp.Input.isKeyPressed(KEY_AID),vPressed=ctx.sp.Input.isKeyPressed(KEY_LOOT);
    if(ePressed&&!eWasPressed)sendAid('aid');
    if(vPressed&&!vWasPressed)sendAid('loot');
    eWasPressed=ePressed;vWasPressed=vPressed;
  });
}
function updateCorpse(ctx) {
  // As cópias antigas são retiradas do save antes da instalação. Não criar/matar atores cosméticos no cliente.
}
function physicalRecovery(ctx) {
  const a=ctx.sp.Actor.from(ctx.refr),now=Date.now();
  if(!a || !a.is3DLoaded?.())return;
  // Migração: retirar a habilidade antiga sem criar um novo debuff.
  if(ctx.sp.Spell && ctx.sp.Game.getFormFromFile && now-(ctx.state.skyDeathLegacySpellCheckAt||0)>=1000) {
    ctx.state.skyDeathLegacySpellCheckAt=now;
    const spell=ctx.sp.Spell.from(ctx.sp.Game.getFormFromFile(0x806,'SkyDeath-Ghosts.esp'));
    if(spell && a.hasSpell?.(spell))a.removeSpell(spell);
    ctx.sp.storage.skyDeathRecoveryDiagnostic={until:0,spellExists:!!spell,loaded:true,active:false};
  }
}
function aidWeakness(ctx,renderWeakness){
 const sp=ctx.sp,a=sp.Actor.from(ctx.refr),now=Date.now(),value=ctx.value||{},active=Number.isFinite(value.until)&&now<value.until;
 if(!a?.is3DLoaded?.()||!sp.storage)return;
 sp.storage.skyDeathAidWeaknessState={until:value.until||0,startedAt:value.startedAt||0};
 if(sp.browser&&now-(ctx.state.aidHudAt||0)>=500){
  sp.browser.executeJavaScript('('+renderWeakness.toString()+')('+JSON.stringify({until:value.until||0,startedAt:value.startedAt||0,now})+');');ctx.state.aidHudAt=now;
 }
 const spell=sp.Spell?.from(sp.Game.getFormFromFile?.(0x80e,'SkyDeath-Ghosts.esp'));if(!spell)return;
 const avs=['health','magicka','stamina'],ratios=()=>avs.map(av=>Math.max(0,Math.min(1,a.getActorValuePercentage(av))));
 const adjust=fractions=>avs.forEach((av,i)=>{
  const target=Math.max(av==='health'?1:0,a.getActorValueMax(av)*fractions[i]),delta=target-a.getActorValue(av);
  if(delta>0)a.restoreActorValue(av,delta);else if(delta<0)a.damageActorValue(av,-delta);
 });
 let ledger=sp.storage.skyDeathAidLedger;
 if(ledger?.pending){
  const ready=avs.every((av,i)=>Math.abs(a.getActorValueMax(av)-ledger.targets[i])<.1);
  if(ready){adjust(ledger.fractions);ledger.pending=false;ledger.applied=ledger.applying;sp.storage.skyDeathAidLedger=ledger;sp.storage.skyDeathAidDiagnostic={active:ledger.applied,maxima:avs.map(av=>a.getActorValueMax(av)),until:value.until||0};}
  else if(now-ledger.at>5000){sp.storage.skyDeathAidDiagnostic={error:'Os máximos não corresponderam ao efeito nativo.',until:value.until||0};return;}
  else return;
 }
 ledger=sp.storage.skyDeathAidLedger;
 if(active&&a.hasSpell(spell)&&ledger?.applied){ledger.until=value.until;sp.storage.skyDeathAidLedger=ledger;return;}
 if(!active&&!a.hasSpell(spell)){sp.storage.skyDeathAidLedger=null;return;}
 const fractions=ratios(),maxima=avs.map(av=>a.getActorValueMax(av));
 if(a.hasSpell(spell)){
  const targets=maxima.map((v,i)=>v+(ledger?.amounts?.[i]??spell.getNthEffectMagnitude(i)));
  sp.storage.skyDeathAidLedger={at:now,pending:true,applying:false,targets,fractions,fullMaxima:targets};
  a.removeSpell(spell);return;
 }
 if(active){
  if(now-(value.startedAt||0)<350)return;
  // Esta habilidade é aplicada somente ao dono local. Vizinhos nunca a recebem.
  maxima.forEach((max,i)=>spell.setNthEffectMagnitude(i,max*.5));
  // A redução recuperável também altera o valor atual: preservar a porcentagem
  // somente após o motor aplicar os novos máximos evita matar um ferido com pouca vida.
  avs.forEach((av,i)=>{const delta=maxima[i]-a.getActorValue(av);if(delta>0)a.restoreActorValue(av,delta);});
  sp.storage.skyDeathAidLedger={at:now,pending:true,applying:true,targets:maxima.map(v=>v*.5),fractions,fullMaxima:maxima,amounts:maxima.map(v=>v*.5),until:value.until};
  a.addSpell(spell,false);
 }
}
function soulReturn(ctx,owner) {
  const s=ctx.value||{},r=s.reanimation,now=Date.now(),a=ctx.sp.Actor.from(ctx.refr);
  const faction=ctx.sp.Faction?.from(ctx.sp.Game.getFormFromFile?.(0x80a,'SkyDeath-Ghosts.esp'));
  // Aetherius (09/11): a saída da reanimação forçava o padrão sem IdleStop, tirava a facção do OAR
  // depois e repetia o reset no mesmo update (pescoço/postura tortos até a próxima porta). Agora: IdleStop
  // a 5,9 s; aqui a facção sai antes do padrão, e o reset roda uma vez (de novo só se o 3D não estava pronto).
  const release=()=>{
    const ready=!!(a?.is3DLoaded?.()&&!a.isDead());
    if(ready){
      if(faction)a.removeFromFaction(faction);
      ctx.sp.Debug.sendAnimationEvent(a,'IdleForceDefaultState');
      a.setAlpha(1,false);a.setDontMove(false);a.blockActivation?.(false);
    }
    if(owner){ctx.sp.Game.setPlayerAIDriven?.(false);ctx.sp.Game.enablePlayerControls(true,true,true,true,true,true,true,true,0);ctx.sp.storage.skyDeathReanimationLock=null;}
    ctx.state.skyDeathSoulDone=true;ctx.state.skyDeathSoulRestoreAlpha=!ready;
  };
  if(s.phase!=='ALIVE'){
    if(ctx.state.skyDeathSoulStart){if(faction&&a)a.removeFromFaction(faction);if(owner)ctx.sp.Game.setPlayerAIDriven?.(false);}
    ctx.state.skyDeathSoulStart=0;ctx.state.skyDeathSoulKey=null;ctx.state.skyDeathSoulDone=false;ctx.state.skyDeathSoulRestoreAlpha=false;return;
  }
  if(ctx.state.skyDeathSoulStart&&!ctx.state.skyDeathSoulDone&&(now-ctx.state.skyDeathSoulStart>=6400||!r))release();
  if(a?.is3DLoaded?.()&&!a.isDead()&&ctx.state.skyDeathSoulRestoreAlpha){
    if(faction)a.removeFromFaction(faction);a.setAlpha(1,false);a.setDontMove(false);a.blockActivation?.(false);
    ctx.sp.Debug.sendAnimationEvent(a,'IdleForceDefaultState');ctx.state.skyDeathSoulRestoreAlpha=false;
  }
  if(!r||!a||!a.is3DLoaded?.()||a.isDead())return;
  const key=s.cycle+':'+r.at;if(now-r.at>30000&&ctx.state.skyDeathSoulKey!==key)return;
  const sep=r.point.worldOrCellDesc.indexOf(':'),target=ctx.sp.Game.getFormFromFile(parseInt(r.point.worldOrCellDesc.slice(0,sep),16),r.point.worldOrCellDesc.slice(sep+1));
  const cell=a.getParentCell(),world=a.getWorldSpace();if(!target||!((cell&&cell.getFormID()===target.getFormID())||(world&&world.getFormID()===target.getFormID())))return;
  if(ctx.state.skyDeathSoulKey!==key){
    if(now-r.at<500||ctx.sp.storage.skyDeathPlayerTravelActive)return;
    // Encerrar o assento antes de iniciar um idle em pé. Não tocar na física/ragdoll do jogador.
    if(a.getSitState?.()){
      if(ctx.state.skyDeathSoulChairKey!==key){a.getFurnitureReference?.()?.activate(a,true);ctx.state.skyDeathSoulChairKey=key;}
      return;
    }
    ctx.state.skyDeathSoulKey=key;ctx.state.skyDeathSoulStart=now;ctx.state.skyDeathSoulDone=false;ctx.state.skyDeathSoulRestoreAlpha=false;ctx.state.skyDeathSoulEquipped=false;ctx.state.skyDeathSoulGetUp=false;ctx.state.skyDeathSoulStopped=false;
    a.setAlpha(.35,false);a.setDontMove(false);a.blockActivation?.(false);
    a.sheatheWeapon?.();
    if(faction)a.setFactionRank(faction,0);
    if(owner){ctx.sp.Game.forceThirdPerson?.();ctx.sp.Game.setPlayerAIDriven?.(true);ctx.sp.storage.skyDeathReanimationLock={cycle:s.cycle,at:now};}
  }
  const age=now-ctx.state.skyDeathSoulStart;
  if(!ctx.state.skyDeathSoulDone){
    if(owner)ctx.sp.Game.disablePlayerControls(true,true,false,false,false,false,true,false,0);
    a.setAlpha(Math.min(1,.35+age/1500*.65),false);
    // OAR troca somente este idle, durante a facção temporária, pelo arquivo Reanimate.hkx vanilla.
    if(age>=350&&!ctx.state.skyDeathSoulGetUp){ctx.sp.Debug.sendAnimationEvent(a,'IdleWarmArms');ctx.state.skyDeathSoulGetUp=true;}
    if(age>=5900&&!ctx.state.skyDeathSoulStopped){ctx.sp.Debug.sendAnimationEvent(a,'IdleStop');ctx.state.skyDeathSoulStopped=true;}
    if(owner&&age>=1500&&!ctx.state.skyDeathSoulEquipped){
      for(const item of r.equipment||[]){if(!item.worn&&!item.wornLeft)continue;const form=ctx.sp.Game.getFormEx(ctx.getFormIdInClientFormat(item.baseId));if(form&&a.getItemCount(form)>0)a.equipItem(form,false,true);}
      ctx.state.skyDeathSoulEquipped=true;
    }
  }
  if(owner&&ctx.state.skyDeathSoulDone&&age<12000){a.setDontMove(false);a.blockActivation?.(false);ctx.sp.Game.setPlayerAIDriven?.(false);ctx.sp.Game.enablePlayerControls(true,true,true,true,true,true,true,true,0);}
}
const body = fn => `(${fn.toString()})(ctx);`;
function environment(ctx) {
  const old=ctx.sp.storage.skyDeathEnvironmentGeneration,gen=typeof old==='number'?old+1:1;
  ctx.sp.storage.skyDeathEnvironmentGeneration=gen;let at=0;
  ctx.sp.on('update',()=>{
    if(ctx.sp.storage.skyDeathEnvironmentGeneration!==gen||Date.now()-at<500)return;
    const a=ctx.sp.Game.getPlayer();if(!a||!a.is3DLoaded())return;at=Date.now();
    const water=a.getParentCell()?.getWaterLevel();
    ctx.sendEvent(!!(a.isSwimming()&&Number.isFinite(water)&&a.getPositionZ()+100<water));
  });
}
module.exports = { actor:body(updateActor)+body(aidNeighbor)+`(${soulReturn.toString()})(ctx,false);`,owner:body(updateActor)+body(travelOwner)+`(${updateOwner.toString()})(ctx,${renderHud.toString()});`+body(physicalRecovery)+`(${soulReturn.toString()})(ctx,true);`,weakness:`(${aidWeakness.toString()})(ctx,${renderWeakness.toString()});`,corpse:body(updateCorpse),input:body(input),recovery:body(physicalRecovery),transition:`(${soulReturn.toString()})(ctx,true);`,aid:body(aidNeighbor),environment:body(environment) };

