/** Shared room map and first-claim transactions; emulator only, no PMS transport. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,generateKeyPairSync} from 'node:crypto';

assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
const project=process.env.GCLOUD_PROJECT || 'demo-camareira';assert.ok(project.startsWith('demo-'));
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
Object.assign(process.env,{FIREBASE_SERVICE_ACCOUNT:JSON.stringify({type:'service_account',project_id:project,client_email:`claim-test@${project}.iam.gserviceaccount.com`,private_key:privateKey.export({type:'pkcs8',format:'pem'})}),JOBS_ENABLED:'false'});
const {auth,db}=await import('../src/config/firebase.js');
const {createApp}=await import('../src/app.js');
const {liberarPendentesDaCamareira}=await import('../src/services/limpezas.service.js');

test('quem assume primeiro fica responsável, sem turno ou rodízio',{timeout:90000},async t=>{
  const suffix=randomUUID(),empresaId=`first-claim-${suffix}`,empresa=db.collection('empresas').doc(empresaId),foreign=db.collection('empresas').doc(`other-${suffix}`),users=[];
  let server;
  t.after(async()=>{if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await Promise.all([db.recursiveDelete(empresa),db.recursiveDelete(foreign)]);for(const user of users){await auth.deleteUser(user.uid);await db.collection('usuarios').doc(user.uid).delete();}});
  await Promise.all([empresa.set({nome:'First claim fixture',ativo:true}),foreign.set({nome:'Other fixture',ativo:true})]);
  async function user(name,role='camareira'){
    const email=`${name}-${suffix}@claim.test`,record=await auth.createUser({email,password:'claim-emulator-123'});users.push(record);
    await auth.setCustomUserClaims(record.uid,{role,empresaId});await db.collection('usuarios').doc(record.uid).set({nome:name,email,role,empresaId,ativo:true});
    const r=await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'claim-emulator-123',returnSecureToken:true})}),body=await r.json();assert.equal(r.status,200);return{uid:record.uid,token:body.idToken};
  }
  const a=await user('Ana'),b=await user('Bia'),gestor=await user('Gestor','gestor');
  server=createApp().listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${server.address().port}/api`;
  async function api(actor,method,path,body){const response=await fetch(base+path,{method,headers:{Authorization:'Bearer '+actor.token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:response.status,body:await response.json()};}
  const room=(id,fields={})=>empresa.collection('quartos').doc(id).set({numero:id,tipo:'Suite',statusLimpeza:'sujo',limpezaAtivaId:null,ativo:true,artaxId:null,qrToken:'never-expose-to-maid',...fields});
  let winner,loser,execution;
  await t.test('duas tentativas simultâneas criam uma execução e um único dono',async()=>{
    await room('dirty');const responses=await Promise.all([a,b].map(actor=>api(actor,'POST','/limpezas/assumir',{quartoId:'dirty'})));
    assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);const index=responses.findIndex(r=>r.status===201);winner=index===0?a:b;loser=index===0?b:a;execution=responses[index].body.limpeza;
    assert.equal(execution.status,'pendente');assert.equal(execution.camareiraId,winner.uid);assert.equal(execution.artaxPendente,false);assert.equal(execution.artaxVersao,0);
    assert.equal((await empresa.collection('limpezas').get()).size,1);const current=(await empresa.collection('quartos').doc('dirty').get()).data();assert.equal(current.limpezaAtivaId,execution.id);assert.equal(current.statusLimpeza,'sujo');
    assert.equal((await empresa.collection('presenca').get()).size,0);assert.equal((await empresa.collection('distribuicao').get()).size,0);
  });
  await t.test('repetição própria é idempotente; mapa compartilhado expõe só o resumo seguro',async()=>{
    const repeat=await api(winner,'POST','/limpezas/assumir',{quartoId:'dirty'});assert.equal(repeat.status,200);assert.equal(repeat.body.assumida,false);assert.equal(repeat.body.limpeza.id,execution.id);
    const map=await api(loser,'GET','/quartos');assert.equal(map.status,200);const value=map.body.find(q=>q.id==='dirty');assert.equal(value.limpezaAtiva.camareiraId,winner.uid);assert.equal(value.limpezaAtiva.status,'pendente');
    for(const key of ['qrToken','artaxId','fotos','observacao'])assert.equal(Object.hasOwn(value,key),false);assert.equal(Object.hasOwn(value.limpezaAtiva,'fotos'),false);
    assert.deepEqual((await api(loser,'GET','/limpezas/ativas')).body,[]);assert.equal((await api(loser,'POST',`/limpezas/${execution.id}/iniciar`,{})).status,403);
  });
  await t.test('responsável inicia sem presença; mapa muda para limpando e mostra o dono',async()=>{
    const started=await api(winner,'POST',`/limpezas/${execution.id}/iniciar`,{});assert.equal(started.status,200);assert.equal(started.body.status,'em_andamento');
    const value=(await api(loser,'GET','/quartos')).body.find(q=>q.id==='dirty');assert.equal(value.statusLimpeza,'em_limpeza');assert.equal(value.limpezaAtiva.status,'em_andamento');assert.equal(value.limpezaAtiva.camareiraId,winner.uid);
  });
  await t.test('solicitação da gestão fica sem dona e o aceite preserva tipo e preço',async()=>{
    await room('manager',{statusLimpeza:'limpo'});await empresa.collection('servicos').doc('arrumacao').set({nome:'Arrumação',ativo:true,valorPadrao:17,valoresPorTipo:{}});
    const created=await api(gestor,'POST','/limpezas',{quartoId:'manager',servicoId:'arrumacao'});assert.equal(created.status,201);assert.equal(created.body.limpeza.camareiraId,null);
    const claim=await api(a,'POST','/limpezas/assumir',{quartoId:'manager'});assert.equal(claim.status,200);assert.equal(claim.body.limpeza.servicoId,'arrumacao');assert.equal(claim.body.limpeza.valorAplicado,17);
  });
  await t.test('quarto limpo sem demanda, IDs inválidos e quarto de outra empresa são recusados',async()=>{
    await room('clean',{statusLimpeza:'limpo'});await foreign.collection('quartos').doc('foreign').set({numero:'foreign',statusLimpeza:'sujo'});
    assert.equal((await api(a,'POST','/limpezas/assumir',{quartoId:'clean'})).status,400);assert.equal((await api(a,'POST','/limpezas/assumir',{quartoId:'../dirty'})).status,400);assert.equal((await api(a,'POST','/limpezas/assumir',{quartoId:'foreign'})).status,404);assert.equal((await api(gestor,'POST','/limpezas/assumir',{quartoId:'clean'})).status,403);
  });
  await t.test('limpeza implícita do quarto sujo continua disponível com padrão inativo no catálogo',async()=>{
    const ref=empresa.collection('servicos').doc('limpeza'),before=await ref.get();
    await ref.set({nome:'Limpeza',ativo:false,valorPadrao:23,valoresPorTipo:{}});await room('inactive-default');
    assert.equal((await api(gestor,'POST','/limpezas',{quartoId:'inactive-default',servicoId:'limpeza'})).status,400,'catálogo inativo segue bloqueado para nova escolha explícita');
    const claim=await api(a,'POST','/limpezas/assumir',{quartoId:'inactive-default'});assert.equal(claim.status,201);assert.equal(claim.body.limpeza.servicoId,'limpeza');assert.equal(claim.body.limpeza.valorAplicado,23);assert.equal((await ref.get()).data().ativo,false,'aceite não reativa o catálogo');
    assert.equal((await api(gestor,'POST',`/limpezas/${claim.body.limpeza.id}/cancelar`,{})).status,200);
    if(before.exists)await ref.set(before.data());else await ref.delete();
  });
  await t.test('presença legada não atribui fila; desativação libera pendentes, preservando execução iniciada',async()=>{
    await room('queue');const created=await api(gestor,'POST','/limpezas',{quartoId:'queue'});assert.equal(created.body.limpeza.camareiraId,null);
    await api(a,'POST','/presenca/checkin',{});await api(a,'POST','/presenca/checkout',{});assert.equal((await empresa.collection('limpezas').doc(created.body.limpeza.id).get()).data().camareiraId,null);
    await api(winner,'POST','/limpezas/assumir',{quartoId:'queue'});assert.equal(await liberarPendentesDaCamareira(empresaId,winner.uid),winner.uid===a.uid?2:1);
    assert.equal((await empresa.collection('limpezas').doc(execution.id).get()).data().camareiraId,winner.uid);assert.equal((await empresa.collection('limpezas').doc(created.body.limpeza.id).get()).data().camareiraId,null);
  });
});
