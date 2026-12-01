import {test} from 'node:test';
import assert from 'node:assert/strict';
import {patchObservedRoomStatus,readHousekeepingStatus,createSharedStatusMirror} from '../src/services/statusArtaxMirror.js';
const time=Date.parse('2026-12-01T12:00:00Z');
const room={ativo:true,statusLimpeza:'limpo',statusArtax:'clean',limpezaRevisao:5,limpezaAtivaId:null,artaxPendenteLimpezaId:null};

test('new external dirty after a completed cleaning becomes dirty when its new local revision was captured',()=>{
 const observed=patchObservedRoomStatus(room,{status:'dirty',revision:5,observedAt:time});
 assert.equal(observed.reason,'changed');assert.equal(observed.patch.statusLimpeza,'sujo');assert.equal(observed.patch.esperaLimpeza.origem,'artax');
 assert.equal(observed.patch.esperaLimpeza.desde,new Date(time).toISOString());
 const closed=patchObservedRoomStatus({...room,statusLimpeza:'sujo',esperaLimpeza:{desde:'2026-12-01T11:00:00Z'}},{status:'clean',revision:5,observedAt:time});
 assert.equal(closed.patch.statusLimpeza,'limpo');assert.equal(closed.patch.esperaLimpeza,null);
});

test('old observations, pending intents and unchanged active states preserve local execution state',()=>{
 assert.equal(patchObservedRoomStatus(room,{status:'dirty',revision:4,observedAt:time}).patch.statusLimpeza,undefined);
 for(const protectedRoom of [{...room,limpezaAtivaId:'task'},{...room,artaxPendenteLimpezaId:'pending'},{...room,statusLimpeza:'em_limpeza'}]){
  const observation=patchObservedRoomStatus(protectedRoom,{status:'clean',revision:5,observedAt:time});
  assert.equal(observation.reason,'protected');assert.equal(observation.patch.statusLimpeza,undefined);assert.equal(observation.patch.statusArtax,'clean');
 }
 assert.equal(patchObservedRoomStatus({...room,statusArtaxObservadoEm:new Date(time+1)},{status:'dirty',revision:5,observedAt:time}).patch,null);
});

test('a GET started before an outbound ACK cannot overwrite its newer remote baseline or create a false active-service transition',()=>{
 const acknowledged={...room,statusArtax:'dirty',statusLimpeza:'em_limpeza',limpezaAtivaId:'running',limpezaRevisao:6,
  statusArtaxObservadoEm:{toMillis:()=>time+2000}};
 const stale=patchObservedRoomStatus(acknowledged,{status:'clean',revision:5,observedAt:time+1000});
 assert.deepEqual(stale,{patch:null,reason:'older'});
 const fresh=patchObservedRoomStatus(acknowledged,{status:'clean',revision:6,observedAt:time+3000});
 assert.equal(fresh.reason,'changed');assert.equal(fresh.patch.statusArtax,'clean');
 assert.equal(fresh.patch.statusArtaxDuranteServico.limpezaId,'running');
});

test('unchanged remote dirty preserves Limpando, while a new external transition updates the room without editing its task',()=>{
 const running={...room,statusArtax:'dirty',statusLimpeza:'em_limpeza',limpezaAtivaId:'running'};
 const same=patchObservedRoomStatus(running,{status:'dirty',revision:5,observedAt:time});
 assert.equal(same.patch.statusLimpeza,undefined);assert.equal(same.patch.statusArtaxDuranteServico,undefined);
 const clean=patchObservedRoomStatus(running,{status:'clean',revision:5,observedAt:time});
 assert.equal(clean.patch.statusLimpeza,'limpo');assert.deepEqual(clean.patch.statusArtaxDuranteServico,{limpezaId:'running',status:'clean',observadoEm:new Date(time)});
 const updated={...running,...clean.patch};
 const repeated=patchObservedRoomStatus(updated,{status:'clean',revision:5,observedAt:time+1000});
 assert.equal(repeated.patch.statusLimpeza,undefined);assert.equal(repeated.patch.statusArtaxDuranteServico,undefined);
 const dirtyAgain=patchObservedRoomStatus(updated,{status:'dirty',revision:5,observedAt:time+2000});
 assert.equal(dirtyAgain.patch.statusLimpeza,'sujo');assert.equal(dirtyAgain.patch.statusArtaxDuranteServico.status,'dirty');
 assert.equal(dirtyAgain.patch.limpezaAtivaId,undefined);
 const stale=patchObservedRoomStatus(running,{status:'clean',revision:4,observedAt:time});
 assert.equal(stale.patch.statusArtaxDuranteServico,undefined);assert.equal(stale.patch.statusLimpeza,undefined);
});

test('external changes on queued work use the same marker and finished work clears it',()=>{
 const pending={...room,statusArtax:'dirty',statusLimpeza:'sujo',limpezaAtivaId:'queued'};
 const clean=patchObservedRoomStatus(pending,{status:'clean',revision:5,observedAt:time});
 assert.equal(clean.patch.statusLimpeza,'limpo');assert.equal(clean.patch.statusArtaxDuranteServico.limpezaId,'queued');
 const finished=patchObservedRoomStatus({...pending,...clean.patch,limpezaAtivaId:null},{status:'clean',revision:5,observedAt:time+1});
 assert.equal(finished.patch.statusArtaxDuranteServico,null);
 const outbox=patchObservedRoomStatus({...pending,artaxPendenteLimpezaId:'intent'},{status:'clean',revision:5,observedAt:time});
 assert.equal(outbox.patch.statusArtaxDuranteServico,undefined);assert.equal(outbox.patch.statusLimpeza,undefined);
});

