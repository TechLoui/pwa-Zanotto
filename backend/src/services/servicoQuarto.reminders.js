import { randomUUID } from 'node:crypto';

const millis = value => value?.toMillis?.() ?? (value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN);
const pending = status => ['aguardando_aceite', 'aceito'].includes(status);
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);

export function mensagemLembretePedido(pedido, publicAppUrl) {
  const date = new Date(millis(pedido.agendadoPara));
  const quando = Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(date) : 'horário agendado';
  const lines = [`Lembrete de serviço de quarto`, `Quarto: ${String(pedido.quartoNumero || '').slice(0, 120)}`, `Serviço: ${String(pedido.servicoNome || '').slice(0, 100)}`, `Horário: ${quando}`];
  if (pedido.observacao) lines.push(`Observação: ${String(pedido.observacao).slice(0, 300)}`);
  const url = new URL('/servico-de-quarto', publicAppUrl); url.searchParams.set('pedido', pedido.id);
  lines.push(`Seus pedidos: ${url.href}`); return lines.join('\n');
}

/** Durable app notices and one automatic WhatsApp attempt. No PMS dependency. */
export function createRoomServiceReminderRunner({ db, notify, publicAppUrl, renderMessage = async (_empresaId, pedido) => mensagemLembretePedido(pedido, publicAppUrl), now = Date.now, leaseMs = 90_000 } = {}) {
  const collection = empresaId => db.collection('empresas').doc(empresaId).collection('pedidos_quarto');
  async function expire(ref) {
    return db.runTransaction(async tx => {
      const doc = await tx.get(ref); if (!doc.exists) return false;
      const p = doc.data(), time = now();
      if (!pending(p.status) || !(millis(p.proximaExpiracaoEm) <= time)) return false;
      tx.update(ref, { status: 'expirado', expiradoEm: new Date(time), atualizadoEm: new Date(time), proximaExpiracaoEm: null, proximoLembreteEm: null,
        filaAgendadoPara: null, filaCamareiraId: null, lembreteLeaseAte: null, ...(p.lembreteStatus === 'enviado' ? {} : { lembreteStatus: 'cancelado' }) });
      return true;
    });
  }
  async function remind(empresaId, ref) {
    const leaseId = randomUUID();
    const claim = await db.runTransaction(async tx => {
      const doc = await tx.get(ref); if (!doc.exists) return null;
      const p = doc.data(), time = now();
      if (p.status !== 'aceito' || p.limpezaId || p.lembreteStatus === 'enviado' || !(millis(p.proximoLembreteEm) <= time)) return null;
      if (millis(p.expiraEm) <= time) {
        tx.update(ref, { status: 'expirado', expiradoEm: new Date(time), atualizadoEm: new Date(time), proximaExpiracaoEm: null, proximoLembreteEm: null, filaAgendadoPara: null, filaCamareiraId: null, lembreteLeaseAte: null, lembreteStatus: 'cancelado' }); return null;
      }
      if (millis(p.lembreteLeaseAte) > time) return null;
      // A process could have stopped after dispatch. Repeating an uncertain send
      // would notify twice; the durable app reminder remains available instead.
      if (Number(p.lembreteTentativas) > 0) {
        tx.update(ref, { lembreteStatus: 'falha', lembreteMotivo: 'Envio anterior sem confirmação. Confira o WhatsApp antes de reenviar.', proximoLembreteEm: null, lembreteLeaseAte: null }); return null;
      }
      const empresa = await tx.get(db.collection('empresas').doc(empresaId));
      const usuario = validId(p.camareiraId) ? await tx.get(db.collection('usuarios').doc(p.camareiraId)) : null;
      const u = usuario?.exists ? usuario.data() : null;
      const eligible = empresa.exists && empresa.data().ativo === true && u && u.empresaId === empresaId && u.role === 'camareira' && u.ativo === true;
      const phone = eligible && typeof u.telefone === 'string' && /^\+?[\d\s().-]{10,30}$/.test(u.telefone) ? u.telefone : null;
      const appNotice = { lembreteAppEm: p.lembreteAppEm || new Date(time), lembreteLeaseId: leaseId, lembreteTentativas: 1 };
      if (!phone) {
        tx.update(ref, { ...appNotice, lembreteStatus: 'falha', lembreteMotivo: 'Lembrete disponível no painel; destinatário WhatsApp indisponível.', proximoLembreteEm: null, lembreteLeaseAte: null }); return null;
      }
      tx.update(ref, { ...appNotice, lembreteStatus: 'enviando', lembreteLeaseAte: new Date(time + leaseMs) });
      return { ...p, id: doc.id, telefone: phone, camareiraId: usuario.id };
    });
    if (!claim) return false;
    // Recheck cancellation, owner and eligibility immediately before dispatch.
    const [latest, user, empresa] = await Promise.all([ref.get(), db.collection('usuarios').doc(claim.camareiraId).get(), db.collection('empresas').doc(empresaId).get()]);
    const current = latest.data(), owner = user.data();
    const live = latest.exists && current.status === 'aceito' && !current.limpezaId && current.camareiraId === claim.camareiraId && current.lembreteLeaseId === leaseId
      && millis(current.expiraEm) > now() && millis(current.agendadoPara) > now()
      && user.exists && owner.ativo === true && owner.empresaId === empresaId && owner.role === 'camareira' && owner.telefone === claim.telefone && empresa.exists && empresa.data().ativo === true;
    let sent = false;
    if (live) { try { sent = (await notify(empresaId, claim.telefone, await renderMessage(empresaId, { ...claim, camareiraNome: owner.nome || claim.camareiraNome })))?.enviado === true; } catch {} }
    await db.runTransaction(async tx => {
      const doc = await tx.get(ref); if (!doc.exists) return;
      const p = doc.data(); if (p.lembreteLeaseId !== leaseId || p.status !== 'aceito' || p.limpezaId) return;
      tx.update(ref, { lembreteStatus: sent ? 'enviado' : 'falha', lembreteMotivo: sent ? null : 'Lembrete disponível no painel; envio WhatsApp não confirmado.',
        ...(sent ? { lembreteEnviadoEm: new Date(now()) } : {}), proximoLembreteEm: null, lembreteLeaseAte: null });
    });
    return sent;
  }
  async function processarEmpresa(empresaId) {
    if (!validId(empresaId)) throw new TypeError('Propriedade inválida');
    const col = collection(empresaId), result = { expirados: 0, enviados: 0 };
    const expirados = await col.where('proximaExpiracaoEm', '<=', new Date(now())).limit(50).get();
    for (const doc of expirados.docs) if (await expire(doc.ref)) result.expirados++;
    const due = await col.where('proximoLembreteEm', '<=', new Date(now())).limit(10).get();
    for (const doc of due.docs) if (await remind(empresaId, doc.ref)) result.enviados++;
    return result;
  }
  return { processarEmpresa };
}
