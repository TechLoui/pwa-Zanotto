import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOperationSync} from '../src/services/operationSync.js';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(overrides={}){
  const state={status:[],arrivals:[],timers:new Map(),errors:0,next:0};
  const controller=createOperationSync({refreshStatus:async id=>state.status.push(id),refreshArrivals:async id=>state.arrivals.push(id),
    setTimer:fn=>{const id=++state.next;state.timers.set(id,fn);return id;},clearTimer:id=>state.timers.delete(id),onError:()=>state.errors++,...overrides});
  const tick=async()=>{const timers=[...state.timers.values()];state.timers.clear();for(const timer of timers)await timer();await flush();};
  return{state,controller,tick};
}
test('one property scan is shared and continues without any panel subscribers',async()=>{
  const f=fixture();f.controller.start('house');f.controller.start('house');await flush();
  assert.deepEqual(f.state.status,['house']);assert.deepEqual(f.state.arrivals,['house']);assert.equal(f.state.timers.size,1);
  await f.tick();assert.deepEqual(f.state.status,['house','house']);assert.equal(f.state.timers.size,1);f.controller.close();assert.equal(f.state.timers.size,0);
});
test('different properties are independent and inactive integration stops its future scans',async()=>{
  const f=fixture();f.controller.start('one');f.controller.start('two');await flush();f.controller.stop('one');await f.tick();
  assert.deepEqual(f.state.status,['one','two','two']);f.controller.close();assert.equal(f.state.timers.size,0);
});
test('a source failure does not stop arrival refresh or schedule duplicate work',async()=>{
  const f=fixture({refreshStatus:async()=>{throw Error('simulated');}});f.controller.start('house');await flush();assert.equal(f.state.errors,1);assert.deepEqual(f.state.arrivals,['house']);
  await f.tick();assert.equal(f.state.errors,2);assert.deepEqual(f.state.arrivals,['house','house']);f.controller.close();
});
test('stop and resume during one pending scan share the same in-flight work',async()=>{
  let release,calls=0;const f=fixture({refreshStatus:async()=>{calls++;await new Promise(resolve=>release=resolve);}});
  f.controller.start('house');await flush();f.controller.stop('house');f.controller.start('house');await flush();assert.equal(calls,1);
  release();await flush();assert.equal(f.state.timers.size,1);f.controller.close();
});

test('shared occupancy refresh runs without panels and one failure cannot stop other readers',async()=>{
  const calls=[],f=fixture({refreshOccupancy:async id=>{calls.push(id);throw Error('fixture only');}});
  f.controller.start('house');await flush();assert.deepEqual(calls,['house']);assert.deepEqual(f.state.status,['house']);assert.equal(f.state.errors,1);
  await f.tick();assert.deepEqual(calls,['house','house']);assert.equal(f.state.errors,2);f.controller.close();
});
