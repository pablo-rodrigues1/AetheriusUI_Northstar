'use strict';
const {render}=require('./ui'),{paintPoints}=require('./client-points');
function nativeMenu(sp){return ['Console','Loading Menu','InventoryMenu','ContainerMenu','Dialogue Menu','TweenMenu','BarterMenu','GiftMenu','Crafting Menu','Journal Menu','MapMenu','RaceSex Menu'].some(menu=>sp.Ui?.isMenuOpen?.(menu));}
function controls(sp,wanted,anotherOwner){
  const game=sp.Game,keys=['isMovementControlsEnabled','isFightingControlsEnabled','isLookingControlsEnabled','isSneakingControlsEnabled'];
  if(!game||!keys.every(k=>typeof game[k]==='function')||typeof game.disablePlayerControls!=='function'||typeof game.enablePlayerControls!=='function')return;
  let row=sp.storage.skyHousesControlLock;if(!row||typeof row!=='object'||!Array.isArray(row.before))row=null;
  try{
    if(wanted){
      if(!row){row={before:keys.map(k=>game[k]()===true)};sp.storage.skyHousesControlLock=row;}
      if(keys.some(k=>game[k]()===true))game.disablePlayerControls(true,true,false,true,true,false,false,false,0);
    }else if(row&&!anotherOwner){
      const [move,fight,look,sneak]=row.before;
      game.enablePlayerControls(move,fight,false,look,sneak,false,false,false,0);
      if(row.before.every((enabled,i)=>!enabled||game[keys[i]]()===true)){sp.storage.skyHousesControlLock=null;sp.storage.skyHousesControlError=null;}
    }
  }catch(error){sp.storage.skyHousesControlError=String(error);}
}
function owner(ctx,render,nativeMenu){
  const sp=ctx.sp,m=ctx.value;if(!m||!sp.storage)return;
  sp.storage.skyHousesModel=m;
  if(!m.open){if(sp.storage.skyHousesFocused===true){sp.storage.skyHousesFocused=false;sp.browser?.setFocused(sp.storage.skySocialFocused===true||sp.storage.skyRobberyFocused===true);}sp.browser?.executeJavaScript('('+render.toString()+')('+JSON.stringify(m)+');');return;}
  const phase=sp.storage.skyDeathInputState?.phase;
  if((phase&&phase!=='ALIVE')||sp.storage.skyHousesCoreFocused===true||sp.storage.skyRobberyFocused===true||sp.storage.skySocialMenu===true||m.busy||nativeMenu(sp)||sp.storage.skyInventoryOpen===true){
    ctx.state.blocked=true;
    if(sp.storage.skyHousesFocused===true){sp.storage.skyHousesFocused=false;sp.browser?.setFocused(sp.storage.skySocialFocused===true||sp.storage.skyRobberyFocused===true);}
    sp.browser?.executeJavaScript('('+render.toString()+')('+JSON.stringify({...m,open:false})+');');return;
  }
  if(sp.storage.skyHousesFocused!==true){sp.storage.skyHousesFocused=true;sp.browser?.setFocused(true);}
  sp.browser?.executeJavaScript('('+render.toString()+')('+JSON.stringify(m)+');');
}
function input(ctx,nativeMenu,controls,paintPoints){
  const sp=ctx.sp,g=(typeof sp.storage.skyHousesGeneration==='number'?sp.storage.skyHousesGeneration:0)+1;sp.storage.skyHousesGeneration=g;sp.storage.skyHousesClientVersion='20261110-tab-r1';
  const send=(a,d={})=>ctx.sendEvent(a,JSON.stringify(d));let esc=false,activateDown=false,lastHint=0,hintText='',activePoint=null,closing=false;
  const hint=text=>{let el=document.getElementById('skyhouses-bank-hint');if(!el){el=document.createElement('div');el.id='skyhouses-bank-hint';el.style.cssText='position:fixed;left:50%;top:57%;transform:translateX(-50%);pointer-events:none;z-index:2147482949;font:17px Georgia,serif;color:#e8e5dc;text-shadow:0 2px 5px #000;background:linear-gradient(90deg,transparent,#000000cc,transparent);padding:12px 28px;border-bottom:1px solid #e6e6e644';document.body.appendChild(el);}el.textContent=text;el.hidden=!text;};
  sp.on('modEvent',e=>{if(ctx._expired!==true&&sp.storage.skyHousesGeneration===g&&e.eventName==='AetheriusUI.FocusState')sp.storage.skyHousesCoreFocused=e.strArg==='true';});
  sp.on('browserMessage',e=>{if(ctx._expired===true||sp.storage.skyHousesGeneration!==g||e.arguments?.[0]!=='sky-houses')return;const [,a,raw]=e.arguments;if(typeof a==='string'&&typeof raw==='string'&&raw.length<=4096)try{send(a,JSON.parse(raw));}catch{}});
  sp.on('update',()=>{
    if(ctx._expired===true||sp.storage.skyHousesGeneration!==g)return;
    const e=sp.Input.isKeyPressed(1),activate=sp.Input.isKeyPressed(18),phase=sp.storage.skyDeathInputState?.phase;
    const unavailable=(phase&&phase!=='ALIVE')||sp.storage.skyHousesCoreFocused===true||sp.storage.skyHousesModel?.open===true||sp.storage.skyHousesFocused===true||sp.storage.skySocialFocused===true||sp.storage.skyRobberyFocused===true||sp.storage.skyNoticesFocused===true||sp.storage.skyGuildsFocused===true||sp.storage.skyTentEditorActive===true||sp.storage.skyInventoryOpen===true||nativeMenu(sp);
    if(Date.now()-lastHint>100||activate&&!activateDown){lastHint=Date.now();let text='',paint=[];activePoint=null;
      try{if(!unavailable){const player=sp.Game.getPlayer();if(player){const pos=[player.getPositionX(),player.getPositionY(),player.getPositionZ()],cell=ctx.getFormIdInServerFormat((player.getWorldSpace?.()||player.getParentCell()).getFormID());
        const banks=(sp.storage.skyHousesModel?.bankPoints||[]).map(p=>({...p,kind:'bank'})),chests=(sp.storage.skyHousesModel?.chestPoints||[]).map(p=>({...p,kind:'chest'}));
        const points=[...banks,...chests].filter(p=>p.interaction==='proximity'&&p.cell===cell).map(p=>({...p,distance:Math.hypot(...pos.map((v,i)=>v-p.position[i]))})).sort((a,b)=>a.distance-b.distance);
        activePoint=points.find(p=>p.distance<=p.radius)||null;if(activePoint)text='E  ·  Abrir '+(activePoint.kind==='chest'?'baú':'banco')+' de '+activePoint.city;
        for(const point of points.filter(p=>p.distance<=1800).slice(0,20)){const projected=sp.worldPointToScreenPoint?.([point.position[0],point.position[1],point.position[2]+40])?.[0];if(projected&&projected[2]>0&&projected[0]>=0&&projected[0]<=1&&projected[1]>=0&&projected[1]<=1)paint.push({kind:point.kind,city:point.city,x:projected[0],y:1-projected[1]});}
        if(!activePoint){const ref=sp.Game.getCurrentCrosshairRef?.();if(ref){const target=ctx.getFormIdInServerFormat(ref.getFormID()),bank=banks.find(b=>b.target===target);if(bank&&Math.hypot(player.getPositionX()-ref.getPositionX(),player.getPositionY()-ref.getPositionY(),player.getPositionZ()-ref.getPositionZ())<=bank.radius)text='E  ·  Abrir banco de '+bank.city;}}
      }}}catch{}
      if(text!==hintText){hintText=text;sp.browser?.executeJavaScript('('+hint.toString()+')('+JSON.stringify(text)+');');}
      sp.browser?.executeJavaScript('('+paintPoints.toString()+')('+JSON.stringify(paint)+');');sp.storage.skyHousesPointStatus={at:Date.now(),visible:paint.length,near:!!activePoint,kind:activePoint?.kind||null,version:14};
    }
    if(activate&&!activateDown&&activePoint&&!unavailable)send(activePoint.kind==='chest'?'lord-chest-open':'bank-open',activePoint.kind==='chest'?{house:activePoint.house||activePoint.id}:{bank:activePoint.id});
    activateDown=activate;
    const blocked=(phase&&phase!=='ALIVE')||sp.storage.skyHousesCoreFocused===true||sp.storage.skyRobberyFocused===true||sp.storage.skySocialMenu===true||sp.storage.skyHousesModel?.busy||nativeMenu(sp)||sp.storage.skyInventoryOpen===true;
    const anotherOwner=(phase&&phase!=='ALIVE')||sp.storage.skyHousesCoreFocused===true||nativeMenu(sp)||sp.storage.skyInventoryOpen===true||sp.storage.skyRobberyFocused===true||sp.storage.skyRobberyHandsUp===true||sp.storage.skySocialMenu===true||sp.storage.skySocialFocused===true||sp.storage.skyTentEditorActive===true;
    controls(sp,sp.storage.skyHousesFocused===true&&sp.storage.skyHousesModel?.open===true&&!blocked&&!anotherOwner,anotherOwner);
    if(sp.storage.skyHousesModel?.open!==true)closing=false;
    if((sp.storage.skyHousesFocused===true||sp.storage.skyHousesModel?.open===true)&&blocked&&!closing){closing=true;send('close');}
    if(e&&!esc&&sp.storage.skyHousesFocused===true)send('close');esc=e;
  });
}
module.exports={owner:'('+owner.toString()+')(ctx,'+render.toString()+','+nativeMenu.toString()+');',input:'('+input.toString()+')(ctx,'+nativeMenu.toString()+','+controls.toString()+','+paintPoints.toString()+');'};
// A versioned property can replace the legacy owner's renderer for clients that
// join a running server; old input listeners are disabled by the generation gate.
module.exports.ownerMigrating=()=>"if(ctx.sp.storage.updateOwnerFunctions&&ctx.sp.storage.skyHousesBridgeVersion!==14){ctx.sp.storage.updateOwnerFunctions.skyHouses=new Function('ctx',"+JSON.stringify(module.exports.owner)+");ctx.sp.storage.skyHousesBridgeVersion=14;}\n"+module.exports.owner;
