(function(global){
 'use strict';
 const thoughts=['Tem alguém atrás de mim.','Que som é esse?','Quem está aí?','Posso ouvir você.','Não estou sozinho.','Eu vi alguma coisa se mover.','Há algo errado.','Estão me observando.','Isso não é real.','Preciso alimentar o pacto.'];
 function createVeilTerrorPresentation(options={}){
  let overlay=null,fadeTimer=null,removeTimer=null,disposed=false;
  const doc=options.document||document;
  function clear(){if(fadeTimer!==null)clearTimeout(fadeTimer);if(removeTimer!==null)clearTimeout(removeTimer);fadeTimer=removeTimer=null;if(overlay){overlay.remove();overlay=null;}}
  function thought(index){if(disposed||!Number.isInteger(index)||index<0||index>=thoughts.length||typeof options.notify!=='function')return false;options.notify(thoughts[index]);return true;}
  function blackout(durationMs){if(disposed||!Number.isFinite(durationMs)||durationMs<1000||durationMs>1500)return false;clear();overlay=doc.createElement('div');overlay.className='veil-terror-blackout';overlay.setAttribute('aria-hidden','true');(options.container||doc.body).appendChild(overlay);fadeTimer=setTimeout(()=>{fadeTimer=null;if(overlay)overlay.classList.add('is-returning');removeTimer=setTimeout(clear,1200);},durationMs);return true;}
  return {thought,blackout,clear,destroy(){clear();disposed=true;}};
 }
 global.createVeilTerrorPresentation=createVeilTerrorPresentation;
})(window);