test('a legacy active service without an Artax baseline establishes metadata before detecting an external change',()=>{
 const legacy={...room,statusArtax:null,statusLimpeza:'em_limpeza',limpezaAtivaId:'legacy-running'};
 const baseline=patchObservedRoomStatus(legacy,{status:'dirty',revision:5,observedAt:time});
 assert.equal(baseline.patch.statusArtax,'dirty');assert.equal(baseline.patch.statusLimpeza,undefined);assert.equal(baseline.patch.statusArtaxDuranteServico,undefined);
 const changed=patchObservedRoomStatus({...legacy,...baseline.patch},{status:'clean',revision:5,observedAt:time+1000});
 assert.equal(changed.patch.statusLimpeza,'limpo');assert.equal(changed.patch.statusArtaxDuranteServico.limpezaId,'legacy-running');
});

test('housekeeping logical scan uses both actual pages, fresh GET only, and retains no room identity except id/status',async()=>{
 const calls=[];const client={async getFresh(path,query){calls.push({path,query});return{current_page:query.page,total_pages:2,data:{1:{units:[{id:query.page,status:query.page===1?'dirty':'clean',name:'Private discarded field'}]}}};},get(){throw Error('Cached reads forbidden');}};
 const result=await readHousekeepingStatus(client);assert.equal(result.complete,true);assert.equal(result.pages,2);
 assert.deepEqual(result.units,[{artaxId:'1',status:'dirty'},{artaxId:'2',status:'clean'}]);assert(!JSON.stringify(result).includes('Private'));assert.equal(calls.length,2);
});

test('housekeeping scan caps at three pages and never infers status for absent or malformed units',async()=>{
 let calls=0;const client={async getFresh(_path,query){calls++;return{current_page:query.page,total_pages:5,data:{1:{units:[{id:query.page,status:'dirty'}]}}};}};
 const result=await readHousekeepingStatus(client);assert.equal(calls,3);assert.equal(result.complete,false);assert.equal(result.units.length,3);
 await assert.rejects(readHousekeepingStatus({getFresh:async()=>({total_pages:1,data:{1:{units:[{id:1,status:'dirty'},{id:1,status:'clean'}]}}})}));
 const unknown=await readHousekeepingStatus({getFresh:async()=>({total_pages:1,data:{1:{units:[{id:1,status:'unknown'}]}}})});assert.equal(unknown.ignored,1);assert.equal(unknown.units.length,0);
});

test('shared continuous ticks and manual views obey one per-property interval and persisted failure backoff',async()=>{
 let now=time,reads=0,claims=0,source={budget:{}},hold=true,release,fail=false,nextAt=0;
 const factory=()=>createSharedStatusMirror({now:()=>now,integration:async()=>({client:source}),claim:async()=>{claims++;if(nextAt>now)return{claimed:false,nextAt,result:{success:true,changed:0,complete:true}};nextAt=now+30000;return{claimed:true};},capture:async()=>[],read:async()=>{reads++;if(hold)await new Promise(resolve=>release=resolve);if(fail)throw Error('source failure');return{complete:true};},apply:async()=>({success:true,changed:1,complete:true}),failed:async()=>{nextAt=now+180000;return{success:false,changed:0,complete:false};}});
 const refresh=factory(),a=refresh('tenant'),b=refresh('tenant');await new Promise(resolve=>setImmediate(resolve));assert.equal(reads,1);assert.equal(claims,1);
 hold=false;release();assert.deepEqual(await a,await b);await refresh('tenant');assert.equal(reads,1);
 now+=30001;fail=true;await refresh('tenant');assert.equal(reads,2);
 await refresh('tenant');await factory()('tenant');assert.equal(reads,2,'restart cannot bypass persisted cooldown');
 now+=180001;fail=false;await refresh('tenant');assert.equal(reads,3);
});

test('web requests keep a bounded wait while the daemon awaits the same complete scan before its next interval',async()=>{
 let now=time,reads=0,claims=0,release,hold=true,backgroundSettled=false;
 const client={budget:{}};
 const refresh=createSharedStatusMirror({now:()=>now,maxAwaitMs:0,integration:async()=>({client}),
  claim:async()=>{claims++;return{claimed:true};},capture:async()=>[],
  read:async()=>{reads++;if(hold)await new Promise(resolve=>release=resolve);return{complete:true};},
  apply:async()=>({success:true,complete:true,changed:1}),failed:async()=>({success:false,complete:false,changed:0})});
 assert.equal((await refresh('tenant')).pending,true);
 const background=refresh('tenant',{awaitCompletion:true}).then(value=>{backgroundSettled=true;return value;});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reads,1);assert.equal(claims,1);assert.equal(backgroundSettled,false);
 now+=7300;hold=false;release();
 assert.equal((await background).success,true);assert.equal(backgroundSettled,true);
 now+=30000;
 assert.equal((await refresh('tenant',{awaitCompletion:true})).success,true);
 assert.equal(reads,2,'the next daemon interval starts a scan instead of wasting a tick on the prior scan cooldown');
 assert.equal(claims,2);
});
