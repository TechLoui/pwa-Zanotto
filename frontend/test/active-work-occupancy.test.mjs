// Run with --experimental-vm-modules. No browser, network or business mutations.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const source=await fs.readFile(new URL('../public/assets/js/active-work.js',import.meta.url),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

async function harness(status='pendente') {
 let sourceAvailable=true,painted=false;
 const sourceElement={dataset:{},querySelector:()=>({disabled:false}),closest:()=>null};
 const main={querySelector:()=>sourceAvailable?sourceElement:null,querySelectorAll:()=>[]};
 const surface={hidden:true,dataset:{},setAttribute(){},querySelector:selector=>selector==='.work-screen'&&painted?{}:null,replaceChildren(){painted=false;},appendChild(){},focus(){}};
 const classes=new Set(),doc=new EventTarget(),win=new EventTarget();
 doc.hidden=false;doc.getElementById=()=>main;doc.querySelector=selector=>selector==='.app-workspace'?{insertBefore(){}}:null;doc.createElement=()=>surface;
 doc.body={classList:{add:value=>classes.add(value),remove:value=>classes.delete(value)}};
 win.APP_CONFIG={workScreenModuleUrl:'fixture:work-screen'};
 let reads=0,shows=0,hides=0,mutations=0,readError=null,verificationFailures=0;
 win.addEventListener('zanotto:work-verification-failed',()=>{verificationFailures++;});
 const context=vm.createContext({document:doc,window:win,CustomEvent,location:{pathname:'/demandas'},CSS:{escape:value=>value},
  requestAnimationFrame:callback=>{queueMicrotask(callback);return 1;},MutationObserver:class{observe(){}}});
 const module=new vm.SourceTextModule(source,{context,async importModuleDynamically(){
  const screen=new vm.SyntheticModule(['createWorkScreen'],function(){this.setExport('createWorkScreen',()=>({show(){shows++;painted=true;},hide(){hides++;painted=false;},update(){},suspend(){}}));},{context});
  await screen.link(()=>{});await screen.evaluate();return screen;
 }});
 await module.link(()=>{});await module.evaluate();
 const api={get:async path=>{assert.equal(path,'/auth/execucao-ativa');reads++;if(readError)throw readError;return {execucao:null,trabalho:null};},post:async()=>{mutations++;throw Error('Unexpected mutation');}};
 const coordinator=module.namespace.createActiveWorkCoordinator({api,usuarioId:'maid',empresaId:'property',getServerTimeAnchor:()=>null});
 const record={id:'work',quartoId:'room',camareiraId:'maid',status,servicoId:'limpeza',iniciadoEm:status==='em_andamento'?'2026-12-01T12:00:00Z':null};
 const emit=(type,detail)=>win.dispatchEvent(new CustomEvent(type,{detail}));
 const update=()=>emit('zanotto:work-updated',{kind:'limpeza',records:[record]});
 update();await coordinator.verify({execucao:status==='em_andamento'?{tipo:'limpeza',id:'work'}:null,trabalho:{tipo:'limpeza',id:'work'}});await flush();
 return {coordinator,sourceElement,classes,record,update,emit,reads:()=>reads,shows:()=>shows,hides:()=>hides,mutations:()=>mutations,
  setReadError:error=>{readError=error;},verificationFailures:()=>verificationFailures,setSourceAvailable:value=>{sourceAvailable=value;},painted:()=>painted};
}

test('a queued cleaning restricted by refreshed occupancy releases only after the server focus check',async()=>{
 const h=await harness();assert.equal(h.coordinator.selected.id,'work');
 h.sourceElement.dataset.workRestriction='Quarto ocupado. Aguarde o checkout.';
 h.update();await flush();
 assert.equal(h.reads(),1);assert.equal(h.coordinator.selected,null);assert.equal(h.classes.has('has-active-work'),false);
 assert.equal(h.hides(),1);assert.equal(h.mutations(),0);assert.equal(h.record.status,'pendente');
});

test('a room SSE rechecks queued focus even while the workflow is holding dashboard list refreshes',async()=>{
 const h=await harness();
 h.emit('zanotto:operation-change',{collections:['quartos']});await flush();
 assert.equal(h.reads(),1);assert.equal(h.coordinator.selected,null);assert.equal(h.mutations(),0);
});

test('occupancy changes never release, restart or mutate an execution already in progress',async()=>{
 const h=await harness('em_andamento');const original=structuredClone(h.record);
 h.sourceElement.dataset.workRestriction='Quarto ocupado';h.update();h.emit('zanotto:operation-change',{collections:['quartos']});await flush();
 assert.equal(h.reads(),0);assert.equal(h.coordinator.selected.id,'work');assert.equal(h.hides(),0);
 assert.equal(h.classes.has('has-active-work'),true);assert.equal(h.mutations(),0);assert.deepEqual(h.record,original);
});

test('unrelated operation changes do not add queued-work reads',async()=>{
 const h=await harness();h.emit('zanotto:operation-change',{collections:['demandas','servicos']});await flush();
 assert.equal(h.reads(),0);assert.equal(h.coordinator.selected.id,'work');assert.equal(h.mutations(),0);
});

test('an expected suspended read cannot open a recovery error over a new foreground check',async()=>{
 const h=await harness('em_andamento');h.setReadError(Object.assign(new Error('Read suspended'),{code:'SESSION_READ_ABORTED'}));
 h.emit('zanotto:suspend');h.emit('zanotto:work-mutation');await flush();
 assert.equal(h.verificationFailures(),0);assert.equal(h.coordinator.selected.id,'work');assert.equal(h.mutations(),0);
});

test('the same active workflow remains painted while resumed source records are still loading',async()=>{
 const h=await harness('em_andamento');assert.equal(h.painted(),true);
 h.emit('zanotto:suspend');h.setSourceAvailable(false);
 await h.coordinator.verify({execucao:{tipo:'limpeza',id:'work'},trabalho:{tipo:'limpeza',id:'work'}});await flush();
 assert.equal(h.painted(),true);assert.equal(h.hides(),0);assert.equal(h.coordinator.selected.id,'work');
 h.setSourceAvailable(true);h.update();await flush();assert.equal(h.painted(),true);assert.equal(h.mutations(),0);
});
