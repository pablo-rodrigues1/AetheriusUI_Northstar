'use strict';
const {randomUUID}=require('node:crypto'),locations=require('./locations');
const ensure=(ok,message)=>{if(!ok)throw Error(message);};
function attach(mp,houses,{register=true,propertyName='skyHouses',eventName='_skyHousesAction',live=false,clock=Date.now}={}){
 const client=require('./client'),banks=houses.banks,bankLocations=banks.locations;
 const political=require('./political-map');
 houses.politicalChanged=announcement=>political.broadcast(mp,houses,announcement);
 const points=new (require('./bank-points').BankPoints)({houses,mp}),chest=new (require('./lord-chest').LordChest)({houses,mp});chest.migrate();
 if(houses.panelRuntime)houses.panelRuntime.dispose();else clearInterval(houses.timer);
 houses.lordChest?.dispose?.();houses.bankPoints=points;houses.lordChest=chest;chest.dispose=chest.install();
 const open=new Set(),sessions=new Map(),messages=new Map(),limited=new Map(),taxPages=new Map(),restores=[];
 if(live)for(const actor of mp.get(0,'onlinePlayers')||[])if(mp.get(actor,'skyHouses')?.open)open.add(actor);
 const identity=id=>{const p=mp.get(id,'profileId');ensure(Number.isSafeInteger(p)&&p>0&&(mp.get(0,'onlinePlayers')||[]).includes(id),'Perfil autenticado indisponível.');return p;};
 const busy=id=>{const s=mp.__skySocial;return !!(s?.byTrader?.has(id)||s?.pending?.has(id)||s?.interactions?.has(id)||[...(mp.__skyRobbery?.sessions||[])].some(([a,r])=>a===id||r.target===id));};
 const available=b=>b.enabled===true&&b.validated===true&&b.servicePoint?.active!==false;
 const inventoryLocked=(id,b)=>mp.__skySocial?.isLocked?.(id)||mp.__skySocial?.isLocked?.(b.vaultId);
 const alive=id=>require('./actor-state').alive(mp,id);
 const openBank=(actor,b)=>{const p=identity(actor);ensure(available(b)&&!busy(actor)&&alive(actor)&&locations.nearby(mp,actor,b),'Aproxime-se do atendimento do banco.');ensure(Number.isSafeInteger(b.vaultId)&&banks.journal,'Agência em preparação.');banks.reconcile();banks.accrue();sessions.set(actor,{kind:'bank',bank:b.id,profile:p,token:randomUUID(),revision:points.revision(b)});open.add(actor);};
 const openChest=(actor,house)=>{const p=identity(actor);ensure(!busy(actor)&&alive(actor),'Feche a interação atual primeiro.');const h=chest.house(house);chest.ready(actor,h);sessions.set(actor,{kind:'chest',house,profile:p,token:randomUUID(),revision:h.lordChest.point.revision});open.add(actor);};
 const valid=(actor,s)=>{if(s.profile!==identity(actor)||busy(actor)||!alive(actor))return false;if(s.kind==='bank'){const b=banks.location(s.bank);return available(b)&&s.revision===points.revision(b)&&locations.nearby(mp,actor,b);}const h=chest.house(s.house);return chest.allowed(actor,h)&&chest.near(actor,h)&&s.revision===h.lordChest.point.revision;};
 const invalidate=(kind,id)=>{for(const [actor,s]of sessions)if(s.kind===kind&&(kind==='bank'?s.bank:s.house)===id){sessions.delete(actor);open.delete(actor);}};
 const castles=new (require('./castles').Castles)({houses,mp});houses.castles=castles;
 const previousActivate=mp.onActivate;
 const activation=(target,actor)=>{if(castles.blocked(target)){messages.set(actor,{text:"Entrada trancada por ordem do Rei.",until:clock()+6000});return false;}if(bankLocations.some(b=>b.vaultId===target))return false;const b=bankLocations.find(b=>available(b)&&(b.interaction==='proximity'||b.servicePoint?locations.nearby(mp,actor,b):mp.getIdFromDesc(b.reference)===target));if(b){if(b.interaction==='proximity'||b.servicePoint)return false;try{openBank(actor,b);}catch(e){messages.set(actor,{text:e.message,until:clock()+6000});}return false;}if(houses.state.houses.some(h=>h.kind==='minor'&&chest.allowed(actor,h)&&chest.near(actor,h)))return false;return previousActivate?previousActivate(target,actor):true;};
 mp.onActivate=activation;restores.push(()=>{if(mp.onActivate===activation)mp.onActivate=previousActivate;});
 for(const name of ['onTakeItem','onPutItem']){const previous=mp[name],hook=(target,...rest)=>bankLocations.some(b=>b.vaultId===target)?false:previous?previous(target,...rest):true;mp[name]=hook;restores.push(()=>{if(mp[name]===hook)mp[name]=previous;});}
 if(register){mp.makeProperty(propertyName,{isVisibleByOwner:true,isVisibleByNeighbors:false,updateOwner:propertyName==='skyHouses'?client.owner:client.ownerMigrating(),updateNeighbor:''});mp.makeEventSource(eventName,client.input);}
 const modelFor=(actor,p,s,{core=false,onlineNames}={})=>{
   const model=houses.model(p),h=model.house,msg=messages.get(actor);let bankSession=null,chestSession=null;
   if(s?.kind==='bank'){const b=banks.location(s.bank),locked=!!inventoryLocked(actor,b),bank=banks.model(p,s.bank);bankSession={...bank,token:s.token,enabled:bank.enabled&&!locked,recovery:bank.recovery||locked};}
   if(s?.kind==='chest')try{chestSession={...chest.model(actor,s.house),token:s.token};}catch(error){chestSession={house:s.house,name:chest.house(s.house).name,token:s.token,enabled:false,stored:[],inventory:[],notice:error.message};}
   let taxReport=null,memberNames;
   if((core||open.has(actor)) && !s && h?.permissions.taxes){
     const page=taxPages.get(actor);
     taxReport=houses.residenceTaxes?.report?.(p,page?.house===h.id?page.index:0)||{state:'unavailable'};
     if(h.permissions.appointTaxCollector){
       onlineNames ||= houses.onlineNames?.(mp.get(0,'onlinePlayers')||[]) || new Map();
       memberNames={...taxReport.names};
       for(const m of h.members){
         const name=onlineNames.get(m.profile);
         if(name)memberNames[m.profile]=name;
       }
     }
     const {names,...financial}=taxReport;
     taxReport=financial;
   }else if(core||open.has(actor))taxPages.delete(actor);
   const payload={...model,political:core||open.has(actor)?political.snapshot(houses):undefined,castle:castles.model(p),taxReport,memberNames,bankPoints:bankLocations.filter(available).map(b=>locations.publicPoint(mp,b)),chestPoints:chest.points(actor),bankManagement:points.model(actor,h),lordChestManagement:chest.management(actor,h),kingdomBank:h?.kind==='major'&&h.permissions.bank?banks.kingdom(p,h):null,bankSession,chestSession,open:open.has(actor),busy:busy(actor),notice:msg?.until>clock()?msg.text:null};
   if(core){
     // The TAB module owns its own focus. Never open the Platform overlay here.
     payload.open=true;
     delete payload.bankPoints;
     delete payload.chestPoints;
   }
   return payload;
 };
 let lastFees=live?clock():0;
 const tick=()=>{try{
  require('./guard-notices').attachGuardNotices(houses,mp);
  if(banks.journal&&clock()-lastFees>60000){lastFees=clock();try{banks.reconcile();banks.accrue();houses.payroll?.tick();}catch(e){console.error('SkyHouses banco em recuperação:',e.message);}}
  const online=mp.get(0,'onlinePlayers')||[];for(const map of [sessions,messages,limited,taxPages])for(const id of map.keys())if(!online.includes(id))map.delete(id);for(const id of open)if(!online.includes(id))open.delete(id);
  coreBridge?.prune();
  const onlineNames=houses.onlineNames?.(online);
  for(const actor of online){let p;try{p=identity(actor);}catch{continue;}let s=sessions.get(actor);try{if(s&&!valid(actor,s)){sessions.delete(actor);open.delete(actor);s=null;}}catch{sessions.delete(actor);open.delete(actor);s=null;}
   const payload=modelFor(actor,p,s,{onlineNames});
   mp.set(actor,'skyHouses',payload);if(propertyName!=='skyHouses')mp.set(actor,propertyName,payload);
  }
 }catch(e){console.error('SkyHouses:',e.stack||e.message);}};
 const action=(actor,a,raw,core=false)=>{
  if(typeof a!=='string'||typeof raw!=='string'||raw.length>4096)return false;
  if(a==='ui-version'){try{identity(actor);const d=JSON.parse(raw);ensure(typeof d.version==='string'&&d.version.length<100,'Versão inválida.');mp.__skyHousesUiAcknowledgements||=new Map();mp.__skyHousesUiAcknowledgements.set(actor,{version:d.version,at:clock()});return true;}catch{return false;}}
  if(a==='close'){open.delete(actor);sessions.delete(actor);taxPages.delete(actor);tick();return true;}
  if(clock()-(limited.get(actor)??-Infinity)<150)return false;limited.set(actor,clock());
  try{const p=identity(actor);ensure(alive(actor),'Indisponível neste estado.');ensure(!busy(actor),'Feche a interação atual primeiro.');const d=JSON.parse(raw);ensure(d&&typeof d==='object'&&!Array.isArray(d),'Solicitação inválida.');
   if(a==='bank-open')openBank(actor,banks.location(d.bank));
   else if(a==='lord-chest-open')openChest(actor,d.house);
   else if(a==='open'){sessions.delete(actor);open.add(actor);}
   else{ensure(core||open.has(actor),'Abra o painel primeiro.');
    if(a==='tax-report-page'){
      const h=houses.member(p);ensure(h && houses.taxAccess(h,p) && Number.isSafeInteger(d.page) && d.page>=0,'Página de IPTU indisponível.');
      taxPages.set(actor,{house:h.id,index:d.page});
    }
    else if(a==='war-declare')political.declareWar(houses,p,d);
    else if(a==='castle-lock')castles.setLock(actor,d);
    else if(a==='bank-point-place'||a==='bank-point-remove'){const {bank}=points.authority(actor,d.house);points[a==='bank-point-place'?'place':'remove'](actor,d);invalidate('bank',bank.id);}
    else if(a==='lord-chest-place'||a==='lord-chest-remove'||a==='lord-chest-public'){chest[a==='lord-chest-place'?'place':a==='lord-chest-remove'?'remove':'setPublic'](actor,d);invalidate('chest',d.house);}
    else if(a==='lord-chest-deposit'||a==='lord-chest-withdraw'){const s=sessions.get(actor);ensure(s?.kind==='chest'&&s.token===d.token&&valid(actor,s),'Atendimento expirado. Abra o baú novamente.');s.token=randomUUID();chest.transfer(actor,{house:s.house,operation:a.slice('lord-chest-'.length),key:d.key,count:d.count});}
    else if(['bank-deposit','bank-withdraw','bank-kingdom-withdraw','bank-kingdom-deposit'].includes(a)){const s=sessions.get(actor);ensure(s?.kind==='bank'&&s.token===d.token&&valid(actor,s),'Atendimento expirado. Abra o banco novamente.');const b=banks.location(s.bank);ensure(!inventoryLocked(actor,b),'Inventário em recuperação. Seus itens foram preservados; depósitos e saques estão temporariamente bloqueados.');s.token=randomUUID();banks.transfer(actor,p,b.id,a.slice(5),d.amount);}
    else{if(a==='fee')banks.accrue();houses.action(p,a,d);}
   }messages.delete(actor);tick();return true;
  }catch(e){messages.set(actor,{text:e.message,until:clock()+6000});tick();return false;}
 };
 const nativeAction=(actor,a,raw)=>action(actor,a,raw,false);
 mp[eventName]=nativeAction;mp._skyHousesAction=nativeAction;houses.refresh=tick;houses.adminPanel=require('./admin-panel').adminPanel({houses,mp});
 const coreBridge=require('./core-bridge').createCoreBridge({
   identity,clock,
   snapshot(actor){
     const profile=identity(actor);
     ensure(alive(actor)&&!busy(actor),'Feche a interação atual primeiro.');
     ensure(!open.has(actor),'Feche o atendimento presencial antes de abrir Casas.');
     return modelFor(actor,profile,null,{core:true});
   },
   action:(actor,name,data)=>action(actor,name,JSON.stringify(data),true)
 });
 globalThis.aetheriusHousesCore=coreBridge;
 const timer=setInterval(tick,500);timer.unref?.();houses.timer=timer;houses.panelRuntime={propertyName,eventName,open,sessions,messages,action,refresh:tick,dispose(){clearInterval(timer);coreBridge.dispose();if(globalThis.aetheriusHousesCore===coreBridge)delete globalThis.aetheriusHousesCore;restores.reverse().forEach(f=>f());}};
 mp.__skyHouses=houses;tick();return houses;
}
module.exports={attach};
