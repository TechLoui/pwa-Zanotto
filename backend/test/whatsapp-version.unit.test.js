import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWhatsappVersionResolver} from '../src/services/whatsapp/web-version.js';
const current=[2,3000,1056699981];
const flush=async()=>{for(let i=0;i<6;i++)await Promise.resolve();};
function fixture(){
 let time=1000,sequence=0;const pending=new Map();
 const timers={setTimeout(fn,ms){const id=++sequence;pending.set(id,{fn,at:time+ms});return id;},clearTimeout:id=>pending.delete(id)};
 const resolve=createWhatsappVersionResolver({now:()=>time,timers});
 return{resolve,advance:async ms=>{time+=ms;for(const[id,item]of pending)if(item.at<=time){pending.delete(id);item.fn();}await flush();},pending};
}

test('all properties share one protocol lookup and a six-hour immutable cache',async()=>{
 const f=fixture();let calls=0,release;const source=async()=>{calls++;await new Promise(resolve=>release=resolve);return{isLatest:true,version:current};};
 const values=[f.resolve(source),f.resolve(source),f.resolve(source)];await flush();assert.equal(calls,1);release();const resolved=await Promise.all(values);assert.deepEqual(resolved[0],current);
 resolved[0][2]=0;assert.deepEqual(await f.resolve(source),current);assert.equal(calls,1);assert.equal(f.pending.size,0);
});

test('an unconfirmed bundled fallback is rejected and repeated attempts obey backoff',async()=>{
 const f=fixture();let calls=0;const source=async()=>{calls++;return{isLatest:false,version:[2,3000,1043857760],error:Error('private provider detail')};};
 await assert.rejects(f.resolve(source),error=>error.code==='WHATSAPP_VERSION_UNAVAILABLE'&&!error.message.includes('private'));
 await assert.rejects(f.resolve(source));assert.equal(calls,1);await f.advance(300001);await assert.rejects(f.resolve(source));assert.equal(calls,2);
});

test('a temporary lookup failure may reuse a recent confirmed version, while expired metadata is rejected',async()=>{
 const f=fixture();let calls=0,fail=false;const source=async()=>{calls++;if(fail)throw Error('network');return{isLatest:true,version:current};};
 await f.resolve(source);await f.advance(6*3600000+1);fail=true;assert.deepEqual(await f.resolve(source),current);assert.deepEqual(await f.resolve(source),current);assert.equal(calls,2);
 await f.advance(7*86400000+1);await assert.rejects(f.resolve(source),error=>error.code==='WHATSAPP_VERSION_UNAVAILABLE');
});

test('a hung version source is aborted and never leaves the shared lookup pending indefinitely',async()=>{
 const f=fixture();let signal;const source=async options=>{signal=options.signal;return new Promise(()=>{});};
 const rejection=assert.rejects(f.resolve(source),error=>error.code==='WHATSAPP_VERSION_UNAVAILABLE');await flush();await f.advance(8000);await rejection;assert.equal(signal.aborted,true);assert.equal(f.pending.size,0);
 await assert.rejects(f.resolve(source));await f.advance(300001);assert.deepEqual(await f.resolve(async()=>({isLatest:true,version:current})),current);
});

test('canceling one connection does not cancel another property sharing the same lookup',async()=>{
 const f=fixture(),cancel=new AbortController();let release,calls=0;const source=async()=>{calls++;await new Promise(resolve=>release=resolve);return{isLatest:true,version:current};};
 const abandoned=f.resolve(source,{signal:cancel.signal}),remaining=f.resolve(source);const rejection=assert.rejects(abandoned,error=>error.name==='AbortError');await flush();cancel.abort();await rejection;release();assert.deepEqual(await remaining,current);assert.equal(calls,1);
});

test('invalid protocol payloads cannot override the client configuration',async()=>{
 for(const version of [[2,3000,'1056699981'],[3,3000,1056699981],[2,3000,-1],[2,3000,NaN],[2,3000,1056699981,1]]){
  const f=fixture();await assert.rejects(f.resolve(async()=>({isLatest:true,version})),error=>error.code==='WHATSAPP_VERSION_UNAVAILABLE');
 }
});
