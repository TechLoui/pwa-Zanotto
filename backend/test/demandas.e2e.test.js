/** Emulator-only internal work; no PMS or live notification transport. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,generateKeyPairSync} from 'node:crypto';
for(const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])assert.match(process.env[key]||'',/^(?:127\.0\.0\.1|localhost):\d+$/);
const project=process.env.GCLOUD_PROJECT||'demo-camareira';assert.ok(project.startsWith('demo-'));
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
Object.assign(process.env,{FIREBASE_SERVICE_ACCOUNT:JSON.stringify({type:'service_account',project_id:project,client_email:`demandas-test@${project}.iam.gserviceaccount.com`,private_key:privateKey.export({type:'pkcs8',format:'pem'})}),JOBS_ENABLED:'false',WHATSAPP_DRIVER:'console'});
const originalFetch=globalThis.fetch;let externalCalls=0;
globalThis.fetch=(input,...args)=>{const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname)){externalCalls++;throw Error('External HTTP forbidden');}return originalFetch(input,...args);};
const {auth,db}=await import('../src/config/firebase.js');
const {createApp}=await import('../src/app.js');

test('áreas e demandas ficam fora do PMS, com acesso e execução protegidos',{timeout:90000},async t=>{
  const suffix=randomUUID(),empresaId='areas-'+suffix,empresa=db.collection('empresas').doc(empresaId),foreign=db.collection('empresas').doc('areas-other-'+suffix),users=[];
  let server,area,demanda,winner,loser;
  t.after(async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await Promise.all([db.recursiveDelete(empresa),db.recursiveDelete(foreign)]);for(const uid of users){await auth.deleteUser(uid);await db.collection('usuarios').doc(uid).delete();}globalThis.fetch=originalFetch;assert.equal(externalCalls,0);});
  await Promise.all([empresa.set({nome:'Áreas emuladas',ativo:true}),foreign.set({nome:'Outra empresa',ativo:true})]);
  await empresa.collection('config').doc('operacao').set({minFotosConclusao:1});
  async function actor(role,name,tenant=empresaId,fields={}){
    const email=`${name}-${suffix}@demands.test`,u=await auth.createUser({email,password:'demandas-emulator-123'});users.push(u.uid);
    await auth.setCustomUserClaims(u.uid,{role,empresaId:tenant});await db.collection('usuarios').doc(u.uid).set({nome:name,email,role,empresaId:tenant,ativo:true,...fields});
    const r=await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'demandas-emulator-123',returnSecureToken:true})});assert.equal(r.status,200);return{uid:u.uid,token:(await r.json()).idToken};
  }
  const manager=await actor('gestor','gestor'),a=await actor('camareira','Ana'),b=await actor('camareira','Bia'),other=await actor('camareira','Outro',foreign.id),inactive=await actor('camareira','Inativa',empresaId,{ativo:false});
  server=createApp().listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}/api`;
  async function api(user,method,path,body){const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+user.token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json()};}
  const create=(fields={})=>api(manager,'POST','/demandas',{areaId:area.id,titulo:'Apoio na área',descricao:'Organizar cadeiras e recolher materiais.',camareiraId:a.uid,chaveUnica:randomUUID(),...fields});
  await t.test('somente gestão cadastra áreas e valor não gera remuneração',async()=>{
    assert.equal((await api(a,'POST','/areas',{nome:'Piscina'})).status,403);assert.equal((await api(manager,'POST','/areas',{nome:'Piscina',valor:1})).status,400);
    const result=await api(manager,'POST','/areas',{nome:'Quiosque piscina'});assert.equal(result.status,201);area=result.body;assert.equal(area.valor,0);assert.equal(area.tempoMinimoMin,5);
    assert.equal((await api(a,'PATCH','/areas/'+area.id,{nome:'Alterar'})).status,403);
  });
  await t.test('nome equivalente não duplica, inclusive concorrente',async()=>{
    assert.equal((await api(manager,'POST','/areas',{nome:'  QUIOSQUE PISCINA  '})).status,409);
    const results=await Promise.all([1,2].map(()=>api(manager,'POST','/areas',{nome:'Recepção'})));assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    const reception=results.find(r=>r.status===201).body;assert.equal((await api(manager,'PATCH','/areas/'+reception.id,{nome:'Quiosque piscina'})).status,409);
  });
  await t.test('área desativada bloqueia novos pedidos e pode ser reativada',async()=>{
    assert.equal((await api(manager,'PATCH','/areas/'+area.id,{ativo:false})).status,200);assert.equal((await create()).status,400);assert.equal((await api(manager,'PATCH','/areas/'+area.id,{ativo:true})).status,200);
  });
  await t.test('chave128 é idempotente e não pode representar outro pedido',async()=>{
    const input={chaveUnica:'x'.repeat(128)},first=await create(input),repeat=await create(input);assert.equal(first.status,201);assert.equal(repeat.status,200);assert.equal(first.body.id,repeat.body.id);assert.ok(first.body.id.length<=128);demanda=first.body;
    assert.equal((await create({...input,descricao:'Outro pedido'})).status,409);assert.equal((await api(manager,'GET','/demandas/'+demanda.id)).status,200);assert.equal(demanda.camareiraId,a.uid);assert.equal(demanda.valor,0);
  });
  await t.test('perfil, área e responsável são validados no tenant',async()=>{
    assert.equal((await api(a,'POST','/demandas',{areaId:area.id,titulo:'x',descricao:'y'})).status,403);
    await foreign.collection('areas').doc('foreign').set({nome:'Outra',ativo:true});assert.equal((await create({areaId:'foreign'})).status,400);
    for(const camareiraId of [undefined,null,'',other.uid,inactive.uid,manager.uid])assert.equal((await create({camareiraId})).status,400);assert.equal((await create({valor:5})).status,400);
  });
  await t.test('somente responsável seleciona a demanda; não existe disputa de aceite',async()=>{
    const results=await Promise.all([a,b].map(u=>api(u,'POST',`/demandas/${demanda.id}/assumir`,{})));assert.deepEqual(results.map(r=>r.status),[200,403]);winner=a;loser=b;
    assert.equal((await api(winner,'POST',`/demandas/${demanda.id}/assumir`,{})).status,200);assert.equal((await api(loser,'POST',`/demandas/${demanda.id}/iniciar`,{})).status,403);assert.equal((await api(manager,'POST',`/demandas/${demanda.id}/iniciar`,{})).status,403);
  });
  await t.test('relógio5min persiste e payload cliente não reduz duração',async()=>{
    assert.equal((await api(winner,'POST',`/demandas/${demanda.id}/concluir`,{})).status,400);
    const result=await api(winner,'POST',`/demandas/${demanda.id}/iniciar`,{tempoMinimoMinAplicado:0});assert.equal(result.status,200);demanda=result.body;assert.equal(demanda.tempoMinimoMinAplicado,5);assert.equal(Date.parse(demanda.conclusaoLiberadaEm)-Date.parse(demanda.iniciadoEm),300000);
    await api(manager,'PATCH','/areas/'+area.id,{tempoMinimoMin:0});const again=await api(winner,'POST',`/demandas/${demanda.id}/iniciar`,{});assert.equal(again.body.iniciadoEm,demanda.iniciadoEm);assert.equal(again.body.tempoMinimoMinAplicado,5);
    const early=await api(winner,'POST',`/demandas/${demanda.id}/concluir`,{ignorarTempo:true});assert.equal(early.status,400);assert.equal(early.body.details.codigo,'TEMPO_MINIMO_SERVICO');assert.equal((await api(manager,'PATCH',`/demandas/${demanda.id}/atribuir`,{camareiraId:loser.uid})).status,400);
  });
  await t.test('fotos globais protegem conclusão e valor permanece zero',async()=>{
    const start=Date.now()-360000;await empresa.collection('demandas').doc(demanda.id).update({iniciadoEm:new Date(start),conclusaoLiberadaEm:new Date(start+300000)});assert.equal((await api(winner,'POST',`/demandas/${demanda.id}/concluir`,{})).status,400);
    await empresa.collection('demandas').doc(demanda.id).update({fotos:[{id:'proof',path:'only-emulator'}]});const done=await api(winner,'POST',`/demandas/${demanda.id}/concluir`,{valor:999});assert.equal(done.status,200);assert.equal(done.body.valor,0);assert.equal(done.body.status,'concluida');
    for(const collection of ['quartos','limpezas','presenca'])assert.equal((await empresa.collection(collection).get()).size,0);
  });
  await t.test('demanda alheia não aparece nem em aberto; legado sem dona fica só na gestão',async()=>{
    assert.ok((await api(winner,'GET','/demandas')).body.some(d=>d.id===demanda.id));assert.ok(!(await api(loser,'GET','/demandas')).body.some(d=>d.id===demanda.id));assert.equal((await api(loser,'GET','/demandas/'+demanda.id)).status,403);
    const open=await create({camareiraId:winner.uid});await empresa.collection('demandas').doc(open.body.id).update({fotos:[{id:'private',path:'private/path'}]});assert.equal((await api(loser,'GET','/demandas/'+open.body.id)).status,403);assert.ok(!(await api(loser,'GET','/demandas')).body.some(d=>d.id===open.body.id));assert.equal((await api(loser,'GET','/demandas?camareiraId='+winner.uid)).status,403);assert.equal((await api(other,'GET','/demandas/'+open.body.id)).status,404);
    const legacy=empresa.collection('demandas').doc('legacy');await legacy.set({areaId:area.id,areaNome:area.nome,titulo:'Legado privado',descricao:'Somente gestão',camareiraId:null,status:'pendente',solicitadoEm:new Date(),fotos:[],valor:0});
    for(const maid of [a,b]){assert.ok(!(await api(maid,'GET','/demandas')).body.some(d=>d.id==='legacy'));assert.equal((await api(maid,'GET','/demandas/legacy')).status,403);assert.equal((await api(maid,'POST','/demandas/legacy/assumir',{})).status,403);assert.equal((await api(maid,'POST','/demandas/legacy/iniciar',{})).status,403);}
    assert.ok((await api(manager,'GET','/demandas')).body.some(d=>d.id==='legacy'));assert.equal((await api(manager,'PATCH','/demandas/legacy/atribuir',{camareiraId:b.uid})).status,200);assert.ok((await api(b,'GET','/demandas')).body.some(d=>d.id==='legacy'));assert.ok(!(await api(a,'GET','/demandas')).body.some(d=>d.id==='legacy'));
  });
  await t.test('direcionamento idêntico não reenvia; gestão exige outra responsável válida e cancela',async()=>{
    const created=await create({camareiraId:a.uid}),id=created.body.id;assert.equal(created.status,201);assert.equal(created.body.notificacao.enviado,false);const notice=created.body.notificacao.em;
    const repeat=await api(manager,'PATCH',`/demandas/${id}/atribuir`,{camareiraId:a.uid});assert.equal(repeat.status,200);assert.equal(repeat.body.notificacao.em,notice);assert.equal((await api(a,'PATCH',`/demandas/${id}/atribuir`,{camareiraId:b.uid})).status,403);assert.equal((await api(manager,'PATCH',`/demandas/${id}/atribuir`,{camareiraId:other.uid})).status,400);
    assert.equal((await api(manager,'PATCH',`/demandas/${id}/atribuir`,{camareiraId:b.uid})).body.camareiraId,b.uid);for(const camareiraId of [null,'',undefined,inactive.uid,other.uid,manager.uid])assert.equal((await api(manager,'PATCH',`/demandas/${id}/atribuir`,{camareiraId})).status,400);assert.equal((await api(a,'POST',`/demandas/${id}/assumir`,{})).status,403);assert.equal((await api(b,'POST',`/demandas/${id}/assumir`,{})).status,200);
    assert.equal((await api(b,'POST',`/demandas/${id}/cancelar`,{})).status,403);assert.equal((await api(manager,'POST',`/demandas/${id}/cancelar`,{})).body.status,'cancelada');assert.equal((await api(b,'POST',`/demandas/${id}/iniciar`,{})).status,400);
  });
  await t.test('reassignment concorrente ao início preserva uma única responsável válida',async()=>{
    const created=await create({camareiraId:a.uid}),id=created.body.id;
    const [started,assigned]=await Promise.all([api(a,'POST',`/demandas/${id}/iniciar`,{}),api(manager,'PATCH',`/demandas/${id}/atribuir`,{camareiraId:b.uid})]);
    const final=(await empresa.collection('demandas').doc(id).get()).data();
    if(started.status===200){assert.equal(assigned.status,400);assert.equal(final.camareiraId,a.uid);assert.equal(final.status,'em_andamento');assert.equal((await api(b,'GET','/demandas/'+id)).status,403);}
    else{assert.equal(started.status,403);assert.equal(assigned.status,200);assert.equal(final.camareiraId,b.uid);assert.equal(final.status,'pendente');assert.equal((await api(a,'GET','/demandas/'+id)).status,403);}
  });
  await t.test('desativar conta mantém áreas pendentes direcionadas para revisão da gestão',async()=>{
    const created=await create({camareiraId:b.uid}),id=created.body.id;
    assert.equal((await api(manager,'PATCH','/usuarios/'+b.uid,{ativo:false})).status,200);
    assert.equal((await empresa.collection('demandas').doc(id).get()).data().camareiraId,b.uid);
    assert.ok(!(await api(a,'GET','/demandas')).body.some(d=>d.id===id));
    assert.equal((await api(manager,'PATCH',`/demandas/${id}/atribuir`,{camareiraId:a.uid})).body.camareiraId,a.uid);
  });
});
