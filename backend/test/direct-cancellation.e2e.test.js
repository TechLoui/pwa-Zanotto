/** Direct employee cancellation: isolated emulators; no PMS or WhatsApp transport. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
for (const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert.ok(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type:'service_account', project_id:project,
  client_email:`cancellation@${project}.iam.gserviceaccount.com`, private_key:privateKey.export({type:'pkcs8',format:'pem'}) }),
  JOBS_ENABLED:'false', RECORRENCIAS_JOBS_ENABLED:'false', WHATSAPP_DRIVER:'console', ARTAX_BASE_URL:'http://127.0.0.1:1/pms-api/v1' });
const originalFetch = globalThis.fetch; let externalCalls = 0;
globalThis.fetch = (input,...args) => { const url = new URL(typeof input==='string'||input instanceof URL ? input : input.url);
  if (!['127.0.0.1','localhost','[::1]'].includes(url.hostname) || url.port==='1') { externalCalls++; throw Error('External transport forbidden'); }
  return originalFetch(input,...args); };
const { auth,db } = await import('../src/config/firebase.js');
const { createApp } = await import('../src/app.js');

test('cancelamento próprio exige justificativa, libera execução e preserva o quarto sujo', { timeout:120000 }, async t => {
  const tenant = db.collection('empresas').doc('cancel-'+randomUUID()), otherTenant = db.collection('empresas').doc('cancel-other-'+randomUUID()), users=[];
  await Promise.all([tenant.set({nome:'Cancelamento local',ativo:true}),otherTenant.set({nome:'Outra propriedade local',ativo:true})]);
  await tenant.collection('servicos').doc('limpeza').set({nome:'Limpeza',ativo:true,valorPadrao:6,tempoMinimoMin:5});
  const actor = async (name,empresaId=tenant.id) => { const email=randomUUID()+'@cancel.test', u=await auth.createUser({email,password:'fixture-cancel-only'}); users.push(u.uid);
    await auth.setCustomUserClaims(u.uid,{role:'camareira',empresaId}); await db.collection('usuarios').doc(u.uid).set({nome:name,role:'camareira',empresaId,ativo:true});
    const response=await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'fixture-cancel-only',returnSecureToken:true})});
    assert.equal(response.status,200); return {uid:u.uid,token:(await response.json()).idToken}; };
  const [maid,other,foreign] = await Promise.all([actor('Ana'),actor('Bia'),actor('Outra',otherTenant.id)]);
  const server=createApp().listen(0,'127.0.0.1'); await new Promise(resolve=>server.once('listening',resolve));
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await Promise.all([db.recursiveDelete(tenant),db.recursiveDelete(otherTenant)]);
    await Promise.all(users.map(async uid=>{await auth.deleteUser(uid);await db.collection('usuarios').doc(uid).delete();}));globalThis.fetch=originalFetch;assert.equal(externalCalls,0);});
  const base=`http://127.0.0.1:${server.address().port}/api`;
  async function api(user,method,path,body){const response=await fetch(base+path,{method,headers:{Authorization:'Bearer '+user.token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:response.status,body:await response.json()};}
  const guard=tenant.collection('execucoes_camareiras').doc(maid.uid);
  async function cleaning(id,{running=true,guest=false,roomStatus=running?'em_limpeza':'sujo'}={}){
    const ref=tenant.collection('limpezas').doc(id), now=new Date();
    await tenant.collection('quartos').doc(id).set({numero:id,ativo:true,artaxId:null,statusLimpeza:roomStatus,limpezaAtivaId:id,esperaLimpeza:{desde:now.toISOString(),origem:'manual',referencia:'solicitacao'}});
    await ref.set({quartoId:id,quartoNumero:id,status:running?'em_andamento':'pendente',camareiraId:maid.uid,camareiraNome:'Ana',servicoId:'limpeza',servicoNome:'Limpeza',solicitadoEm:now,iniciadoEm:running?now:null,execucaoRevisao:1,artaxPendente:false,artaxVersao:0,fotos:[],...(guest?{pedidoQuartoId:'pedido-'+id,origem:'hospede'}:{origem:'manual'})});
    if(guest)await tenant.collection('pedidos_quarto').doc('pedido-'+id).set({limpezaId:id,quartoId:id,camareiraId:maid.uid,status:'aceito',proximoLembreteEm:now,lembreteStatus:'pendente'});
    return ref;
  }
  await t.test('vazio, excessivo, objeto, pessoa alheia e outra propriedade não cancelam',async()=>{
    const ref=await cleaning('validation');
    for(const motivo of ['', '  ', 'x'.repeat(1001),{},null])assert.equal((await api(maid,'POST','/limpezas/validation/cancelar',{motivo})).status,400);
    assert.equal((await api(other,'POST','/limpezas/validation/cancelar',{motivo:'Não é meu'})).status,403);
    assert.equal((await api(foreign,'POST','/limpezas/validation/cancelar',{motivo:'Outra casa'})).status,404);
    await db.collection('usuarios').doc(maid.uid).update({ativo:false});
    assert.equal((await api(maid,'POST','/limpezas/validation/cancelar',{motivo:'Indisponível'})).status,403);
    await db.collection('usuarios').doc(maid.uid).update({ativo:true});assert.equal((await ref.get()).data().status,'em_andamento');
    await ref.update({status:'cancelada'});await tenant.collection('quartos').doc('validation').update({limpezaAtivaId:null,statusLimpeza:'sujo'});
  });
  await t.test('confirmação encerra imediatamente, registra motivo e é idempotente',async()=>{
    const ref=await cleaning('own');await guard.set({tipo:'limpeza',id:'own',revisao:1,trabalho:{tipo:'limpeza',id:'own',status:'em_andamento'}});
    const response=await api(maid,'POST','/limpezas/own/cancelar',{motivo:'  Interdição do quarto  '});assert.equal(response.status,200);assert.equal(response.body.status,'cancelada');assert.equal(response.body.motivoCancelamento,'Interdição do quarto');assert.equal(response.body.cancelamentoDireto,true);
    const first=(await ref.get()).data();const room=(await tenant.collection('quartos').doc('own').get()).data();assert.equal(room.statusLimpeza,'sujo');assert.equal(room.limpezaAtivaId,null);assert.ok(room.esperaLimpeza.desde);
    assert.deepEqual((await api(maid,'GET','/auth/execucao-ativa')).body,{execucao:null,trabalho:null});
    assert.equal((await api(maid,'POST','/limpezas/own/cancelar',{motivo:'Nova tentativa'})).status,200);const repeated=(await ref.get()).data();assert.equal(repeated.motivoCancelamento,first.motivoCancelamento);assert.equal(repeated.canceladoEm.toMillis(),first.canceladoEm.toMillis());
  });
  await t.test('cancelar um item da fila mantém a execução atual intacta',async()=>{
    await cleaning('current');await cleaning('queued',{running:false});await guard.set({tipo:'limpeza',id:'current',revisao:1,trabalho:{tipo:'limpeza',id:'current',status:'em_andamento'}});
    assert.equal((await api(maid,'POST','/limpezas/queued/cancelar',{motivo:'Direcionamento incorreto'})).status,200);
    assert.equal((await guard.get()).data().id,'current');assert.equal((await tenant.collection('limpezas').doc('current').get()).data().status,'em_andamento');
    await api(maid,'POST','/limpezas/current/cancelar',{motivo:'Interrompido'});
  });
  await t.test('pedido de hóspede apenas preparado não suja um quarto ainda limpo',async()=>{
    await cleaning('prepared',{running:false,guest:true,roomStatus:'limpo'});await guard.set({tipo:null,id:null,revisao:0,trabalho:{tipo:'limpeza',id:'prepared',status:'pendente'}});
    assert.equal((await api(maid,'POST','/limpezas/prepared/cancelar',{motivo:'Hóspede dispensou o serviço'})).status,200);
    assert.equal((await tenant.collection('quartos').doc('prepared').get()).data().statusLimpeza,'limpo');
    const guest=(await tenant.collection('pedidos_quarto').doc('pedido-prepared').get()).data();assert.equal(guest.status,'cancelado');assert.equal(guest.proximoLembreteEm,null);
  });
  await t.test('área e avulsa próprias encerram com justificativa e sem gerar pagamento',async()=>{
    for(const tipo of ['area','avulsa']){
      const ref=tenant.collection('demandas').doc(tipo);await ref.set({tipo,areaId:tipo==='area'?'deck':null,titulo:'Tarefa '+tipo,camareiraId:maid.uid,status:'em_andamento',iniciadoEm:new Date(),solicitadoEm:new Date(),execucaoRevisao:1,valorAplicado:12,valor:null,pago:false,fotos:[]});
      await guard.set({tipo:'demanda',id:tipo,revisao:1,trabalho:{tipo:'demanda',id:tipo,status:'em_andamento'}});
      assert.equal((await api(maid,'POST',`/demandas/${tipo}/cancelar`,{motivo:'A área está interditada'})).status,200);
      const record=(await ref.get()).data();assert.equal(record.status,'cancelada');assert.equal(record.motivoCancelamento,'A área está interditada');assert.equal(record.pago,false);assert.equal(record.valor,null);
    }
  });
});
