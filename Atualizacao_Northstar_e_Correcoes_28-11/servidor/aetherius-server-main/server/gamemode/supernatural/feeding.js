'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const client=require('./feeding-client');
const {create:headgearInspector}=require('./feeding-headgear');
const PRIVATE='aetheriusVampireFeedScreen',PUBLIC='aetheriusVampireFeedPair';
const terminalPhases = new Set(['SETTLED', 'CLOSED', 'CANCELLED', 'INTERRUPTED']);
const phases = new Set(['INVITED', 'RUNNING', 'SETTLING', 'RECONCILE', ...terminalPhases]);
const configuredUnits=Number(process.env.AETHERIUS_SKYRIM_UNITS_PER_METER);
const config=Object.freeze({enabled:process.env.AETHERIUS_VAMPIRE_FEED_ENABLED!=='false',
  radius:2*(Number.isFinite(configuredUnits)&&configuredUnits>0?configuredUnits:70),
  durationMs:3000,cooldownMs:3600000,victimFraction:.2,blood:100,heal:200});
function install(mp,{commands,policy,settings=config,interval=true,now=Date.now,
  mono=()=>Number(process.hrtime.bigint())/1e6,file=path.resolve('data/aetherius-vampire-feeding.json'),
  log=console,load=()=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{version:1,sessions:{},cooldowns:{}},
  save=next=>{fs.mkdirSync(path.dirname(file),{recursive:true});const fd=fs.openSync(file+'.tmp','w');try{fs.writeFileSync(fd,JSON.stringify(next));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.renameSync(file+'.tmp',file);},
}={}){
  if(mp.__aetheriusVampireFeeding)return mp.__aetheriusVampireFeeding;
  if(typeof settings.enabled!=='boolean'||['radius','durationMs','cooldownMs','victimFraction','blood','heal'].some(k=>!Number.isFinite(settings[k])||settings[k]<=0)||settings.victimFraction>1)throw Error('Invalid feeding settings');
  policy ||= require('../core/action-policy');
  policy.registerAction('vampire_feed',['gameplay','combat'],'Beber Sangue');
  let db=load();const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
  if(db?.version!==1||!object(db.sessions)||!object(db.cooldowns))throw Error('Invalid feeding journal');
  const character=v=>typeof v==='string'&&v.length>0&&v.length<=160||Number.isSafeInteger(v)&&v>0;
  for(const [id,row]of Object.entries(db.sessions))if(!object(row)||row.id!==id||!phases.has(row.phase)||!Number.isSafeInteger(row.vampire)||row.vampire<=0||!Number.isSafeInteger(row.victim)||row.victim<=0||!character(row.vampireCharacter)||!character(row.victimCharacter)||typeof row.grantId!=='string'||!row.grantId)throw Error('Invalid feeding journal row');
  for(const value of Object.values(db.cooldowns))if(!Number.isFinite(value)||value<0)throw Error('Invalid feeding cooldown');
  const write=next=>{
    // Bound history size without evicting current sessions.
    const terminal=Object.values(next.sessions).filter(r=>terminalPhases.has(r.phase)).sort((a,b)=>(b.finishedAt||b.createdAt||0)-(a.finishedAt||a.createdAt||0)).slice(0,2048);
    const unresolved=Object.values(next.sessions).filter(r=>!terminalPhases.has(r.phase));
    next={...next,sessions:Object.fromEntries([...terminal,...unresolved].map(r=>[r.id,r])),cooldowns:Object.fromEntries(Object.entries(next.cooldowns).filter(([,until])=>until>now()))};
    save(next);db=next;
  };
  const update=row=>write({...db,sessions:{...db.sessions,[row.id]:row}});
  const headgear=headgearInspector(mp);
  const live = new Map(), participants = new Map(), interrupted = new Map();
  let sample = 0, retryAt = 0;

  function finishInterrupted(row, reason) {
    const outcome = step => {
      if (!step || step.state === 'attempting') return { ...step, state: 'unknown' };
      return step;
    };
    interrupted.set(row.id, {
      ...row,
      phase: 'INTERRUPTED',
      reason,
      finishedAt: now(),
      health: { victim: outcome(row.health?.victim), vampire: outcome(row.health?.vampire) },
      blood: row.health ? 'discarded' : 'legacy_unknown_unchanged'
    });
  }

  function flushInterrupted() {
    if (!interrupted.size || mono() < retryAt) return;
    try {
      write({ ...db, sessions: { ...db.sessions, ...Object.fromEntries(interrupted) } });
      interrupted.clear();
    } catch (error) {
      retryAt = mono() + 10000;
      log.error?.('[feeding] encerramento pendente de gravação: ' + error.message);
    }
  }

  // Recovery writes journal results only. Actor values and reserve never replay.
  for (const row of Object.values(db.sessions)) {
    if (row.phase === 'SETTLING' || row.phase === 'RECONCILE') {
      finishInterrupted(row, row.reason || 'server_restart_during_settlement');
    } else if (row.phase === 'INVITED' || row.phase === 'RUNNING') {
      interrupted.set(row.id, { ...row, phase: 'CANCELLED', finishedAt: now(),
        reason: row.phase === 'INVITED' ? 'legacy_consent_removed' : 'server_restart' });
    }
  }
  flushInterrupted();
  const get=(id,key)=>{try{return mp.get(id,key);}catch{return null;}};
  const online=id=>(get(0,'onlinePlayers')||[]).includes(id);
  const binding=id=>commands.getActiveCharacterData(id);
  const alive=id=>online(id)&&get(id,'isDead')===false&&(!get(id,'skyDeath')||get(id,'skyDeath').phase==='ALIVE');
  const social=()=>mp.__skySocial;
  function busy(id){return participants.has(id);}
  function notice(id,text){if(online(id))social()?.notice(id,text);}
  function stats(id){
    const maximum=get(id,'aetheriusAttributeBonuses')?.maximum?.health,p=get(id,'percentages')?.health;
    if(!Number.isFinite(maximum)||maximum<=0||!Number.isFinite(p)||p<=0||p>1)throw Error('health_unavailable');
    return{maximum,health:maximum*p};
  }
  function eligible(vampire,victim,own){
    if(!settings.enabled||vampire===victim||!alive(vampire)||!alive(victim))return false;
    const a=binding(vampire),b=binding(victim),curse=mp.__aetheriusSupernatural?.stateOf(vampire);
    if(!a?.characterId||!b?.characterId||a.creationPending||b.creationPending||a.characterId===b.characterId||curse?.curse!=='vampire'||!curse.grantId)return false;
    if(own&&(a!==own.a||b!==own.b||curse.grantId!==own.row.grantId))return false;
    if([vampire,victim].some(id=>participants.has(id)&&participants.get(id)!==own?.row.id))return false;
    // SkySocial's composite lock includes this feeding session. On revalidation
    // inspect its independent inventory journal instead, avoiding self-cancel.
    if([vampire,victim].some(id=>get(id,'aetheriusInvulnerableUntil')>now()||(own?social()?.journal?.locked?.has(id):social()?.isLocked?.(id))))return false;
    if([vampire,victim].some(id=>get(id,'skySocialInventoryLocked')===true||get(id,'aetheriusProfessionInventoryLocked')===true||globalThis.aetheriusProfessionWorld?.locked(id)||social()?.byTrader?.has(id)||social()?.pending?.has(id)||mp.__aetheriusWerewolf?.sessions?.has(id)||mp.__aetheriusVampireLord?.sessions?.has(id)))return false;
    if(!social()||social().canDamage(vampire,victim)!==true)return false;
    if(!policy.canPerform(a.characterId,'vampire_feed',{actorId:vampire,targetActorId:victim}).allowed||!policy.canPerform(b.characterId,'vampire_feed',{actorId:victim,targetActorId:vampire}).allowed)return false;
    if(mp.getActorCellOrWorld(vampire)!==mp.getActorCellOrWorld(victim))return false;
    const p=mp.getActorPos(vampire),q=mp.getActorPos(victim);
    // Início: 2 m. Drenagem já pareada: 3 m (tolera deslocamento da animação/rede).
    if(!Array.isArray(p)||!Array.isArray(q)||p.length!==3||q.length!==3||!p.every(Number.isFinite)||!q.every(Number.isFinite)||Math.hypot(...p.map((v,i)=>v-q[i]))>settings.radius*(own?1.5:1))return false;
    if(!own&&db.cooldowns[String(b.characterId)]>now())return false;
    if(mp.onSkySocialDamage?.(victim,vampire,0)===false)return false;
    return stats(victim).health>1&&!!mp.__aetheriusBloodReserve?.peek(vampire);
  }
  function clear(work, message) {
    live.delete(work.row.id);
    for (const id of [work.row.vampire, work.row.victim]) {
      if (participants.get(id) === work.row.id) participants.delete(id);
    }
    for (const [id, session] of [[work.row.vampire, work.a], [work.row.victim, work.b]]) {
      // Never clear a replacement character's presentation.
      try {
        if (binding(id) !== session) continue;
        mp.set(id, PRIVATE, null);
        if (id === work.row.vampire) mp.set(id, PUBLIC, null);
      } catch {}
      try { if (message && binding(id) === session) notice(id, message); } catch {}
    }
  }
  function cancel(work,reason='cancelled'){
    if(!work||!live.has(work.row.id))return false;
    if(work.row.phase==='SETTLING')return false;
    try{update({...work.row,phase:'CANCELLED',reason,finishedAt:now()});}catch(error){log.error?.('[feeding] cancelamento não gravado (boot cancelará sessão sem liquidação): '+error.message);}
    clear(work,'Alimentação interrompida.');return true;
  }
  function publish(work){
    if(work.row.phase!=='RUNNING')return;
    const value={id:work.row.id,sample:++sample,remainingMs:Math.max(0,work.end-mono()),phase:'RUNNING'};
    for(const id of [work.row.vampire,work.row.victim])mp.set(id,PRIVATE,{...value,role:id===work.row.vampire?'vampire':'victim'});
    mp.set(work.row.vampire,PUBLIC,{...value,vampire:work.row.vampire,victim:work.row.victim});
  }
  function run(work){
    if(!eligible(work.row.vampire,work.row.victim,work))return cancel(work,'eligibility_changed');
    work.row={...work.row,phase:'RUNNING',startedAt:now()};
    try{update(work.row);work.end=mono()+settings.durationMs;publish(work);return true;}
    catch(error){cancel(work,'presentation_or_journal_failed');return false;}
  }
  function start(vampire,victim,token){
    try{
      const interaction=social()?.interactions?.get(vampire);
      if(!interaction||interaction.id!==victim||interaction.token!==token||interaction.until<=now()||!eligible(vampire,victim))return false;
      for(const id of [vampire,victim]){
        const checked=headgear.check(id);
        if(!checked.ok){
          notice(vampire,checked.reason==='helmet'
            ?(id===vampire?'Retire seu elmo para beber sangue. Capuz é permitido.':'O alvo precisa retirar o elmo para você beber sangue. Capuz é permitido.')
            :'Não foi possível conferir a peça de cabeça. Retire-a e tente beber sangue novamente.');
          return false;
        }
      }
      const a=binding(vampire),b=binding(victim),grantId=mp.__aetheriusSupernatural.stateOf(vampire).grantId;
      const row={id:randomUUID(),phase:'RUNNING',vampire,victim,vampireCharacter:a.characterId,victimCharacter:b.characterId,grantId,createdAt:now()};
      update(row);const work={row,a,b,end:mono()+settings.durationMs};live.set(row.id,work);participants.set(vampire,row.id);participants.set(victim,row.id);social().interactions.delete(vampire);
      return run(work);
    }catch(error){log.error?.('[feeding] início recusado: '+error.message);return false;}
  }
  function interrupt(work, error) {
    const reason = String(error.message).slice(0, 200);
    finishInterrupted(work.row, reason);
    clear(work, 'Alimentação interrompida.');
    flushInterrupted();
    log.error?.('[feeding] alimentação interrompida: ' + work.row.id + ' (' + reason + ')');
    return false;
  }

  function markHealth(work, role, outcome) {
    work.row = { ...work.row, health: { ...work.row.health, [role]: outcome } };
  }

  function readHealth(work, role, actor, expected) {
    const observed = stats(actor);
    const confirmed = Math.abs(observed.health - expected) <= .01;
    markHealth(work, role, { state: confirmed ? 'confirmed' : 'unknown', observed });
    if (!confirmed) throw Error(role + '_health_readback');
  }

  function settle(work) {
    const { vampire, victim } = work.row;
    if (!eligible(vampire, victim, work)) return cancel(work, 'eligibility_changed');
    const a = stats(vampire), b = stats(victim), blood = mp.__aetheriusBloodReserve?.get(vampire);
    if (!blood) return cancel(work, 'blood_unavailable');
    const damage = Math.min(b.maximum * settings.victimFraction, b.health - 1);
    const heal = Math.min(settings.heal, a.maximum - a.health);
    const preparedAt = now();
    const row = {
      ...work.row, phase: 'SETTLING', preparedAt, cooldownUntil: preparedAt + settings.cooldownMs,
      before: { vampire: a, victim: b, blood: blood.blood },
      intended: { damage, heal, blood: settings.blood },
      health: { victim: { state: 'attempting' }, vampire: { state: 'not_attempted' } }
    };
    // A durable intent precedes the first native mutation.
    try {
      write({ ...db, sessions: { ...db.sessions, [row.id]: row },
        cooldowns: { ...db.cooldowns, [String(row.victimCharacter)]: row.cooldownUntil } });
    } catch { return cancel(work, 'settlement_prepare_failed'); }
    work.row = row;

    try {
      if (mp.onSkyDeathHit?.(victim, vampire) === false) {
        markHealth(work, 'victim', { state: 'not_attempted' });
        throw Error('damage_rejected');
      }
      const modify = (id, fn, amount) => mp.callPapyrusFunction('method', 'Actor', fn,
        { type: 'form', desc: mp.getDescFromId(id) }, ['health', amount]);
      modify(victim, 'DamageActorValue', damage);
      readHealth(work, 'victim', victim, b.health - damage);

      if (heal > 0) {
        // Preserve the victim readback and mark the vampire's intent before healing.
        const healing = { ...work.row, health: { ...work.row.health, vampire: { state: 'attempting' } } };
        update(healing);
        work.row = healing;
        modify(vampire, 'RestoreActorValue', heal);
      }
      readHealth(work, 'vampire', vampire, a.health + heal);
      if (!heal) markHealth(work, 'vampire', { ...work.row.health.vampire, state: 'not_needed' });
      update({ ...work.row, phase: 'CLOSED', finishedAt: now(), blood: 'live_commit_only',
        after: { victim: work.row.health.victim.observed, vampire: work.row.health.vampire.observed } });
    } catch (error) { return interrupt(work, error); }

    // Once HP is journaled and the session has ended, the reserve is the last
    // commit. A restart never grants blood from a closed row.
    clear(work);
    try {
      if (binding(vampire) !== work.a || mp.__aetheriusSupernatural?.stateOf(vampire)?.grantId !== row.grantId ||
          mp.__aetheriusBloodReserve?.add(vampire, settings.blood) !== true) {
        throw Error('blood_credit_failed');
      }
    } catch (error) { return interrupt(work, error); }

    try { mp.__aetheriusVeilVisuals?.recordFeeding?.(vampire, row.grantId); }
    catch (error) { log.warn?.('[feeding] aparência após crédito:', error.message); }
    mp.__aetheriusMapCorruption?.record(vampire, 'feeding', row.id);

    try {
      notice(victim, 'Minha cabeça está confusa... Há um vazio em minha memória. Não consigo me lembrar do que aconteceu nos últimos instantes.');
      notice(vampire, 'Você bebeu sangue.');
    } catch {}
    return true;
  }
  function tick(){
    flushInterrupted();
    for(const work of [...live.values()])try{
      if(!eligible(work.row.vampire,work.row.victim,work)){cancel(work,'session_invalid');continue;}
      if(mono()>=work.end){if(work.row.phase==='RUNNING')settle(work);else cancel(work,'timeout');}
      else publish(work);
    }catch(error){if(work.row.phase==='SETTLING')interrupt(work,error);else cancel(work,'tick_failed');}
  }
  const api={enabled:settings.enabled,start,busy,tick,
    onCharacterActive(id){cancel(live.get(participants.get(id)),'character_replaced');try{mp.set(id,PRIVATE,null);mp.set(id,PUBLIC,null);}catch{}},
    canOffer(a,b){try{return eligible(a,b);}catch{return false;}},
    cancel(id){return cancel(live.get(participants.get(id)));},
    view(id){const work=live.get(participants.get(id));return work&&binding(id)===(id===work.row.vampire?work.a:work.b)?{id:work.row.id,phase:work.row.phase,role:id===work.row.vampire?'vampire':'victim'}:null;},
    dispose(){if(api.timer)clearInterval(api.timer);for(const work of [...live.values()])cancel(work,'shutdown');},
  };
  mp.makeProperty(PRIVATE,{isVisibleByOwner:true,isVisibleByNeighbors:false,updateOwner:client.screen,updateNeighbor:''});
  mp.makeProperty(PUBLIC,{isVisibleByOwner:true,isVisibleByNeighbors:true,updateOwner:client.pair,updateNeighbor:client.pair});
  // Properties from an old runtime may persist on the actor; reset at installation.
  for(const id of get(0,'onlinePlayers')||[])try{mp.set(id,PRIVATE,null);mp.set(id,PUBLIC,null);}catch{}
  if(interval){api.timer=setInterval(tick,250);api.timer.unref?.();}
  mp.__aetheriusVampireFeeding=api;return api;
}
module.exports={install,config,PRIVATE,PUBLIC};
