import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source=await fs.readFile(new URL('../public/assets/js/work-drafts.js',import.meta.url),'utf8');
const {createWorkDraftStore,newCaptureId}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const options={usuarioId:'maid-fixture',empresaId:'house-fixture',indexedDB:null};
test('a storage failure keeps a scoped in-memory photo and explicitly reports that it is not durable',async()=>{
 const store=createWorkDraftStore(options),blob=new Blob(['fixture'],{type:'image/jpeg'});
 const draft=await store.save('limpeza','work-memory',{blob});assert.match(draft.capturaId,/^[a-f0-9]{32}$/);assert.equal(draft.persistent,false);
 assert.equal((await store.read('limpeza','work-memory')).blob,blob);
 const otherUser=createWorkDraftStore({...options,usuarioId:'another'}),otherHouse=createWorkDraftStore({...options,empresaId:'another'});
 assert.equal(await otherUser.read('limpeza','work-memory'),null);assert.equal(await otherHouse.read('limpeza','work-memory'),null);assert.equal(await store.read('demanda','work-memory'),null);
 const next=await store.save('limpeza','work-memory',{blob,capturaId:draft.capturaId,state:'ready'});assert.equal(next.state,'ready');assert.equal(next.capturaId,draft.capturaId);
 await store.remove('limpeza','work-memory','0'.repeat(32));assert(await store.read('limpeza','work-memory'));
 await store.remove('limpeza','work-memory',draft.capturaId);assert.equal(await store.read('limpeza','work-memory'),null);
});
test('invalid work/capture/oversized data cannot be persisted',async()=>{
 assert.throws(()=>createWorkDraftStore({}),TypeError);const store=createWorkDraftStore(options);
 for(const value of [{blob:new Blob([])},{blob:new Blob(['x']),capturaId:'../photo'},{blob:new Blob(['x']),state:'uploaded'},{blob:new Blob([new Uint8Array(5*1024*1024+1)])}])await assert.rejects(store.save('limpeza','invalid',value),TypeError);
 await assert.rejects(store.read('other','invalid'),TypeError);assert.notEqual(newCaptureId(),newCaptureId());
});
