import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const source=await fs.readFile(new URL('../public/assets/js/work-screen.js',import.meta.url),'utf8');
const timingSource=source.slice(source.indexOf('  function timing()'),source.indexOf('  function minimumLabel()'));
const timerSource=await fs.readFile(new URL('../public/assets/js/service-timer.js',import.meta.url),'utf8');
const {executionTiming}=await import('data:text/javascript;base64,'+Buffer.from(timerSource).toString('base64'));

test('reconnecting keeps elapsed time readable without authorizing finalization from the old anchor',()=>{
 const serverMs=Date.parse('2026-12-01T15:00:00Z'),context=vm.createContext({executionTiming,Number,Math,Date,
  trusted:true,navigator:{onLine:true},document:{hidden:false},performance:{now:()=>5000},
  usableAnchor:value=>Number.isFinite(value?.serverEpochMs)&&Number.isFinite(value?.performanceMs),
  current:{anchor:{serverEpochMs:serverMs,performanceMs:0},record:{status:'em_andamento',iniciadoEm:new Date(serverMs-120000).toISOString(),tempoMinimoMinAplicado:1,conclusaoLiberadaEm:new Date(serverMs-60000).toISOString()}}});
 vm.runInContext(timingSource+'\nthis.timing=timing;',context);
 let clock=context.timing();assert.equal(clock.elapsedMs,125000);assert.equal(clock.canConclude,true);
 context.trusted=false;context.document.hidden=true;context.navigator.onLine=false;context.performance.now=()=>9000;
 clock=context.timing();assert.equal(clock.valid,true);assert.equal(clock.elapsedMs,129000);assert.equal(clock.synchronized,false);assert.equal(clock.canConclude,false);
 context.document.hidden=false;context.navigator.onLine=true;context.performance.now=()=>12000;
 clock=context.timing();assert.equal(clock.elapsedMs,132000);assert.equal(clock.synchronized,false);assert.equal(clock.canConclude,false);
 context.trusted=true;clock=context.timing();assert.equal(clock.canConclude,true);
});
