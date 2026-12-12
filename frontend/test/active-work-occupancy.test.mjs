// Run with --experimental-vm-modules. No browser, network or business mutations.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const source=await fs.readFile(new URL('../public/assets/js/active-work.js',import.meta.url),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return{promise,resolve};};

async function harness(status='pendente',{holdScreen=false}={}) {
 let sourceAvailable=true,painted=false;
 const screenGate=deferred(),rendered=[];
 const sourceElement={dataset:{},querySelector:()=>({disabled:false}),closest:()=>null};
 const main={querySelector:()=>sourceAvailable?sourceElement:null,querySelectorAll:()=>[]};
 const surface={hidden:true,dataset:{},setAttribute(){},querySelector:selector=>selector==='.work-screen'&&painted?{}:null,replaceChildren(){painted=false;},appendChild(){},focus(){}};
 const classes=new Set(),doc=new EventTarget(),win=new EventTarget();
 doc.hidden=false;doc.getElementById=()=>main;doc.querySelector=selector=>selector==='.app-workspace'?{insertBefore(){}}:null;doc.createElement=()=>surface;
 doc.body={classList:{add:value=>classes.add(value),remove:value=>classes.delete(value)}};
 win.APP_CONFIG={workScreenModuleUrl:'fixture:work-screen'};
 let reads=0,shows=0,hides=0,mutations=0,readError=null,verificationFailures=0,screenImports=0,focusEvents=0,noteReads=0,noteResult=null;
 const toasts=[];
 win.addEventListener('zanotto:work-verification-failed',()=>{verificationFailures++;});
 win.addEventListener('zanotto:work-focus',()=>{focusEvents++;});
 const context=vm.createContext({document:doc,window:win,CustomEvent,location:{pathname:'/demandas'},CSS:{escape:value=>value},
  requestAnimationFrame:callback=>{queueMicrotask(callback);return 1;},MutationObserver:class{observe(){}}});
 const module=new vm.SourceTextModule(source,{context,async importModuleDynamically(){
  screenImports++;if(holdScreen)await screenGate.promise;
  const screen=new vm.SyntheticModule(['createWorkScreen'],function(){this.setExport('createWorkScreen',()=>{surface.hidden=true;return {show(item){shows++;painted=true;rendered.push(item);},hide(){hides++;painted=false;},update(){},suspend(){}};});},{context});
  await screen.link(()=>{});await screen.evaluate();return screen;
 }});
 await module.link(()=>{});await module.evaluate();
 const api={get:async path=>{if(path==='/limpezas/work/orientacao'){noteReads++;return typeof noteResult==='function'?noteResult():noteResult;}assert.equal(path,'/auth/execucao-ativa');reads++;if(readError)throw readError;return {execucao:null,trabalho:null};},post:async()=>{mutations++;throw Error('Unexpected mutation');}};
 const coordinator=module.namespace.createActiveWorkCoordinator({api,usuarioId:'maid',empresaId:'property',getServerTimeAnchor:()=>null,toast:message=>toasts.push(message)});
 const record={id:'work',quartoId:'room',camareiraId:'maid',status,servicoId:'limpeza',iniciadoEm:status==='em_andamento'?'2026-12-01T12:00:00Z':null};
 const emit=(type,detail)=>win.dispatchEvent(new CustomEvent(type,{detail}));
 const update=()=>emit('zanotto:work-updated',{kind:'limpeza',records:[record]});
 const seed={execucao:status==='em_andamento'?{tipo:'limpeza',id:'work'}:null,trabalho:{tipo:'limpeza',id:'work'}};
 update();const initialVerification=coordinator.verify(seed);if(!holdScreen)await initialVerification;await flush();
 return {coordinator,sourceElement,classes,record,update,emit,reads:()=>reads,shows:()=>shows,hides:()=>hides,mutations:()=>mutations,
  setReadError:error=>{readError=error;},verificationFailures:()=>verificationFailures,setSourceAvailable:value=>{sourceAvailable=value;},painted:()=>painted,
  initialVerification,seed,rendered,releaseScreen:()=>screenGate.resolve(),screenImports:()=>screenImports,focusEvents:()=>focusEvents,hidden:()=>surface.hidden,setHidden:value=>{doc.hidden=value;},
  toasts,noteReads:()=>noteReads,setNoteResult:value=>{noteResult=value;}};
}

