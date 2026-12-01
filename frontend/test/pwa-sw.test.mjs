import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {createHash,webcrypto} from 'node:crypto';
const source=await fs.readFile(new URL('../public/sw.js',import.meta.url),'utf8');
const origin='https://pwa.fixture.test',version='b'.repeat(64);
const flush=async()=>{for(let i=0;i<3;i++)await new Promise(resolve=>setImmediate(resolve));};
function harness({clientIds=['a','b'],networkBody='fresh asset'}={}){
 const listeners=new Map(),stores=new Map(),timers=new Map(),calls={skip:0,claim:0,network:0,precache:[]};let sequence=0;
 const clients=clientIds.map(id=>({id,url:origin+'/demandas',messages:[],postMessage(data){this.messages.push(data);}}));
 const key=request=>new URL(typeof request==='string'?request:request.url,origin).href;
 function response(body){const value=new Response(body);Object.defineProperty(value,'type',{value:'basic'});return value;}
 const cacheStorage={
  keys:async()=>[...stores.keys()],delete:async name=>stores.delete(name),
  async open(name){if(!stores.has(name))stores.set(name,new Map());const store=stores.get(name);return{
   match:async request=>store.get(key(request))?.clone(),delete:async request=>store.delete(key(request)),
   put:async(request,value)=>store.set(key(request),value.clone()),
   async addAll(requests){calls.precache.push(...requests);for(const request of requests)store.set(key(request),response('fixture precache'));},
  };},
 };
 const self={location:{origin},crypto:{subtle:webcrypto.subtle,randomUUID:()=>`probe-${++sequence}`},
  addEventListener:(type,handler)=>listeners.set(type,handler),skipWaiting:async()=>{calls.skip++;},
  clients:{matchAll:async()=>clients,claim:async()=>{calls.claim++;}}};
 const context=vm.createContext({self,location:self.location,caches:cacheStorage,URL,Uint8Array,
  Request:class extends Request{constructor(url,options){super(new URL(url,origin),options);}},
  fetch:async()=>{calls.network++;return response(networkBody);},
  setTimeout:(callback,delay)=>{const id=++sequence;timers.set(id,{callback,delay});return id;},clearTimeout:id=>timers.delete(id),
 });
 vm.runInContext(source.replace('__ZANOTTO_RELEASE__',version),context);
 function dispatch(type,extra={}){const pending=[];let result;listeners.get(type)({...extra,waitUntil:value=>pending.push(value),respondWith:value=>{result=value;}});return{done:Promise.all(pending),response:result};}
 const message=(data,from=clients[0])=>dispatch('message',{data,source:from}).done;
 return{calls,clients,stores,timers,cacheStorage,response,dispatch,message,
  reply(client,data,safe=true){return message({...data,type:'ZANOTTO_UPDATE_SAFETY_REPLY',safe},client);},
  expire(){for(const[id,timer]of [...timers]){timers.delete(id);timer.callback();}},
 };
}

