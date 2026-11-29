// Ponto de montagem da HUD do Véu (selo + tela preta do terror), carregado por index.html.
(function(){
 let seal, timeout;
 const gaugeUrl=new URL('witch-gauge-reference.png',document.currentScript.src).href;
 function hideSeal(){
   window.aetheriusVeilHudActive=false;
   if(seal) { seal.cancelGain?.(); seal.element.hidden=true; }
 }
 window.setVeilBondHud=function(value){
   clearTimeout(timeout);
   if(value?.v!==1||!Number.isFinite(value.bond)||value.bond<0||value.bond>300||
      ![1,2,3,4,5].includes(value.stage)||typeof value.overload!=='boolean') { hideSeal(); return; }
   const restoring=!window.aetheriusVeilHudActive;
   if(!seal){
     if(!window.createVeilSeal) return;
     seal=window.createVeilSeal(gaugeUrl);
     document.body.appendChild(seal.element);
   }
   window.aetheriusVeilHudActive=true;
   window.setBloodReserveHud?.(null);
   seal.element.hidden=false;
   if(restoring) seal.setValue(value.bond,{immediate:true});
   else seal.setValue(value.bond);
   timeout=setTimeout(hideSeal,3500);
 };
 let terror;
 window.setVeilTerrorBlackout=function(duration){
   if(duration===0){terror?.clear();return;}
   if(!window.createVeilTerrorPresentation) return;
   if(!terror) terror=window.createVeilTerrorPresentation();
   terror.blackout(duration);
 };
})();
