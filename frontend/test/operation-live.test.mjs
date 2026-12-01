import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source=await fs.readFile(new URL('../public/assets/js/operation-live.js',import.meta.url),'utf8');
const {createOperationLive,createOperationRefresh,OPERATION_COLLECTIONS}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function clock(){let serial=0;const tasks=new Map();return{tasks,setTimer(fn,delay){const id=++serial;tasks.set(id,{fn,delay});return id;},clearTimer(id){tasks.delete(id);},run(){const next=tasks.entries().next();if(next.done)return false;const [id,item]=next.value;tasks.delete(id);item.fn();return true;}};}
function surfaces(){const classes=new Set(),win=new EventTarget(),doc=new EventTarget();doc.hidden=false;doc.blocked=false;doc.body={classList:{contains:value=>classes.has(value)}};doc.querySelector=()=>doc.blocked?{}:null;return{win,doc,classes};}
function event(target,type,detail){const value=new Event(type);value.detail=detail;target.dispatchEvent(value);}
async function streaming({responses=[]}={}){
 const {win,doc,classes}=surfaces(),time=clock(),calls=[],tokens=[],changes=[],streams=[];
 const controller=createOperationLive({apiUrl:'https://example.test/api',usuarioId:'uid-one',empresaId:'tenant-one',getToken:async force=>{tokens.push(force);return 'fixture-secret-token';},onChange:value=>changes.push(value),documentRef:doc,windowRef:win,navigatorRef:{onLine:true},setTimer:time.setTimer,clearTimer:time.clearTimer,
  fetchImpl:async(url,options)=>{calls.push({url,options});if(responses.length)return responses.shift();let writer;const body=new ReadableStream({start(value){writer=value;},cancel(){}});options.signal.addEventListener('abort',()=>{try{writer.close();}catch{}},{once:true});streams.push({writer,send:raw=>writer.enqueue(new TextEncoder().encode(raw))});return new Response(body,{status:200,headers:{'Content-Type':'text/event-stream'}});}});
 controller.resume();await tick();return{controller,win,doc,classes,time,calls,tokens,changes,streams};
}

test('one foreground stream uses fixed tenant headers and a bearer token, never query parameters or cookies',async()=>{
 const h=await streaming();try{h.controller.resume();h.controller.resume();await tick();assert.equal(h.calls.length,1);assert.equal(h.calls[0].url,'https://example.test/api/operacao/eventos');assert.equal(h.calls[0].options.headers.Authorization,'Bearer fixture-secret-token');assert.equal(h.calls[0].options.headers['X-Empresa-Id'],'tenant-one');assert.equal(h.calls[0].options.credentials,'omit');assert.equal(h.calls[0].options.cache,'no-store');assert.deepEqual(h.tokens,[false]);}finally{h.controller.destroy();}
});

test('split SSE frames, comments, initial baseline and duplicate revisions produce bounded invalidations',async()=>{
 const h=await streaming();try{const stream=h.streams[0];stream.send(': heartbeat\r\nevent: ready\r\ndata: {"revision":"r0"}\r\n\r\n');await tick();assert.equal(h.changes.length,0);h.time.run();assert.deepEqual(h.changes,[{revision:'r0',collections:OPERATION_COLLECTIONS}]);
 stream.send('event: operation\r\ndata: {"revision":"r1","collections":["quar');stream.send('tos"]}\r\n\r\nevent: operation\ndata: {"revision":"r2","collections":["limpezas"]}\n\n');await tick();assert.equal(h.time.tasks.size,1);h.time.run();assert.deepEqual(h.changes.at(-1),{revision:'r2',collections:['quartos','limpezas']});assert.equal(h.changes.length,2);
 stream.send('event: operation\ndata: {"revision":"r2","collections":["limpezas"]}\n\nevent: operation\ndata: {"revision":"r3","collections":["private"]}\n\n');await tick();assert.equal(h.time.tasks.size,0);
 }finally{h.controller.destroy();}
});

test('hiding aborts the stream and reconnect ready invalidates missed events without exposing stale chunks',async()=>{
 const h=await streaming();try{h.streams[0].send('event: ready\ndata: {"revision":"r0"}\n\nevent: operation\ndata: {"revision":"r1","collections":["quartos"]}\n\n');await tick();assert.equal(h.time.tasks.size,1);
 h.doc.hidden=true;event(h.doc,'visibilitychange');assert.equal(h.calls[0].options.signal.aborted,true);assert.equal(h.time.tasks.size,0);assert.equal(h.changes.length,0);
 h.doc.hidden=false;h.controller.resume();await tick();assert.equal(h.calls.length,2);h.streams[1].send('event: ready\ndata: {"revision":"r1"}\n\n');await tick();h.time.run();assert.deepEqual(h.changes,[{revision:'r1',collections:OPERATION_COLLECTIONS}]);
 }finally{h.controller.destroy();}
});

