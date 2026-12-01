/** Firestore emulator plus a read-only fake housekeeping source. No real PMS, jobs or transports. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,generateKeyPairSync} from 'node:crypto';
assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^(?:127\.0\.0\.1|localhost):\d+$/);
const project=process.env.GCLOUD_PROJECT||'demo-camareira';assert(project.startsWith('demo-'));
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
Object.assign(process.env,{FIREBASE_SERVICE_ACCOUNT:JSON.stringify({type:'service_account',project_id:project,client_email:`mirror-fixtures@${project}.iam.gserviceaccount.com`,private_key:privateKey.export({type:'pkcs8',format:'pem'})}),
 JOBS_ENABLED:'false',WHATSAPP_DRIVER:'console',ARTAX_BASE_URL:'http://127.0.0.1:1/pms-api/v1'});
const originalFetch=globalThis.fetch;let forbidden=0;
globalThis.fetch=()=>{forbidden++;throw Error('Real transport forbidden');};
const {db}=await import('../src/config/firebase.js');
const {createStatusMirrorService}=await import('../src/services/espelhoStatusArtax.service.js');

test('shared incoming mirror handles both pages, preserves active work, and accepts new external dirty after completion',{timeout:90000},async t=>{
 const tenant=db.collection('empresas').doc('status-mirror-'+randomUUID()),stateRef=tenant.collection('config').doc('status_artax');
 t.after(async()=>{await db.recursiveDelete(tenant);globalThis.fetch=originalFetch;assert.equal(forbidden,0);});
 let now=Date.now(),hold=false,release,sourceFailure=false,runningStatus='dirty';const calls=[];
 const client={budget:{},async getFresh(path,query){
  assert.equal(path,'/housekeeping');assert.deepEqual(Object.keys(query),['page']);calls.push({method:'GET',path,page:query.page});
  if(sourceFailure)throw Error('Fixture source failure');
  if(hold&&query.page===1)await new Promise(resolve=>release=resolve);
  return{current_page:query.page,total_pages:2,data:{1:{units:query.page===1?[{id:1,status:'dirty'},{id:2,status:runningStatus},{id:3,status:'clean'},{id:4,status:'dirty'},{id:5,status:'clean'}]:[{id:6,status:'dirty'},{id:999,status:'dirty'}]}}};
 },get(){throw Error('Cached read forbidden');},post(){throw Error('PMS write forbidden');},put(){throw Error('PMS write forbidden');},patch(){throw Error('PMS write forbidden');}};
 const make=()=>createStatusMirrorService({now:()=>now,integration:async()=>({client})}),mirror=make();
 const base={ativo:true,limpezaRevisao:7,limpezaAtivaId:null,artaxPendenteLimpezaId:null,statusLimpeza:'limpo',statusArtax:'clean',esperaLimpeza:null};
 const initial=[{...base,artaxId:'1',numero:'01'},{...base,artaxId:'2',numero:'02',statusArtax:'dirty',statusLimpeza:'em_limpeza',limpezaAtivaId:'running'},
  {...base,artaxId:'3',numero:'03',statusLimpeza:'sujo',limpezaAtivaId:'pending'},
  {...base,artaxId:'4',numero:'04',artaxPendenteLimpezaId:'outbox'},
  {...base,artaxId:'5',numero:'05',statusLimpeza:'sujo',esperaLimpeza:{desde:new Date(now-3600000).toISOString(),origem:'artax',referencia:'deteccao'}},
  {...base,artaxId:'6',numero:'06'}];
 await tenant.set({ativo:true,nome:'Mirror fixtures'});
 await tenant.collection('integracoes').doc('artax').set({ativo:true,authMode:'api_key',apiKeyEnc:'injected-fixture-only',atualizadoEm:new Date(now)});
 await Promise.all(initial.map(room=>tenant.collection('quartos').doc('artax_'+room.artaxId).set(room)));
 const task=tenant.collection('limpezas').doc('running'),guard=tenant.collection('execucoes_camareiras').doc('maid');
 await Promise.all([task.set({status:'em_andamento',camareiraId:'maid',quartoId:'artax_2',iniciadoEm:new Date(now-60000),fotos:[]}),guard.set({tipo:'limpeza',id:task.id,revisao:1})]);
 const beforeTasks=(await Promise.all([task.get(),guard.get()])).map(doc=>doc.data());
 const results=await Promise.all([mirror(tenant.id),mirror(tenant.id),mirror(tenant.id)]);
 assert.equal(calls.length,2,'all users and background ticks share two pages, not queries per room/person');
 assert.deepEqual(results[0],results[1]);assert.equal(results[0].changed,3);assert.equal(results[0].protected,3);assert.equal(results[0].unknownUnits,1);assert.equal(results[0].complete,false);
 const all=await tenant.collection('quartos').get();assert.equal(all.size,6,'unknown remote unit does not create a room');
 const byId=new Map(all.docs.map(doc=>[doc.id,doc.data()]));
 assert.equal(byId.get('artax_1').statusLimpeza,'sujo');assert.equal(byId.get('artax_2').statusLimpeza,'em_limpeza');assert.equal(byId.get('artax_3').statusLimpeza,'sujo');
 assert.equal(byId.get('artax_4').statusLimpeza,'limpo');assert.equal(byId.get('artax_5').statusLimpeza,'limpo');assert.equal(byId.get('artax_6').statusLimpeza,'sujo','page two also mirrors incoming dirty');
 assert.deepEqual((await Promise.all([task.get(),guard.get()])).map(doc=>doc.data()),beforeTasks);
 await make()(tenant.id);assert.equal(calls.length,2,'persisted cooldown survives a new controller');
 await tenant.collection('quartos').doc('artax_1').update({statusLimpeza:'limpo',limpezaRevisao:8,esperaLimpeza:null});
 now+=30001;await mirror(tenant.id);assert.equal(calls.length,4);assert.equal((await tenant.collection('quartos').doc('artax_1').get()).data().statusLimpeza,'sujo','external dirty after a newer completed revision is valid');

 await t.test('new external clean and dirty are visible during execution while the task and timer stay intact',async()=>{
  const pointer=tenant.collection('quartos').doc('artax_2');
  assert.equal((await pointer.get()).data().statusLimpeza,'em_limpeza','the unchanged remote dirty did not replace Limpando');
  now+=30001;runningStatus='clean';await mirror(tenant.id);
  const externalClean=(await pointer.get()).data();assert.equal(externalClean.statusLimpeza,'limpo');assert.equal(externalClean.limpezaAtivaId,'running');
  assert.equal(externalClean.statusArtaxDuranteServico.limpezaId,'running');assert.equal(externalClean.statusArtaxDuranteServico.status,'clean');
  const {listar}=await import('../src/services/quartos.service.js');
  const listed=(await listar(tenant.id,{camareira:true})).find(item=>item.id==='artax_2');
  assert.deepEqual(Object.keys(listed.statusArtaxDuranteServico).sort(),['limpezaId','observadoEm','status']);
  assert.equal(typeof listed.statusArtaxDuranteServico.observadoEm,'string');assert.equal(listed.limpezaAtiva.status,'em_andamento');
  now+=30001;await mirror(tenant.id);assert.deepEqual((await pointer.get()).data().statusArtaxDuranteServico,externalClean.statusArtaxDuranteServico,'same external status keeps the original observation marker');
  now+=30001;runningStatus='dirty';await mirror(tenant.id);
  const externalDirty=(await pointer.get()).data();assert.equal(externalDirty.statusLimpeza,'sujo');assert.equal(externalDirty.limpezaAtivaId,'running');assert.equal(externalDirty.statusArtaxDuranteServico.status,'dirty');
  assert.deepEqual((await Promise.all([task.get(),guard.get()])).map(doc=>doc.data()),beforeTasks);
 });

 await t.test('a completion during HTTP defeats the older observed revision',async()=>{
  now+=30001;hold=true;const pending=mirror(tenant.id);
  for(let attempt=0;attempt<100&&!release;attempt++)await new Promise(resolve=>setTimeout(resolve,20));assert(release);
  await tenant.collection('quartos').doc('artax_1').update({statusLimpeza:'limpo',limpezaRevisao:9,esperaLimpeza:null});
  hold=false;release();release=null;const result=await pending;
  assert.equal(result.revisionSkipped,1);assert.equal((await tenant.collection('quartos').doc('artax_1').get()).data().statusLimpeza,'limpo');
 });
 await t.test('a late worker cannot publish after another persisted lease replaces it',async()=>{
  now+=30001;hold=true;const pending=mirror(tenant.id);
  for(let attempt=0;attempt<100&&!release;attempt++)await new Promise(resolve=>setTimeout(resolve,20));assert(release);
  await stateRef.update({leaseId:'new-worker',nextAllowedAt:new Date(now+30000)});
  hold=false;release();release=null;const result=await pending;assert.equal(result.ignored,true);
  assert.equal((await tenant.collection('quartos').doc('artax_1').get()).data().statusLimpeza,'limpo');
 });
 await t.test('disabling the property during HTTP prevents every room mirror write',async()=>{
  now+=30001;hold=true;const before=(await tenant.collection('quartos').get()).docs.map(doc=>doc.data()),pending=mirror(tenant.id);
  for(let attempt=0;attempt<100&&!release;attempt++)await new Promise(resolve=>setTimeout(resolve,20));assert(release);
  await tenant.update({ativo:false});hold=false;release();release=null;
  const result=await pending;assert.equal(result.ignored,true);assert.equal(result.inactive,true);
  assert.deepEqual((await tenant.collection('quartos').get()).docs.map(doc=>doc.data()),before);
  await tenant.update({ativo:true});
 });
 await t.test('editing integration credentials during HTTP discards the old account observation',async()=>{
  now+=180001;hold=true;const before=(await tenant.collection('quartos').get()).docs.map(doc=>doc.data()),pending=mirror(tenant.id);
  for(let attempt=0;attempt<100&&!release;attempt++)await new Promise(resolve=>setTimeout(resolve,20));assert(release);
  await tenant.collection('integracoes').doc('artax').update({apiKeyEnc:'new-injected-fixture-only',atualizadoEm:new Date(now+1)});
  hold=false;release();release=null;const result=await pending;assert.equal(result.ignored,true);
  assert.deepEqual((await tenant.collection('quartos').get()).docs.map(doc=>doc.data()),before);
 });
 await t.test('disabling only the integration during HTTP also prevents all room mirror writes',async()=>{
  now+=30001;hold=true;const before=(await tenant.collection('quartos').get()).docs.map(doc=>doc.data()),pending=mirror(tenant.id);
  for(let attempt=0;attempt<100&&!release;attempt++)await new Promise(resolve=>setTimeout(resolve,20));assert(release);
  await tenant.collection('integracoes').doc('artax').update({ativo:false});
  hold=false;release();release=null;const result=await pending;assert.equal(result.ignored,true);assert.equal(result.inactive,true);
  assert.deepEqual((await tenant.collection('quartos').get()).docs.map(doc=>doc.data()),before);
  await tenant.collection('integracoes').doc('artax').update({ativo:true});
 });
 await t.test('source failure changes only mirror metadata and blocks immediate repeated attempts',async()=>{
  now+=30001;sourceFailure=true;const count=calls.length,before=(await tenant.collection('quartos').get()).docs.map(doc=>doc.data());
  const result=await mirror(tenant.id);assert.equal(result.success,false);assert.equal(calls.length,count+1);
  assert.deepEqual((await tenant.collection('quartos').get()).docs.map(doc=>doc.data()),before);
  await mirror(tenant.id);await make()(tenant.id);assert.equal(calls.length,count+1);
  const stored=(await stateRef.get()).data();assert.equal(stored.nextAllowedAt.toMillis(),now+180000);
 });
});
