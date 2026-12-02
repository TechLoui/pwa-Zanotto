/** Durable operational notices. Canceled executions remain immutable history. */
import { createHash } from 'node:crypto';
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { badRequest, forbidden, notFound, HttpError } from '../utils/httpError.js';
import { docToJson } from '../utils/serialize.js';
import { exigirAbaGestao, assertOperationalTarget } from './operationalManagement.service.js';
import { anexarTipos, listar as listarTipos } from './tiposFuncionario.service.js';

const collection = empresaId => tenantCollection(empresaId, 'cancelamentos_direcionados');
const names = { limpeza: 'limpezas', demanda: 'demandas' };
const roomTabs = ['solicitacoes', 'quartos', 'servicos', 'demandas'];
const idValue = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const ref = (empresaId, id) => { if (!idValue(id)) throw badRequest('Aviso inválido'); return collection(empresaId).doc(id); };
const sourceRef = (empresaId, value) => { if (!names[value?.tipo] || !idValue(value?.registroId)) throw badRequest('Origem do aviso inválida'); return tenantCollection(empresaId, names[value.tipo]).doc(value.registroId); };
const conflict = message => new HttpError(409, message);
export const avisoCancelamentoId = (tipo, id) => 'cd_' + createHash('sha256').update(JSON.stringify([tipo, id])).digest('hex').slice(0, 48);
const directed = (tipo, value) => Boolean(value?.camareiraId && (tipo === 'limpeza' ? value.atribuicao === 'manual' && !value.pedidoQuartoId : value.destino !== 'equipe'));

/** Read before any transaction write; a repeated cancellation creates no duplicate. */
export async function prepararAvisoCancelamento(tx, empresaId, tipo, id, atual, user, motivo) {
  if (user?.role !== ROLES.CAMAREIRA || atual.camareiraId !== user.uid || !directed(tipo, atual)) return () => {};
  const aviso = ref(empresaId, avisoCancelamentoId(tipo, id));
  const [existing, profile] = await tx.getAll(aviso, db.collection('usuarios').doc(user.uid));
  if (existing.exists) return () => {};
  const worker = profile.data();
  if (!profile.exists || worker.empresaId !== empresaId || worker.ativo !== true || worker.role !== ROLES.CAMAREIRA) throw forbidden('Funcionário indisponível');
  return () => tx.create(aviso, { tipo, registroId: id, status: 'pendente',
    camareiraId: user.uid, camareiraNome: worker.nome || atual.camareiraNome || 'Funcionário',
    servicoNome: tipo === 'limpeza' ? atual.servicoNome || 'Limpeza' : atual.titulo || 'Demanda',
    localNome: tipo === 'limpeza' ? atual.quartoNumero || 'Quarto' : atual.areaNome || atual.local || 'Área adicional',
    motivo: String(motivo).trim(), criadoEm: FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp(),
    resolvidoEm: null, resolvidoPor: null, novoRegistroId: null, novaCamareiraId: null });
}

