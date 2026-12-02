/** Additional-area work is local to the property. No PMS/room/cleaning mutation. */
import { createHash } from 'node:crypto';
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { env } from '../config/env.js';
import { docToJson } from '../utils/serialize.js';
import { badRequest, forbidden, notFound, HttpError } from '../utils/httpError.js';
import { camposInicioComTempo, comRelogioExecucao, exigirTempoParaConcluir } from './tempoExecucao.js';
import { validarTempoMinimo, validarValor } from './servicos.validation.js';
import { exigirPermissaoOperacional, obter as obterTipoFuncionario, listar as listarTipos } from './tiposFuncionario.service.js';
import { exigirGestaoOperacional, exigirAbaGestao, assertOperationalTarget } from './operationalManagement.service.js';
import { enviarMensagemModelo } from './notificacao.service.js';
import { contextoDemandaDirecionada } from './whatsapp/contextos.js';
import { ABERTAS, validarDemanda, validarId, validarFiltros, texto } from './demandas.validation.js';
import { prepararInicioExecucao, prepararFimExecucao, prepararFocoTrabalho, prepararEntradaFila } from './execucaoAtiva.service.js';
import { solicitarCancelamento as registrarPedidoCancelamento, recusarCancelamento as registrarRecusaCancelamento, encerrarPedidoCancelamento, prepararCancelamentoDireto } from './cancelamento.service.js';
import { prepararAvisoCancelamento } from './cancelamentosDirecionados.service.js';

const demandas = empresaId => tenantCollection(empresaId, 'demandas');
const areaRef = (empresaId,id) => tenantCollection(empresaId, 'areas').doc(id);
const demandaRef = (empresaId,id) => demandas(empresaId).doc(validarId(id, 'Demanda'));
const gestao = user => [ROLES.GESTOR,ROLES.SUPER_ADMIN].includes(user?.role) || user?.gestaoOperacional === true;
function exigirGestao(user) { if (!gestao(user)) throw forbidden(); }
const limitedManager=user=>user?.role===ROLES.CAMAREIRA&&user.gestaoOperacional===true;
const recordType=(record,profile)=>record.tipoFuncionarioId||(profile?.role===ROLES.CAMAREIRA?profile.tipoFuncionarioId||'camareira':null);
export async function filtrarDemandasGestao(empresaId, docs, user) {
  if (!limitedManager(user)) return docs;
  const [types, profiles] = await Promise.all([listarTipos(empresaId), docs.some(doc => !doc.data().tipoFuncionarioId) ? db.collection('usuarios').where('empresaId', '==', empresaId).get() : null]);
  const catalog = new Map(types.map(tipo => [tipo.id, tipo])), people = new Map(profiles?.docs.map(doc => [doc.id, doc.data()]) || []);
  return docs.filter(doc => { const value = doc.data(); return value.funcaoOperacional === 'camareira' || catalog.get(recordType(value, people.get(value.camareiraId)))?.permissoes.quartos === true; });
}
export async function exigirEscopoDemanda(tx,empresaId,record,user){
  if(!limitedManager(user))return;
  let profile=null;if(!record.tipoFuncionarioId&&record.camareiraId){const ref=db.collection('usuarios').doc(record.camareiraId),snapshot=await(tx?tx.get(ref):ref.get());profile=snapshot.data();if(profile?.empresaId!==empresaId)profile=null;}
  const id = recordType(record, profile);
  const tipo = id ? await obterTipoFuncionario(empresaId, id, { tx }) : null;
  if(record.funcaoOperacional !== 'camareira' && tipo?.permissoes.quartos !== true)throw forbidden('A gestão delegada só pode gerenciar demandas de camareiras');
}

/** Cache each area's current preview per response; execution keeps its applied rule. */
async function comTempoPrevisto(empresaId, itens) {
  const tempos = new Map();
  return Promise.all(itens.map(async item => {
    if (item.status !== 'pendente') return item;
    if (item.tipo === 'avulsa') return { ...item, tempoMinimoMin: validarTempoMinimo(item.tempoMinimoMin ?? 5) };
    if (!tempos.has(item.areaId)) tempos.set(item.areaId, areaRef(empresaId, item.areaId).get().then(doc => {
      try { return validarTempoMinimo(doc.data()?.tempoMinimoMin ?? 5); }
      catch (error) { if (error.status === 400) return null; throw error; }
    }));
    return { ...item, tempoMinimoMin: await tempos.get(item.areaId) };
  }));
}

