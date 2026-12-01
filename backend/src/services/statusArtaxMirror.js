/** Incoming housekeeping observations only. No room creation, tasks, or outgoing PMS writes. */
import { abrirEspera } from './esperaLimpeza.js';

export const STATUS_MIRROR_INTERVAL_MS = 30_000;
export const STATUS_MIRROR_RETRY_MS = 180_000;
const epoch = value => value?.toMillis?.() ?? (value instanceof Date ? value.getTime() : Date.parse(value || ''));

export function patchObservedRoomStatus(room, { status, revision, observedAt }) {
  if (!room || room.ativo === false || !['dirty','clean'].includes(status)) return { patch:null, reason:'ignored' };
  if (epoch(room.statusArtaxObservadoEm) > observedAt) return { patch:null, reason:'older' };
  const patch={statusArtax:status,statusArtaxObservadoEm:new Date(observedAt)};
  if ((room.limpezaRevisao||0)!==revision) return {patch,reason:'revision'};
  if (room.artaxPendenteLimpezaId) return {patch,reason:'protected'};
  if (room.limpezaAtivaId) {
    if (!['clean','dirty'].includes(room.statusArtax)||room.statusArtax===status) {
      if(room.statusArtaxDuranteServico&&room.statusArtaxDuranteServico.limpezaId!==room.limpezaAtivaId)patch.statusArtaxDuranteServico=null;
      return {patch,reason:'protected'};
    }
    patch.statusArtaxDuranteServico={limpezaId:room.limpezaAtivaId,status,observadoEm:new Date(observedAt)};
    patch.statusLimpeza=status==='dirty'?'sujo':'limpo';
    patch.esperaLimpeza=status==='dirty'?abrirEspera(room,'artax',observedAt):null;
    return {patch,reason:'changed'};
  }
  if(room.statusArtaxDuranteServico)patch.statusArtaxDuranteServico=null;
  if(room.statusLimpeza==='em_limpeza')return {patch,reason:'protected'};
  const next=status==='dirty'?'sujo':'limpo',changed=room.statusLimpeza!==next;
  patch.statusLimpeza=next;
  patch.esperaLimpeza=next==='sujo'?abrirEspera(room,'artax',observedAt):null;
  return {patch,reason:changed?'changed':'unchanged'};
}

/** One shared logical scan: a bounded maximum of three verified housekeeping pages. */
export async function readHousekeepingStatus(client, { maxPages=3 }={}) {
  const units=new Map();let totalPages=1,pages=0,ignored=0,complete=true;
  for(let page=1;page<=Math.min(totalPages,maxPages);page++) {
    const result=await (typeof client.getFresh==='function'?client.getFresh('/housekeeping',{page}):client.get('/housekeeping',{page}));
    const count=Number(result?.total_pages),current=Number(result?.current_page??page);
    if(!Number.isInteger(count)||count<0||count>50||current!==page||!result?.data||typeof result.data!=='object'||Array.isArray(result.data)) throw Error('Invalid housekeeping page');
    if(page===1) totalPages=count;
    else if(totalPages!==count) complete=false;
    pages++;
    for(const category of Object.values(result.data)) {
      if(!category||!Array.isArray(category.units)) throw Error('Invalid housekeeping units');
      for(const unit of category.units) {
        if(!unit||!['string','number'].includes(typeof unit.id)||!String(unit.id).trim()||String(unit.id).length>128) throw Error('Invalid housekeeping unit');
        if(!['dirty','clean'].includes(unit.status)){ignored++;continue;}
        const id=String(unit.id);
        if(units.has(id)&&units.get(id).status!==unit.status) throw Error('Conflicting housekeeping unit');
        units.set(id,{artaxId:id,status:unit.status});
      }
    }
    if(totalPages===0&&units.size) throw Error('Invalid empty housekeeping page');
  }
  return{units:[...units.values()],pages,totalPages,complete:complete&&totalPages<=maxPages,ignored};
}

/** Backend ticks and all subscribers share one persisted per-property claim. */
export function createSharedStatusMirror({ integration,claim,capture,read=readHousekeepingStatus,apply,failed,
  now=Date.now,intervalMs=STATUS_MIRROR_INTERVAL_MS,retryMs=STATUS_MIRROR_RETRY_MS,maxAwaitMs=5000,maxTenants=100 }={}) {
  const entries=new Map();
  const pendingResult=()=>({success:false,pending:true,changed:0,complete:false});
  async function wait(entry,awaitCompletion) {
    if(awaitCompletion)return entry.pending;
    const remaining=Math.max(0,maxAwaitMs-(now()-entry.started));if(!remaining)return pendingResult();
    let timer;
    try{return await Promise.race([entry.pending,new Promise(resolve=>{timer=setTimeout(()=>resolve(pendingResult()),remaining);})]);}
    finally{clearTimeout(timer);}
  }
  return async function refresh(empresaId,{awaitCompletion=false}={}) {
    let configured;
    try{configured=await integration(empresaId);}catch{return{success:false,changed:0,complete:false,error:'Integração indisponível.'};}
    if(!configured?.client)return{success:false,inactive:true,changed:0,complete:false};
    const identity=configured.client.budget||configured.client,time=now();let entry=entries.get(empresaId);
    if(entry?.identity===identity&&entry.pending)return wait(entry,awaitCompletion);
    if(entry?.identity===identity&&entry.until>time)return{...entry.result,reused:true};
    if(entries.size>=maxTenants&&!entries.has(empresaId))entries.delete(entries.keys().next().value);
    entry={identity,started:time,until:0,result:null,pending:null};entries.set(empresaId,entry);
    entry.pending=(async()=>{
      let lease;
      try{
        lease=await claim(empresaId,{now:time,intervalMs,retryMs,integration:configured});
        if(!lease.claimed){entry.until=lease.nextAt||time+intervalMs;entry.result={...lease.result,reused:true};return entry.result;}
        const observed=await capture(empresaId);
        const remote=await read(configured.client);
        if(entries.get(empresaId)!==entry)return{success:false,ignored:true,changed:0,complete:false};
        entry.result=await apply(empresaId,observed,remote,lease,now(),intervalMs);
        entry.until=now()+(entry.result?.success===true||entry.result?.ignored===true?intervalMs:retryMs);
        return entry.result;
      }catch{
        entry.until=now()+retryMs;
        entry.result={success:false,changed:0,complete:false,error:'Não foi possível atualizar os status do Artax.'};
        if(lease?.claimed&&entries.get(empresaId)===entry){try{entry.result=await failed(empresaId,lease,now(),retryMs)||entry.result;}catch{/* Keep the bounded in-memory backoff. */}}
        return entry.result;
      }
    })().finally(()=>{entry.pending=null;});
    return wait(entry,awaitCompletion);
  };
}