test('an expired stream token is refreshed on the bounded reconnect without signing out the account',async()=>{
 const h=await streaming({responses:[new Response(null,{status:401})]});try{await tick();assert.equal(h.calls.length,1);assert.equal(h.time.tasks.size,1);assert.equal([...h.time.tasks.values()][0].delay,1000);h.time.run();await tick();assert.equal(h.calls.length,2);assert.deepEqual(h.tokens,[false,true]);}finally{h.controller.destroy();}
});

test('pagehide cancels reconnects and a destroyed transport cannot open another stream',async()=>{
 const h=await streaming();h.streams[0].writer.close();await tick();assert.equal(h.time.tasks.size,1);event(h.win,'pagehide');assert.equal(h.time.tasks.size,0);h.controller.destroy();h.controller.resume();await tick();assert.equal(h.calls.length,1);
});

test('server reconnect/unavailable frames retry the transport without issuing mutations',async()=>{
 const h=await streaming();try{h.streams[0].send('event: unavailable\ndata: {}\n\n');await tick();assert.equal(h.time.tasks.size,1);h.time.run();await tick();assert.equal(h.calls.length,2);assert(h.calls.every(call=>call.options.method==='GET'));}finally{h.controller.destroy();}
});

function refreshFixture({reload,blocked=()=>false,collections}={}){const {win,doc,classes}=surfaces(),time=clock();let reads=0;const controller=createOperationRefresh({reload:reload||(()=>{reads++;}),blocked,collections,documentRef:doc,windowRef:win,observe:false,setTimer:time.setTimer,clearTimer:time.clearTimer});return{win,doc,classes,time,controller,reads:()=>reads};}
const change=(h,collections=['quartos'])=>event(h.win,'zanotto:operation-change',{revision:'fixture',collections});
test('notification bursts share one page read and at most one follow-up while a read is in flight',async()=>{
 let reads=0,release;const h=refreshFixture({reload:()=>{reads++;return reads===1?new Promise(resolve=>release=resolve):Promise.resolve();}});
 try{for(let i=0;i<20;i++)change(h);assert.equal(h.time.tasks.size,1);h.time.run();await tick();assert.equal(reads,1);for(let i=0;i<20;i++)change(h);assert.equal(h.time.tasks.size,0);release();await tick();assert.equal(h.time.tasks.size,1);h.time.run();await tick();assert.equal(reads,2);}finally{h.controller.destroy();}
});

test('camera/modal and active service hold invalidations until safe without replacing the timer/photo step',async()=>{
 const h=refreshFixture();try{h.doc.blocked=true;change(h);assert.equal(h.time.tasks.size,0);h.doc.blocked=false;h.classes.add('has-active-work');event(h.doc,'close');assert.equal(h.time.tasks.size,0);h.classes.delete('has-active-work');event(h.win,'zanotto:resume',{initial:false});assert.equal(h.time.tasks.size,1);h.time.run();await tick();assert.equal(h.reads(),1);}finally{h.controller.destroy();}
});

test('transient view errors do not cause polling and a later server event can retry once',async()=>{
 let calls=0;const h=refreshFixture({reload:()=>{calls++;throw Error('Temporary');}});try{change(h);h.time.run();await tick();assert.equal(calls,1);assert.equal(h.time.tasks.size,0);event(h.doc,'close');assert.equal(h.time.tasks.size,0);change(h);h.time.run();await tick();assert.equal(calls,2);assert.equal(h.time.tasks.size,0);}finally{h.controller.destroy();}
});

test('suspended or disposed pages cannot read until verified again',async()=>{
 const h=refreshFixture();event(h.win,'zanotto:suspend');change(h);assert.equal(h.time.tasks.size,0);event(h.win,'zanotto:resume',{initial:false});h.time.run();await tick();assert.equal(h.reads(),1);h.controller.destroy();change(h);assert.equal(h.time.tasks.size,0);
});

test('a page ignores unrelated collection changes and only refreshes its own data',async()=>{
 const h=refreshFixture({collections:['quartos']});try{change(h,['demandas']);assert.equal(h.time.tasks.size,0);change(h,['limpezas','quartos']);h.time.run();await tick();assert.equal(h.reads(),1);}finally{h.controller.destroy();}
});

test('a change arriving during an older initial read is fetched after that read ends, not reused as fresh data',async()=>{
 let busy=true;const h=refreshFixture({blocked:()=>busy});try{change(h);assert.equal(h.time.tasks.size,0);busy=false;event(h.win,'zanotto:operation-idle');assert.equal(h.time.tasks.size,1);h.time.run();await tick();assert.equal(h.reads(),1);}finally{h.controller.destroy();}
});
