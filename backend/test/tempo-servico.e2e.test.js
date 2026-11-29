/** Durable service timing and server-side completion guard; emulators only. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';

for(const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])assert.match(process.env[key]||'',/^(?:127\.0\.0\.1|localhost):\d+$/);
const project=process.env.GCLOUD_PROJECT||'demo-camareira';assert.ok(project.startsWith('demo-'));
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
Object.assign(process.env,{FIREBASE_SERVICE_ACCOUNT:JSON.stringify({type:'service_account',project_id:project,client_email:`duration-test@${project}.iam.gserviceaccount.com`,private_key:privateKey.export({type:'pkcs8',format:'pem'})}),JOBS_ENABLED:'false',CORS_ORIGINS:'https://app.test'});
const {auth,db}=await import('../src/config/firebase.js');
const {createApp}=await import('../src/app.js');
const {iniciarPedidoQuarto}=await import('../src/services/limpezas.service.js');

test('execução persiste duração e bloqueia encerramento antecipado para qualquer perfil',{timeout:90000},async t=>{
  const suffix=randomUUID(),tenantId=`duration-${suffix}`,tenant=db.collection('empresas').doc(tenantId),users=[];let server,base;
  async function listen(){server=createApp().listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${server.address().port}/api`;}
  async function close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  t.after(async()=>{if(server?.listening)await close();await db.recursiveDelete(tenant);for(const uid of users){await auth.deleteUser(uid);await db.collection('usuarios').doc(uid).delete();}});
  await tenant.set({nome:'Duração emulada',ativo:true});await tenant.collection('config').doc('operacao').set({minFotosConclusao:0});
  async function actor(role){const email=`${role}-${suffix}@duration.test`,user=await auth.createUser({email,password:'duration-emulator-123'});users.push(user.uid);await auth.setCustomUserClaims(user.uid,{role,empresaId:tenantId});await db.collection('usuarios').doc(user.uid).set({nome:role,email,role,empresaId:tenantId,ativo:true});const r=await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'duration-emulator-123',returnSecureToken:true})});assert.equal(r.status,200);return{uid:user.uid,token:(await r.json()).idToken};}
  const maid=await actor('camareira'),manager=await actor('gestor');await listen();
  async function api(user,method,path,body){const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+user.token,'Content-Type':'application/json',Origin:'https://app.test'},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json(),exposed:r.headers.get('access-control-expose-headers')};}
  const ref=id=>tenant.collection('limpezas').doc(id);
  async function room(id){await tenant.collection('quartos').doc(id).set({numero:id,tipo:'Suite',ativo:true,statusLimpeza:'sujo',artaxId:null,limpezaAtivaId:null,limpezaRevisao:0});}
  let execution;
  await t.test('catálogo valida mínimo e valores antigos continuam com zero',async()=>{
    const defaults=await api(manager,'GET','/servicos');assert.equal(defaults.status,200);assert.ok(defaults.body.every(s=>s.tempoMinimoMin===0));assert.match(defaults.exposed,/Date/i);
    for(const tempoMinimoMin of [-1,0.5,1441,null,true])assert.equal((await api(manager,'PATCH','/servicos/limpeza',{tempoMinimoMin})).status,400);
    const saved=await api(manager,'PATCH','/servicos/limpeza',{tempoMinimoMin:5});assert.equal(saved.status,200);assert.equal(saved.body.tempoMinimoMin,5);
  });
  await t.test('assumir não inicia; pendente não pode concluir mesmo com payload forjado',async()=>{
    await room('101');const claim=await api(maid,'POST','/limpezas/assumir',{quartoId:'101'});assert.equal(claim.status,201);execution=claim.body.limpeza;assert.equal(execution.iniciadoEm,null);assert.equal(execution.conclusaoLiberadaEm,null);
    for(const user of [maid,manager])assert.equal((await api(user,'POST',`/limpezas/${execution.id}/concluir`,{iniciadoEm:'2000-01-01T00:00:00Z',tempoMinimoMinAplicado:0})).status,400);
    const started=await api(maid,'POST',`/limpezas/${execution.id}/iniciar`,{tempoMinimoMinAplicado:0});assert.equal(started.status,200);execution=started.body;assert.equal(execution.tempoMinimoMinAplicado,5);assert.equal(Date.parse(execution.conclusaoLiberadaEm)-Date.parse(execution.iniciadoEm),300000);assert.equal(execution.podeConcluirPorTempo,false);assert.ok(execution.servidorAgora);
  });
  await t.test('tempo mínimo é aplicado no servidor para camareira e gestor',async()=>{
    for(const user of [maid,manager]){const early=await api(user,'POST',`/limpezas/${execution.id}/concluir`,{tempoMinimoMinAplicado:0,conclusaoLiberadaEm:'2000-01-01T00:00:00Z',ignorarTempo:true});assert.equal(early.status,400);assert.equal(early.body.details.codigo,'TEMPO_MINIMO_SERVICO');assert.ok(early.body.details.restanteSegundos>0);}
    assert.equal((await ref(execution.id).get()).data().status,'em_andamento');
  });
  await t.test('editar catálogo não altera a execução e reiniciar a API não reinicia o contador',async()=>{
    await api(manager,'PATCH','/servicos/limpeza',{tempoMinimoMin:0});await close();await listen();
    const reopened=(await api(maid,'GET','/limpezas/ativas')).body.find(item=>item.id===execution.id);assert.equal(reopened.iniciadoEm,execution.iniciadoEm);assert.equal(reopened.conclusaoLiberadaEm,execution.conclusaoLiberadaEm);assert.equal(reopened.tempoMinimoMinAplicado,5);assert.equal((await api(maid,'POST',`/limpezas/${execution.id}/concluir`,{})).status,400);
  });
  await t.test('mínimo cumprido permite concluir e preserva duração histórica',async()=>{
    const start=Date.now()-300000;await ref(execution.id).update({iniciadoEm:new Date(start),conclusaoLiberadaEm:new Date(start+300000)});
    const completed=await api(maid,'POST',`/limpezas/${execution.id}/concluir`,{});assert.equal(completed.status,200);assert.equal(completed.body.status,'concluida');assert.equal(completed.body.tempoMinimoMinAplicado,5);
  });
  await t.test('legado exige início válido, enquanto ausência de início nunca libera',async()=>{
    for(const [id,iniciadoEm]of [['legacy',new Date(Date.now()-60000)],['broken',null]]){await room(id);await ref(id).set({quartoId:id,status:'em_andamento',camareiraId:maid.uid,iniciadoEm,fotos:[],valorAplicado:0});}
    assert.equal((await api(maid,'POST','/limpezas/legacy/concluir',{})).status,200);assert.equal((await api(manager,'POST','/limpezas/broken/concluir',{})).status,400);
    assert.equal((await api(manager,'POST','/limpezas/broken/cancelar',{})).status,200,'encerra a execução inválida antes de iniciar outro serviço');
  });
  await t.test('pedido de hóspede fixa duração ao iniciar sem alterar o preço histórico',async()=>{
    await tenant.collection('servicos').doc('arrumacao').set({nome:'Arrumação',ativo:true,tempoMinimoMin:5,valorPadrao:99});await room('guest');const p=tenant.collection('pedidos_quarto').doc('guest');await p.set({quartoId:'guest',status:'aceito',camareiraId:maid.uid,servicoId:'arrumacao',servicoNome:'Arrumação antiga',valorAplicado:15,solicitadoEm:new Date(),agendadoPara:new Date(Date.now()-60000),expiraEm:new Date(Date.now()+60000)});
    const started=await iniciarPedidoQuarto(tenantId,p.id,{uid:maid.uid,role:'camareira'});assert.equal(started.tempoMinimoMinAplicado,5);assert.equal(started.valorAplicado,15);assert.equal(started.servicoNome,'Arrumação antiga');assert.equal(Date.parse(started.conclusaoLiberadaEm)-Date.parse(started.iniciadoEm),300000);assert.equal((await api(maid,'POST',`/limpezas/${started.id}/concluir`,{})).status,400);
  });
});
