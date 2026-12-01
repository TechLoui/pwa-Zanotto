import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const source=await fs.readFile(new URL('../public/assets/js/employee-tasks.js',import.meta.url),'utf8');
const handler=source.slice(source.indexOf("  window.addEventListener('zanotto:work-focus'"),source.indexOf('  // Keep the last verified cards'));
const invalidateSource=source.slice(source.indexOf('  const invalidatePhotos ='),source.indexOf('  const own ='));
const flush=async()=>{for(let i=0;i<3;i++)await new Promise(resolve=>setImmediate(resolve));};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};

test('photo previews survive a reconnect while signed URLs refresh once per generation',async()=>{
 const win=new EventTarget(),reads=[],cache=new Map(),needed=new Set(),pending=new Map();let renders=0;
 const context=vm.createContext({window:win,generation:0,verified:true,photoCache:cache,photoRefreshNeeded:needed,photoRefreshes:pending,
  find:()=>({id:'work',fotos:[{id:'photo',path:'private/photo'}]}),endpoint:()=> 'limpezas',encodeURIComponent,
  api:{get:path=>{const read=deferred();reads.push({path,...read});return read.promise;}},renderSources:()=>{renders++;}});
 vm.runInContext(handler,context);
 const focus=()=>win.dispatchEvent(new CustomEvent('zanotto:work-focus',{detail:{kind:'limpeza',id:'work'}}));
 focus();focus();assert.equal(reads.length,1);reads[0].resolve([{id:'photo',url:'https://fixture.test/signed-initial'}]);await flush();
 focus();assert.equal(reads.length,1);assert.equal(cache.get('limpeza:work')[0].url,'https://fixture.test/signed-initial');
 context.generation=1;needed.add('limpeza:work');focus();focus();assert.equal(reads.length,2);
 assert.equal(cache.get('limpeza:work')[0].url,'https://fixture.test/signed-initial','the existing preview stays readable during refresh');
 context.generation=2;needed.add('limpeza:work');focus();focus();assert.equal(reads.length,3);
 reads[2].resolve([{id:'photo',url:'https://fixture.test/signed-fresh'}]);await flush();
 reads[1].reject(Object.assign(new Error('Suspended read'),{code:'SESSION_READ_ABORTED'}));await flush();
 assert.equal(cache.get('limpeza:work')[0].url,'https://fixture.test/signed-fresh');assert.equal(needed.has('limpeza:work'),false);assert.equal(pending.size,0);assert.equal(renders,2);
 focus();assert.equal(reads.length,3);assert(reads.every(read=>read.path==='/limpezas/work/fotos'));
});

test('a photo mutation invalidates pending signed URLs without permitting an old result to overwrite the new list',async()=>{
 const win=new EventTarget(),reads=[],cache=new Map([['limpeza:work',[{id:'photo-old',url:'https://fixture.test/old'}]]]),needed=new Set(['limpeza:work']),pending=new Map();
 const context=vm.createContext({window:win,generation:1,verified:true,photoCache:cache,photoRefreshNeeded:needed,photoRefreshes:pending,
  find:()=>({id:'work',fotos:[{id:'photo-new',path:'private/new'}]}),endpoint:()=> 'limpezas',encodeURIComponent,
  api:{get:()=>{const read=deferred();reads.push(read);return read.promise;}},renderSources:()=>{}});
 vm.runInContext(invalidateSource+handler+'\nthis.invalidate=invalidatePhotos;',context);
 const focus=()=>win.dispatchEvent(new CustomEvent('zanotto:work-focus',{detail:{kind:'limpeza',id:'work'}}));
 focus();assert.equal(reads.length,1);context.invalidate('limpeza:work');focus();assert.equal(reads.length,2);
 reads[1].resolve([{id:'photo-new',url:'https://fixture.test/fresh'}]);await flush();
 reads[0].resolve([{id:'photo-old',url:'https://fixture.test/stale'}]);await flush();
 assert.equal(cache.get('limpeza:work')[0].id,'photo-new');assert.equal(pending.size,0);assert.equal(needed.size,0);
});
