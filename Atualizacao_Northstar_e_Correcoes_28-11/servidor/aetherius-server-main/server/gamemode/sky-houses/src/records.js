'use strict';
const {randomUUID}=require('node:crypto');
const EMPTY=Object.freeze([]),PAGE_SIZE=25;
let sequence=0;
function actor(profile,name){return {profile:Number.isSafeInteger(profile)&&profile>0?profile:null,name:typeof name==='string'&&name.trim()?name.trim().slice(0,80):profile?'Perfil '+profile:'Sistema'};}
function append(state,houseId,{id=randomUUID(),at=Date.now(),by=actor(null),action,text}){
 if(typeof houseId!=='string'||!houseId||typeof text!=='string'||!text||!Number.isSafeInteger(at)||at<0)throw Error('Registro inválido.');
 state.records||={};const rows=state.records[houseId]||(state.records[houseId]=[]);if(rows.some(r=>r.id===id))return;rows.push({id,at,sequence:++sequence,by:actor(by.profile,by.name),action,text:text.slice(0,1000)});
}
function describe(houses,h,action,d={},before){
 const who=p=>p?houses.auditActor(p).name+' (perfil '+p+')':'ninguém',oldRole=(guard,id)=>before?.[guard?'guardRoles':'roles']?.find(r=>r.id===id)?.name,newRole=(guard,id)=>h[guard?'guardRoles':'roles'].find(r=>r.id===id)?.name;
 const labels={'hand':require('./titles').hand(h),'commander':'Juramentado','tax-collector':'Responsável da Moeda'};
 const kind=value=>value==='major'?'Casa Maior':'Casa Menor',previousFunction=profile=>before?.hand===profile?require('./titles').hand(before):before?.commander===profile?'Juramentado':before?.taxCollector===profile?'Responsável da Moeda':null;
 if(labels[action]){const previous=before?.[action==='hand'?'hand':action==='commander'?'commander':'taxCollector'];return d.profile===null?'Revogou '+labels[action]+' de '+who(previous)+'.':'Nomeou '+who(d.profile)+' como '+labels[action]+(previous?' no lugar de '+who(previous):'')+'.';}
 switch(action){
  case 'house-create':return 'Reconheceu a Casa '+h.name+' em '+h.city+', liderada por '+who(h.leader)+'.';
  case 'house-update':return 'Atualizou a Casa: '+before.name+' → '+h.name+'; líder '+who(before.leader)+' → '+who(h.leader)+'; '+before.city+' → '+h.city+'; '+kind(before.kind)+' → '+kind(h.kind)+'.';
  case 'house-classify':return 'Alterou a classificação/território da Casa: '+kind(before.kind)+' / '+before.city+' → '+kind(h.kind)+' / '+h.city+'.';
  case 'invite':case 'guard-invite':return 'Convidou '+who(d.profile)+' para '+(action==='guard-invite'?'a guarda':'a Casa')+'.';
  case 'invite-decline':return 'Recusou o convite para '+(d.guard?'a guarda':'a Casa')+'.';
  case 'member-join':case 'guard-join':return 'Entrou '+(action==='guard-join'?'na guarda':'na Casa')+' por convite de '+who(d.invitedBy)+'.';
  case 'leave':return 'Saiu da Casa'+(previousFunction(d.profile)?' e deixou a função de '+previousFunction(d.profile):'')+'.';
  case 'guard-leave':return 'Saiu da guarda'+(before.commander===d.profile?' e deixou a função de Juramentado':'')+'.';
  case 'remove':return 'Removeu '+who(d.profile)+' da Casa'+(previousFunction(d.profile)?', revogando a função de '+previousFunction(d.profile):'')+'.';
  case 'guard-remove':return 'Removeu '+who(d.profile)+' da guarda.';
  case 'role-create':case 'guard-role-create':return 'Criou o cargo '+h[action==='guard-role-create'?'guardRoles':'roles'].at(-1).name+' '+(action==='guard-role-create'?'da guarda':'da Casa')+'.';
  case 'role-delete':case 'guard-role-delete':return 'Excluiu o cargo '+oldRole(action==='guard-role-delete',d.role)+' '+(action==='guard-role-delete'?'da guarda':'da Casa')+'.';
  case 'role-set':case 'guard-role-set':{const guard=action==='guard-role-set',previous=before[guard?'guards':'members'].find(m=>m.profile===d.profile)?.role;return 'Alterou o cargo '+(guard?'na guarda':'na Casa')+' de '+who(d.profile)+': '+(oldRole(guard,previous)||'Sem cargo')+' → '+(newRole(guard,d.role)||'Sem cargo')+'.';}
  case 'guard-salary':return 'Alterou o salário de '+who(d.profile)+': '+before.guards.find(g=>g.profile===d.profile).salary+' → '+d.amount+' septins.';
  case 'fee':return 'Alterou a taxa do reino: '+before.dailyFee+' → '+h.dailyFee+' septins.';
  case 'collector-bank-fee':return (d.allowed?'Permitiu':'Revogou')+' a alteração da taxa bancária pelo Responsável da Moeda '+who(h.taxCollector)+'.';
  case 'collector-withdraw':return (d.allowed?'Permitiu':'Revogou')+' o saque do tesouro pelo coletor '+who(h.taxCollector)+'.';
  default:throw Error('Ação sem registro: '+action);
 }
}
function installIdentity(houses,mp){
  const nameOf=id=>mp.get(id,'appearance')?.name?.trim() || mp.getActorName?.(id);
  houses.resolveActor=profile=>{
    const id=(mp.get(0,'onlinePlayers')||[]).find(actor=>mp.get(actor,'profileId')===profile);
    return id===undefined?null:nameOf(id);
  };
  houses.onlineNames=players=>{
    const names=new Map();
    for(const id of players){
      try{
        const name=nameOf(id);
        if(typeof name==='string' && name.trim())names.set(mp.get(id,'profileId'),name.trim().slice(0,80));
      }catch{}
    }
    return names;
  };
}
function bankRecord(banks,tx){const m=tx.bank;if(!Number.isSafeInteger(m.at)||!m.house)return;let text;if(m.operation==='kingdom-deposit')text='Depositou '+m.amount+' septins no tesouro de '+banks.location(m.bank).city+'.';else if(m.operation==='kingdom-withdraw')text='Retirou '+m.amount+' septins do tesouro de '+banks.location(m.bank).city+'.';else if(m.operation==='guard-payroll')text='Pagou '+m.amount+' septins de salário a '+banks.houses.auditActor(m.profile).name+' (perfil '+m.profile+'), pelo tesouro.';else return;append(banks.state,m.house,{id:'inventory:'+tx.sequence,at:m.at,by:m.actor||((m.operation==='guard-payroll')?actor(null):banks.houses.auditActor(m.profile)),action:m.operation,text});}
function page(houses,h,profile){
 if(!houses.full(h,profile))throw Error('Apenas o '+require('./titles').leader(h)+' e o '+require('./titles').hand(h)+' podem consultar registros.');
 const own=houses.state.records?.[h.id]||EMPTY,bank=houses.banks?.state.records?.[h.id]||EMPTY;houses.recordCache||=new Map();let cache=houses.recordCache.get(h.id);
 const vacant=h.kind==='major'?houses.state.records?.['political:'+h.hold]||EMPTY:EMPTY;
 if(!cache||cache.own!==own||cache.bank!==bank||cache.vacant!==vacant||cache.ownLength!==own.length||cache.bankLength!==bank.length||cache.vacantLength!==vacant.length){cache={own,bank,vacant,ownLength:own.length,bankLength:bank.length,vacantLength:vacant.length,rows:[...own,...bank,...vacant].sort((a,b)=>b.at-a.at||(b.sequence||0)-(a.sequence||0)||b.id.localeCompare(a.id))};houses.recordCache.set(h.id,cache);}
 const selection=houses.recordPages?.get(profile)?.[h.id], filter=selection?.filter||'all';
 if(filter==='iptu' && !cache.taxRows)cache.taxRows=cache.rows.filter(row=>row.action==='residence-collection');
 const rows=filter==='iptu'?cache.taxRows:cache.rows;
 const pages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE)),index=Math.min(selection?.page||0,pages-1);
 return {filter,page:index,pages,total:rows.length,rows:structuredClone(rows.slice(index*PAGE_SIZE,(index+1)*PAGE_SIZE))};
}
module.exports={actor,append,describe,page,installIdentity,bankRecord};
