'use strict';
const {createHash,randomUUID}=require('node:crypto');
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
// Uses the existing authenticated native ADM transport, PostgreSQL audit and live Houses runtime.
function createJarlAdmin({mp,host,store,official}){
 const busy=new Set();
 const political=require('../sky-houses/src/political-map');
 const politicalCommands=['dominion-annex','dominion-release','war-end'];
 const available=()=>!!(mp.__skyHouses?.adminPanel?.setKingFromStaff&&mp.__skyHouses?.adminPanel?.assignFromStaff&&mp.__skyHouses?.staffFinance?.setCyrodiilFeeFromStaff);
 function snapshot(houses){
  const territories=houses.model(0).territories;
  const rows=houses.state.houses.map(({id,name,leader,kind,hold,city})=>({id,name,leader,kind,hold,city}));
  const cyrodiil=territories.map(t=>({hold:t.id,amount:houses.banks.state.cyrodiil?.[t.id]?.amount||0,basis:'treasury'}));
  const cities=houses.adminPanel.cityProfiles();
  const players=[...new Set((mp.get(0,'onlinePlayers')||[]).map(id=>mp.get(id,'profileId')).filter(p=>Number.isSafeInteger(p)&&p>0))].map(profile=>({...houses.auditActor(profile),houseId:houses.member(profile)?.id||null,occupied:houses.occupied(profile)}));
  const map=political.snapshot(houses);
  return {houses:rows,territories,cyrodiil,cities,players,political:map,revision:hash([rows,cyrodiil,map.rev])};
 }
 async function handle(actorId,request){
  const reply={version:1,requestId:request?.requestId,type:'jarlAdmin'};
  let operation,effectStarted=false,locked=false;
  const operator=host.session(actorId),identity=mp.aetheriusOfficialIdentity?.session(actorId),houses=mp.__skyHouses;
  const key=operator?.accountId;
  try{
   const d=request?.data;
   if(request?.version!==1||typeof request.requestId!=='string'||!(/^[a-zA-Z0-9_-]{8,64}$/).test(request.requestId)||!d||Array.isArray(d)||!['snapshot','assign','cyrodiil','king',...politicalCommands].includes(d.command)||JSON.stringify(d).length>4096)fail('INVALID','Pedido de gestão inválido.');
   if(!operator||!identity)fail('SESSION_EXPIRED','Revalide sua sessão.');
   if(!available())fail('UNAVAILABLE','Instale e inicie o painel de Casas atualizado.');
   if(busy.has(key))fail('BUSY','Aguarde a operação anterior.');
   busy.add(key);locked=true;
   const current=()=>{
    if(!mp.aetheriusOfficialIdentity.isCurrent(identity)||host.session(actorId)?.session!==operator.session||mp.__skyHouses!==houses)fail('SESSION_EXPIRED','A sessão ou o sistema de Casas mudou.');
   };
   const authorize=async()=>{
    current();
    const auth=await official.handle(actorId,{version:1,requestId:randomUUID(),type:'open',data:{}});current();
    if(auth?.status!=='succeeded')fail(auth?.code==='BUSY'?'BUSY':'SESSION_EXPIRED','Revalide a autorização administrativa.');
    if(auth.data?.operator?.role!=='superadmin')fail('FORBIDDEN','Apenas S+ pode gerir Casas e Cyrodiil.');
    if(d.command!=='snapshot'&&auth.data?.access?.readOnly!==false)fail('READ_ONLY','Painel em modo de consulta.');
    const local=await store.authorize(operator);current();
    if(local?.role!=='superadmin'||!local.permissions?.includes('panel.open'))fail('FORBIDDEN','Cargo administrativo revogado.');
    return true;
   };
   await authorize();
   if(d.command==='snapshot')return {...reply,status:'succeeded',data:snapshot(houses)};
   if(typeof d.reason!=='string'||d.reason.trim().length<8||d.reason.length>300||/[\x00-\x1f]/.test(d.reason)||typeof d.revision!=='string')fail('INVALID','Informe o motivo (8 a 300 caracteres) e atualize a consulta.');
   let payload;
   if(d.command==='king'){
    if(!snapshot(houses).cities.some(c=>c.id===d.cityId)||!(d.leader===null||Number.isSafeInteger(d.leader)&&d.leader>0))fail('INVALID','Cidade ou perfil do Rei inválido.');
    payload={cityId:d.cityId,leader:d.leader,reason:d.reason.trim()};
   }else if(d.command==='assign'){
    const v=d.assignment;
    if(!v||typeof v!=='object'||Array.isArray(v)||!Number.isSafeInteger(v.leader)||v.leader<=0||typeof v.name!=='string'||v.name.length>48||!['major','minor'].includes(v.kind)||typeof v.hold!=='string'||typeof v.city!=='string'||(v.house!==undefined&&typeof v.house!=='string'))fail('INVALID','Dados da Casa inválidos.');
    payload={...(v.house===undefined?{}:{house:v.house}),name:v.name,leader:v.leader,kind:v.kind,hold:v.hold,city:v.city};
   }else if(politicalCommands.includes(d.command)){
    const known=new Set(require('../sky-houses/src/territories').map(t=>t.id));
    if(d.command==='war-end'){
     if(typeof d.warId!=='string'||!(/^[0-9a-f-]{36}$/).test(d.warId))fail('INVALID','Guerra inválida.');
     payload={warId:d.warId,reason:d.reason.trim()};
    }else{
     if(!Array.isArray(d.holds)||!d.holds.length||d.holds.length>9||new Set(d.holds).size!==d.holds.length||!d.holds.every(id=>known.has(id))||
        (d.command==='dominion-annex'&&!known.has(d.owner)))fail('INVALID','Selecione holds e reino válidos.');
     payload={holds:d.holds,...(d.command==='dominion-annex'?{owner:d.owner}:{}),reason:d.reason.trim()};
    }
   }else{
    if(!snapshot(houses).territories.some(t=>t.id===d.hold)||!Number.isSafeInteger(d.amount)||d.amount<0||d.amount>2147483647)fail('INVALID','Taxa de Cyrodiil inválida.');
    payload={hold:d.hold,amount:d.amount,basis:'treasury'};
   }
   operation={requestId:request.requestId,accountId:operator.accountId,characterId:operator.characterId,action:'houses.'+d.command,reason:d.reason.trim(),sensitive:true,hash:hash([d.command,payload,d.revision,d.reason.trim()])};
   const reserved=await store.reserve(operation);operation._fresh=reserved.fresh;current();
   if(!reserved.fresh){
    if(reserved.hash!==operation.hash)fail('CONFLICT','Identificador já usado por outro pedido.');
    return {...reply,...(reserved.result||{status:'unknown',code:'UNCONFIRMED',message:'Operação já recebida. Consulte a auditoria antes de repetir.'})};
   }
   const validateCurrent=()=>{
    current();
    if(snapshot(houses).revision!==d.revision)fail('CONFLICT','A configuração mudou. Atualize antes de salvar.');
    if((d.command==='assign'||d.command==='king'&&payload.leader!==null)&&!(mp.get(0,'onlinePlayers')||[]).some(id=>mp.get(id,'profileId')===payload.leader))fail('INVALID','O futuro Rei/Lorde deve estar conectado. Confira o perfil.');
    if(d.command==='king')houses.adminPanel.validateKing(payload);
    if(!politicalCommands.includes(d.command))effectStarted=true;
   };
   const capability={authorize,validateCurrent};
   if(d.command==='king')await houses.adminPanel.setKingFromStaff(actorId,payload,capability);
   else if(d.command==='assign')await houses.adminPanel.assignFromStaff(actorId,payload,capability);
   else if(politicalCommands.includes(d.command)){
    await houses.adminPanel.politicalFromStaff(actorId,d.command,payload,capability);
    effectStarted=true;
   }
   else await houses.staffFinance.setCyrodiilFeeFromStaff(actorId,payload,capability);
   const result={status:'succeeded',message:'Configuração salva e registrada na auditoria.',data:snapshot(houses)};
   await store.finish(operation,result);return {...reply,...result};
  }catch(error){
   const known=['INVALID','FORBIDDEN','SESSION_EXPIRED','READ_ONLY','BUSY','UNAVAILABLE','CONFLICT'];
   const result=effectStarted?{status:'unknown',code:'UNCONFIRMED',message:'Resultado a conferir. Consulte Casas e auditoria antes de repetir.'}:{status:'rejected',code:known.includes(error.code)?error.code:'UNAVAILABLE',message:known.includes(error.code)?error.message:'Gestão indisponível. Consulte os registros do servidor.'};
   // A replay/conflict must never overwrite the original operation's result.
   if(operation&&locked&&operation._fresh)await store.finish(operation,result).catch(()=>{});
   return {...reply,...result};
  }finally{if(locked)busy.delete(key);}
 }
 return {handle,available};
}
module.exports={createJarlAdmin};
