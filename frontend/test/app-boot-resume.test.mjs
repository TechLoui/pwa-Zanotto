import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source=await fs.readFile(new URL('../public/assets/js/app.js',import.meta.url),'utf8');
const bootSource=source.slice(source.indexOf('async function boot('),source.indexOf('function shouldResumeBoot('));
const schedulerSource=source.slice(source.indexOf('function shouldResumeBoot('),source.indexOf("window.addEventListener('zanotto:login-restored'"));
const flush=async()=>{for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
function harness({hidden=false,publicPage=false,loginPending=false,run=async()=>{}}={}){
 const calls=[],recoveries=[],statuses=[],doc={hidden},page={public:publicPage};let context;
 context=vm.createContext({document:doc,page,queueMicrotask,Promise,getLoginPending:()=>loginPending,
  runBoot:async resuming=>{calls.push(resuming);return run(resuming,context);},
  suspendSession:()=>vm.runInContext('needsResume=true',context),recoverSession:error=>recoveries.push(error),
  showResumeStatus:()=>statuses.push('sync'),
 });
 vm.runInContext(`let bootAttempt=null,booted=false,hadSession=true,needsResume=document.hidden,foregroundResumeRequested=false;
 async function boot(resuming){return runBoot(resuming);}
 ${schedulerSource}
 this.startBoot=startBoot;this.shouldResumeBoot=shouldResumeBoot;
 this.snapshot=()=>({booted,needsResume,foregroundResumeRequested,pending:Boolean(bootAttempt)});`,context);
 return{context,document:doc,page,calls,recoveries,statuses,start:context.startBoot,snapshot:context.snapshot,
  verified(){vm.runInContext('booted=true;needsResume=false',context);},
 };
}

test('an installed window starting hidden waits for foreground without touching authentication or APIs',async()=>{
 let authReads=0;const context=vm.createContext({document:{hidden:true},page:{public:false},getLoginPending:()=>false,currentUser:async()=>{authReads++;},needsResume:false});
 vm.runInContext(bootSource+'\nthis.boot=boot;this.resumeNeeded=()=>needsResume;',context);
 await context.boot();assert.equal(authReads,0);assert.equal(context.resumeNeeded(),true);
});

test('foreground requested during a suspended in-flight boot is replayed once after it settles',async()=>{
 const gate=deferred();let h;
 h=harness({run:async(_resuming,context)=>{if(h.calls.length===1)await gate.promise;else vm.runInContext('booted=true;needsResume=false',context);}});
 const first=h.start();h.document.hidden=true;vm.runInContext('needsResume=true',h.context);h.document.hidden=false;
 assert.equal(h.start(true),first);assert.equal(h.start(true),first);gate.resolve();await first;await flush();
 assert.deepEqual(h.calls,[false,true]);assert.equal(h.snapshot().booted,true);assert.equal(h.snapshot().pending,false);
});

test('a boot that already verified the foreground drops redundant focus requests',async()=>{
 const gate=deferred();let h;
 h=harness({run:async(_resuming,context)=>{await gate.promise;vm.runInContext('booted=true;needsResume=false',context);}});
 const first=h.start();h.start(true);gate.resolve();await first;await flush();assert.deepEqual(h.calls,[false]);
});

test('a failed retry cannot become an automatic API loop',async()=>{
 const gate=deferred();let h;
 h=harness({run:async()=>{if(h.calls.length===1)await gate.promise;throw new Error('Temporary API failure');}});
 const first=h.start();h.start(true);gate.resolve();await first;await flush();assert.deepEqual(h.calls,[false,true]);
 assert.equal(h.snapshot().pending,false);assert.equal(h.recoveries.filter(Boolean).length,2);await flush();assert.equal(h.calls.length,2);
});

test('queued foreground work stays paused if the device hides again before the attempt finishes',async()=>{
 const gate=deferred();let h;
 h=harness({run:async(_resuming,context)=>{if(h.calls.length===1)await gate.promise;else vm.runInContext('booted=true;needsResume=false',context);}});
 const first=h.start();h.start(true);h.document.hidden=true;vm.runInContext('needsResume=true',h.context);gate.resolve();await first;await flush();assert.equal(h.calls.length,1);
 h.document.hidden=false;await h.start(true);await flush();assert.deepEqual(h.calls,[false,true]);assert.equal(h.snapshot().booted,true);
});

test('an unfinished explicit login still owns its persistence question',async()=>{
 const h=harness({publicPage:true,loginPending:true});await h.start(true);assert.equal(h.calls.length,0);assert.equal(h.snapshot().pending,false);
});

test('a verified page resumes behind a subtle status without the opaque recovery overlay',async()=>{
 const gate=deferred(),h=harness({run:()=>gate.promise});h.verified();
 const pending=h.start(true);assert.equal(h.recoveries.length,0);assert.deepEqual(h.statuses,['sync']);
 assert.equal(h.snapshot().needsResume,true);gate.resolve();await pending;
});

test('an interrupted safe read is discarded without opening a new error recovery or retry loop',async()=>{
 const h=harness({run:async()=>{throw Object.assign(new Error('Read suspended'),{code:'SESSION_READ_ABORTED'});}});h.verified();
 await h.start(true);await flush();assert.equal(h.recoveries.length,0);assert.equal(h.calls.length,1);assert.equal(h.snapshot().pending,false);
});

test('a session suspended while Firebase restores cannot apply a stale boot result',async()=>{
 const gate=deferred();let profileReads=0;
 const context=vm.createContext({document:{hidden:false},page:{public:false},getLoginPending:()=>false,currentUser:()=>gate.promise,
  sessionGeneration:0,hadSession:false,api:{get:async()=>{profileReads++;}}});
 vm.runInContext(bootSource+'\nthis.boot=boot;',context);
 const pending=context.boot();vm.runInContext('sessionGeneration++',context);gate.resolve({uid:'maid'});await pending;
 assert.equal(profileReads,0);assert.equal(context.hadSession,false);
});

test('a profile response started before a new suspension cannot replace the verified account or work pointer',async()=>{
 const gate=deferred(),original={uid:'maid',nome:'Nome anterior'},state={usuario:original,atendimentoAtual:{execucao:{tipo:'limpeza',id:'old-work'}}};
 const context=vm.createContext({document:{hidden:false},page:{public:false},getLoginPending:()=>false,currentUser:async()=>({uid:'maid'}),getToken:async()=>null,
  sessionGeneration:0,hadSession:true,state,api:{get:()=>gate.promise}});
 vm.runInContext(bootSource+'\nthis.boot=boot;',context);
 const pending=context.boot(true);await flush();vm.runInContext('sessionGeneration++',context);
 gate.resolve({usuario:{uid:'maid',nome:'Resposta atrasada'},atendimentoAtual:{execucao:null,trabalho:null}});await pending;
 assert.equal(state.usuario,original);assert.equal(state.atendimentoAtual.execucao.id,'old-work');
});
