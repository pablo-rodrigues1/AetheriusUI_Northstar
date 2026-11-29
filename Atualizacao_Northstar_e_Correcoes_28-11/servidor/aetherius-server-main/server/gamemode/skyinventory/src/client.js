'use strict';
function visual(ctx) {
  const sp=ctx.sp;
  // Aetherius (06/11): false = em pé segurando a mochila (sem ajoelhar). Também em input().
  const KNEEL_POSE=false;
  if(typeof sp.storage.skyInventoryVisual==='object'&&sp.storage.skyInventoryVisual?.version===23)return sp.storage.skyInventoryVisual;
  const previous=sp.storage.skyInventoryVisual;
  if(typeof previous?.dispose==='function')previous.dispose();else previous?.clear?.();
  const rows={},relinquished=new Set(),strayBags=new Set(),equipmentQueue=[],safe=p=>p&&typeof p.catch==='function'?p.catch(()=>{}):p;
  let disposed=false;
  const BAG_NODE='SkyInventoryHandFit';
  // Native graph messages can complete after the menu closes. Hide only our
  // named prop, in both views, until its delayed removal has actually settled.
  function bagScale(a,scale){
    let present=false;
    for(const firstPerson of [false,true])try{
      if(sp.NetImmerse?.hasNode?.(a,BAG_NODE,firstPerson)){
        present=true;sp.NetImmerse.setNodeScale(a,BAG_NODE,scale,firstPerson);
      }
    }catch{}
    return present;
  }
  function cleanup(row,a,now){
    if(now<(row.cleanupProbeAt||0))return;
    row.cleanupProbeAt=now+100;
    if(!a||!a.is3DLoaded())return;
    const present=bagScale(a,0);
    if(present){
      row.cleanupUntil=now+5000;
      if(!row.cleanupFactionCleared)try{const f=sp.Faction.from(sp.Game.getFormFromFile(0x800,'SkyInventory.esp'));if(f){a.removeFromFaction(f);row.cleanupFactionCleared=true;}}catch{}
      // Never unload a new animation's prop. Its hook marks the handoff before
      // this update; only our named node is hidden in that case.
      if(!row.cleanupPreserve&&(row.cleanupAttempts||0)<3&&now>=(row.cleanupRetryAt||0)){
        row.cleanupAttempts=(row.cleanupAttempts||0)+1;row.cleanupRetryAt=now+250;
        row.stopping=true;
        try{sp.Debug.sendAnimationEvent(a,'AnimObjectUnequip');}finally{row.stopping=false;}
      }
    }
  }
  function refreshObject(row,delay=150,reason='native-entry-rejected'){row.native=false;row.objectDirty=true;row.objectRefreshAt=Date.now()+delay;row.objectMissingAt=0;row.objectReason=reason;}
  function higherPriority(row){const phase=sp.storage.skyDeathInputState?.phase;return row.id===0x14&&((phase&&phase!=='ALIVE')||sp.storage.skyRobberyHandsUp===true);}
  function lock(row,a){
    if(row.id!==0x14||row.controls)return;
    const starting=row.starting;row.starting=true;
    try{
    if(!Number.isFinite(row.heading))row.heading=a.getAngleZ();
    row.controls=[sp.Game.isMovementControlsEnabled(),sp.Game.isFightingControlsEnabled(),sp.Game.isSneakingControlsEnabled()];
    // Separate the idle actor from player-facing camera input; looking stays enabled.
    // Aetherius (06/11): em pé, sem AI driven. Com o jogador AI driven e parado, o gerenciador de idles do
    // jogo escolhia sozinho um idle depois de ~25 s e ele agachava com a cesta (o log mostrou o joelho de 168° a 66°
    // sem evento nosso). O movimento já fica travado pelo disablePlayerControls abaixo e pela UI.
    if(KNEEL_POSE){row.aiDriven=true;sp.Game.setPlayerAIDriven(true);}
    // The native inventory handles activation. Disabling it here triggers the
    // installed SkyDeath ALIVE recovery, which would undo our movement/AI lock.
    sp.Game.disablePlayerControls(true,true,false,false,true,false,false,false,0);
    const delta=((a.getAngleZ()-row.heading+540)%360)-180;
    if(Math.abs(delta)>.25){safe(a.setAngle(a.getAngleX(),a.getAngleY(),row.heading));row.headingAt=Date.now()+250;}
    }finally{row.starting=starting;}
  }
  function unlock(row){
    if(!row.controls&&!row.aiDriven)return;
    const [move,fight,sneak]=row.controls||[false,false,false];
    const phase=sp.storage.skyDeathInputState?.phase;
    // Death may now own AI-driven mode; surrender itself does not own this flag.
    if(row.aiDriven&&(!phase||phase==='ALIVE')){
      try{sp.Game.setPlayerAIDriven(false);row.aiDriven=false;}catch(e){sp.storage.skyInventoryError='AI release: '+String(e);}
    }else row.aiDriven=false;
    // A death/robbery transition now owns the controls; do not undo its lock.
    if(row.controls&&!higherPriority(row)){
      try{sp.Game.enablePlayerControls(move,fight,false,false,sneak,false,false,false,0);row.controls=null;}catch(e){sp.storage.skyInventoryError='Control release: '+String(e);}
    }else row.controls=null;
  }
  function erase(row,stop=true,preserveAnimation=false){
    row.cleanupUntil=Date.now()+5000;row.cleanupProbeAt=0;row.cleanupRetryAt=Date.now()+250;row.cleanupAttempts=0;row.cleanupPreserve=preserveAnimation;
    try{const bag=sp.ObjectReference.from(sp.Game.getFormEx(row.bag||0));if(bag){bag.disableNoWait(false);safe(bag.delete());}}catch{}
    row.bag=0;
    row.stopping=true;
    try{const a=sp.Actor.from(sp.Game.getFormEx(row.id)),f=sp.Faction.from(sp.Game.getFormFromFile(0x800,'SkyInventory.esp'));if(a){if(f)a.removeFromFaction(f);bagScale(a,0);if(!preserveAnimation&&(row.native||row.objectDirty||row.objectNodeSeen))sp.Debug.sendAnimationEvent(a,'AnimObjectUnequip');if(stop&&row.applied){sp.Debug.sendAnimationEvent(a,'OffsetStop');sp.Debug.sendAnimationEvent(a,'IdleForceDefaultState');}}}catch{}
    unlock(row);row.applied=false;row.native=false;row.objectAt=0;row.enterAt=0;row.objectDirty=false;row.objectRefreshAt=0;row.objectNodeSeen=false;row.objectMissingAt=0;row.objectProbeAt=0;row.objectAttempts=0;row.objectReason=null;row.bagNodePresent=false;row.restart=false;row.timing=null;row.stopping=false;row.failed=false;
  }
  function completeYield(row){
    const incoming=row.pendingExternal===true;row.pendingYield=false;row.pendingExternal=false;
    erase(row,!incoming&&!higherPriority(row),incoming);
    if(incoming)relinquished.add(row.id);
    if(row.id===0x14)api.onLocalYield?.(row.yieldReason);
  }
  function yieldToAnimation(id,reason,incoming=true){
    const row=rows[id];
    if(!row||row.yielded||(!row.applied&&!row.controls&&!row.enterAt))return false;
    // A native hook must only queue state. Native control calls in that stack
    // can be reentrant or forbidden. After the event starts, hide only our own
    // mesh on update; never send generic resets that cancel the incoming mod.
    row.open=false;row.yielded=true;row.yieldReason=reason;
    row.pendingYield=true;row.pendingExternal=incoming;
    return true;
  }
  const api={version:23,yieldToAnimation,snapshot(){return Object.values(rows).map(r=>({id:r.id,open:r.open,applied:r.applied===true,yielded:r.yielded===true,yieldReason:r.yieldReason||null,bag:r.bag||0,nativeObject:r.native===true,bagNodePresent:r.bagNodePresent??null,bagRefreshPending:r.objectDirty===true,bagReloads:r.bagReloads||0,bagLoadAttempts:r.objectAttempts||0,bagRecoveryReason:r.objectReason||null,movementLocked:!!r.controls,heading:Number.isFinite(r.heading)?r.heading:null,aiDriven:r.aiDriven===true,idleAccepted:r.idleAccepted??null,enterScheduled:!!r.enterAt,poseVerified:r.poseVerified??null,poseRecoveries:r.poseRecoveries||0,kneeAngle:r.kneeAngle??null,boneHeights:r.boneHeights||null,blocked:r.blocked||null,lastEvent:r.lastEvent||null,objectEvent:r.objectEvent||null,timing:r.timing||null}));},set(id,open,heading){if(disposed)return;const row=rows[id]||(rows[id]={id,open:false,seen:0,cleanupPreserve:true});row.seen=Date.now();if(row.yielded&&open)return;if(!open)row.yielded=false;if(id===0x14&&open&&!row.open&&Number.isFinite(heading))row.heading=heading;row.open=open;},clear(){for(const r of Object.values(rows)){r.open=false;r.yielded=false;erase(r);}relinquished.clear();},dispose(){api.clear();disposed=true;}};
  const animationHook={enter(e){
    if(disposed)return;
    const row=rows[e.selfId],name=String(e.animEventName).toLowerCase();
    if(e.selfId===0x14&&['drinkpotionstop','easend','headtrackingon'].includes(name)&&!row?.stopping&&!row?.starting){const h=sp.storage.skyInventoryHandoff;if(h&&typeof h==='object')h.finished=true;}
    // Controller/graph maintenance isn't a new action. In particular turnStop
    // may be emitted synchronously from AI/control setters during pose setup.
    // Never block these events, and never relinquish controls in their stack.
    const passive=/^(turn|move|sprint|run|walk|foot|sound|sync|blend|transition)/.test(name)||['idlekneeling','idlekneelingenterinstant','offsetflowerbasketstart','idleforcedefaultstate','idlestop','idlekneelingexit','animobjectunequip','idleoffsetstop','offsetstop','headtrackingoff','headtrackingon','animobjload','animobjdraw','animobjunload'].includes(name);
    // Recognize action requests, not every message emitted by locomotion. A
    // custom framework with opaque events can use the explicit yield API.
    const action=!passive&&(/^(drinkpotion(?!stop)|eas(?!end))/.test(name)||/(start|begin|play|action)$/.test(name)||/^idle(?!kneel|force|stop)/.test(name));
    if(action&&row&&!row.open&&!row.stopping&&!row.starting)row.cleanupPreserve=true;
    if(action&&row?.open&&row.applied&&!row.stopping&&!row.starting)yieldToAnimation(row.id,'animation:'+e.animEventName,true);
  },leave(e){
    if(disposed)return;
    const row=rows[e.selfId];
    const name=String(e.animEventName).toLowerCase();
    if(row?.open&&['idlekneeling','idlekneelingenterinstant'].includes(name)){
      row.lastEvent={name:e.animEventName,succeeded:e.animationSucceeded===true};
      // The idle manager may accept its record while the graph rejects the
      // initial enter. The scheduled instant entry is the decisive transition.
      if(name==='idlekneelingenterinstant'){
        if(!e.animationSucceeded)row.failed=true;
        else if(row.id===0x14)sp.storage.skyInventoryError=null;
      }
    }
    if(row?.open&&name==='offsetflowerbasketstart'){
      row.objectEvent={name:e.animEventName,succeeded:e.animationSucceeded===true};
      if(!e.animationSucceeded)refreshObject(row,1000);
    }
    if(row?.open&&!row.stopping&&e.animationSucceeded&&['animobjectunequip','idleoffsetstop','offsetstop'].includes(name)){row.native=false;row.objectAt=Date.now()+250;}
    // Aetherius (25/11): a mochila de OUTRO jogador chega também pelo sincronismo de animação do SkyMP
    // (OffsetFlowerBasketStart repassado), e o AnimObjectUnequip dele nunca chega (vira SkympFakeUnequip).
    // Se ela entra numa cópia sem o inventário aberto (pacote atrasado, depois do fechamento e da vigia
    // de 5 s), ficava presa na mão. Só marca aqui; a limpeza é no update.
    if(e.selfId!==0x14&&name==='offsetflowerbasketstart'&&e.animationSucceeded&&!row?.open&&!row?.starting)strayBags.add(e.selfId);
    // External resets are allowed. A real new action yields the actor above;
    // ordinary silent pose loss is measured by the separate physical watchdog.
  }};
  // Aetherius: o cliente roda este script num once('update'), onde o SkyrimPlatform às vezes
  // recusa hooks.add ("Trying to add hook inside hook context") e o script para no meio, sem
  // passar pelo catch. O hook é sempre registrado no tick, onde o cliente registra os dele.
  const addAnimationHook=()=>{try{sp.hooks?.sendAnimationEvent?.add(animationHook);}catch(e){sp.storage.skyInventoryError='Animation hook: '+String(e);sp.once('tick',addAnimationHook);}};
  sp.once('tick',addAnimationHook);
  // An equipment event is only a request to observe. Re-entering the pose or
  // unloading an intact ANIO here makes the backpack blink on every item click.
  for(const event of ['equip','unequip'])sp.on(event,e=>{
    if(disposed)return;
    equipmentQueue.push({event,actor:e.actor,baseObj:e.baseObj});
  });
  sp.on('update',()=>{
    if(disposed)return;
    const now=Date.now();
    for(const e of equipmentQueue.splice(0)){
    let id;try{id=e.actor?.getFormID();}catch{continue;}
    const row=rows[id];
    if(!row?.open)continue;
    if(e.event==='equip'){
      let type;try{type=e.baseObj?.getType();}catch{}
      // Food and drinks are ALCH/Potion records too; never classify by name.
      if(type===46||type===30){yieldToAnimation(id,'consume:'+type,true);continue;}
    }
    row.objectProbeAt=0;
    }
    for(const id of strayBags){
      strayBags.delete(id);
      if(rows[id]?.open)continue;
      try{
        const a=sp.Actor.from(sp.Game.getFormEx(id));if(!a||!a.is3DLoaded())continue;
        bagScale(a,0);
        const f=sp.Faction.from(sp.Game.getFormFromFile(0x800,'SkyInventory.esp'));if(f)a.removeFromFaction(f);
        sp.Debug.sendAnimationEvent(a,'AnimObjectUnequip');sp.Debug.sendAnimationEvent(a,'OffsetStop');
      }catch{}
    }
    for(const row of Object.values(rows)){
      try{
        if(row.pendingYield){completeYield(row);continue;}
        const a=sp.Actor.from(sp.Game.getFormEx(row.id));
        const higher=higherPriority(row);
        // Only remote actors need a stale-state watchdog. The local menu reader
        // runs later in this frame, so a long native/UI stall must not expire it.
        const expired=row.id!==0x14&&now-row.seen>=4500;
        const localClosed=row.id===0x14&&sp.storage.aetheriusInventoryOpen!==true;
        const show=row.open&&!localClosed&&!higher&&a&&!a.isDead()&&a.is3DLoaded()&&!a.isSwimming()&&!a.isOnMount()&&!expired;
        // Aetherius: o inventário é o da UI CORE (o bridge esconde o InventoryMenu do jogo).
        const menuReady=row.id!==0x14||(sp.storage.aetheriusInventoryOpen===true&&sp.storage.aetheriusUiFocused===true);
        if(!show){if(row.applied||row.bag||row.controls||row.aiDriven)erase(row,!higher&&!a?.isDead(),higher||a?.isDead()===true);cleanup(row,a,now);if(row.id!==0x14&&!row.controls&&!row.aiDriven&&now>=(row.cleanupUntil||0)&&((!row.open&&!row.yielded)||expired))delete rows[row.id];continue;}
        if(row.id===0x14&&now>=(row.poseAt||0)&&typeof sp.NetImmerse?.hasNode==='function'){
          row.poseAt=now+200;
          try{const z=a.getPositionZ();row.boneHeights=Object.fromEntries([['head','NPC Head [Head]'],['pelvis','NPC Pelvis [Pelv]'],['leftHand','NPC L Hand [LHnd]'],['rightHand','NPC R Hand [RHnd]'],['leftFoot','NPC L Foot [Lft ]']].map(([label,node])=>[label,sp.NetImmerse.hasNode(a,node,false)?sp.NetImmerse.getNodeWorldPositionZ(a,node,false)-z:null]));}catch(e){row.boneHeights={error:String(e)};}
          row.kneeAngle=null;
          try{
            const names=['NPC L Thigh [LThg]','NPC L Calf [LClf]','NPC L Foot [Lft ]'];
            if(names.every(n=>sp.NetImmerse.hasNode(a,n,false))){
              const p=names.map(n=>['X','Y','Z'].map(axis=>sp.NetImmerse['getNodeWorldPosition'+axis](a,n,false)));
              const u=p[0].map((v,i)=>v-p[1][i]),v=p[2].map((x,i)=>x-p[1][i]);
              const divisor=Math.hypot(...u)*Math.hypot(...v),dot=u.reduce((sum,x,i)=>sum+x*v[i],0);
              if(divisor>0)row.kneeAngle=Math.acos(Math.max(-1,Math.min(1,dot/divisor)))*180/Math.PI;
            }
          }catch{}
          // Joint angle is independent of race height, actor scale and terrain Z.
          row.poseVerified=Number.isFinite(row.kneeAngle)?row.kneeAngle<120:null;
        }
        if(now>=(row.objectProbeAt||0)&&typeof sp.NetImmerse?.hasNode==='function'){
          row.objectProbeAt=now+100;
          try{
            row.bagNodePresent=sp.NetImmerse.hasNode(a,'SkyInventoryHandFit',false);if(row.bagNodePresent&&row.timing&&row.timing.bag===undefined)row.timing.bag=now-row.timing.at;
            if(row.bagNodePresent){bagScale(a,1);row.objectNodeSeen=true;row.objectMissingAt=0;row.objectReason=null;}
            else if(menuReady&&row.native&&!row.enterAt&&!row.objectDirty&&now>=(row.objectCheckAfter||Infinity)){
              // Ignore transient node lookup gaps during an equipment 3D update.
              // An accepted event does not prove the ANIO was ever drawn. Give
              // first load a full grace period, then retry its confirmed absence
              // too. Back off when assets remain unavailable; intact objects
              // never restart merely because equipment changed.
              if(!row.objectMissingAt)row.objectMissingAt=now;
              else if(now-row.objectMissingAt>=(row.objectNodeSeen?200:300))refreshObject(row,row.objectNodeSeen?0:Math.min(3000,Math.max(0,((row.objectAttempts||1)-1)*500)),row.objectNodeSeen?'object-node-lost':'initial-object-not-drawn');
            }else row.objectMissingAt=0;
          }catch{row.bagNodePresent=null;row.objectMissingAt=0;}
        }
        if(row.id===0x14&&row.controls&&Number.isFinite(row.heading)&&now>=(row.headingAt||0)){
          const delta=((a.getAngleZ()-row.heading+540)%360)-180;
          if(Math.abs(delta)>.25){safe(a.setAngle(a.getAngleX(),a.getAngleY(),row.heading));row.headingAt=now+250;}
        }
        if(row.failed){sp.storage.skyInventoryError='Native kneeling entry rejected: '+JSON.stringify({idleAccepted:row.idleAccepted,event:row.lastEvent});erase(row,false);row.retryAt=now+1500;continue;}
        // Some native actor refreshes change the pose without an animation hook.
        // Recover only a measured return to standing, never a stable kneeling loop.
        if(KNEEL_POSE&&menuReady&&row.applied&&!row.enterAt&&!row.restart&&row.poseVerified===false&&now>=(row.poseCheckAfter||Infinity)&&now>=(row.poseRecoveryAt||0)){
          row.enterAt=now;row.poseRecoveryAt=now+600;row.poseRecoveries=(row.poseRecoveries||0)+1;
        }
        if(!row.applied||row.restart){
          if(!menuReady)continue;
          if(now<(row.retryAt||0))continue;
          if(row.objectDirty&&now<row.objectRefreshAt)continue;
          if(a.getAnimationVariableBool?.('IsEquipping')||a.getAnimationVariableBool?.('IsUnequipping'))continue;
          if(a.isWeaponDrawn()){a.sheatheWeapon();continue;}
          const faction=sp.Faction.from(sp.Game.getFormFromFile(0x800,'SkyInventory.esp'));
          if(!faction)continue;
          lock(row,a);
          if(relinquished.has(row.id)){
            row.starting=true;
            try{sp.Debug.sendAnimationEvent(a,'AnimObjectUnequip');sp.Debug.sendAnimationEvent(a,'OffsetStop');sp.Debug.sendAnimationEvent(a,'IdleForceDefaultState');}finally{row.starting=false;}
            relinquished.delete(row.id);
          }
          a.setFactionRank(faction,0);
          row.cleanupFactionCleared=false;row.cleanupPreserve=false;
          const instant=row.applied;
          // Register the full-body pose with Skyrim's idle manager. This native
          // IdleSearchBody record has no conditions and enters IdleKneeling.
          // Only the backpack offset bypasses the manager, so it cannot replace it.
          row.applied=true;row.failed=false;if(!instant)row.timing={at:now};
          row.starting=true;
          try{
            // Aetherius (06/11): sem ajoelhar. A pessoa fica em pé e só segura a mochila na mão
            // (o vídeo mostrou o corpo subindo e descendo ao abrir, também em chão plano).
            if(!KNEEL_POSE){row.enterAt=0;row.objectAt=now+50;row.poseCheckAfter=Infinity;row.idleAccepted=null;}
            else if(instant){row.enterAt=0;sp.Debug.sendAnimationEvent(a,'IdleKneelingEnterInstant');row.objectAt=now+250;row.poseCheckAfter=now+400;}
            else{
              const idle=sp.Idle.from(sp.Game.getFormFromFile(0xefc64,'Skyrim.esm'));
              row.idleAccepted=!!idle&&a.playIdle(idle)===true;
              if(!row.idleAccepted)row.failed=true;
              // Native measurements show the initial enter remains standing;
              // this transition previously occurred only after an equip click.
              // Let the manager commit its branch, then enter its kneeling loop.
              row.enterAt=now+100;row.objectAt=Infinity;
            }
          }finally{row.starting=false;}
          row.restart=false;
        }
        if(menuReady&&!row.failed&&row.enterAt&&now>=row.enterAt){
          row.enterAt=0;row.starting=true;
          if(row.timing&&row.timing.enter===undefined)row.timing.enter=now-row.timing.at;try{sp.Debug.sendAnimationEvent(a,'IdleKneelingEnterInstant');}finally{row.starting=false;}
          // Aetherius: no nosso grafo a mochila pedida no mesmo update da entrada nunca é
          // desenhada (o log mostrou isso em todas as aberturas, e a nova tentativa ~1,3 s
          // depois sempre funcionou). Com a pose já assentada, ela aparece na primeira vez.
          row.objectAt=now+250;row.poseCheckAfter=now+400;
        }
        if(menuReady&&row.applied&&!row.enterAt&&row.objectDirty&&now>=row.objectRefreshAt){
          if((a.getAnimationVariableBool?.('IsEquipping')||a.getAnimationVariableBool?.('IsUnequipping'))&&now<row.objectRefreshAt+1000)continue;
          // A changed 3D can destroy an ANIO without an intercepted unload event.
          // Reset its offset state, then re-enter it once; no world prop is spawned.
          row.starting=true;
          try{sp.Debug.sendAnimationEvent(a,'AnimObjectUnequip');sp.Debug.sendAnimationEvent(a,'OffsetStop');}finally{row.starting=false;}
          row.objectDirty=false;row.native=false;row.objectAt=now+50;row.bagReloads=(row.bagReloads||0)+1;
        }
        // Aetherius: timing = ms desde o playIdle até ajoelhar (enter), pedir a mochila (object)
        // e o nó dela existir (bag); só diagnóstico, sai no skyinventory-main-logs.
        // Start the object shortly after the decisive kneeling entry (Aetherius: +250 ms).
        if(menuReady&&!row.failed&&!row.native&&!row.objectDirty&&!row.enterAt&&now>=row.objectAt){row.native=true;row.objectAttempts=(row.objectAttempts||0)+1;if(row.timing&&row.timing.object===undefined)row.timing.object=now-row.timing.at;row.objectCheckAfter=now+(row.objectNodeSeen?300:500);row.starting=true;try{sp.Debug.sendAnimationEvent(a,'OffsetFlowerBasketStart');}finally{row.starting=false;}}
      }catch(e){sp.storage.skyInventoryError=String(e);erase(row,false);}
      if(row.id!==0x14&&!row.open&&!row.yielded&&!row.applied&&!row.bag&&!row.controls&&!row.aiDriven&&now>=(row.cleanupUntil||0))delete rows[row.id];
    }
  });
  sp.on('loadGame',()=>{if(disposed)return;sp.storage.aetheriusInventoryOpen=false;api.clear();});
  sp.storage.skyInventoryVisual=api;return api;
}
function input(ctx,visual){
  const sp=ctx.sp;
  const KNEEL_POSE=false;
  sp.writeLogs?.('skyinventory-main','source-loading','version=22');
  let view;
  try{view=visual(ctx);}catch(error){sp.writeLogs?.('skyinventory-main','source-failed',String(error),String(error.stack));throw error;}
  const gen=(typeof sp.storage.skyInventoryGeneration==='number'?sp.storage.skyInventoryGeneration:0)+1;sp.storage.skyInventoryGeneration=gen;
  let last=null,sent=0,loggedAt=0,logged='',loggedRaw=null,stableOpen=false,missingSince=null,worldHeading=null;
  // Aetherius: a mochila é um objeto de animação preso à mão; em terreno inclinado a IK
  // muda a altura da mão e ela fica flutuando/presa na mão (e no remoto a pessoa fica
  // ajoelhada mexendo em nada). Ao abrir, mede o terreno em volta (po3 GetLandHeight) e
  // só faz a pose em chão plano — para todos, porque quem decide é o dono. Sem terreno
  // pra medir (interior, ponte, pedra, chão de construção) a pose segue liberada.
  const SLOPE_RADIUS=48,SLOPE_MAX_DEG=14,ON_LAND_TOLERANCE=24;
  let slopeCheckedOpen=false,slopeAllowed=true;
  function groundFlat(player){
    try{
      if(player.getWorldSpace?.()===null||player.getParentCell?.()?.isInterior?.())return {allowed:true,reason:'interior'};
      const x=player.getPositionX(),y=player.getPositionY(),z=player.getPositionZ();
      const land=(px,py)=>{const h=sp.callNative('PO3_SKSEFunctions','GetLandHeight',undefined,px,py,z+200);return typeof h==='number'&&Number.isFinite(h)?h:null;};
      const center=land(x,y);
      if(center===null||Math.abs(center-z)>ON_LAND_TOLERANCE)return {allowed:true,reason:'off-land',center,z};
      let worst=0;
      for(let i=0;i<8;i++){
        const ang=i*Math.PI/4,h=land(x+Math.cos(ang)*SLOPE_RADIUS,y+Math.sin(ang)*SLOPE_RADIUS);
        if(h===null)continue;
        worst=Math.max(worst,Math.atan2(Math.abs(h-center),SLOPE_RADIUS)*180/Math.PI);
      }
      return {allowed:worst<=SLOPE_MAX_DEG,reason:'land',slopeDeg:Math.round(worst*10)/10};
    }catch(e){return {allowed:true,reason:'error:'+String(e)};}
  }
  function closeInventory(){
    // Aetherius: quem fecha a UI CORE é o cliente (aetheriusUiService), que lê este pedido no update.
    if(sp.storage.aetheriusInventoryOpen===true)sp.storage.aetheriusInventoryCloseRequest=Date.now();
  }
  view.onLocalYield=reason=>{
    if(sp.storage.skyInventoryGeneration!==gen)return;
    const now=Date.now();
    sp.storage.skyInventoryHandoff={at:now,reason,closed:false,finished:false,until:now+15000};
    stableOpen=false;missingSince=null;last=false;sent=now;
    sp.storage.skyInventoryOpen=false;ctx.sendEvent(false);closeInventory();
  };
  sp.writeLogs?.('skyinventory-main','source-started','version=22');
  sp.on('update',()=>{
    if(sp.storage.skyInventoryGeneration!==gen)return;
    const player=sp.Game.getPlayer(),phase=sp.storage.skyDeathInputState?.phase;
    const panel=sp.storage.skyTentEditorActive===true||sp.storage.skyInventoryBlocked===true||sp.storage.skyNoticesFocused===true||sp.storage.skyHousesFocused===true||sp.storage.skyHousesModel?.open===true||sp.storage.skySocialFocused===true||sp.storage.skyRobberyFocused===true;
    // Aetherius: inventário e favoritos da UI CORE no lugar do InventoryMenu do jogo.
    const now=Date.now(),rawMenu=sp.storage.aetheriusInventoryOpen===true&&sp.storage.aetheriusUiFocused===true;
    let animationBusy=false;try{animationBusy=player?.getAnimationVariableBool?.('bEasState')===true;}catch{}
    if(animationBusy)view.yieldToAnimation(0x14,'animation-state:EAS',true);
    let handoff=sp.storage.skyInventoryHandoff;
    if(!handoff||typeof handoff!=='object')handoff=null;
    if(handoff){
      if(!rawMenu)handoff.closed=true;
      if(handoff.closed&&!animationBusy&&(handoff.finished||now>=handoff.until)){sp.storage.skyInventoryHandoff=null;handoff=null;}
      else if(rawMenu&&now-handoff.at>=250&&!handoff.closed){closeInventory();handoff.at=now;}
    }
    // TweenMenu can turn the player before InventoryMenu opens. Retain the last
    // world-facing angle sampled while neither native menu owns the camera.
    if(player&&!stableOpen&&!rawMenu&&!sp.Ui.isMenuOpen('TweenMenu'))worldHeading=player.getAngleZ();
    if(!rawMenu)slopeCheckedOpen=false;
    else if(!slopeCheckedOpen&&player&&!stableOpen){
      slopeCheckedOpen=true;const g=KNEEL_POSE?groundFlat(player):{allowed:true,reason:'standing-pose'};slopeAllowed=g.allowed;
      sp.storage.skyInventorySlope=g;sp.writeLogs?.('skyinventory-main',new Date().toISOString(),'slope '+JSON.stringify(g));
    }
    const eligible=(slopeAllowed||!KNEEL_POSE)&&!!player&&!animationBusy&&!handoff&&sp.storage.skyInventoryExternalAnimation!==true&&!sp.Ui.isMenuOpen('Loading Menu')&&!player.isDead()&&(!phase||phase==='ALIVE')&&sp.storage.skyRobberyHandsUp!==true&&!panel;
    if(!eligible||sp.storage.aetheriusInventoryOpen!==true){stableOpen=false;missingSince=null;}
    else if(rawMenu){stableOpen=true;missingSince=null;}
    else if(stableOpen){
      if(missingSince===null)missingSince=now;
      // Inventory refreshes may remove/recreate the native menu for a few frames.
      if(now-missingSince>=250)stableOpen=false;
    }
    const open=stableOpen;
    view.set(0x14,open,worldHeading);
    sp.storage.skyInventoryOpen=open;
    if(rawMenu!==loggedRaw||now-loggedAt>=1000){
      loggedAt=now;loggedRaw=rawMenu;
      const report=JSON.stringify({open,rawMenu,phase,panel,actualHeading:player?.getAngleZ(),error:typeof sp.storage.skyInventoryError==='string'?sp.storage.skyInventoryError:null,status:view.snapshot()});
      if(report!==logged){logged=report;sp.writeLogs?.('skyinventory-main',new Date().toISOString(),report);}
    }
    if(open!==last||Date.now()-sent>=1000){ctx.sendEvent(open);last=open;sent=Date.now();}
  });
}
function neighbor(ctx,visual){if(!ctx.refr||ctx.refr.getFormID()===0x14)return;visual(ctx).set(ctx.refr.getFormID(),ctx.value===true);}
module.exports={input:'('+input.toString()+')(ctx,'+visual.toString()+');',neighbor:'('+neighbor.toString()+')(ctx,'+visual.toString()+');'};
