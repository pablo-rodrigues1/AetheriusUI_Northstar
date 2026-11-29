'use strict';
const {render}=require('./ui');
// Aetherius: a facção da pose fica fixa nos jogadores. O OAR troca os braços cruzados
// pela rendição só para quem está nela e reavalia a cada volta da animação: tirar a facção
// enquanto a camada ainda toca (B duas vezes) ou receber a animação replicada antes da
// facção (os outros jogadores) mostrava os braços cruzados.
function applyPose(sp,ref,up,remote){
  const actor=sp.Actor?.from(ref)||ref;if(!actor)return false;
  const faction=sp.Faction.from(sp.Game.getFormFromFile(0x800,'SkyRobbery-Pose.esp'));
  if(!faction){sp.printConsole?.('SkyRobbery: SkyRobbery-Pose.esp não está carregado.');return false;}
  if(!actor.isInFaction?.(faction))actor.setFactionRank(faction,0);
  if(up===null)return true;
  if(up){
    // Clear the former full-body surrender, then use Skyrim's upper-body offset layer.
    sp.Debug.sendAnimationEvent(actor,'IdleForceDefaultState');
    // Ator remoto não tem IA para o playIdle; o evento direto é o mesmo que o SkyMP replica.
    if(remote){sp.Debug.sendAnimationEvent(actor,'OffsetArmsCrossedStart');return true;}
    return actor.playIdle(sp.Idle.from(sp.Game.getFormFromFile(0xff7f4,'Skyrim.esm')));
  }
  sp.Debug.sendAnimationEvent(actor,'OffsetStop');
  return true;
}
function neighbor(ctx,applyPose){
  const sp=ctx.sp,ref=ctx.refr,up=ctx.value===true;if(!ref||ref.getFormID?.()===0x14)return;
  if(ref.is3DLoaded&&!ref.is3DLoaded()){ctx.state.wasUp=false;ctx.state.posed=false;return;}
  // Primeira vez com o 3D carregado: só entra na facção, para a animação replicada já vir certa.
  if(!ctx.state.posed)ctx.state.posed=applyPose(sp,ref,null,true);
  if(up&&!ctx.state.wasUp)ctx.state.wasUp=applyPose(sp,ref,true,true);
  else if(!up&&ctx.state.wasUp){applyPose(sp,ref,false,true);ctx.state.wasUp=false;}
}
function owner(ctx,render){
  const sp=ctx.sp,m=ctx.value;if(!m||!sp.storage)return;sp.storage.skyRobberyModel=m;
  let session=m.session;const phase=sp.storage.skyDeathInputState?.phase;if(phase&&phase!=='ALIVE')session=null;
  if(session)session={...session,items:session.items.map(row=>{if(row.customName||row.baseId===15)return row;try{return {...row,name:sp.Game.getFormEx(ctx.getFormIdInClientFormat(row.baseId))?.getName?.()||row.name};}catch{return row;}})};
  const focused=!!session,changed=sp.storage.skyRobberyFocused!==focused;sp.storage.skyRobberyFocused=focused;
  if(changed)sp.browser?.setFocused(focused||sp.storage.skySocialFocused===true);
  sp.browser?.executeJavaScript('('+render.toString()+')('+JSON.stringify({...m,session})+');');
}
function input(ctx,config,render,applyPose){
  const sp=ctx.sp,generation=(typeof sp.storage.skyRobberyGeneration==='number'?sp.storage.skyRobberyGeneration:0)+1;sp.storage.skyRobberyGeneration=generation;
  const active=()=>sp.storage.skyRobberyGeneration===generation,send=(action,data={})=>ctx.sendEvent(action,JSON.stringify(data));
  let up=sp.storage.skyRobberyHandsUp===true,poseApplied=false,lastBeat=0,lastV=0,lastB=0,vDown=false,bDown=false,escDown=false,raising=false,raiseAt=0;
  const alive=()=>!sp.storage.skyDeathInputState?.phase||sp.storage.skyDeathInputState.phase==='ALIVE';
  // Aetherius (06/11): digitando num painel (F7, UI CORE), as letras chegavam aqui pelo teclado físico ("helmet" disparou atalhos). Ignora as teclas de ação enquanto outro painel tem o teclado.
  const uiTyping=()=>{try{if(sp.storage.skyRobberyFocused===true)return false;return sp.browser?.isFocused?.()===true||sp.storage?.aetheriusUiFocused===true;}catch{return false;}};
  const close=()=>{send('close');sp.storage.skyRobberyFocused=false;sp.browser?.setFocused(sp.storage.skySocialFocused===true);const m=sp.storage.skyRobberyModel;if(m)sp.browser?.executeJavaScript('('+render.toString()+')('+JSON.stringify({...m,session:null})+');');};
  const lowerHands=()=>{up=false;raising=false;poseApplied=false;sp.storage.skyRobberyHandsUp=false;send('hands',{up:false});applyPose(sp,sp.Game.getPlayer(),false);};
  const toggleHands=()=>{
    if(Date.now()-lastB<250||uiTyping()||!alive()||sp.storage.skySocialFocused===true||sp.storage.skyRobberyFocused===true||sp.Ui?.isMenuOpen?.('Console')||sp.Ui?.isMenuOpen?.('Loading Menu'))return;lastB=Date.now();
    const p=sp.Game.getPlayer();if(!p||p.isDead())return;
    if(up||raising)lowerHands();
    else{raising=true;raiseAt=Date.now();poseApplied=applyPose(sp,p,true);if(!poseApplied)raising=false;}
  };
  const interact=()=>{
    if(Date.now()-lastV<250)return;lastV=Date.now();if(sp.storage.skyRobberyFocused===true){close();return;}
    if(uiTyping())return;
    if(!alive()||sp.storage.skySocialFocused===true||sp.Ui?.isMenuOpen?.('Console')||sp.Ui?.isMenuOpen?.('Loading Menu'))return;
    const p=sp.Game.getPlayer(),ref=sp.Game.getCurrentCrosshairRef?.();if(!p||!ref||ref.getFormID()===p.getFormID())return;
    // Aetherius: H também saqueia o ferido do SkyDeath; mirando nele, a tecla é do SkyDeath.
    const aid=sp.storage.skyDeathAidTarget,targetId=ctx.getFormIdInServerFormat(ref.getFormID());if(aid&&aid.id===targetId&&Date.now()-aid.at<750)return;
    send('open',{target:ctx.getFormIdInServerFormat(ref.getFormID())});
  };
  // Only the local actor may report their own pose. Other clients cannot set a victim's surrender.
  // Aetherius: hooks.add fica para o tick. Neste once('update') o SkyrimPlatform às vezes recusa
  // ("Trying to add hook inside hook context") e o script inteiro parava aqui.
  const handsHook={enter(){},leave(e){
    if(!active()||!e.animationSucceeded)return;const name=String(e.animEventName).toLowerCase();
    if(raising&&config.raiseEvents.includes(name)){raising=false;up=true;sp.storage.skyRobberyHandsUp=true;send('hands',{up:true});}
  }};
  const addHandsHook=()=>{try{sp.hooks.sendAnimationEvent.add(handsHook,0x14,0x14);}catch{sp.once('tick',addHandsHook);}};
  sp.once('tick',addHandsHook);
  sp.on('browserMessage',e=>{if(!active()||e.arguments?.[0]!=='sky-robbery')return;const [,action,raw]=e.arguments;if(action==='close'){close();return;}if(action==='take'&&typeof raw==='string'&&raw.length<=16384)try{send(action,JSON.parse(raw));}catch{}});
  // Aetherius (12/11): Revistar (H) e Mãos ao alto (B) remapeáveis no launcher (sp.storage.aetheriusKeybinds).
  const keyOf=(action,fallback)=>{const v=sp.storage.aetheriusKeybinds?.[action];return Number.isInteger(v)&&v>0&&v<264&&v!==256&&v!==257?v:fallback;};
  const KEY_SEARCH=keyOf('loot',35),KEY_HANDS=keyOf('handsUp',48);
  sp.on('buttonEvent',e=>{if(!active()||!e.isDown||e.device!==0)return;if(e.code===KEY_SEARCH)interact();if(e.code===KEY_HANDS)toggleHands();if(e.code===1&&sp.storage.skyRobberyFocused===true)close();});
  sp.on('update',()=>{
    if(!active())return;const v=sp.Input.isKeyPressed(KEY_SEARCH),b=sp.Input.isKeyPressed(KEY_HANDS),esc=sp.Input.isKeyPressed(1);if(v&&!vDown)interact();if(b&&!bDown)toggleHands();if(esc&&!escDown&&sp.storage.skyRobberyFocused===true)close();vDown=v;bDown=b;escDown=esc;
    if(!alive()||sp.Game.getPlayer()?.isDead?.()){if(up){send('hands',{up:false});applyPose(sp,sp.Game.getPlayer(),false);}up=false;raising=false;poseApplied=false;sp.storage.skyRobberyHandsUp=false;}
    // Walking ends this native offset; clear surrender so every searching client closes its inventory.
    if(up&&Math.abs(sp.Game.getPlayer()?.getAnimationVariableFloat?.('Speed')||0)>5)lowerHands();
    if(raising&&Date.now()-raiseAt>2000)raising=false;
    if(up&&!poseApplied){raising=true;raiseAt=Date.now();poseApplied=applyPose(sp,sp.Game.getPlayer(),true);if(!poseApplied)raising=false;}
    if(Date.now()-lastBeat>=300){lastBeat=Date.now();send('hands',{up});}
    const m=sp.storage.skyRobberyModel,s=m?.session;
    if(s&&sp.storage.skyRobberyFocused===true){
      try{const p=sp.Game.getPlayer(),r=sp.ObjectReference.from(sp.Game.getFormEx(ctx.getFormIdInClientFormat(s.target)));if(!r||!alive()||Math.hypot(p.getPositionX()-r.getPositionX(),p.getPositionY()-r.getPositionY(),p.getPositionZ()-r.getPositionZ())>m.radius)close();}catch{close();}
    }
  });
}
module.exports={neighbor:'('+neighbor.toString()+')(ctx,'+applyPose.toString()+');',owner:'('+owner.toString()+')(ctx,'+render.toString()+');',input:config=>'('+input.toString()+')(ctx,'+JSON.stringify(config)+','+render.toString()+','+applyPose.toString()+');'};