test('installation prepares only public branding and does not force an update over an open page',async()=>{
 const h=harness();await h.dispatch('install').done;assert.equal(h.calls.skip,0);assert(h.calls.precache.every(request=>request.cache==='reload'));assert(!h.calls.precache.some(request=>/\.mp4|\/api\//.test(request.url)));
});

test('every same-origin page must confirm safety before the waiting worker activates',async()=>{
 const h=harness(),pending=h.message({type:'ZANOTTO_ACTIVATE_UPDATE',version});await flush();
 const probe=h.clients[0].messages[0];assert.equal(probe.type,'ZANOTTO_UPDATE_SAFETY');assert.equal(h.calls.skip,0);
 await h.reply(h.clients[0],probe);assert.equal(h.calls.skip,0);await h.reply(h.clients[1],probe);await pending;assert.equal(h.calls.skip,1);
});

test('a busy or unresponsive page defers activation, and a later safe retry can finish',async()=>{
 const h=harness(),pending=h.message({type:'ZANOTTO_ACTIVATE_UPDATE',version});await flush();const probe=h.clients[0].messages[0];
 await h.reply(h.clients[1],probe,false);await pending;assert.equal(h.calls.skip,0);assert(h.clients[0].messages.some(item=>item.type==='ZANOTTO_UPDATE_DEFERRED'));
 const retry=h.message({type:'ZANOTTO_ACTIVATE_UPDATE',version});await flush();const next=h.clients[0].messages.at(-1);
 await h.reply(h.clients[0],next);h.expire();await retry;assert.equal(h.calls.skip,0);
 const final=h.message({type:'ZANOTTO_ACTIVATE_UPDATE',version});await flush();const ready=h.clients[0].messages.at(-1);
 await h.reply(h.clients[0],ready);await h.reply(h.clients[1],ready);await final;assert.equal(h.calls.skip,1);
});

test('wrong releases, foreign sources and forged or duplicate safety replies cannot authorize activation',async()=>{
 const h=harness();await h.message({type:'ZANOTTO_ACTIVATE_UPDATE',version:'c'.repeat(64)});assert.equal(h.clients[0].messages.length,0);
 await h.message({type:'ZANOTTO_ACTIVATE_UPDATE',version},{id:'foreign',url:'https://other.fixture.test/',postMessage(){}});assert.equal(h.clients[0].messages.length,0);
 const pending=h.message({type:'ZANOTTO_ACTIVATE_UPDATE',version});await flush();const probe=h.clients[0].messages[0];
 await h.reply({id:'unknown',url:origin+'/'},probe);await h.reply(h.clients[0],{...probe,requestId:'forged'});await h.reply(h.clients[0],{...probe,version:'d'.repeat(64)});assert.equal(h.calls.skip,0);
 await h.reply(h.clients[0],probe);await h.reply(h.clients[0],probe);assert.equal(h.calls.skip,0);await h.reply(h.clients[1],probe);await pending;assert.equal(h.calls.skip,1);
});

test('activation retains two prepared releases and a previous legacy cache without touching authentication storage',async()=>{
 const h=harness();for(const name of ['unrelated-cache','camareira-old','zanotto-static-v42','zanotto-static-v50','zanotto-static-v51',...['b','a','c'].map(id=>'zanotto-release-'+id.repeat(64))])await h.cacheStorage.open(name);
 await h.dispatch('activate').done;assert.equal(h.calls.claim,1);assert(h.stores.has('unrelated-cache'));assert(h.stores.has('zanotto-static-v50'));assert(h.stores.has('zanotto-static-v51'));assert(!h.stores.has('zanotto-static-v42'));assert(!h.stores.has('camareira-old'));assert(!h.stores.has('zanotto-release-'+'a'.repeat(64)));assert(h.stores.has('zanotto-release-'+'b'.repeat(64)));assert(h.stores.has('zanotto-release-'+'c'.repeat(64)));
});

test('APIs, credentials, private pages, version checks and camera/video requests bypass asset caching',()=>{
 const h=harness();for(const request of [new Request(origin+'/api/quartos'),new Request(origin+'/demandas'),new Request(origin+'/app-version.json'),new Request(origin+'/assets/x.js',{headers:{Authorization:'Bearer fixture'}}),new Request(origin+'/assets/x.js',{cache:'no-store'}),new Request(origin+'/assets/x.js',{cache:'reload'}),new Request(origin+'/assets/intro.mp4'),new Request(origin+'/assets/x.mp3',{headers:{Range:'bytes=0-20'}}),new Request(origin+'/assets/x.js',{method:'POST'}),new Request('https://other.fixture.test/assets/x.js')])assert.equal(h.dispatch('fetch',{request}).response,undefined);
 assert.equal(h.calls.network,0);
});

test('prepared content-addressed bytes win over poisoned legacy cache and avoid repeated network reads',async()=>{
 const body='valid release bytes',hash=createHash('sha256').update(body).digest('hex').slice(0,12),request=new Request(origin+'/assets/app.js?v='+hash),h=harness({networkBody:body});
 await(await h.cacheStorage.open('zanotto-static-v50')).put(request,h.response('broken upload'));
 await(await h.cacheStorage.open('zanotto-release-'+version)).put(request,h.response(body));
 assert.equal(await(await h.dispatch('fetch',{request}).response).text(),body);assert.equal(h.calls.network,0);
 await h.cacheStorage.delete('zanotto-release-'+version);
 assert.equal(await(await h.dispatch('fetch',{request}).response).text(),body);assert.equal(h.calls.network,1);
 assert.equal(await(await h.dispatch('fetch',{request}).response).text(),body);assert.equal(h.calls.network,1);
});
