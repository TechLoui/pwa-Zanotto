import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUpcomingSnapshotRefresher, precisaAtualizarCheckins, diaBrasilia } from '../src/services/proximosCheckins.js';

const initialTime=Date.parse('2026-12-01T12:00:00Z');
const snapshot=(age=3600000)=>({completa:true,incluiPreReservas:true,inicio:'2026-12-01',fim:'2026-12-07',atualizadoEm:new Date(initialTime-age).toISOString(),quartos:{room:{data:'2026-12-01'}}});
function fixture({age=3600000,maxAwaitMs=5000}={}) {
 const state={now:initialTime,snapshot:snapshot(age),client:{budget:{}},integrationCalls:0,claims:0,reads:0,saves:0,failures:0,serial:0,held:false,release:null,throwRead:false};
 const make=()=>createUpcomingSnapshotRefresher({now:()=>state.now,maxAwaitMs,
  async integration(){state.integrationCalls++;return{client:state.client};},
  async claim(){state.claims++;if(state.nextAt>state.now)return{claimed:false,nextAt:state.nextAt,snapshot:state.snapshot};const token=++state.serial;state.nextAt=state.now+180000;return{claimed:true,token};},
  async read(_tenant,client){state.reads++;if(state.held)await new Promise(resolve=>state.release=resolve);if(state.throwRead)throw Error('No transport');return{completa:true,incluiPreReservas:true,quartos:{room:{data:'2026-12-01'}},inicio:diaBrasilia(state.now),fim:'2026-12-07',budget:client.budget};},
  async save(_tenant,result,lease){assert.equal(lease.token,state.serial);state.saves++;state.snapshot={...result,atualizadoEm:new Date(state.now).toISOString()};return state.snapshot;},
  async failed(){state.failures++;state.nextAt=state.now+180000;return state.snapshot;},
 });
 return{state,make,refresh:make()};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('fresh same-day snapshots need no integration lookup or PMS requests; local date rollover refreshes',async()=>{
 const f=fixture({age:1000});assert.equal(precisaAtualizarCheckins(f.state.snapshot,f.state.now),false);
 await f.refresh('tenant',[],f.state.snapshot);assert.equal(f.state.integrationCalls,0);assert.equal(f.state.reads,0);
 assert.equal(precisaAtualizarCheckins({...f.state.snapshot,incluiPreReservas:undefined},f.state.now),true);
 f.state.snapshot.inicio='2026-11-30';assert.equal(precisaAtualizarCheckins(f.state.snapshot,f.state.now),true);
 await f.refresh('tenant',[],f.state.snapshot);assert.equal(f.state.reads,1);
});

test('concurrent stale room maps share one confirmed-arrival scan and receive fresh metadata in the first response',async()=>{
 const f=fixture();f.state.held=true;
 const a=f.refresh('tenant',[],f.state.snapshot),b=f.refresh('tenant',[],f.state.snapshot);
 await tick();assert.equal(f.state.reads,1);assert.equal(f.state.claims,1);
 f.state.held=false;f.state.release();const [first,second]=await Promise.all([a,b]);assert.deepEqual(first,second);assert.equal(f.state.saves,1);
 await f.refresh('tenant',[],f.state.snapshot);assert.equal(f.state.reads,1);
 f.state.now+=900001;await f.refresh('tenant',[],f.state.snapshot);assert.equal(f.state.reads,2);
});

test('failed requests preserve a complete still-valid snapshot and persisted cooldown survives a new process controller',async()=>{
 const f=fixture();f.state.throwRead=true;const original=structuredClone(f.state.snapshot);
 assert.deepEqual(await f.refresh('tenant',[],f.state.snapshot),original);assert.equal(f.state.failures,1);
 await f.refresh('tenant',[],f.state.snapshot);assert.equal(f.state.reads,1);
 await f.make()('tenant',[],f.state.snapshot);assert.equal(f.state.reads,1,'persisted claim prevents retry after restart');
 f.state.now+=180001;f.state.throwRead=false;await f.refresh('tenant',[],f.state.snapshot);assert.equal(f.state.reads,2);assert.equal(f.state.saves,1);
});

test('expired cache is never made current by a transport failure',async()=>{
 const f=fixture({age:33*3600000});f.state.throwRead=true;const result=await f.refresh('tenant',[],f.state.snapshot);
 assert.equal(result.atualizadoEm,f.state.snapshot.atualizadoEm);assert.equal(Date.parse(result.atualizadoEm)<f.state.now-86400000,true);
});

test('inactive integration never claims or changes metadata',async()=>{
 let calls=0;const refresh=createUpcomingSnapshotRefresher({integration:async()=>null,claim:()=>calls++,now:()=>initialTime});
 const original=snapshot();assert.equal(await refresh('tenant',[],original),original);assert.equal(calls,0);
});

test('a five-second response budget can return safely while one shared scan continues and publishes its result',async()=>{
 const f=fixture({maxAwaitMs:5});f.state.held=true;const original=f.state.snapshot;
 const result=await f.refresh('tenant',[],original);assert.equal(result,original);assert.equal(f.state.reads,1);
 f.state.now+=6;const concurrent=await f.refresh('tenant',[],original);assert.equal(concurrent,original);assert.equal(f.state.reads,1);
 f.state.held=false;f.state.release();await tick();assert.equal(f.state.saves,1);assert.equal(f.state.snapshot.atualizadoEm,new Date(f.state.now).toISOString());
});

test('a superseded credential identity cannot publish an older in-flight scan',async()=>{
 const f=fixture();f.state.held=true;const old=f.refresh('tenant',[],f.state.snapshot);await tick();assert.equal(f.state.reads,1);
 f.state.client={budget:{}};await f.refresh('tenant',[],f.state.snapshot);assert.equal(f.state.reads,1,'persisted cooldown still applies to another identity');
 f.state.held=false;f.state.release();await old;assert.equal(f.state.saves,0,'old identity result ignored');
 f.state.now+=180001;await f.refresh('tenant',[],f.state.snapshot);assert.equal(f.state.reads,2);assert.equal(f.state.saves,1);
});

test('a caller holding an older initial document receives the latest completed shared scan',async()=>{
 const f=fixture(),old=structuredClone(f.state.snapshot);
 const updated=await f.refresh('tenant',[],old);
 assert.equal(updated.atualizadoEm,new Date(initialTime).toISOString());
 assert.deepEqual(await f.refresh('tenant',[],old),updated);
 assert.equal(f.state.reads,1);
});

test('a success cache does not hide a newer partial scan from another worker',async()=>{
 const f=fixture();await f.refresh('tenant',[],f.state.snapshot);
 const newer={...f.state.snapshot,completa:false,observadoEm:new Date(f.state.now+1).toISOString()};
 assert.equal((await f.refresh('tenant',[],newer)).completa,false);
});

test('midnight bypasses a previous-day success TTL while still respecting the persisted attempt cooldown',async()=>{
 const f=fixture();f.state.now=Date.parse('2026-12-01T02:59:00Z');f.state.snapshot={...f.state.snapshot,inicio:'2026-11-30',atualizadoEm:new Date(f.state.now-3600000).toISOString()};
 await f.refresh('tenant',[],f.state.snapshot);assert.equal(f.state.reads,1);
 f.state.now+=60001;await f.refresh('tenant',[],f.state.snapshot);assert.equal(f.state.reads,1,'midnight cannot bypass persisted three-minute cooldown');
 f.state.now+=120000;await f.refresh('tenant',[],f.state.snapshot);assert.equal(f.state.reads,2,'new local day refreshes before old success TTL expires');
});
