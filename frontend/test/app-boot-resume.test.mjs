import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source=await fs.readFile(new URL('../public/assets/js/app.js',import.meta.url),'utf8');
const bootSource=source.slice(source.indexOf('async function boot('),source.indexOf('function shouldResumeBoot('));
const schedulerSource=source.slice(source.indexOf('function shouldResumeBoot('),source.indexOf("window.addEventListener('zanotto:login-restored'"));
const flush=async()=>{for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
test('late Firebase restoration retries recovery only in a visible unverified session', () => {
 const snippet=source.slice(source.indexOf("window.addEventListener('zanotto:auth-restored'"),source.indexOf("window.addEventListener('zanotto:work-verification-failed'"));
 for(const state of [{hidden:false,booted:false,needsResume:true,expected:1},{hidden:false,booted:true,needsResume:true,expected:1},{hidden:true,booted:false,needsResume:true,expected:0},{hidden:false,booted:true,needsResume:false,expected:0}]){
  let listener,calls=0;
  const context=vm.createContext({document:{hidden:state.hidden},booted:state.booted,needsResume:state.needsResume,window:{addEventListener(name,callback){assert.equal(name,'zanotto:auth-restored');listener=callback;}},startBoot(resuming){assert.equal(resuming,true);calls++;}});
  vm.runInContext(snippet,context);listener();assert.equal(calls,state.expected);
 }
});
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

function observedBootHarness({startup,bootstrap,session=async()=>({uid:'private-user'}),profile,work=async()=>true,loadWork=false}={}){
 const calls={tokens:[],profiles:0,work:0,suspended:0,verified:0},recoveries=[];
 const user={uid:'private-user',empresaId:'private-property',role:'camareira'};
 const result=profile||{usuario:user,empresa:{id:user.empresaId},atendimentoAtual:{execucao:null,trabalho:null}};
 const coordinator={verify:async value=>{calls.work++;return work(value);},suspend(){calls.suspended++;}};
 let context;
 context=vm.createContext({document:{hidden:false},page:{public:false,roles:[]},window:{APP_CONFIG:{activeWorkModuleUrl:'fixture:active-work'},__zanottoStartup:startup,__zanottoBootstrap:bootstrap},
  Promise,queueMicrotask,location:{pathname:'/demandas'},getLoginPending:()=>false,currentUser:session,getToken:async(...args)=>{calls.tokens.push(args);return 'private-token';},
  api:{get:async path=>{assert.equal(path,'/auth/me');calls.profiles++;return result;}},state:{usuario:user,empresa:result.empresa},activeWork:loadWork?null:coordinator,
  profileChanged:()=>false,setManagementContext(){},employeeIsManagementView:()=>false,employeeRouteTarget:()=>null,applyEmployeeScope:()=>true,
  initializeRoomServiceAlerts(){},initializeOperationLive(){},getServerTimeAnchor:()=>null,toast(){},showResumeStatus(){},
  sessionVerified(){calls.verified++;},recoverSession:error=>recoveries.push(error),
  suspendSession(){calls.suspended++;coordinator.suspend();vm.runInContext('needsResume=true;sessionGeneration++',context);},
 });
 vm.runInContext(`let bootAttempt=null,booted=true,hadSession=true,needsResume=false,foregroundResumeRequested=false,sessionGeneration=0;
 ${bootSource}
 ${schedulerSource}
 this.boot=boot;this.start=startBoot;this.snapshot=()=>({sessionGeneration,pending:Boolean(bootAttempt)});`,context);
 return{calls,recoveries,context,coordinator,boot:context.boot,start:context.start,snapshot:context.snapshot};
}

test('startup observations identify restoration, renewal, profile and work without copying account data',async()=>{
 const marks=[],failures=[];
 const h=observedBootHarness({startup:{mark:(...args)=>marks.push(args),fail:(...args)=>failures.push(args)}});
 await h.boot(true);
 assert.deepEqual(marks,[['session','pending'],['session','ready'],['token','pending'],['token','ready'],['profile','pending'],['profile','ready'],['work','pending'],['work','ready']]);
 assert.deepEqual(failures,[]);assert.equal(h.calls.verified,1);assert.deepEqual(h.calls.tokens,[[]]);assert.equal(h.calls.profiles,1);assert.equal(h.calls.work,1);
});

test('a restoration failure is marked at its stage and cannot begin profile or work reads',async()=>{
 const marks=[],failures=[],error=Object.assign(new Error('Fixture restoration failed'),{code:'auth/network-request-failed'});
 const h=observedBootHarness({session:async()=>{throw error;},startup:{mark:(...args)=>marks.push(args),fail:(...args)=>failures.push(args)}});
 await h.start();
 assert.deepEqual(marks,[['session','pending']]);assert.equal(failures.length,1);assert.equal(failures[0][0],'session');assert.equal(failures[0][1],error);
 assert.equal(h.calls.profiles,0);assert.equal(h.calls.work,0);assert.equal(h.calls.verified,0);assert.equal(h.recoveries[0],error);
});

test('unavailable diagnostics cannot interrupt an otherwise valid resume',async()=>{
 const h=observedBootHarness({startup:{mark(){throw new Error('Fixture diagnostics unavailable');},fail(){throw new Error('Fixture diagnostics unavailable');}}});
 await h.boot(true);assert.equal(h.calls.verified,1);assert.equal(h.calls.work,1);assert.deepEqual(h.calls.tokens,[[]]);
});

test('a stalled workflow dependency reaches recovery once and its late completion cannot verify the session',async()=>{
 const work=deferred(),deadline=deferred(),runs=[];
 const bootstrap={run(component,operation){runs.push(component);return Promise.race([operation(),deadline.promise]);}};
 const h=observedBootHarness({bootstrap,work:()=>work.promise});
 const pending=h.start();await flush();assert.deepEqual(runs,['work']);assert.equal(h.calls.work,1);assert.equal(h.calls.verified,0);
 const error=Object.assign(new Error('Fixture workflow timed out'),{code:'STARTUP_TIMEOUT'});deadline.reject(error);await pending;
 assert.equal(h.recoveries.length,1);assert.equal(h.recoveries[0],error);assert.equal(h.snapshot().pending,false);assert.ok(h.calls.suspended>0);
 work.resolve(true);await flush();assert.equal(h.calls.verified,0);assert.equal(h.calls.work,1);assert.equal(h.recoveries.length,1);
});

test('a stalled active-work module uses the bootstrap deadline before coordinator creation',async()=>{
 const module=deferred(),loads=[];
 const bootstrap={loadModule(component,url){loads.push([component,url]);return module.promise;}};
 const h=observedBootHarness({bootstrap,loadWork:true});
 const pending=h.start();await flush();assert.deepEqual(loads,[['work-module','fixture:active-work']]);
 const error=Object.assign(new Error('Fixture module timed out'),{code:'STARTUP_TIMEOUT'});module.reject(error);await pending;
 assert.equal(h.calls.work,0);assert.equal(h.calls.verified,0);assert.equal(h.context.activeWork,null);assert.equal(h.recoveries[0],error);
});

test('a loaded active-work module creates one coordinator and uses the already loaded API clock',async()=>{
 const loads=[],options=[];let h;
 const bootstrap={loadModule:async(component,url)=>{loads.push([component,url]);return {createActiveWorkCoordinator(value){options.push(value);return h.coordinator;}};}};
 h=observedBootHarness({bootstrap,loadWork:true});
 await h.boot();assert.deepEqual(loads,[['work-module','fixture:active-work']]);assert.equal(options.length,1);
 assert.equal(options[0].getServerTimeAnchor,h.context.getServerTimeAnchor);assert.equal(h.calls.work,1);assert.equal(h.calls.verified,1);assert.equal(h.calls.profiles,1);
});

test('an active-work import completed after suspension cannot attach a stale coordinator',async()=>{
 const module=deferred();let created=0;
 const h=observedBootHarness({bootstrap:{loadModule:()=>module.promise},loadWork:true});
 const pending=h.boot();await flush();vm.runInContext('sessionGeneration++',h.context);
 module.resolve({createActiveWorkCoordinator(){created++;return h.coordinator;}});await pending;
 assert.equal(created,0);assert.equal(h.context.activeWork,null);assert.equal(h.calls.work,0);assert.equal(h.calls.verified,0);
});
