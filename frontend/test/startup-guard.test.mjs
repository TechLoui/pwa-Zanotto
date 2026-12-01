import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const layout=await fs.readFile(new URL('../app/views/layouts/main.php',import.meta.url),'utf8');
const source=layout.match(/<script data-startup-guard>([\s\S]*?)<\/script>/)?.[1];assert(source,'Independent classic startup guard exists');
function harness({privatePage=true,hidden=false,submitEnabled=false}={}){
 const classes=new Set(privatePage?['page-private','is-loading']:['page-public']),win=new EventTarget(),doc=new EventTarget(),timers=new Map(),children=[];
 let sequence=0,reloads=0,existingRecovery=false,observer;
 const main={inert:true};doc.hidden=hidden;doc.body={classList:{contains:value=>classes.has(value)},appendChild:node=>{children.push(node);node.remove=()=>{node.removed=true;};}};
 const submit={disabled:!submitEnabled};doc.querySelector=selector=>selector.startsWith('#form-login')?submit:selector.startsWith('#session-recovery')&&existingRecovery?{}:null;
 doc.createElement=()=>{const button=new EventTarget();button.focus=()=>{button.focused=true;};return{setAttribute(){},querySelector:()=>button,button,removed:false};};
 class Observer{constructor(callback){this.callback=callback;this.disconnected=false;observer=this;}observe(){}disconnect(){this.disconnected=true;}}
 const context=vm.createContext({window:win,document:doc,MutationObserver:Observer,location:{reload:()=>reloads++},setTimeout:(callback,delay)=>{const id=++sequence;timers.set(id,{callback,delay});return id;},clearTimeout:id=>timers.delete(id)});
 vm.runInContext(source,context);
 const run=()=>{const next=timers.entries().next();assert(!next.done,'A bounded timeout is scheduled');const[id,item]=next.value;timers.delete(id);item.callback();};
 return{classes,win,doc,main,submit,timers,children,run,reloads:()=>reloads,observer:()=>observer,existing:value=>{existingRecovery=value;}};
}
test('a stalled private boot gets a recovery control without unlocking protected actions or clearing a saved login',()=>{
 const h=harness();assert.equal([...h.timers.values()][0].delay,18000);h.run();assert.equal(h.children.length,1);assert.equal(h.children[0].id,'startup-recovery');assert.equal(h.main.inert,true);assert.equal(h.classes.has('is-loading'),true);
 h.children[0].button.dispatchEvent(new Event('click'));assert.equal(h.reloads(),1);
});
test('verified private boot cancels the independent timeout and does not show a false recovery',()=>{
 const h=harness();h.classes.delete('is-loading');h.observer().callback();assert.equal(h.timers.size,0);assert.equal(h.children.length,0);assert.equal(h.observer().disconnected,true);
});
test('a late verified resume removes an already visible fallback without changing protected state',()=>{
 const h=harness();h.run();h.win.dispatchEvent(new Event('zanotto:resume'));assert.equal(h.children[0].removed,true);assert.equal(h.main.inert,true);assert.equal(h.classes.has('is-loading'),true);
});
test('the real application recovery owns errors instead of stacking two recovery surfaces',()=>{
 const prior=harness();prior.existing(true);prior.run();assert.equal(prior.children.length,0);assert.equal(prior.observer().disconnected,true);
 const late=harness();late.run();late.win.dispatchEvent(new Event('zanotto:boot-recovery'));assert.equal(late.children[0].removed,true);
});
test('background time never opens a recovery; returning to foreground starts a bounded deadline',()=>{
 const h=harness({hidden:true});assert.equal(h.timers.size,0);h.doc.hidden=false;h.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(h.timers.size,1);h.doc.hidden=true;h.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(h.timers.size,0);
 h.doc.hidden=false;h.doc.dispatchEvent(new Event('visibilitychange'));h.run();assert.equal(h.children.length,1);
});
test('login readiness uses the enabled form and never enables it on timeout',()=>{
 const h=harness({privatePage:false});h.run();assert.equal(h.submit.disabled,true);h.submit.disabled=false;h.observer().callback();assert.equal(h.children[0].removed,true);
 const ready=harness({privatePage:false,submitEnabled:true});assert.equal(ready.timers.size,0);assert.equal(ready.children.length,0);
});
