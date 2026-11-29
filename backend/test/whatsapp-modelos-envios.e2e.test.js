/** Actual notification callers, real emulator persistence, loopback/fake transports only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { EventEmitter } from 'node:events';
for (const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(127\.0\.0\.1|localhost):\d+$/);
const project=process.env.GCLOUD_PROJECT || 'demo-camareira'; assert.ok(project.startsWith('demo-'));

test('os quatro disparos usam os modelos salvos da propriedade', {timeout:90000}, async t=>{
  const messages=[],socketMessages=[],sockets=[];
  const gateway=createServer(async(req,res)=>{let raw='';for await(const part of req)raw+=part;messages.push(JSON.parse(raw));res.writeHead(200,{'Content-Type':'application/json'});res.end('{"ok":true}');});
  gateway.listen(0,'127.0.0.1');await new Promise(resolve=>gateway.once('listening',resolve));
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  Object.assign(process.env,{FIREBASE_SERVICE_ACCOUNT:JSON.stringify({type:'service_account',project_id:project,client_email:`model-send@${project}.iam.gserviceaccount.com`,private_key:privateKey.export({type:'pkcs8',format:'pem'})}),
    ENCRYPTION_KEY:'models-emulator-only',JOBS_ENABLED:'false',WHATSAPP_DRIVER:'webhook',WHATSAPP_WEBHOOK_URL:`http://127.0.0.1:${gateway.address().port}/send`,PUBLIC_APP_URL:'https://app.example'});
  const {db}=await import('../src/config/firebase.js');
  const models=await import('../src/services/whatsapp/modelos.service.js');
  const cleanings=await import('../src/services/limpezas.service.js');
  const demands=await import('../src/services/demandas.service.js');
  const {createRoomServiceReminderRunner}=await import('../src/services/servicoQuarto.reminders.js');
  const {renderizarLembrete}=await import('../src/jobs/servicoQuarto.job.js');
  const {enviar,createWhatsappService}=await import('../src/services/whatsapp.service.js');
  const tenantId='models-send-'+randomUUID(),tenant=db.collection('empresas').doc(tenantId),uid='models-maid-'+randomUUID(),user=db.collection('usuarios').doc(uid);
  const actor={uid:'model-manager',role:'gestor',empresaId:tenantId}; let testService;
  t.after(async()=>{await testService?.shutdown();gateway.closeAllConnections();await new Promise(resolve=>gateway.close(resolve));await db.recursiveDelete(tenant);await user.delete();});
  await tenant.set({nome:'Casa emulada',ativo:true});
  await user.set({nome:'Ana Souza',role:'camareira',empresaId:tenantId,ativo:true,telefone:'5562999990000'});
  const originalRoom={numero:'24',tipo:'Gold',statusLimpeza:'limpo',artaxId:'preserve-real-status-shape',limpezaAtivaId:null};
  await tenant.collection('quartos').doc('room').set(originalRoom);
  const content={servico_atribuido:'ATRIBUÍDO|{propriedade}|{camareira}|{quarto}|{servico}|{origem}|{observacao}|{link}',
    demanda_direcionada:'ÁREA|{propriedade}|{primeiro_nome}|{area}|{demanda}|{descricao}|{link}',
    lembrete_servico_quarto:'LEMBRETE|{propriedade}|{camareira}|{quarto}|{servico}|{horario}|{observacao}|{link}',
    teste_conexao:'TESTE|{propriedade}|{link}'};
  await t.test('editar e pré-visualizar não envia nem muda a conexão',async()=>{
    for(const [id,conteudo] of Object.entries(content)) {await models.salvarModelo(tenantId,id,conteudo,actor);await models.previaModelo(tenantId,id,conteudo);}
    assert.equal(messages.length,0);assert.equal((await tenant.collection('config').doc('whatsapp').get()).exists,false);
  });
  await t.test('atribuição de quarto usa o texto salvo e valores concretos sem tocar o Artax',async()=>{
    const ref=tenant.collection('limpezas').doc('clean');await ref.set({quartoId:'room',quartoNumero:'24',quartoTipo:'Gold',servicoId:'limpeza',servicoNome:'Limpeza',status:'pendente',camareiraId:null,origem:'manual',observacao:'Conferir toalhas',valorAplicado:6});
    await cleanings.atribuir(tenantId,ref.id,uid);
    assert.equal(messages.length,1);assert.equal(messages[0].telefone,'5562999990000');
    assert.equal(messages[0].mensagem,'ATRIBUÍDO|Casa emulada|Ana Souza|24|Limpeza|solicitação da governança|Conferir toalhas|https://app.example/');
    await cleanings.atribuir(tenantId,ref.id,uid);assert.equal(messages.length,1);
    assert.deepEqual((await tenant.collection('quartos').doc('room').get()).data(),originalRoom);
  });
  await t.test('demanda direcionada usa o modelo de área e não duplica aviso idêntico',async()=>{
    await tenant.collection('areas').doc('area').set({nome:'Deck hidro',ativo:true,valor:0,tempoMinimoMin:5});
    const result=await demands.criar(tenantId,{areaId:'area',titulo:'Organizar o deck',descricao:'Conferir mesas {link}',camareiraId:uid,chaveUnica:'same-demand'},actor);
    assert.equal(messages.length,2);assert.equal(messages[1].mensagem,'ÁREA|Casa emulada|Ana|Deck hidro|Organizar o deck|Conferir mesas {link}|https://app.example/demandas');
    await demands.atribuir(tenantId,result.demanda.id,uid,actor);assert.equal(messages.length,2);assert.equal(result.demanda.valor,0);
  });
  await t.test('lembrete usa o renderizador de produção, horário de Brasília e nome atual',async()=>{
    const time=Date.parse('2026-11-29T12:00:00Z');
    await tenant.collection('pedidos_quarto').doc('pedido').set({quartoNumero:'24',servicoNome:'Arrumação',status:'aceito',camareiraId:uid,camareiraNome:'Nome antigo',agendadoPara:new Date(time+900000),proximoLembreteEm:new Date(time-1),expiraEm:new Date(time+3600000),proximaExpiracaoEm:new Date(time+3600000),lembreteTentativas:0,lembreteStatus:'pendente',limpezaId:null,observacao:'Trocar lençóis',cpf:'never-leak-cpf',telefoneHospede:'never-leak-phone'});
    const runner=createRoomServiceReminderRunner({db,now:()=>time,notify:enviar,publicAppUrl:'https://app.example',renderMessage:renderizarLembrete});
    await runner.processarEmpresa(tenantId);assert.equal(messages.length,3);
    assert.equal(messages[2].mensagem,'LEMBRETE|Casa emulada|Ana Souza|24|Arrumação|29/11/2026, 09:15|Trocar lençóis|https://app.example/servico-de-quarto?pedido=pedido');
    assert.doesNotMatch(messages[2].mensagem,/never-leak/);await runner.processarEmpresa(tenantId);assert.equal(messages.length,3);
  });
  await t.test('teste manual usa o quarto modelo mantendo intervalo e socket falso',async()=>{
    testService=createWhatsappService({createAuthStore:async()=>({state:{creds:{registered:true},keys:{}},hasCredentials:true,saveCreds:async()=>{},close:async()=>{},clear:async()=>{}}),
      createSocket:async()=>{const socket={ev:new EventEmitter(),user:{id:'5562999990000@s.whatsapp.net',name:'Falso'},sendMessage:async(jid,body)=>{socketMessages.push({jid,body});return{key:{id:'fake-message'}};},end(){},logout:async()=>{}};sockets.push(socket);return socket;}});
    await testService.conectar(tenantId);sockets[0].ev.emit('connection.update',{connection:'open'});
    for(let i=0;i<100 && !(await testService.obterConfig(tenantId)).configurado;i++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal((await testService.testar(tenantId,'5562999990000')).enviado,true);
    assert.equal(socketMessages.length,1);assert.equal(socketMessages[0].body.text,'TESTE|Casa emulada|https://app.example/');
    await assert.rejects(()=>testService.testar(tenantId,'5562999990000'),error=>error.status===429);
    assert.equal(socketMessages.length,1);assert.deepEqual((await tenant.collection('quartos').doc('room').get()).data(),originalRoom);
  });
});
