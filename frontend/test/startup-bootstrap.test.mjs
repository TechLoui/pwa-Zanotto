import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const source=await fs.readFile(new URL('../public/assets/js/startup-bootstrap.js',import.meta.url),'utf8');
const flush=async()=>{for(let i=0;i<12;i++)await new Promise(r=>setImmediate(r));};
const exportsFor={auth:{currentUser(){},getToken(){},logout(){}},api:{api:{get(){}}},policy:{employeePermissions(){}},brand:{applyBrand(){}},runtime:{registerPageModule(){},startPageNavigation(){}},app:{onReady(){}}};
async function harness({publicPage=false,blocked,invalid=false,pages=2}={}){
 const calls=[],marks=[],failures=[],activated=[],timers=new Map(),events=[],gate={};let sequence=0;
 const config={page:{public:publicPage}};
 for(const key of ['auth','api','brand','app'])config[key+'ModuleUrl']='/assets/js/'+key+'.js?v=111111111111';
 config.employeePolicyModuleUrl='/assets/js/policy.js?v=111111111111';config.pageRuntimeModuleUrl='/assets/js/runtime.js?v=111111111111';
 if(invalid)config.authModuleUrl='https://foreign.invalid/assets/js/auth.js';
 const scripts=Array.from({length:pages},(_,i)=>({attributes:[{name:'type',value:'application/zanotto-module'},{name:'data-startup-module',value:''},{name:'data-page-module',value:''}],textContent:'page-'+i,replaceWith(script){activated.push(script);queueMicrotask(()=>script.onload());}}));
 const window={APP_CONFIG:config,__zanottoStartup:{mark:(...args)=>marks.push(args),fail:(id,e)=>failures.push({id,name:e.name})},dispatchEvent:e=>events.push(e.type)};
 const context=vm.createContext({window,location:{href:'https://app.test/demandas',origin:'https://app.test'},URL,Blob,Event,Promise,
  document:{querySelectorAll:()=>scripts,createElement:()=>({attributes:{},setAttribute(k,v){this.attributes[k]=v;}})},
  setTimeout(fn,delay){const id=++sequence;timers.set(id,{fn,delay});return id;},clearTimeout:id=>timers.delete(id)});
 const modules={};for(const[name,values]of Object.entries(exportsFor)){
  const module=new vm.SyntheticModule(Object.keys(values),function(){for(const[key,value]of Object.entries(values))this.setExport(key,value);},{context});await module.link(()=>{});await module.evaluate();modules[name]=module;
 }
 const script=new vm.Script(source,{importModuleDynamically:async url=>{const name=new URL(url).pathname.split('/').at(-1).replace('.js','');calls.push(name);if(name===blocked)await new Promise(resolve=>gate.release=resolve);return modules[name];}});
 script.runInContext(context);await flush();
 return{window,calls,marks,failures,activated,timers,events,gate,runAgain:()=>script.runInContext(context),async timeout(){const[id,task]=timers.entries().next().value;timers.delete(id);task.fn();await flush();}};
}
test('shared modules finish in dependency order before any initial page controller can execute',async()=>{
 const h=await harness({blocked:'auth'});assert.deepEqual(h.calls,['auth']);assert.equal(h.activated.length,0);
 h.gate.release();await flush();assert.deepEqual(h.calls,['auth','api','policy','brand','runtime','app']);assert.equal(h.activated.length,2);
 assert.ok(h.activated.every(s=>s.type==='module'&&s.attributes['data-page-module']===''&&!('data-startup-module'in s.attributes)));
 assert.deepEqual(h.activated.map(script=>script.textContent),['page-0','page-1'],'foreground templates retain controller source');
 assert.deepEqual(h.marks.at(-1),['bootstrap','ready']);assert.equal(h.timers.size,0);assert.deepEqual(h.failures,[]);assert.deepEqual(h.events,['zanotto:startup-complete']);
 h.runAgain();await flush();assert.equal(h.calls.length,6);assert.equal(h.activated.length,2);
});
test('a held dependency becomes an actionable timeout and never launches the page later',async()=>{
 const h=await harness({blocked:'auth'});await h.timeout();assert.deepEqual(h.failures,[{id:'auth',name:'TimeoutError'},{id:'bootstrap',name:'TimeoutError'}]);assert.equal(h.activated.length,0);
 h.gate.release();await flush();assert.deepEqual(h.calls,['auth']);assert.equal(h.activated.length,0);assert(!h.marks.some(([id,status])=>id==='auth'&&status==='ready'));
});
test('same-origin module guard prevents external bootstrap imports and login avoids the private page runtime',async()=>{
 const invalid=await harness({invalid:true});assert.deepEqual(invalid.calls,[]);assert.equal(invalid.activated.length,0);assert.equal(invalid.failures[0].name,'SecurityError');
 const login=await harness({publicPage:true,pages:1});assert.deepEqual(login.calls,['auth','api','policy','brand','app']);assert.equal(login.activated.length,1);
});
test('work verification runs once with a bounded outcome, and suspension stays distinct from failure',async()=>{
 const h=await harness({pages:0});let calls=0,release;
 const work=h.window.__zanottoBootstrap.run('work',()=>{calls++;return new Promise(resolve=>release=resolve);},1000);const rejected=assert.rejects(work,{name:'TimeoutError'});await flush();await h.timeout();await rejected;
 release('late');await flush();assert.equal(calls,1);assert.deepEqual(h.marks.at(-1),['work','pending']);assert.equal(h.failures.at(-1).id,'work');
 const before=h.failures.length;await assert.rejects(h.window.__zanottoBootstrap.run('work',()=>Promise.reject({code:'SESSION_READ_ABORTED'})));assert.equal(h.failures.length,before);assert.deepEqual(h.marks.at(-1),['work','ready']);
 await assert.rejects(h.window.__zanottoBootstrap.run('work',()=>Promise.reject(null)),/Não foi possível/);
});
