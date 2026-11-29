/** Isolated emulator Auth/Firestore; model editing never sends a message. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,generateKeyPairSync} from 'node:crypto';
for(const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])assert.match(process.env[key]||'',/^(?:127\.0\.0\.1|localhost):\d+$/);
const project=process.env.GCLOUD_PROJECT||'demo-camareira';assert.ok(project.startsWith('demo-'));
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
Object.assign(process.env,{FIREBASE_SERVICE_ACCOUNT:JSON.stringify({type:'service_account',project_id:project,client_email:`modelos-test@${project}.iam.gserviceaccount.com`,private_key:privateKey.export({type:'pkcs8',format:'pem'})}),JOBS_ENABLED:'false',WHATSAPP_DRIVER:'console'});
const {auth,db}=await import('../src/config/firebase.js');
const {createApp}=await import('../src/app.js');
const {createModelosService,renderizarModelo}=await import('../src/services/whatsapp/modelos.service.js');

test('modelos pertencem à propriedade e edição/prévia não dispara mensagens',{timeout:90000},async t=>{
  const suffix=randomUUID(),tenant='models-'+suffix,other='models-other-'+suffix,users=[];
  let server;
  t.after(async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}for(const id of [tenant,other])await db.recursiveDelete(db.collection('empresas').doc(id));for(const uid of users){await auth.deleteUser(uid);await db.collection('usuarios').doc(uid).delete();}});
  await Promise.all([db.collection('empresas').doc(tenant).set({nome:'Casa A',ativo:true}),db.collection('empresas').doc(other).set({nome:'Casa B',ativo:true})]);
  async function actor(role,scope=tenant){const email=`${role}-${users.length}-${suffix}@modelos.test`,record=await auth.createUser({email,password:'modelos-emulator-123'});users.push(record.uid);const claims={role,empresaId:role==='super_admin'?null:scope};await auth.setCustomUserClaims(record.uid,claims);await db.collection('usuarios').doc(record.uid).set({nome:role,email,...claims,ativo:true});const r=await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:'modelos-emulator-123',returnSecureToken:true})});assert.equal(r.status,200);return{uid:record.uid,token:(await r.json()).idToken};}
  const manager=await actor('gestor'),maid=await actor('camareira'),foreign=await actor('gestor',other),admin=await actor('super_admin');
  server=createApp().listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}/api/whatsapp`;
  async function api(user,method,path,body,scope){const r=await fetch(base+path,{method,headers:{...(user?{Authorization:'Bearer '+user.token}:{}),'Content-Type':'application/json',...(scope?{'X-Empresa-Id':scope}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json()};}
  const config=id=>db.collection('empresas').doc(id).collection('config').doc('whatsapp_modelos');
  await t.test('acesso é só de gestão; leituras iniciais não criam configuração nem conexão',async()=>{
    assert.equal((await api(null,'GET','/modelos')).status,401);assert.equal((await api(maid,'GET','/modelos')).status,403);
    const list=await api(manager,'GET','/modelos');assert.equal(list.status,200);assert.equal(list.body.modelos.length,4);assert.ok(list.body.modelos.every(m=>!m.personalizado));
    assert.equal((await config(tenant).get()).exists,false);assert.equal((await db.collection('empresas').doc(tenant).collection('config').doc('whatsapp').get()).exists,false);
  });
  await t.test('salvar mantém metadados, substitui somente um modelo e gera variáveis do evento',async()=>{
    const content='Olá {camareira}, {propriedade}: {demanda}, {area}. {link}';
    const saved=await api(manager,'PATCH','/modelos/demanda_direcionada',{conteudo:content});assert.equal(saved.status,200);assert.equal(saved.body.conteudo,content);assert.equal(saved.body.personalizado,true);assert.ok(saved.body.variaveis.some(v=>v.chave==='area'));assert.ok(saved.body.padrao);
    assert.equal(await renderizarModelo(tenant,'demanda_direcionada',{camareira:'Lia',demanda:'Organizar',area:'Deck',link:'https://app.test/demandas'}),'Olá Lia, Casa A: Organizar, Deck. https://app.test/demandas');
    assert.equal((await api(manager,'GET','/modelos')).body.modelos.find(m=>m.id==='teste_conexao').personalizado,false);
  });
  await t.test('prévia não altera o modelo salvo e não consulta conexão',async()=>{
    const before=(await config(tenant).get()).data();
    const preview=await api(manager,'POST','/modelos/demanda_direcionada/previa',{conteudo:'{camareira}: {area}'});assert.equal(preview.status,200);assert.equal(preview.body.mensagem,'Dayane: Quiosque piscina');
    assert.deepEqual((await config(tenant).get()).data(),before);assert.equal((await db.collection('empresas').doc(tenant).collection('config').doc('whatsapp').get()).exists,false);
  });
  await t.test('camareira não edita nem restaura; tokens inválidos não persistem',async()=>{
    for(const [method,path] of [['PATCH','/modelos/teste_conexao'],['POST','/modelos/teste_conexao/restaurar'],['POST','/modelos/teste_conexao/previa']])assert.equal((await api(maid,method,path,{conteudo:'x'})).status,403);
    const before=(await config(tenant).get()).data();
    for(const conteudo of ['{area}','{{propriedade}}','{}','x'.repeat(3001)])assert.equal((await api(manager,'PATCH','/modelos/teste_conexao',{conteudo})).status,400);
    assert.equal((await api(manager,'PATCH','/modelos/constructor',{conteudo:'x'})).status,400);assert.deepEqual((await config(tenant).get()).data(),before);
  });
  await t.test('empresa do token prevalece sobre header e superadmin só altera a selecionada',async()=>{
    await api(foreign,'PATCH','/modelos/teste_conexao',{conteudo:'B: {propriedade}'});
    assert.equal((await api(manager,'GET','/modelos',undefined,other)).body.modelos.find(m=>m.id==='teste_conexao').personalizado,false);
    assert.equal(await renderizarModelo(other,'teste_conexao'),'B: Casa B');
    assert.equal((await api(admin,'PATCH','/modelos/teste_conexao',{conteudo:'A: {propriedade}'},tenant)).status,200);
    assert.equal(await renderizarModelo(tenant,'teste_conexao'),'A: Casa A');assert.equal(await renderizarModelo(other,'teste_conexao'),'B: Casa B');
  });
  await t.test('restaurar remove só o modelo escolhido e mantém os demais',async()=>{
    const restored=await api(manager,'POST','/modelos/teste_conexao/restaurar',{});assert.equal(restored.status,200);assert.equal(restored.body.personalizado,false);assert.equal(restored.body.conteudo,restored.body.padrao);
    assert.equal((await api(manager,'GET','/modelos')).body.modelos.find(m=>m.id==='demanda_direcionada').personalizado,true);
    assert.equal((await config(tenant).get()).data().modelos.teste_conexao,undefined);
    for(const col of ['quartos','limpezas','demandas','whatsapp_sessoes'])assert.equal((await db.collection('empresas').doc(tenant).collection(col).get()).size,0);
  });
});

test('cache de modelos isola propriedades, deduplica leitura e invalida na escrita',async()=>{
  let tick=0,reads=0;const state=new Map([['a',{config:{},propriedade:'Casa A'}],['b',{config:{},propriedade:'Casa B'}]]);
  const service=createModelosService({now:()=>tick,cacheMs:100,read:async id=>{reads++;return structuredClone(state.get(id));},write:async(id,key,content)=>{const item=state.get(id);item.config.modelos||={};if(content===null)delete item.config.modelos[key];else item.config.modelos[key]=content;}});
  await Promise.all([service.listarModelos('a'),service.listarModelos('a')]);assert.equal(reads,1);
  await service.renderizarModelo('a','teste_conexao');assert.equal(reads,1);
  assert.match(await service.renderizarModelo('b','teste_conexao'),/Casa B/);assert.equal(reads,2);
  await service.salvarModelo('a','teste_conexao','Novo {propriedade}');assert.equal(await service.renderizarModelo('a','teste_conexao'),'Novo Casa A');assert.equal(reads,3);
  await service.restaurarModelo('a','teste_conexao');assert.match(await service.renderizarModelo('a','teste_conexao'),/Casa A/);assert.equal(reads,4);
  tick=200;await service.listarModelos('a');assert.equal(reads,5);
  assert.match(await service.renderizarModelo('b','teste_conexao'),/Casa B/);
  await assert.rejects(()=>service.renderizarModelo('../a','teste_conexao'),error=>error.status===400);
});
