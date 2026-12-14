// Isolated frontend release checks: no Firebase, Artax or real service worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {createHash,webcrypto} from 'node:crypto';
const source=await fs.readFile(new URL('../public/assets/js/pwa-update.js',import.meta.url),'utf8');
const A='a'.repeat(64),B='b'.repeat(64),C='c'.repeat(64),origin='https://local.test';
const flush=async()=>{for(let i=0;i<3;i++)await new Promise(resolve=>setImmediate(resolve));};
class Target{
 constructor(){this.listeners=new Map();}
 addEventListener(type,fn){const list=this.listeners.get(type)||[];list.push(fn);this.listeners.set(type,list);}
 removeEventListener(type,fn){this.listeners.set(type,(this.listeners.get(type)||[]).filter(item=>item!==fn));}
 dispatchEvent(event){if(!event.target)event.target=this;for(const fn of [...(this.listeners.get(event.type)||[])])fn.call(this,event);return true;}
}
class FakeEvent{constructor(type,options={}){this.type=type;Object.assign(this,options);}}
function release(version,text='window.fixture=true;',path='/assets/js/example.js'){
 const sha256=createHash('sha256').update(text).digest('hex');return{schema:1,version,assets:[{url:path+'?v='+sha256.slice(0,12),sha256}],text};
}
async function harness({version=A,remote=release(A),waiting=false,hidden=false,online=true,session=new Map(),storageBlocked=false,initialClass=[],cacheFailure=false}={}){
 const win=new Target(),doc=new Target(),workers=new Target(),classes=new Set(initialClass),timers=new Map(),cacheMaps=new Map(),calls=[],messages=[],states=[];
 let readyResolve;const firstReady=new Promise(resolve=>{readyResolve=resolve;});
 let now=1800000000000,sequence=0,reloads=0,updates=0,current=remote,badAsset=false,holdMetadata=null,observer;
 const body={inert:false,classList:{contains:value=>classes.has(value)}};doc.body=body;doc.hidden=hidden;doc.login=null;doc.blocked=false;
 doc.querySelector=selector=>selector==='#form-login'?doc.login:
  selector.includes('#active-work-surface')&&(doc.blocked||doc.recovery&&selector.includes('#session-recovery:not([hidden])')||doc.workspaceInert&&selector.includes('.app-workspace[inert]'))?{}:null;
 const worker=new Target();worker.state='activated';worker.scriptURL=origin+'/sw.js';worker.postMessage=data=>messages.push({source:'active',...data});
 const candidate=new Target();candidate.state='installed';candidate.scriptURL=origin+'/sw.js';candidate.postMessage=data=>messages.push({source:'waiting',...data});
 const reg=new Target();reg.active=worker;reg.waiting=waiting?candidate:null;reg.installing=null;reg.update=async()=>{updates++;};workers.controller=worker;workers.getRegistration=async()=>reg;
 const storage={getItem:key=>{if(storageBlocked)throw Error('blocked');return session.get(key)||null;},setItem:(key,value)=>{if(storageBlocked)throw Error('blocked');session.set(key,String(value));}};
 const caches={async keys(){return[...cacheMaps.keys()];},async open(name){if(cacheFailure)throw Error('quota');if(!cacheMaps.has(name))cacheMaps.set(name,new Map());const map=cacheMaps.get(name);return{async match(url){return map.get(String(url))?.clone();},async put(url,response){map.set(String(url),response.clone());},async delete(url){return map.delete(String(url));}};}};
 const network=async(url,options)=>{
  calls.push({url:String(url),options});assert.equal(options.credentials,'omit');assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');const parsed=new URL(url);
  assert.equal(parsed.origin,origin,'No connected API, Firebase or PMS requests');
  if(parsed.pathname==='/app-version.json'){if(holdMetadata)await holdMetadata;return new Response(JSON.stringify(current),{headers:{'Content-Type':'application/json'}});}
  assert.match(parsed.pathname,/^\/assets\//);assert(parsed.searchParams.has('__zanotto_update'),'Legacy worker bypass is required');
  const item=current.assets.find(asset=>new URL(asset.url,origin).pathname===parsed.pathname);assert(item);
  return new Response(badAsset?'stale-corrupted-candidate':current.text,{headers:{'Content-Type':'text/javascript','Vary':'Accept-Encoding','Content-Encoding':'gzip'}});
 };
 const timeout=(fn,delay=0)=>{const id=++sequence;timers.set(id,{fn,at:now+Number(delay)});return id;};
 class ClockDate extends Date{static now(){return now;}}
 class Observer{constructor(cb){this.cb=cb;observer=this;}observe(){}disconnect(){this.disconnected=true;}}
 Object.assign(win,{APP_CONFIG:{frontendVersion:version},isSecureContext:true,navigator:{serviceWorker:workers,onLine:online},location:{origin,reload(){reloads++;}},document:doc});
 const context=vm.createContext({window:win,document:doc,navigator:win.navigator,location:win.location,sessionStorage:storage,EventTarget:Target,CustomEvent:FakeEvent,MutationObserver:Observer,
  setTimeout:timeout,clearTimeout:id=>timers.delete(id),fetch:network,caches,crypto:webcrypto,URL,Response,Headers,TextDecoder,Uint8Array,AbortController,Date:ClockDate,console});
 new vm.Script(source,{filename:'pwa-update.js'}).runInContext(context);
 const advance=async amount=>{const end=now+amount;for(;;){const item=[...timers.entries()].filter(([,value])=>value.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!item)break;now=item[1].at;timers.delete(item[0]);item[1].fn();await flush();}now=end;await flush();};
 win.addEventListener('zanotto:pwa-update-state',event=>{states.push(event.detail);if(event.detail.state==='ready')readyResolve();});
 return{win,doc,workers,reg,worker,candidate,classes,calls,messages,states,session,timers,cacheMaps,context,controller:win.__zanottoPwaUpdate,advance,
  whenReady:()=>firstReady,reloads:()=>reloads,updates:()=>updates,setRemote:value=>{current=value;},bad:value=>{badAsset=value;},hold:value=>{holdMetadata=value;},observer:()=>observer,
  async check(){await win.__zanottoPwaUpdate.check();await advance(0);},
  event(target,type,props={}){target.dispatchEvent(new FakeEvent(type,props));},
  activate(){reg.waiting=null;candidate.state='activated';workers.controller=candidate;workers.dispatchEvent(new FakeEvent('controllerchange'));},
  destroy(){win.__zanottoPwaUpdate.destroy();},
 };
}

test('the same installed release checks only its small public metadata and coalesces focus/resume checks',async()=>{
 const h=await harness();try{await h.check();assert.equal(h.calls.length,1);assert.equal(h.updates(),1);assert.equal(h.reloads(),0);
  for(const type of['focus','pageshow','online','zanotto:resume'])h.event(h.win,type);await h.check();assert.equal(h.calls.length,1);
  await h.advance(60001);await h.check();assert.equal(h.calls.length,2);assert.equal(h.updates(),2);assert.equal(h.cacheMaps.size,0);
 }finally{h.destroy();}
});

test('changed assets are hash-checked, cached canonically and activated once; controller change reloads only the old document',async()=>{
 const next=release(B),h=await harness({remote:next,waiting:true});try{await h.check();assert.equal(h.controller.state.ready,true);assert.equal(h.messages.filter(item=>item.type==='ZANOTTO_ACTIVATE_UPDATE').length,1);assert.equal(h.reloads(),0);
  const map=h.cacheMaps.get('zanotto-release-'+B);assert(map.has(origin+next.assets[0].url));assert.equal([...map.keys()].some(url=>url.includes('__zanotto_update')),false);
  const cached=map.get(origin+next.assets[0].url);assert.equal(cached.headers.get('Vary'),null);assert.equal(cached.headers.get('Content-Encoding'),null);
  h.activate();await flush();await h.advance(251);assert.equal(h.reloads(),1);await h.controller.applyPending();assert.equal(h.reloads(),1);assert(h.session.get('zanotto:pwa-update-reload'));
 }finally{h.destroy();}
});

test('a first install of the already loaded version does not reload or clear saved session values',async()=>{
 const stored=new Map([['firebase-fixture','retained']]),h=await harness({session:stored});try{await h.check();h.workers.controller=h.candidate;h.event(h.workers,'controllerchange');await flush();await h.advance(251);assert.equal(h.reloads(),0);assert.equal(stored.get('firebase-fixture'),'retained');
 }finally{h.destroy();}
});

test('active work, camera/dialog/busy surfaces and typed forms defer until the page is safe',async()=>{
 for(const block of['active','surface','form']){
  const h=await harness({remote:release(B),waiting:true});try{
   let form;
   if(block==='active')h.classes.add('has-active-work');else if(block==='surface')h.doc.blocked=true;else{form={isConnected:true,elements:[{type:'text',value:'Keep this draft',defaultValue:''}]};h.event(h.doc,'input',{target:{closest:()=>form}});}
   await h.check();assert.equal(h.messages.length,0,block);assert.equal(h.reloads(),0);
   h.classes.delete('has-active-work');h.doc.blocked=false;if(form)form.elements[0].value='';
   h.observer()?.cb([]);await flush();
   await h.controller.applyPending();assert.equal(h.messages.filter(item=>item.type==='ZANOTTO_ACTIVATE_UPDATE').length,1,block);
  }finally{h.destroy();}
 }
});

test('release assets wait until the running service ends, then prepare without touching its session',async()=>{
 const h=await harness({remote:release(B),waiting:true,initialClass:['has-active-work']});try{
  await h.check();assert.equal(h.controller.state.ready,false);assert.equal(h.controller.state.phase,'deferred');
  assert.equal(h.calls.filter(call=>!call.url.includes('app-version.json')).length,0);
  assert.equal(h.messages.length,0);assert.equal(h.reloads(),0);
  h.classes.delete('has-active-work');h.event(h.win,'zanotto:operation-idle');await flush();
  await h.advance(300);for(let i=0;i<12&&!h.controller.state.ready;i++)await flush();assert.equal(h.controller.state.ready,true,JSON.stringify({states:h.states,calls:h.calls.map(c=>c.url)}));assert(h.calls.some(call=>call.url.includes('/assets/')));
 }finally{h.destroy();}
});

test('login/autofill fields protect credentials while a pending release is downloaded',async()=>{
 const h=await harness({remote:release(B),waiting:true});try{
  h.doc.login={elements:[{type:'email',value:'fixture@example.test'},{type:'password',value:'synthetic-fixture'}]};await h.check();assert.equal(h.controller.state.ready,true);assert.equal(h.messages.length,0);
  h.doc.login.elements.forEach(field=>field.value='');await h.controller.applyPending();assert.equal(h.messages.length,1);
 }finally{h.destroy();}
});

test('session recovery and an inert workspace defer reload until profile verification has released the page',async()=>{
 for(const kind of['recovery','workspaceInert']){
  const h=await harness({remote:release(B),waiting:true});try{
   h.doc[kind]=true;await h.check();assert.equal(h.controller.state.ready,true);assert.equal(h.messages.length,0,kind);assert.equal(h.reloads(),0);
   h.doc[kind]=false;h.observer().cb([]);await h.advance(250);assert.equal(h.messages.length,1,kind);
  }finally{h.destroy();}
 }
});

test('busy countdown mutations stay idle, then releasing work or clearing a draft automatically applies once',async()=>{
 const h=await harness({remote:release(B),waiting:true,initialClass:['has-active-work']});try{
  await h.check();const before=h.timers.size;for(let i=0;i<20;i++)h.observer().cb([]);assert.equal(h.timers.size,before);assert.equal(h.messages.length,0);
  h.classes.delete('has-active-work');h.observer().cb([]);await h.whenReady();await h.advance(300);assert.equal(h.messages.length,1);
 }finally{h.destroy();}
 const form={isConnected:true,elements:[{type:'text',value:'Draft',defaultValue:''}]},d=await harness({remote:release(B),waiting:true});try{
  const field={closest:()=>form};d.event(d.doc,'input',{target:field});await d.check();assert.equal(d.messages.length,0);
  form.elements[0].value='';d.event(d.doc,'input',{target:field});await d.advance(250);assert.equal(d.messages.length,1);
 }finally{d.destroy();}
});

test('a hidden idle tab replies safe to the worker without reloading; hidden active work replies unsafe',async()=>{
 const h=await harness({hidden:true});try{
  const probe={source:h.candidate,data:{type:'ZANOTTO_UPDATE_SAFETY',requestId:'probe-1',version:B}};
  h.event(h.workers,'message',probe);assert.equal(h.messages.at(-1).safe,true);assert.equal(h.calls.length,0);assert.equal(h.reloads(),0);
  h.classes.add('has-active-work');h.event(h.workers,'message',probe);assert.equal(h.messages.at(-1).safe,false);
  h.event(h.workers,'message',{...probe,source:{scriptURL:'https://other.test/sw.js',postMessage(){throw Error('Untrusted worker');}}});assert.equal(h.messages.length,2);
 }finally{h.destroy();}
});

test('offline and hidden windows perform no version or asset requests and retry when visible/online',async()=>{
 const h=await harness({online:false});try{await h.check();assert.equal(h.calls.length,0);h.win.navigator.onLine=true;h.doc.hidden=true;await h.check();assert.equal(h.calls.length,0);
  h.doc.hidden=false;h.event(h.win,'online');await flush();await h.controller.check();assert.equal(h.calls.length,1);
 }finally{h.destroy();}
});

test('a partial/corrupt upload never activates and a repaired candidate can be fetched with a new legacy-cache nonce',async()=>{
 const h=await harness({remote:release(B),waiting:true});try{
  h.bad(true);await h.check();assert.equal(h.controller.state.ready,false);assert.equal(h.messages.length,0);assert.equal(h.reloads(),0);
  const first=h.calls.find(item=>item.url.includes('/assets/')).url;h.bad(false);await h.advance(60001);await h.check();assert.equal(h.controller.state.ready,true);
  const second=h.calls.filter(item=>item.url.includes('/assets/')).at(-1).url;assert.notEqual(first,second);assert.equal(h.messages.length,1);
 }finally{h.destroy();}
});

test('a repeated release after reload is throttled by a version marker without touching Firebase state',async()=>{
 const session=new Map([['firebase-fixture','preserved'],['zanotto:pwa-update-reload',JSON.stringify({version:B,at:1800000000000})]]),h=await harness({remote:release(B),session});
 try{await h.check();await h.controller.applyPending();assert.equal(h.reloads(),0);assert.equal(session.get('firebase-fixture'),'preserved');assert.equal(h.controller.state.phase,'deferred');}finally{h.destroy();}
 const blocked=await harness({remote:release(B),storageBlocked:true});try{await blocked.check();assert.equal(blocked.reloads(),0);assert.equal(blocked.controller.state.phase,'deferred');}finally{blocked.destroy();}
});

test('candidate URL validation rejects external origins and media/API paths before downloading',async()=>{
 for(const path of['https://other.test/assets/js/a.js','/api/auth/me','/assets/video/intro.mp4']){
  const h=await harness({remote:release(B,'fixture',path),waiting:true});try{await h.check();assert.equal(h.calls.length,1);assert.equal(h.messages.length,0);assert.equal(h.reloads(),0);}finally{h.destroy();}
 }
});

test('cached canonical assets are revalidated and reused without another network download',async()=>{
 const next=release(B),h=await harness({remote:next,waiting:true});try{
  h.cacheMaps.set('zanotto-release-'+B,new Map([[origin+next.assets[0].url,new Response(next.text)]]));await h.check();assert.equal(h.calls.length,1);assert.equal(h.controller.state.ready,true);assert.equal(h.messages.length,1);
 }finally{h.destroy();}
});

test('an unchanged asset from a previous release is verified and copied instead of downloaded again',async()=>{
 const next=release(B),h=await harness({remote:next,waiting:true});try{
  h.cacheMaps.set('zanotto-release-'+A,new Map([[origin+next.assets[0].url,new Response(next.text,{headers:{Vary:'Accept-Encoding'}})]]));
  await h.check();assert.equal(h.calls.length,1);assert.equal(h.controller.state.ready,true);
  const cached=h.cacheMaps.get('zanotto-release-'+B).get(origin+next.assets[0].url);assert.equal(await cached.clone().text(),next.text);assert.equal(cached.headers.get('Vary'),null);
 }finally{h.destroy();}
});

test('a stalled public version check is bounded and never blocks protected content or signs out',async()=>{
 const h=await harness();try{
  let releaseHold;h.hold(new Promise(resolve=>releaseHold=resolve));const checking=h.controller.check();await flush();
  // Browser fetch observes AbortSignal; this fixture simulates its network abort.
  assert(h.calls[0].options.signal);await h.advance(10000);assert.equal(h.calls[0].options.signal.aborted,true);
  releaseHold();await checking;assert.equal(h.reloads(),0);
 }finally{h.destroy();}
});
