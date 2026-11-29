'use strict';
// Server-only bridge. The external panel must pass the actor from its native event.
exports.adminPanel=({houses,mp})=>Object.freeze({
  validateKing(data){return require('./city-governments').validateKing(houses,data);},
  cityProfiles(){return require('./city-governments').profiles(houses);},
  async setKingFromStaff(actorId,data,{authorize,validateCurrent}){
    const profile=mp.get(actorId,'profileId');
    if(!Number.isSafeInteger(profile)||profile<=0||!(mp.get(0,'onlinePlayers')||[]).includes(actorId))throw Error('Staff desconectada.');
    if(typeof authorize!=='function'||typeof validateCurrent!=='function'||await authorize()!==true)throw Error('Staff não autorizada.');
    if(mp.get(actorId,'profileId')!==profile||!(mp.get(0,'onlinePlayers')||[]).includes(actorId))throw Error('A sessão mudou.');
    validateCurrent();
    const existing=houses.admins.has(profile);houses.admins.add(profile);
    let id;try{id=require('./city-governments').setKing(houses,profile,data);}finally{if(!existing)houses.admins.delete(profile);}
    houses.refresh?.();return id;
  },
  async assignFromStaff(actorId,data,{authorize,validateCurrent}){
    const profile=mp.get(actorId,'profileId');
    if(!Number.isSafeInteger(profile)||profile<=0||!(mp.get(0,'onlinePlayers')||[]).includes(actorId))throw Error('Staff desconectada.');
    if(typeof authorize!=='function'||typeof validateCurrent!=='function'||await authorize()!==true)throw Error('Staff não autorizada.');
    if(mp.get(actorId,'profileId')!==profile||!(mp.get(0,'onlinePlayers')||[]).includes(actorId))throw Error('A sessão mudou.');
    validateCurrent();
    // Capability restricted to this synchronous call; never persist an ADM in adminProfiles.
    const existing=houses.admins.has(profile);houses.admins.add(profile);
    let id;try{id=houses.recognize(profile,data);}finally{if(!existing)houses.admins.delete(profile);}
    houses.refresh?.();return id;
  },
  async politicalFromStaff(actorId,command,data,{authorize,validateCurrent}){
    const profile=mp.get(actorId,'profileId');
    const online=()=>(mp.get(0,'onlinePlayers')||[]).includes(actorId);
    if(!Number.isSafeInteger(profile)||profile<=0||!online())throw Error('Staff desconectada.');
    if(await authorize()!==true||mp.get(actorId,'profileId')!==profile||!online())throw Error('Staff não autorizada.');
    validateCurrent();
    const existing=houses.admins.has(profile);
    houses.admins.add(profile);
    try{require('./political-map').staffAction(houses,profile,command,data);}
    finally{if(!existing)houses.admins.delete(profile);}
    houses.refresh?.();
  },
  assign(actorId,data){
    if(!(mp.get(0,'onlinePlayers')||[]).includes(actorId))throw Error('Administrador desconectado.');
    const profile=mp.get(actorId,'profileId');
    if(!Number.isSafeInteger(profile)||profile<=0)throw Error('Perfil autenticado indisponível.');
    houses.admin(profile);
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Dados inválidos.');
    const id=houses.recognize(profile,data);houses.refresh?.();return id;
  },
});