test('instruction SSE merges only newer notes without releasing the running service or its original timer anchor',async()=>{
 const h=await harness('em_andamento');h.record.fotos=[{id:'photo'}];const original=structuredClone(h.record),anchor=h.rendered.at(-1).anchor;
 h.setNoteResult({id:'work',observacao:'Trocar toalhas',orientacaoRevisao:1,orientacaoAlteradaEm:'2026-12-12T16:00:00Z'});
 h.emit('zanotto:operation-change',{collections:['limpezas']});await flush();
 const updated=h.rendered.at(-1);assert.equal(updated.record.observacao,'Trocar toalhas');assert.equal(updated.record.iniciadoEm,original.iniciadoEm);
 assert.deepEqual(updated.record.fotos,original.fotos);assert.equal(updated.anchor,anchor);assert.equal(h.hides(),0);assert.equal(h.reads(),0);assert.equal(h.mutations(),0);
 assert.equal(h.toasts.length,1);h.emit('zanotto:operation-change',{collections:['limpezas']});await flush();assert.equal(h.toasts.length,1);
 // An older list response cannot overwrite the already refreshed instructions.
 h.update();await flush();assert.equal(h.rendered.at(-1).record.observacao,'Trocar toalhas');assert.equal(h.coordinator.selected.id,'work');
});

test('a note refresh completed after suspension cannot repaint or notify the old foreground session',async()=>{
 const h=await harness('em_andamento'),gate=deferred(),shows=h.shows();
 h.setNoteResult(()=>gate.promise);h.emit('zanotto:operation-change',{collections:['limpezas']});await flush();
 h.coordinator.suspend();h.setHidden(true);gate.resolve({id:'work',observacao:'Late note',orientacaoRevisao:1});await flush();
 assert.equal(h.shows(),shows);assert.equal(h.toasts.length,0);assert.equal(h.mutations(),0);
});

test('overlapping note invalidations are coalesced and a newer edit during the read is not missed',async()=>{
 const h=await harness('em_andamento'),gate=deferred();let count=0;
 h.setNoteResult(()=>++count===1?gate.promise:{id:'work',observacao:'Segunda edição',orientacaoRevisao:2});
 for(let i=0;i<5;i++)h.emit('zanotto:operation-change',{collections:['limpezas']});
 assert.equal(h.noteReads(),1);gate.resolve({id:'work',observacao:'Primeira edição',orientacaoRevisao:1});await flush();await flush();
 assert.equal(h.noteReads(),2);assert.equal(h.rendered.at(-1).record.observacao,'Segunda edição');assert.equal(h.hides(),0);
 h.setNoteResult(()=>{throw Error('Offline');});h.emit('zanotto:operation-change',{collections:['limpezas']});await flush();
 assert.equal(h.verificationFailures(),0);assert.equal(h.coordinator.selected.id,'work');
});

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

test('a held screen import completed after suspension cannot reveal or focus the stale workflow',async()=>{
 const h=await harness('em_andamento',{holdScreen:true}),original=structuredClone(h.record);
 assert.equal(h.screenImports(),1);assert.equal(h.shows(),0);
 h.coordinator.suspend();h.setHidden(true);h.releaseScreen();
 assert.equal(await h.initialVerification,false);await flush();
 assert.equal(h.hidden(),true);assert.equal(h.shows(),0);assert.equal(h.focusEvents(),0);assert.equal(h.hides(),0);
 assert.equal(h.coordinator.selected.id,'work');assert.equal(h.reads(),0);assert.equal(h.mutations(),0);assert.deepEqual(h.record,original);
});

test('a new foreground verification alone owns a screen import shared with a suspended attempt',async()=>{
 const h=await harness('em_andamento',{holdScreen:true}),original=structuredClone(h.record);
 h.emit('zanotto:suspend');h.update();await flush();const beforeFocus=h.focusEvents();
 const foreground=h.coordinator.verify(h.seed);await flush();assert.equal(h.screenImports(),1);
 h.releaseScreen();assert.equal(await h.initialVerification,false);assert.equal(await foreground,true);await flush();
 assert.equal(h.hidden(),false);assert.equal(h.shows(),1);assert.equal(h.focusEvents(),beforeFocus+1);assert.equal(h.hides(),0);
 assert.equal(h.rendered[0].record,h.record);assert.equal(h.rendered[0].fresh,true);assert.equal(h.coordinator.selected.id,'work');
 assert.equal(h.reads(),0);assert.equal(h.mutations(),0);assert.deepEqual(h.record,original);
});
