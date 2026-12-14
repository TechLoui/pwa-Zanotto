/** Isolated emulator-only management review. No real PMS, messages or users. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
for(const key of ['FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST'])assert.match(process.env[key]||'',/^(127\.0\.0\.1|localhost):\d+$/);
const project=process.env.GCLOUD_PROJECT||'demo-camareira';assert(project.startsWith('demo-'));
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
Object.assign(process.env,{FIREBASE_SERVICE_ACCOUNT:JSON.stringify({type:'service_account',project_id:project,client_email:`reviews@${project}.iam.gserviceaccount.com`,private_key:privateKey.export({type:'pkcs8',format:'pem'})}),ENCRYPTION_KEY:'review-emulator',JOBS_ENABLED:'false',WHATSAPP_DRIVER:'console',ARTAX_BASE_URL:'http://127.0.0.1:1/pms-api/v1'});
const originalFetch=globalThis.fetch;globalThis.fetch=(input,...args)=>{const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);assert(['localhost','127.0.0.1','[::1]'].includes(url.hostname),'No external transport');return originalFetch(input,...args);};
const {db}=await import('../src/config/firebase.js');
const jobs=await import('../src/services/limpezas.service.js'),demands=await import('../src/services/demandas.service.js');
const reviews=await import('../src/services/cancelamentosDirecionados.service.js');
const errorStatus=status=>error=>error.status===status;

test('directed cancellation creates durable scoped review with atomic redirection or closure',{timeout:120000},async t=>{
 const company=db.collection('empresas').doc('review-'+randomUUID()),people=[];await company.set({ativo:true,nome:'Review fixture'});
 await company.collection('servicos').doc('limpeza').set({nome:'Limpeza',ativo:true,tempoMinimoMin:0,valorPadrao:6});
 await company.collection('servicos').doc('arrumacao').set({nome:'Arrumação',ativo:true,tempoMinimoMin:0,valorPadrao:3});
 await company.collection('areas').doc('deck').set({nome:'Deck',ativo:true,tempoMinimoMin:0,valor:0});
 await company.collection('tipos_funcionario').doc('governanta').set({nome:'Governanta',ativo:true,funcaoOperacional:'camareira',permissoes:{quartos:true,servicoQuarto:true},gestao:{ativa:true,abas:['solicitacoes']}});
 const manager={uid:'manager',role:'gestor',empresaId:company.id};
 async function person(nome,tipoFuncionarioId='camareira'){const uid='p-'+randomUUID();people.push(uid);const value={uid,nome,role:'camareira',empresaId:company.id,ativo:true,tipoFuncionarioId};await db.collection('usuarios').doc(uid).set(value);return value;}
 const [ana,bia,dayane]=await Promise.all([person('Ana'),person('Bia'),person('Dayane','governanta')]);
 t.after(async()=>{await db.recursiveDelete(company);for(const id of people)await db.collection('usuarios').doc(id).delete();globalThis.fetch=originalFetch;});
 let n=0;
 async function roomJob({directed=true,service='limpeza',owner=ana}={}){const id='room-'+(++n);await company.collection('quartos').doc(id).set({numero:String(n),tipo:'Suite',ativo:true,artaxId:null,statusLimpeza:'sujo',limpezaAtivaId:null,limpezaRevisao:0});const created=await jobs.solicitar(company.id,{quartoId:id,origem:'manual',servicoId:service,observacao:'Orientação original',...(directed?{camareiraId:owner.uid}:{}),solicitadoPor:manager.uid});if(!directed)await jobs.assumir(company.id,id,owner);return created.limpeza;}
 async function cancel(job,owner=ana){await jobs.cancelar(company.id,job.id,owner,{motivo:'Não consigo concluir'});return reviews.avisoCancelamentoId('limpeza',job.id);}
 await t.test('worker cancellation preserves execution and notifies management once',async()=>{
  const job=await roomJob();await jobs.iniciar(company.id,job.id,ana);await company.collection('limpezas').doc(job.id).update({fotos:[{id:'proof'}]});const before=(await company.collection('limpezas').doc(job.id).get()).data();
  const id=await cancel(job);await cancel(job);const notice=(await company.collection('cancelamentos_direcionados').doc(id).get()).data(),after=(await company.collection('limpezas').doc(job.id).get()).data();
  assert.equal(notice.camareiraNome,'Ana');assert.equal(notice.status,'pendente');assert.equal(notice.motivo,'Não consigo concluir');assert.equal(after.status,'cancelada');assert.deepEqual(after.fotos,before.fotos);assert.deepEqual(after.iniciadoEm,before.iniciadoEm);
  assert((await reviews.listarCancelamentos(company.id,manager)).itens.some(item=>item.id===id));await assert.rejects(reviews.listarCancelamentos(company.id,ana),errorStatus(403));
  await company.collection('demandas').doc('busy-bia').set({status:'em_andamento',camareiraId:bia.uid,titulo:'Em atendimento',solicitadoEm:new Date(),iniciadoEm:new Date()});
  const roster=await reviews.listarResponsaveisCancelamento(company.id,id,manager);assert.equal(roster.itens.find(item=>item.uid===bia.uid).status,'em_atendimento');assert.equal(roster.itens.find(item=>item.uid===ana.uid).status,'livre');
  await reviews.redirecionarCancelamento(company.id,id,manager,{camareiraId:bia.uid});const count=(await company.collection('limpezas').get()).size;
  await reviews.redirecionarCancelamento(company.id,id,manager,{camareiraId:bia.uid});assert.equal((await company.collection('limpezas').get()).size,count);
  const resolved=(await company.collection('cancelamentos_direcionados').doc(id).get()).data(),fresh=(await company.collection('limpezas').doc(resolved.novoRegistroId).get()).data();
  assert.equal(fresh.status,'pendente');assert.equal(fresh.camareiraId,bia.uid);assert.equal(fresh.iniciadoEm,null);assert.equal(fresh.observacao,'Orientação original');assert.equal(resolved.status,'redirecionado');assert.notEqual(resolved.novoRegistroId,job.id);
  await assert.rejects(reviews.redirecionarCancelamento(company.id,id,manager,{camareiraId:ana.uid}),errorStatus(409));assert.equal((await company.collection('limpezas').doc(job.id).get()).data().status,'cancelada');
 });
 await t.test('existing room work blocks redirection; closing review never cancels the other work',async()=>{
  const old=await roomJob(),id=await cancel(old);const other=(await jobs.solicitar(company.id,{quartoId:old.quartoId,origem:'manual',servicoId:'limpeza',camareiraId:bia.uid})).limpeza;
  await assert.rejects(reviews.redirecionarCancelamento(company.id,id,manager,{camareiraId:ana.uid}),errorStatus(409));assert.equal((await company.collection('cancelamentos_direcionados').doc(id).get()).data().status,'pendente');
  await reviews.encerrarCancelamento(company.id,id,manager);await reviews.encerrarCancelamento(company.id,id,manager);assert.equal((await company.collection('limpezas').doc(other.id).get()).data().status,'pendente');
 });
 await t.test('additional directed demand is re-created with a fresh counter and original details',async()=>{
  const old=(await demands.criar(company.id,{tipo:'area',areaId:'deck',titulo:'Organizar',descricao:'Organizar as cadeiras',camareiraId:ana.uid},manager)).demanda;
  await demands.cancelar(company.id,old.id,ana,{motivo:'Preciso de apoio'});const id=reviews.avisoCancelamentoId('demanda',old.id);
  await reviews.redirecionarCancelamento(company.id,id,manager,{camareiraId:bia.uid});const notice=(await company.collection('cancelamentos_direcionados').doc(id).get()).data(),fresh=(await company.collection('demandas').doc(notice.novoRegistroId).get()).data();
  assert.equal(fresh.descricao,'Organizar as cadeiras');assert.equal(fresh.camareiraId,bia.uid);assert.equal(fresh.status,'pendente');assert.equal(fresh.valorAplicado,0);assert.equal(fresh.iniciadoEm,null);assert.equal((await company.collection('demandas').doc(old.id).get()).data().status,'cancelada');
 });
 await t.test('ordinary first acceptance has no directed review',async()=>{const old=await roomJob({directed:false});const id=await cancel(old);assert.equal((await company.collection('cancelamentos_direcionados').doc(id).get()).exists,false);});
 await t.test('a public demand explicitly assigned by management becomes directed for cancellation review',async()=>{
  const old=(await demands.criar(company.id,{tipo:'area',areaId:'deck',titulo:'Conferir o deck',descricao:'Conferir os apoios',destino:'equipe',tipoFuncionarioId:'camareira'},manager)).demanda;
  await demands.atribuir(company.id,old.id,bia.uid,manager);assert.equal((await company.collection('demandas').doc(old.id).get()).data().destino,'direcionada');
  await demands.cancelar(company.id,old.id,bia,{motivo:'Preciso de apoio'});assert.equal((await company.collection('cancelamentos_direcionados').doc(reviews.avisoCancelamentoId('demanda',old.id)).get()).data().status,'pendente');
 });
 await t.test('limited Dayane sees only room reviews, can redirect to herself and cannot use another tenant',async()=>{
  const old=await roomJob(),id=await cancel(old);const actor={...dayane,gestaoOperacional:true};
  const list=await reviews.listarCancelamentos(company.id,actor);assert(list.itens.some(item=>item.id===id));assert(list.itens.every(item=>item.tipo==='limpeza'));
  assert((await reviews.listarResponsaveisCancelamento(company.id,id,actor)).itens.some(item=>item.uid===dayane.uid));
  const directed=await reviews.redirecionarCancelamento(company.id,id,actor,{camareiraId:dayane.uid});
  const own=(await company.collection('limpezas').doc(directed.aviso.novoRegistroId).get()).data();assert.equal(own.camareiraId,dayane.uid);assert.equal(own.status,'pendente');assert.equal(own.iniciadoEm,null);
  await assert.rejects(reviews.listarCancelamentos('other-property',actor),errorStatus(403));
 });
 await t.test('competing redirections or closure create at most one replacement',async()=>{
  const old=await roomJob(),id=await cancel(old),before=(await company.collection('limpezas').get()).size;
  const attempts=await Promise.allSettled([reviews.redirecionarCancelamento(company.id,id,manager,{camareiraId:bia.uid}),reviews.redirecionarCancelamento(company.id,id,manager,{camareiraId:ana.uid}),reviews.encerrarCancelamento(company.id,id,manager)]);
  assert.equal(attempts.filter(item=>item.status==='fulfilled').length,1);const final=(await company.collection('cancelamentos_direcionados').doc(id).get()).data();assert.equal((await company.collection('limpezas').get()).size-before,final.status==='redirecionado'?1:0);
 });
});
