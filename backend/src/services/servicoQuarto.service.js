import { randomBytes, createHash } from 'node:crypto';
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { badRequest, forbidden, notFound, HttpError } from '../utils/httpError.js';
import { docToJson, inicioDoDia, fimDoDia } from '../utils/serialize.js';
import { resolverQr } from './quartos.service.js';
import { listar as listarServicos, resolverSnapshot } from './servicos.service.js';
import { prepararPedidoQuarto, iniciarPedidoQuarto, buscar as buscarLimpeza, cancelar as cancelarLimpeza } from './limpezas.service.js';
import { configAtual, validarConfig, validarId, validarAgendamento, normalizarIdentificador, PEDIDO_STATUS as S, ATIVOS, FUSO } from './servicoQuarto.validation.js';
import { exigirPermissaoOperacional } from './tiposFuncionario.service.js';
import { exigirAbaGestao } from './operationalManagement.service.js';
import { servicoDeLimpezaCompleta } from './artax/reconciliation.js';
import { exigirServicoDuranteHospedagem, restricaoLimpezaDoQuarto } from './limpezaOcupacao.js';
import { exigirAceiteSemOutraExecucao } from './execucaoAtiva.service.js';
import { SERVICO_REPOSICAO_FRIGOBAR, reposicaoFrigobarSolicitavel } from './frigobar.service.js';

const hash = value => createHash('sha256').update(String(value)).digest('hex');
const toMillis = value => value?.toMillis?.() ?? (value ? new Date(value).getTime() : NaN);
const conflict = message => new HttpError(409, message);
const invalidSession = () => new HttpError(401, 'Seu acesso expirou. Valide novamente sua hospedagem.');
const identityError = () => forbidden('Não foi possível validar sua hospedagem com os dados informados.');
const identityUnavailable = () => new HttpError(503, 'A validação da hospedagem está indisponível. Fale com a recepção.');
const identityDefault = {
  async verificarHospedagem(args) { try { return await (await import('./servicoQuarto.identity.js')).verificarHospedagem(args); } catch (error) { if (error.status === 403) throw identityError(); throw identityUnavailable(); } },
  async verificarVinculo(args) { try { return await (await import('./servicoQuarto.identity.js')).verificarVinculo(args); } catch { throw identityUnavailable(); } },
};