const publicaPara = (value,user) => value.destino === 'equipe' && !value.camareiraId && value.status === 'pendente' && value.tipoFuncionarioId === user?.tipoFuncionarioAtual;
function documentar(doc, user) {
  const raw = docToJson(doc), { solicitacaoHash, ...value } = raw;
  if (user?.role === ROLES.CAMAREIRA && !gestao(user) && value.camareiraId !== user.uid && !publicaPara(value,user)) {
    throw forbidden('Esta demanda não está atribuída a você');
  }
  const tipo = value.tipo === 'avulsa' ? 'avulsa' : 'area';
  return comRelogioExecucao({ ...value, tipo, ...(tipo === 'area' ? { valor: 0, valorAplicado: 0 } : { areaId: null, areaNome: null, valor: value.valor ?? null, valorAplicado: value.valorAplicado ?? 0 }) });
}
async function validarCamareira(tx, empresaId, uid) {
  try { return await exigirPermissaoOperacional(empresaId, validarId(uid, 'Funcionário'), null, { tx }); }
  catch (error) { if ([400, 403].includes(error.status)) throw badRequest('Funcionário indisponível nesta propriedade'); throw error; }
}
function atribuicao(camareira) {
  return { camareiraId: camareira?.uid ?? null, camareiraNome: camareira?.nome ?? null, atribuidaEm: camareira ? FieldValue.serverTimestamp() : null };
}
function exigirPropria(user, demanda) {
  if (user?.role !== ROLES.CAMAREIRA || demanda.camareiraId !== user.uid) throw forbidden('Somente o funcionário responsável pode executar esta demanda');
}
export async function avisarDemanda(empresaId,id,camareira,demanda,versao) {
  if (!camareira) return;
  let resultado;
  if (!camareira.telefone) resultado = { enviado: false, motivo: 'Funcionário sem WhatsApp cadastrado' };
  else {
    try { resultado = await enviarMensagemModelo(empresaId, camareira.telefone, 'demanda_direcionada', contextoDemandaDirecionada(camareira, demanda, env.publicAppUrl)); }
    catch { resultado = { enviado: false, motivo: 'Não foi possível enviar o aviso' }; }
  }
  const notificacao = { enviado: resultado.enviado === true, motivo: resultado.enviado ? null : String(resultado.motivo || 'Aviso não enviado').slice(0,250), em: FieldValue.serverTimestamp() };
  // A late delivery result must not overwrite a newer assignment's result.
  try {
    await db.runTransaction(async tx => {
      const ref = demandaRef(empresaId,id), current = await tx.get(ref);
      if (current.exists && current.data().atribuicaoVersao === versao && current.data().camareiraId === camareira.uid) tx.update(ref, { notificacao });
    });
  } catch { /* A committed demand remains valid even when recording delivery fails. */ }
}