async function authorize(empresaId, user, value, source, tx) {
  const actor = await exigirAbaGestao(empresaId, user, value.tipo === 'limpeza' ? roomTabs : 'demandas', { tx });
  if (value.tipo === 'demanda' && actor.role === ROLES.CAMAREIRA) {
    const { exigirEscopoDemanda } = await import('./demandas.service.js');
    await exigirEscopoDemanda(tx, empresaId, source, actor);
  }
  return actor;
}
async function readNotice(empresaId, id, user, tx) {
  const pointer = ref(empresaId, id), snapshot = await (tx ? tx.get(pointer) : pointer.get());
  if (!snapshot.exists) throw notFound('Aviso não encontrado');
  const value = snapshot.data(), originalRef = sourceRef(empresaId, value), original = await (tx ? tx.get(originalRef) : originalRef.get());
  if (!original.exists || original.data().status !== 'cancelada' || original.data().camareiraId !== value.camareiraId) throw conflict('O atendimento de origem foi alterado. Atualize os avisos.');
  const actor = await authorize(empresaId, user, value, original.data(), tx);
  return { pointer, snapshot, value, original: original.data(), actor };
}
export async function listarCancelamentos(empresaId, user) {
  const actor = await exigirAbaGestao(empresaId, user, roomTabs);
  const snap = await collection(empresaId).where('status', '==', 'pendente').limit(101).get();
  const candidates=snap.docs.filter(doc=>names[doc.data().tipo]&&idValue(doc.data().registroId));
  const originals=candidates.length?await db.getAll(...candidates.map(doc=>sourceRef(empresaId,doc.data())),{fieldMask:['status','camareiraId','funcaoOperacional','tipoFuncionarioId']}):[];
  const byPath=new Map(originals.map(doc=>[doc.ref.path,doc]));
  let eligible=candidates.filter(doc=>{const value=doc.data(),original=byPath.get(sourceRef(empresaId,value).path);return original?.exists&&original.data().status==='cancelada'&&original.data().camareiraId===value.camareiraId;});
  if(actor.role===ROLES.CAMAREIRA){
    const canRooms=roomTabs.some(tab=>actor.gestao?.abas?.includes(tab)),canDemands=actor.gestao?.abas?.includes('demandas');
    const demandDocs=canDemands?eligible.filter(doc=>doc.data().tipo==='demanda').map(doc=>byPath.get(sourceRef(empresaId,doc.data()).path)):[];
    const {filtrarDemandasGestao}=await import('./demandas.service.js');
    const allowedDemands=new Set((await filtrarDemandasGestao(empresaId,demandDocs,actor)).map(doc=>doc.id));
    eligible=eligible.filter(doc=>doc.data().tipo==='limpeza'?canRooms:canDemands&&allowedDemands.has(doc.data().registroId));
  }
  const rows=eligible.map(docToJson);
  rows.sort((a,b) => String(b.criadoEm).localeCompare(String(a.criadoEm)) || a.id.localeCompare(b.id));
  return { itens: rows.slice(0,100), parcial: snap.size > 100, limite: 100 };
}
export async function listarResponsaveisCancelamento(empresaId, id, user) {
  const { value, original, actor } = await readNotice(empresaId, id, user);
  const [profiles, types, running] = await Promise.all([
    db.collection('usuarios').where('empresaId', '==', empresaId).get(), listarTipos(empresaId),
    Promise.all(['limpezas','demandas'].map(name=>tenantCollection(empresaId,name).where('status','in',['pendente','em_andamento']).select('camareiraId','status').get())),
  ]);
  const activeTypes = new Set(types.filter(type=>type.ativo===true).map(type=>type.id));
  const work=running.flatMap(snapshot=>snapshot.docs.map(doc=>doc.data()));
  const working = new Set(work.filter(item=>item.status==='em_andamento').map(item=>item.camareiraId));
  const people = await anexarTipos(empresaId, profiles.docs.map(doc => ({ uid: doc.id, ...doc.data() })));
  const entries = people.filter(person => person.role === ROLES.CAMAREIRA && person.ativo === true
    && activeTypes.has(person.tipoFuncionarioId) && (value.tipo !== 'limpeza' || person.permissoesOperacionais?.quartos === true))
    .filter(person => {
      try { assertOperationalTarget(actor, person); return !(actor.role === ROLES.CAMAREIRA && actor.gestao?.abas?.includes('solicitacoes') && !actor.gestao.abas.some(tab=>['quartos','demandas'].includes(tab)) && person.uid === actor.uid); }
      catch { return false; }
    }).map(person => ({ uid: person.uid, nome: person.nome || 'Funcionário', tipoFuncionarioNome: person.tipoFuncionarioNome || null,
      status: working.has(person.uid)?'em_atendimento':'livre', pendentes:work.filter(item=>item.camareiraId===person.uid&&item.status==='pendente').length }));
  return { itens: entries.sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR')), tipo: value.tipo, tipoFuncionarioOrigem: original.tipoFuncionarioId || null };
}

/** Callback runs inside the existing domain creation transaction. */
function prepareResolution(empresaId, id, user, camareiraId) {
  return async (tx, novoRegistroId) => {
    const info = await readNotice(empresaId, id, user, tx), { value } = info;
    if (value.status === 'redirecionado') {
      if (value.novaCamareiraId !== camareiraId || value.novoRegistroId !== novoRegistroId) throw conflict('Esta solicitação já foi redirecionada por outra pessoa.');
      return { reutilizada: true, gravar() {} };
    }
    if (value.status !== 'pendente') throw conflict('Esta solicitação já foi encerrada.');
    return { reutilizada: false, gravar() { tx.update(info.pointer, { status: 'redirecionado', novoRegistroId, novaCamareiraId: camareiraId,
      resolvidoPor: user.uid, resolvidoEm: FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp() }); } };
  };
}
export async function redirecionarCancelamento(empresaId, id, user, input = {}) {
  if (!idValue(input.camareiraId)) throw badRequest('Selecione o funcionário responsável');
  const { value, original, actor } = await readNotice(empresaId, id, user);
  if (value.status === 'encerrado') throw conflict('Esta solicitação já foi encerrada.');
  if (value.status === 'redirecionado') {
    if (value.novaCamareiraId !== input.camareiraId) throw conflict('Esta solicitação já foi redirecionada por outra pessoa.');
    return { aviso: docToJson(await ref(empresaId,id).get()), reutilizado: true };
  }
  const options = { prepararRedirecionamento: prepareResolution(empresaId, id, actor, input.camareiraId) };
  if (value.tipo === 'limpeza') {
    const { solicitar } = await import('./limpezas.service.js');
    await solicitar(empresaId, { quartoId: original.quartoId, origem: 'manual', servicoId: original.servicoId || 'limpeza',
      camareiraId: input.camareiraId, observacao: original.observacao || '', solicitadoPor: actor.uid,
      gestaoOperacionalPor: actor, chaveUnica: 're_' + id }, options);
  } else {
    const { criar } = await import('./demandas.service.js');
    await criar(empresaId, { tipo: original.tipo || 'area', areaId: original.areaId, local: original.local || '', titulo: original.titulo,
      descricao: original.descricao || '', destino: 'direcionada', camareiraId: input.camareiraId,
      valor: original.valorAplicado ?? 0, tempoMinimoMin: original.tempoMinimoMin ?? 5, chaveUnica: 're_' + id }, actor, options);
  }
  return { aviso: docToJson(await ref(empresaId,id).get()), reutilizado: false };
}
export async function encerrarCancelamento(empresaId, id, user) {
  await db.runTransaction(async tx => {
    const info = await readNotice(empresaId, id, user, tx);
    if (info.value.status === 'encerrado') return;
    if (info.value.status !== 'pendente') throw conflict('Esta solicitação já foi redirecionada.');
    tx.update(info.pointer, { status: 'encerrado', resolvidoPor: user.uid, resolvidoEm: FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp() });
  });
  return { aviso: docToJson(await ref(empresaId,id).get()) };
}