/** Requests are independent of cleanings until the assigned maid starts at the scheduled time. */
export function createServicoQuartoService({ identity = identityDefault, now = Date.now } = {}) {
  const pedidos = id => tenantCollection(id, 'pedidos_quarto');
  const configRef = id => tenantCollection(id, 'config').doc('servico_quarto');
  const sessions = id => tenantCollection(id, 'hospede_sessoes');
  const attempts = new Map();
  const rawConfig = async id => (await configRef(id).get()).data() || {};
  const obterConfig = async id => ({ ...configAtual(await rawConfig(id)), maxPedidosAtivosPorQuarto: 3 });
  async function salvarConfig(id, input, user) {
    await db.runTransaction(async tx => {
      if (user) await exigirAbaGestao(id, user, 'servico_quarto', { tx });
      const old = await tx.get(configRef(id));
      tx.set(configRef(id), { ...validarConfig(input, old.data()), atualizadoEm: FieldValue.serverTimestamp() });
    });
    return obterConfig(id);
  }
  async function context(token, { requireEnabled = true } = {}) {
    const info = await resolverQr(token), config = await obterConfig(info.empresaId);
    if (requireEnabled && !config.habilitado) throw forbidden('Solicitações pelo QR Code estão indisponíveis no momento.');
    return { ...info, config };
  }
  function limitar(token, ip) {
    const at = now(), key = hash(`${token}\0${ip || ''}`), slot = attempts.get(key);
    if (slot && at - slot.start < 15 * 60_000 && slot.count >= 5) throw new HttpError(429, 'Aguarde alguns minutos antes de tentar novamente.');
    for (const [id, value] of attempts) if (at - value.start >= 15 * 60_000) attempts.delete(id);
    if (!attempts.has(key) && attempts.size >= 2000) attempts.delete(attempts.keys().next().value);
    attempts.set(key, slot && at - slot.start < 15 * 60_000 ? { ...slot, count: slot.count + 1 } : { start: at, count: 1 });
  }
  function decorate(doc, user, disponivel = false, config = configAtual()) {
    const value = docToJson(doc), expired = toMillis(doc.data().expiraEm) <= now();
    const releasedAt = toMillis(doc.data().agendadoPara) - config.aceiteAntecedenciaMin * 60_000;
    return { ...value, agendadoParaISO: value.agendadoPara, aceiteLiberadoEmISO: Number.isFinite(releasedAt) ? new Date(releasedAt).toISOString() : null,
      podeAceitar: Boolean(disponivel && user?.role === ROLES.CAMAREIRA && value.status === S.AGUARDANDO && releasedAt <= now() && !expired),
      podeIniciar: Boolean(disponivel && user?.role === ROLES.CAMAREIRA && value.camareiraId === user.uid && value.status === S.ACEITO && toMillis(doc.data().agendadoPara) <= now() && !expired) };
  }
  const publicPedido = value => Object.fromEntries(['id', 'quartoNumero', 'servicoId', 'servicoNome', 'agendadoPara', 'agendadoParaISO', 'status', 'solicitadoEm', 'aceitoEm', 'iniciadoEm', 'concluidoEm', 'canceladoEm'].filter(key => value[key] !== undefined).map(key => [key, value[key]]));
  async function validarSessao(token, bearer) {
    const info = await context(token);
    const match = typeof bearer === 'string' && bearer.match(/^Bearer ([A-Za-z0-9_-]{43})$/);
    if (!match) throw invalidSession();
    const doc = await sessions(info.empresaId).doc(hash(match[1])).get(), session = doc.data();
    if (!doc.exists || session.quartoId !== info.quarto.id || session.qrHash !== hash(token) || session.modo !== info.config.identificacaoModo || toMillis(session.expiraEm) <= now()) throw invalidSession();
    return { ...info, session };
  }
  async function vinculo(info, hospedagem = info.session) {
    let current;
    try { current = await identity.verificarVinculo({ empresaId: info.empresaId, quarto: info.quarto, hospedagemId: hospedagem.hospedagemId, ocupacaoVersao: hospedagem.ocupacaoVersao }); }
    catch (error) { if (error.status === 403) throw identityError(); throw identityUnavailable(); }
    if (current !== true) throw identityError();
  }
  async function dadosPublicos(token) {
    const info = await context(token, { requireEnabled: false });
    const empresa = (await db.collection('empresas').doc(info.empresaId).get()).data();
    return { empresa: empresa.nome, branding: empresa.branding || null, quarto: { numero: info.quarto.numero, nome: info.quarto.nome || null },
      servicoQuarto: { habilitado: info.config.habilitado, identificacaoModo: info.config.identificacaoModo, identificacaoLabel: info.config.identificacaoLabel, fuso: FUSO } };
  }
  async function listarPublico(token, bearer) {
    const info = await validarSessao(token, bearer);
    await vinculo(info);
    const snap = await pedidos(info.empresaId).where('hospedagemId', '==', info.session.hospedagemId).get();
    const list = snap.docs.filter(doc => doc.data().quartoId === info.quarto.id && doc.data().ocupacaoVersao === info.session.ocupacaoVersao).sort((a, b) => toMillis(b.data().solicitadoEm) - toMillis(a.data().solicitadoEm));
    return { itens: list.slice(0, 50).map(doc => publicPedido(decorate(doc))), parcial: list.length > 50, limite: 50 };
  }
  async function validarHospedagem(token, input, ip) {
    limitar(token, ip);
    const info = await context(token);
    let identificador;
    try { identificador = normalizarIdentificador(input?.identificador, info.config.identificacaoModo); } catch { throw identityError(); }
    let hospedagem;
    try { hospedagem = await identity.verificarHospedagem({ empresaId: info.empresaId, quarto: info.quarto, identificador, modo: info.config.identificacaoModo }); }
    catch (error) { if (error.status === 403) throw identityError(); throw identityUnavailable(); }
    if (!hospedagem || typeof hospedagem.hospedagemId !== 'string' || !hospedagem.hospedagemId || hospedagem.hospedagemId.length > 128
      || typeof hospedagem.ocupacaoVersao !== 'string' || !hospedagem.ocupacaoVersao || hospedagem.ocupacaoVersao.length > 256
      || !Number.isFinite(toMillis(hospedagem.checkoutEm)) || toMillis(hospedagem.checkoutEm) <= now()) throw identityError();
    const sessao = randomBytes(32).toString('base64url'), expiraEm = new Date(Math.min(now() + 15 * 60_000, toMillis(hospedagem.checkoutEm)));
    await sessions(info.empresaId).doc(hash(sessao)).create({ quartoId: info.quarto.id, qrHash: hash(token), hospedagemId: hospedagem.hospedagemId,
      ocupacaoVersao: hospedagem.ocupacaoVersao, checkoutEm: new Date(toMillis(hospedagem.checkoutEm)), modo: info.config.identificacaoModo,
      expiraEm, criadoEm: FieldValue.serverTimestamp() });
    const servicos = restricaoLimpezaDoQuarto(info.quarto) ? [] : (await listarServicos(info.empresaId, { publico: true }))
      .filter(servico => info.quarto.artaxId == null || !servicoDeLimpezaCompleta({ servicoId: servico.id }));
    return { sessao, expiraEm: expiraEm.toISOString(), limiteAgendamentoEm: new Date(toMillis(hospedagem.checkoutEm)).toISOString(), servicos, agenda: info.config.agenda,
      reposicaoFrigobarDisponivel: !restricaoLimpezaDoQuarto(info.quarto),
      fuso: FUSO, pedidos: await listarPublico(token, `Bearer ${sessao}`) };
  }
  async function solicitarPublico(token, bearer, body) {
    const info = await validarSessao(token, bearer);
    await vinculo(info);
    validarId(body?.servicoId, 'Serviço');
    const frigobar = body.servicoId === SERVICO_REPOSICAO_FRIGOBAR;
    if (typeof body?.idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(body.idempotencyKey)) throw badRequest('Chave da solicitação inválida');
    if (body.observacao != null && (typeof body.observacao !== 'string' || body.observacao.length > 300)) throw badRequest('Observação deve ter até 300 caracteres');
    const observacao = frigobar ? null : body.observacao?.trim() || null;
    const agendadoPara = frigobar ? new Date(now()) : validarAgendamento(body.agendadoPara, info.config, now(), toMillis(info.session.checkoutEm));
    const id = `hospede_${hash(JSON.stringify([info.quarto.id, info.session.hospedagemId, info.session.ocupacaoVersao, body.idempotencyKey]))}`;
    const pedidoRef = pedidos(info.empresaId).doc(id), lockRef = tenantCollection(info.empresaId, 'pedidos_quarto_ativos').doc(info.quarto.id);
    const fingerprint = hash(JSON.stringify([body.servicoId, frigobar ? null : agendadoPara.toISOString(), observacao]));
    const criado = await db.runTransaction(async tx => {
      const [existing, room, config, lock] = await Promise.all([tx.get(pedidoRef), tx.get(tenantCollection(info.empresaId, 'quartos').doc(info.quarto.id)), tx.get(configRef(info.empresaId)), tx.get(lockRef)]);
      if (existing.exists) {
        if (existing.data().fingerprint !== fingerprint) throw conflict('Esta solicitação já foi usada para outro pedido');
        return false;
      }
      if (!room.exists || room.data().ativo === false || room.data().qrToken !== token) throw notFound('Quarto indisponível');
      const currentConfig = configAtual(config.data());
      if (!currentConfig.habilitado || currentConfig.identificacaoModo !== info.session.modo) throw forbidden('Solicitações pelo QR Code estão indisponíveis no momento.');
      if (frigobar) {
        if (toMillis(info.session.checkoutEm) <= now()) throw invalidSession();
      } else validarAgendamento(body.agendadoPara, currentConfig, now(), toMillis(info.session.checkoutEm));
      const activeIds = Array.isArray(lock.data()?.ativos) ? lock.data().ativos.slice(0, 3) : [];
      const activeDocs = activeIds.length ? await tx.getAll(...activeIds.map(value => pedidos(info.empresaId).doc(value))) : [];
      const previousStay = activeDocs.filter(doc => doc.exists && [S.AGUARDANDO, S.ACEITO].includes(doc.data().status)
        && (doc.data().hospedagemId !== info.session.hospedagemId || doc.data().ocupacaoVersao !== info.session.ocupacaoVersao));
      const active = activeDocs.filter(doc => doc.exists && ATIVOS.includes(doc.data().status)
        && (doc.data().status === S.EM_ATENDIMENTO || (doc.data().hospedagemId === info.session.hospedagemId && doc.data().ocupacaoVersao === info.session.ocupacaoVersao && toMillis(doc.data().expiraEm) > now())));
      if (active.length >= 3) throw conflict('Já existem solicitações em aberto para este quarto. Aguarde o atendimento.');
      if (frigobar && active.some(doc => doc.data().servicoId === SERVICO_REPOSICAO_FRIGOBAR)) throw conflict('Já existe um pedido de reposição do frigobar em aberto.');
      if (!frigobar && active.some(doc => doc.data().servicoId !== SERVICO_REPOSICAO_FRIGOBAR
        && toMillis(doc.data().agendadoPara) === agendadoPara.getTime())) throw conflict('Já existe um serviço agendado para este horário');
      const servico = frigobar ? reposicaoFrigobarSolicitavel
        : await resolverSnapshot(info.empresaId, body.servicoId, room.data(), tx, { exigirLiberadoHospede: true });
      exigirServicoDuranteHospedagem(room.data(), servico);
      for (const old of previousStay) tx.update(old.ref, { status: S.EXPIRADO, expiradoEm: FieldValue.serverTimestamp(),
        proximoLembreteEm: null, proximaExpiracaoEm: null, filaAgendadoPara: null, filaCamareiraId: null, lembreteStatus: old.data().lembreteStatus === 'enviado' ? 'enviado' : 'cancelado' });
      tx.create(pedidoRef, { quartoId: info.quarto.id, quartoNumero: room.data().numero, ...servico,
        hospedagemId: info.session.hospedagemId, ocupacaoVersao: info.session.ocupacaoVersao,
        status: S.AGUARDANDO, agendadoPara, filaAgendadoPara: agendadoPara, filaCamareiraId: null,
        expiraEm: new Date(toMillis(info.session.checkoutEm)), proximaExpiracaoEm: new Date(toMillis(info.session.checkoutEm)),
        observacao, fingerprint, solicitadoEm: FieldValue.serverTimestamp(), aceitoEm: null, camareiraId: null, camareiraNome: null,
        limpezaId: null, proximoLembreteEm: null, lembreteStatus: 'pendente', lembreteTentativas: 0, lembreteLeaseAte: null, lembreteLeaseId: null, lembreteAppEm: null });
      tx.set(lockRef, { ativos: [...active.map(doc => doc.id), id] });
      return true;
    });
    return { pedido: publicPedido(decorate(await pedidoRef.get())), criado };
  }
  async function disponibilidade(empresaId, user, tx) {
    if (user.role !== ROLES.CAMAREIRA) return false;
    try { await exigirPermissaoOperacional(empresaId, user.uid, 'servicoQuarto', { tx }); return true; }
    catch (error) { if ([400,403].includes(error.status)) return false; throw error; }
  }
  async function listar(empresaId, user, { de, ate, status } = {}) {
    for (const date of [de, ate]) {
      if (date && (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(inicioDoDia(date).getTime()) || inicioDoDia(date).toISOString().slice(0, 10) !== date)) throw badRequest('Período inválido');
    }
    if (de && ate && de > ate) throw badRequest('Período inválido');
    if (status && !Object.values(S).includes(status)) throw badRequest('Situação inválida');
    let query = pedidos(empresaId);
    if (de) query = query.where('agendadoPara', '>=', inicioDoDia(de));
    if (ate) query = query.where('agendadoPara', '<=', fimDoDia(ate));
    const [snap, config] = await Promise.all([query.orderBy('agendadoPara', 'desc').limit(201).get(), obterConfig(empresaId)]);
    return { itens: snap.docs.slice(0, 200).filter(doc => !status || doc.data().status === status).map(doc => decorate(doc, user, false, config)), parcial: snap.size > 200, limite: 200 };
  }
  async function fila(empresaId, user) {
    const config = await obterConfig(empresaId);
    if (!await disponibilidade(empresaId, user)) {
      const running = await tenantCollection(empresaId, 'limpezas').where('camareiraId', '==', user.uid).where('status', '==', 'em_andamento').get();
      if (running.empty) throw forbidden('Pedidos de hóspedes são exclusivos do tipo Camareira');
      const ids = [...new Set(running.docs.map(doc => doc.data().pedidoQuartoId).filter(Boolean))];
      const docs = ids.length ? await db.getAll(...ids.map(id => pedidos(empresaId).doc(id))) : [];
      return { itens: docs.filter(doc => doc.exists && doc.data().camareiraId === user.uid && doc.data().status === S.EM_ATENDIMENTO).map(doc => decorate(doc, user, false, config)), parcial: false, limite: 200 };
    }
    const [pending, assigned, disponivel] = await Promise.all([
      pedidos(empresaId).where('filaAgendadoPara', '<=', new Date(now() + config.aceiteAntecedenciaMin * 60_000)).orderBy('filaAgendadoPara', 'asc').limit(201).get(),
      pedidos(empresaId).where('filaCamareiraId', '==', user.uid).limit(201).get(), disponibilidade(empresaId, user),
    ]);
    const docs = [...new Map([...pending.docs, ...assigned.docs].map(doc => [doc.id, doc])).values()];
    const parcial = pending.size > 200 || assigned.size > 200 || docs.length > 200;
    const candidates = docs.filter(doc => toMillis(doc.data().expiraEm) > now()
      && ((doc.data().status === S.AGUARDANDO && toMillis(doc.data().agendadoPara) - config.aceiteAntecedenciaMin * 60_000 <= now()) || (doc.data().status === S.ACEITO && doc.data().camareiraId === user.uid)));
    const roomIds = [...new Set(candidates.map(doc => doc.data().quartoId).filter(Boolean))];
    const rooms = roomIds.length ? await db.getAll(...roomIds.map(id => tenantCollection(empresaId, 'quartos').doc(id)),
      { fieldMask: ['artaxId', 'restricaoLimpeza'] }) : [];
    const byRoom = new Map(rooms.filter(doc => doc.exists).map(doc => [doc.id, doc.data()]));
    // Legacy guest Limpeza requests remain in management/history, but must not
    // offer a room-entry action during a validated stay. Arrumação stays scheduled.
    return { itens: candidates.filter(doc => {
      const request = doc.data(), room = byRoom.get(request.quartoId);
      return !restricaoLimpezaDoQuarto(room) && (!servicoDeLimpezaCompleta(request) || room && room.artaxId == null);
    })
      .sort((a, b) => toMillis(a.data().agendadoPara) - toMillis(b.data().agendadoPara)).slice(0, 200).map(doc => decorate(doc, user, disponivel, config)), parcial, limite: 200 };
  }
  async function aceitar(empresaId, id, user) {
    validarId(id, 'Pedido');
    if (user.role !== ROLES.CAMAREIRA) throw forbidden('Somente camareiras podem aceitar pedidos');
    if (!await disponibilidade(empresaId, user)) throw forbidden('Pedidos de hóspedes são exclusivos do tipo Camareira');
    const ref = pedidos(empresaId).doc(id);
    const before = await ref.get();
    if (!before.exists) throw notFound('Pedido não encontrado');
    const candidate = before.data();
    if (candidate.status === S.AGUARDANDO && toMillis(candidate.expiraEm) > now()) {
      const config = await obterConfig(empresaId);
      if (!Number.isFinite(toMillis(candidate.agendadoPara)) || toMillis(candidate.agendadoPara) - config.aceiteAntecedenciaMin * 60_000 > now()) throw badRequest('Este pedido ainda não foi liberado para aceite');
      if (!await disponibilidade(empresaId, user)) throw forbidden('Camareira indisponível');
      const room = await tenantCollection(empresaId, 'quartos').doc(candidate.quartoId).get();
      if (!room.exists || room.data().ativo === false) throw notFound('Quarto indisponível');
      await vinculo({ empresaId, quarto: { id: room.id, ...room.data() } }, candidate);
      exigirServicoDuranteHospedagem(room.data(), candidate);
    }
    await db.runTransaction(async tx => {
      const [doc, disponivel, config] = await Promise.all([tx.get(ref), disponibilidade(empresaId, user, tx), tx.get(configRef(empresaId))]);
      if (!doc.exists) throw notFound('Pedido não encontrado');
      const p = doc.data();
      if (p.status === S.ACEITO && p.camareiraId === user.uid) return;
      if (p.status !== S.AGUARDANDO || toMillis(p.expiraEm) <= now()) throw conflict('Este pedido já foi aceito ou não está mais disponível');
      await exigirAceiteSemOutraExecucao(tx, empresaId, user.uid);
      if (p.hospedagemId !== candidate.hospedagemId || p.ocupacaoVersao !== candidate.ocupacaoVersao) throw conflict('A hospedagem deste pedido foi alterada');
      if (!Number.isFinite(toMillis(p.agendadoPara)) || toMillis(p.agendadoPara) - configAtual(config.data()).aceiteAntecedenciaMin * 60_000 > now()) throw badRequest('Este pedido ainda não foi liberado para aceite');
      if (!disponivel) throw forbidden('Camareira indisponível');
      const room = await tx.get(tenantCollection(empresaId, 'quartos').doc(p.quartoId));
      if (!room.exists || room.data().ativo === false) throw notFound('Quarto indisponível');
      exigirServicoDuranteHospedagem(room.data(), p);
      const profile = await tx.get(db.collection('usuarios').doc(user.uid));
      const lead = configAtual(config.data()).lembreteAntecedenciaMin;
      tx.update(ref, { status: S.ACEITO, camareiraId: user.uid, camareiraNome: profile.data().nome,
        filaAgendadoPara: null, filaCamareiraId: user.uid,
        aceitoEm: FieldValue.serverTimestamp(), proximoLembreteEm: new Date(Math.max(now(), toMillis(p.agendadoPara) - lead * 60_000)), lembreteStatus: 'pendente', lembreteTentativas: 0, lembreteLeaseAte: null });
    });
    return decorate(await ref.get(), user, await disponibilidade(empresaId, user), await obterConfig(empresaId));
  }
  async function validarAtendimento(empresaId, id, user) {
    validarId(id, 'Pedido');
    const doc = await pedidos(empresaId).doc(id).get();
    if (!doc.exists) throw notFound('Pedido não encontrado');
    const p = doc.data();
    if (user.role !== ROLES.CAMAREIRA || p.camareiraId !== user.uid) throw forbidden('Este pedido está atribuído a outra camareira');
    if (p.status === S.EM_ATENDIMENTO && p.limpezaId) return doc;
    if (!await disponibilidade(empresaId, user)) throw forbidden('Pedidos de hóspedes são exclusivos do tipo Camareira');
    if (p.status !== S.ACEITO) throw badRequest('O pedido precisa estar aceito antes de iniciar');
    if (toMillis(p.agendadoPara) > now()) throw badRequest('Aguarde o horário agendado para iniciar');
    if (toMillis(p.expiraEm) <= now()) throw badRequest('A hospedagem deste pedido não está mais válida');
    const quarto = await tenantCollection(empresaId, 'quartos').doc(p.quartoId).get();
    if (!quarto.exists) throw notFound('Quarto indisponível');
    await vinculo({ empresaId, quarto: { id: quarto.id, ...quarto.data() } }, p);
    exigirServicoDuranteHospedagem(quarto.data(), p);
    return doc;
  }
  async function preparar(empresaId, id, user) {
    const doc = await validarAtendimento(empresaId, id, user);
    const limpeza = doc.data().status === S.EM_ATENDIMENTO
      ? await buscarLimpeza(empresaId, doc.data().limpezaId) : await prepararPedidoQuarto(empresaId, id, user);
    return { pedido: decorate(await pedidos(empresaId).doc(id).get(), user, true, await obterConfig(empresaId)), limpeza };
  }
  async function iniciar(empresaId, id, user, { limpezaEsperadaId } = {}) {
    const doc = await validarAtendimento(empresaId, id, user);
    if (limpezaEsperadaId !== undefined && doc.data().limpezaId !== limpezaEsperadaId) throw conflict('O vínculo deste pedido foi alterado. Atualize a tela.');
    if (doc.data().status === S.EM_ATENDIMENTO) return { pedido: decorate(doc, user, true, await obterConfig(empresaId)), limpeza: await buscarLimpeza(empresaId, doc.data().limpezaId) };
    const limpeza = await iniciarPedidoQuarto(empresaId, id, user, { limpezaEsperadaId });
    return { pedido: decorate(await pedidos(empresaId).doc(id).get(), user, true, await obterConfig(empresaId)), limpeza };
  }
  async function cancelar(empresaId, id, user) {
    validarId(id, 'Pedido');
    user = await exigirAbaGestao(empresaId, user, 'servico_quarto');
    const ref = pedidos(empresaId).doc(id);
    const limpezaId = await db.runTransaction(async tx => {
      await exigirAbaGestao(empresaId, user, 'servico_quarto', { tx });
      const doc = await tx.get(ref); if (!doc.exists) throw notFound('Pedido não encontrado');
      if (doc.data().status === S.CANCELADO) return null;
      // Re-read the link in this transaction: preparation may have committed
      // after management opened the request, so its pending work must close too.
      if ([S.ACEITO, S.EM_ATENDIMENTO].includes(doc.data().status) && doc.data().limpezaId) return doc.data().limpezaId;
      if (![S.AGUARDANDO, S.ACEITO].includes(doc.data().status)) throw conflict('Este pedido não pode mais ser cancelado');
      tx.update(ref, { status: S.CANCELADO, canceladoEm: FieldValue.serverTimestamp(), canceladoPor: user.uid, proximoLembreteEm: null,
        proximaExpiracaoEm: null, filaAgendadoPara: null, filaCamareiraId: null,
        lembreteStatus: doc.data().lembreteStatus === 'enviado' ? 'enviado' : 'cancelado' });
      return null;
    });
    if (limpezaId) await cancelarLimpeza(empresaId, limpezaId, user);
    return decorate(await ref.get(), user, false, await obterConfig(empresaId));
  }
  return { obterConfig, salvarConfig, dadosPublicos, validarHospedagem, listarPublico, solicitarPublico, listar, fila, aceitar, preparar, iniciar, cancelar };
}

const service = createServicoQuartoService();
export const { obterConfig, salvarConfig, dadosPublicos, validarHospedagem, listarPublico, solicitarPublico, listar, fila, aceitar, preparar, iniciar, cancelar } = service;