export async function buscar(empresaId,id,user) {
  if (limitedManager(user)) user = await exigirAbaGestao(empresaId, user, ['inicio', 'demandas', 'servicos', 'financeiro', 'relatorios']);
  const doc = await demandaRef(empresaId,id).get();
  if (!doc.exists) throw notFound('Demanda não encontrada');
  await exigirEscopoDemanda(null,empresaId,doc.data(),user);
  if(user?.role===ROLES.CAMAREIRA&&!gestao(user)&&doc.data().camareiraId!==user.uid){ const perfil=await exigirPermissaoOperacional(empresaId,user.uid);user={...user,tipoFuncionarioAtual:perfil.tipoFuncionarioId}; }
  const [demanda] = await comTempoPrevisto(empresaId, [documentar(doc,user)]);
  return demanda;
}
export async function listar(empresaId,filtros,user) {
  if (limitedManager(user)) user = await exigirAbaGestao(empresaId, user, ['inicio', 'demandas', 'servicos', 'financeiro', 'relatorios']);
  const filter = validarFiltros(filtros);
  let docs;
  if (user.role === ROLES.CAMAREIRA && !gestao(user)) {
    if (filter.camareiraId && filter.camareiraId !== user.uid) throw forbidden('Você só pode consultar suas próprias demandas');
    const perfil=await exigirPermissaoOperacional(empresaId,user.uid);
    user={...user,tipoFuncionarioAtual:perfil.tipoFuncionarioId};
    let ownedQuery=demandas(empresaId).where('camareiraId','==',user.uid);if(filter.abertas)ownedQuery=ownedQuery.where('status','in',ABERTAS);
    const [own,pool]=await Promise.all([ownedQuery.limit(1000).get(),demandas(empresaId).where('filaPublicaTipo','==',perfil.tipoFuncionarioId).limit(1000).get()]);
    docs=[...own.docs,...pool.docs.filter(doc=>publicaPara(doc.data(),user))];
  } else {
    exigirGestao(user);
    docs = (await demandas(empresaId).orderBy('solicitadoEm','desc').limit(1000).get()).docs;
    docs = await filtrarDemandasGestao(empresaId, docs, user);
  }
  return comTempoPrevisto(empresaId, docs.map(doc => documentar(doc,user)).filter(d => (!filter.status || d.status === filter.status)
    && (!filter.areaId || d.areaId === filter.areaId) && (!filter.camareiraId || d.camareiraId === filter.camareiraId) && (!filter.tipo || d.tipo === filter.tipo))
    .filter(d=>!filter.abertas||ABERTAS.includes(d.status)).sort((a,b) => String(b.solicitadoEm).localeCompare(String(a.solicitadoEm)) || a.id.localeCompare(b.id)));
}
export async function criar(empresaId,input,user,opcoes={}) {
  exigirGestao(user);
  const dados = validarDemanda(input), ref = dados.chaveUnica ? demandas(empresaId).doc('req_' + createHash('sha256').update(dados.chaveUnica).digest('hex')) : demandas(empresaId).doc();
  const hash = createHash('sha256').update(JSON.stringify({ ...dados, solicitadoPor: user.uid })).digest('hex');
  const result = await db.runTransaction(async tx => {
    await exigirGestaoOperacional(empresaId,user,{tx});
    const existente = await tx.get(ref);
    const redirecionamento=opcoes.prepararRedirecionamento?await opcoes.prepararRedirecionamento(tx,ref.id):null;
    if(redirecionamento&&existente.exists!==redirecionamento.reutilizada)throw new HttpError(409,'O vínculo desta solicitação foi alterado. Atualize os avisos.');
    if (existente.exists) {
      if (!redirecionamento?.reutilizada && existente.data().solicitacaoHash !== hash) throw new HttpError(409,'Esta chave já foi utilizada para outra solicitação');
      return { criada: false };
    }
    const {demanda,camareira,gravarFila}=await prepararConteudoDemanda(tx,empresaId,dados,user,ref.id);
    tx.create(ref,{...demanda,solicitacaoHash:hash});
    gravarFila();
    redirecionamento?.gravar();
    return { criada: true, camareira, demanda };
  });
  if (result.criada && result.camareira) await avisarDemanda(empresaId,ref.id,result.camareira,result.demanda,1);
  return { criada: result.criada, demanda: await buscar(empresaId,ref.id,user) };
}
/** Reads only; callers commit after all transaction reads, including schedule guards. */
export async function prepararConteudoDemanda(tx,empresaId,dados,user,id) {
    user = await exigirGestaoOperacional(empresaId, user, { tx });
    const areaDoc = dados.tipo === 'area' ? await tx.get(areaRef(empresaId,dados.areaId)) : null;
    if (dados.tipo === 'area' && (!areaDoc.exists || areaDoc.data().ativo !== true)) throw badRequest('Área inativa ou não encontrada');
    const camareira = dados.destino==='equipe'?null:await validarCamareira(tx,empresaId,dados.camareiraId);
    if(camareira)assertOperationalTarget(user,camareira);
    const tipo=camareira?{id:camareira.tipoFuncionarioId,nome:camareira.tipoFuncionarioNome,funcaoOperacional:camareira.funcaoOperacional}:await obterTipoFuncionario(empresaId,dados.tipoFuncionarioId,{tx,exigirAtivo:true});
    if(!camareira)assertOperationalTarget(user,{role:ROLES.CAMAREIRA,tipoFuncionarioId:tipo.id,funcaoOperacional:tipo.funcaoOperacional,permissoesOperacionais:tipo.permissoes,ativo:true});
    const gravarFila=await prepararEntradaFila(tx,empresaId,camareira?.uid,{tipo:'demanda',id});
    const demanda={
      tipo: dados.tipo, areaId: dados.areaId, areaNome: areaDoc?.data().nome || null, local: dados.local,
      titulo: dados.titulo, descricao: dados.descricao, tempoMinimoMin: dados.tempoMinimoMin,
      ...atribuicao(camareira),destino:dados.destino||'direcionada',filaPublica:dados.destino==='equipe',filaPublicaTipo:dados.destino==='equipe'?tipo.id:null,tipoFuncionarioId:tipo.id,tipoFuncionarioNome:tipo.nome,funcaoOperacional:tipo.funcaoOperacional,
      atribuicaoVersao: 1, status: 'pendente', valorAplicado: dados.valorAplicado, valor: dados.tipo === 'area' ? 0 : null, pago: false, pagoEm: null,
      solicitadoPor: user.uid, solicitadoEm: FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp(),
      iniciadoEm: null, concluidoEm: null, canceladoEm: null, fotos: [],
      notificacao: null,
    };
    return {demanda,camareira,gravarFila};
}
export async function assumir(empresaId,id,user) {
  if (user.role !== ROLES.CAMAREIRA) throw forbidden();
  const ref = demandaRef(empresaId,id);
  await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Demanda não encontrada');
    const atual=doc.data(),perfil=await validarCamareira(tx,empresaId,user.uid);
    const podeAssumir=publicaPara(atual,{...user,tipoFuncionarioAtual:perfil.tipoFuncionarioId});
    if(!podeAssumir)exigirPropria(user,atual);
    if (!ABERTAS.includes(atual.status)) throw badRequest('Esta demanda já foi encerrada');
    const gravarFoco = await prepararFocoTrabalho(tx, empresaId, user.uid, { tipo: 'demanda', id, status: atual.status });
    if(podeAssumir)tx.update(ref,{...atribuicao(perfil),filaPublica:false,filaPublicaTipo:null,atribuicaoVersao:FieldValue.increment(1),atualizadoEm:FieldValue.serverTimestamp()});
    gravarFoco();
  });
  return buscar(empresaId,id,user);
}
export async function atribuir(empresaId,id,uid,user) {
  exigirGestao(user);
  const nextId = validarId(uid,'Funcionário responsável'), ref = demandaRef(empresaId,id);
  const result = await db.runTransaction(async tx => {
    await exigirGestaoOperacional(empresaId,user,{tx});
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Demanda não encontrada');
    const atual = doc.data();
    await exigirEscopoDemanda(tx,empresaId,atual,user);
    if (atual.status !== 'pendente') throw badRequest('Só é possível direcionar uma demanda aguardando início');
    const camareira = await validarCamareira(tx,empresaId,nextId), versao = (atual.atribuicaoVersao || 0) + 1;
    assertOperationalTarget(user,camareira);
    if ((atual.camareiraId || null) === nextId && atual.destino === 'direcionada') return { changed: false };
    const gravarFila = await prepararEntradaFila(tx, empresaId, camareira.uid, { tipo: 'demanda', id });
    tx.update(ref,{ ...atribuicao(camareira),destino:'direcionada',filaPublica:false,filaPublicaTipo:null,tipoFuncionarioId: camareira.tipoFuncionarioId, tipoFuncionarioNome: camareira.tipoFuncionarioNome, atribuicaoVersao: versao, atualizadoEm: FieldValue.serverTimestamp(), notificacao: null });
    gravarFila();
    return { changed: true, camareira, demanda: atual, versao };
  });
  if (result.changed && result.camareira) await avisarDemanda(empresaId,id,result.camareira,result.demanda,result.versao);
  return buscar(empresaId,id,user);
}
export async function iniciar(empresaId,id,user) {
  const ref = demandaRef(empresaId,id);
  await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Demanda não encontrada');
    const atual = doc.data(); exigirPropria(user,atual);
    await validarCamareira(tx,empresaId,user.uid);
    if (atual.status === 'em_andamento') return;
    if (atual.status !== 'pendente') throw badRequest('Esta demanda já foi encerrada');
    const area = atual.tipo === 'avulsa' ? null : await tx.get(areaRef(empresaId,atual.areaId));
    const tempo = validarTempoMinimo(atual.tipo === 'avulsa' ? atual.tempoMinimoMin ?? 5 : area.data()?.tempoMinimoMin ?? 5);
    const execucao = await prepararInicioExecucao(tx, empresaId, user.uid, { tipo: 'demanda', id });
    tx.update(ref,{ status: 'em_andamento', ...camposInicioComTempo(tempo), execucaoRevisao: execucao.revisao, atualizadoEm: FieldValue.serverTimestamp() });
    execucao.gravar();
  });
  return buscar(empresaId,id,user);
}
export async function concluir(empresaId,id,user,input = {}) {
  const observacaoConclusao = texto(input.observacao,'Observação de conclusão',1000,{ optional: true }), ref = demandaRef(empresaId,id);
  await db.runTransaction(async tx => {
    const [doc,config] = await Promise.all([tx.get(ref),tx.get(tenantCollection(empresaId,'config').doc('operacao'))]);
    if (!doc.exists) throw notFound('Demanda não encontrada');
    const atual = doc.data(); exigirPropria(user,atual);
    await validarCamareira(tx,empresaId,user.uid);
    if (atual.status === 'concluida') return;
    exigirTempoParaConcluir(atual);
    const min = config.data()?.minFotosConclusao ?? 1;
    if (!Number.isInteger(min) || min < 0 || min > 10) throw badRequest('Configuração de fotos inválida; confira com a gestão');
    if ((atual.fotos || []).length < min) throw badRequest(`Envie pelo menos ${min} foto(s) para finalizar a demanda`);
    const gravarFim = await prepararFimExecucao(tx, empresaId, atual.camareiraId, { tipo: 'demanda', id }, atual.execucaoRevisao);
    tx.update(ref,{ status: 'concluida', concluidoEm: FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp(), valor: atual.tipo === 'avulsa' ? validarValor(atual.valorAplicado ?? 0) : 0, observacaoConclusao,
      ...encerrarPedidoCancelamento(atual, user, 'resolvido') });
    gravarFim();
  });
  return buscar(empresaId,id,user);
}
export async function cancelar(empresaId,id,user,{motivo}={}) {
  const ref = demandaRef(empresaId,id);
  await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Demanda não encontrada');
    const atual = doc.data();
    if (user.role === ROLES.CAMAREIRA && atual.camareiraId !== user.uid) { user = await exigirAbaGestao(empresaId, user, 'demandas', { tx }); await exigirEscopoDemanda(tx, empresaId, atual, user); }
    const cancelamento=await prepararCancelamentoDireto(tx,empresaId,'demandas',id,user,atual,motivo);
    if (atual.status === 'cancelada') return;
    if (!ABERTAS.includes(atual.status)) throw badRequest('A demanda já foi concluída');
    const gravarAviso=await prepararAvisoCancelamento(tx,empresaId,'demanda',id,atual,user,cancelamento.motivoCancelamento);
    const gravarFim = await prepararFimExecucao(tx, empresaId, atual.camareiraId, { tipo: 'demanda', id }, atual.execucaoRevisao);
    tx.update(ref,{ status: 'cancelada',filaPublica:false,filaPublicaTipo:null, canceladoEm: FieldValue.serverTimestamp(), canceladoPor: user.uid, atualizadoEm: FieldValue.serverTimestamp(),
      ...encerrarPedidoCancelamento(atual, user, 'aprovado'),...cancelamento });
    gravarFim();
    gravarAviso();
  });
  return buscar(empresaId,id,user);
}

export async function solicitarCancelamento(empresaId,id,user,{ motivo } = {}) {
  await registrarPedidoCancelamento(empresaId, 'demandas', id, user, motivo);
  return buscar(empresaId,id,user);
}
export async function recusarCancelamento(empresaId,id,user) {
  await registrarRecusaCancelamento(empresaId, 'demandas', id, user);
  return buscar(empresaId,id,user);
}
