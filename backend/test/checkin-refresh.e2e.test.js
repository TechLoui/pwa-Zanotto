/** Fake PMS transport plus Firestore emulator. No production data, statuses or messages. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,generateKeyPairSync} from 'node:crypto';
assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^(?:127\.0\.0\.1|localhost):\d+$/);
const project=process.env.GCLOUD_PROJECT||'demo-camareira';assert(project.startsWith('demo-'));
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
Object.assign(process.env,{FIREBASE_SERVICE_ACCOUNT:JSON.stringify({type:'service_account',project_id:project,client_email:`checkin-fixtures@${project}.iam.gserviceaccount.com`,private_key:privateKey.export({type:'pkcs8',format:'pem'})}),
 ENCRYPTION_KEY:'checkin-fixture-only-key',ARTAX_BASE_URL:'http://127.0.0.1:1/pms-api/v1',JOBS_ENABLED:'false',WHATSAPP_DRIVER:'console'});
const originalFetch=globalThis.fetch,calls=[];let failure=false;
globalThis.fetch=async(input,options)=>{
 const url=new URL(input);assert.equal(url.origin,'http://127.0.0.1:1');assert.equal(options.method,'GET');assert(['/pms-api/v1/bookings','/pms-api/v1/housekeeping'].includes(url.pathname));
 calls.push({method:options.method,path:url.pathname});
 if(url.pathname.endsWith('/housekeeping'))return new Response(JSON.stringify({current_page:1,total_pages:1,data:{1:{units:[{id:1,status:'dirty'},{id:2,status:'dirty'}]}}}),{status:200,headers:{'Content-Type':'application/json'}});
 assert.equal(url.searchParams.get('status'),'2');
 return new Response(JSON.stringify(failure?{error:'Fixture denied'}:{current_page:1,total_pages:1,bookings:[{booking_id:12,status:2,checkin:day,holder_guest:{name:'PRIVATE FIXTURE'},rooms:[{unit_id:'1'}]}]}),{status:failure?401:200,headers:{'Content-Type':'application/json'}});
};
const {db}=await import('../src/config/firebase.js');
const {encrypt}=await import('../src/utils/crypto.js');
const rooms=await import('../src/services/quartos.service.js');
const {refreshSharedArtaxStatus}=await import('../src/services/espelhoStatusArtax.service.js');
const {diaBrasilia}=await import('../src/services/proximosCheckins.js');
const day=diaBrasilia(Date.now());

test('room-map arrival refresh shares one bounded scan and changes metadata only', {timeout:90000},async t=>{
 const tenant=db.collection('empresas').doc('checkin-refresh-'+randomUUID());
 t.after(async()=>{await db.recursiveDelete(tenant);globalThis.fetch=originalFetch;});
 const room=tenant.collection('quartos').doc('room23'),task=tenant.collection('limpezas').doc('live-task'),guard=tenant.collection('execucoes_camareiras').doc('maid');
 const snapshot=tenant.collection('config').doc('proximos_checkins');
 await Promise.all([
  tenant.set({nome:'Fixture only',ativo:true}),
  tenant.collection('integracoes').doc('artax').set({ativo:true,authMode:'api_key',apiKeyEnc:encrypt('fixture-only-no-real-key')}),
  room.set({numero:'Suíte Gold (23)',artaxId:'1',ativo:true,statusLimpeza:'em_limpeza',limpezaAtivaId:task.id,limpezaRevisao:7}),
  tenant.collection('quartos').doc('room2').set({numero:'02',artaxId:'2',ativo:true,statusLimpeza:'sujo',limpezaAtivaId:null,limpezaRevisao:4}),
  task.set({quartoId:room.id,status:'em_andamento',camareiraId:'maid',servicoId:'limpeza',iniciadoEm:new Date(Date.now()-60000)}),
  guard.set({tipo:'limpeza',id:task.id,trabalho:{tipo:'limpeza',id:task.id,status:'em_andamento'},revisao:4}),
  snapshot.set({completa:true,inicio:'2026-01-01',fim:'2026-01-07',atualizadoEm:new Date(Date.now()-33*3600000),quartos:{room2:{data:'2026-01-02',precisao:'dia',origem:'artax'}}}),
 ]);
 await refreshSharedArtaxStatus(tenant.id);
 const before=(await Promise.all([room.get(),task.get(),guard.get()])).map(doc=>doc.data());
 const maps=await Promise.all(Array.from({length:4},()=>rooms.listar(tenant.id,{camareira:true})));
 assert.equal(calls.filter(call=>call.path.endsWith('/bookings')).length,1,'one shared confirmed-list scan for concurrent map reads');
 assert.equal(calls.filter(call=>call.path.endsWith('/housekeeping')).length,1,'incoming status has one shared scan too');
 for(const map of maps){assert.deepEqual(map.map(item=>item.id),['room2','room23']);assert.equal(map.find(item=>item.id===room.id).proximoCheckin.data,day);assert.equal(map.find(item=>item.id==='room2').proximoCheckin,null);}
 assert.deepEqual((await Promise.all([room.get(),task.get(),guard.get()])).map(doc=>doc.data()),before);
 const updated=(await snapshot.get()).data();assert.equal(updated.completa,true);assert.equal(updated.inicio,day);assert.equal(updated.erroAtualizacao,null);assert.equal(Object.keys(updated.quartos).length,1);
 assert(!JSON.stringify(updated).includes('PRIVATE FIXTURE'));assert(!JSON.stringify(updated).includes('booking_id'));
 await rooms.listar(tenant.id);assert.equal(calls.length,2,'fresh metadata never queries PMS per room/poll');
});

test('transport failure preserves usable metadata and persists retry cooldown', {timeout:90000},async t=>{
 const tenant=db.collection('empresas').doc('checkin-failure-'+randomUUID());
 const snapshot=tenant.collection('config').doc('proximos_checkins');
 t.after(async()=>{await db.recursiveDelete(tenant);globalThis.fetch=originalFetch;});
 // Node test files isolate their module globals; explicitly restore our local fixture for this test.
 globalThis.fetch=async(input,options)=>{const url=new URL(input);assert.equal(url.origin,'http://127.0.0.1:1');assert.equal(options.method,'GET');assert(['/pms-api/v1/bookings','/pms-api/v1/housekeeping'].includes(url.pathname));calls.push({method:'GET',path:url.pathname});return url.pathname.endsWith('/housekeeping')?new Response(JSON.stringify({total_pages:1,data:{1:{units:[{id:1,status:'dirty'}]}}}),{status:200,headers:{'Content-Type':'application/json'}}):new Response(JSON.stringify({error:'Fixture denied'}),{status:401,headers:{'Content-Type':'application/json'}});};
 await Promise.all([
  tenant.set({nome:'Failure fixture',ativo:true}),tenant.collection('integracoes').doc('artax').set({ativo:true,authMode:'api_key',apiKeyEnc:encrypt('another-fixture-only-key')}),
  tenant.collection('quartos').doc('room').set({numero:'23',artaxId:'1',ativo:true,statusLimpeza:'sujo'}),
  snapshot.set({completa:true,inicio:day,fim:day,atualizadoEm:new Date(Date.now()-3600000),quartos:{room:{data:day,precisao:'dia',origem:'artax'}}}),
 ]);
 await refreshSharedArtaxStatus(tenant.id);
 const count=calls.length,first=await rooms.listar(tenant.id,{camareira:true});
 assert.equal(first[0].proximoCheckin.data,day);assert.equal(calls.length,count+1);
 const stored=(await snapshot.get()).data();assert.equal(stored.completa,true);assert(stored.erroAtualizacao);assert(stored.proximaTentativaEm.toMillis()>Date.now());
 await rooms.listar(tenant.id,{camareira:true});assert.equal(calls.length,count+1);
});
