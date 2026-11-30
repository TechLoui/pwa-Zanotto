/**
 * Sincronização com o Artax.
 *
 * Caminho principal: webhook "booking_checkout" (routes/webhooks.routes.js) → processarCheckout().
 * Rede de segurança (a cada SYNC_INTERVAL_MIN), por empresa com Artax ativo:
 *   1. sincroniza quartos e status (GET /housekeeping);
 *   2. check-outs do dia ainda não processados → abre limpeza "checkout";
 *   3. unidade "dirty" no Artax sem limpeza aberta no app → abre limpeza "artax".
 *
 * Limite do Artax: 100 req/min (a chave pode ser desativada em 102). O cliente
 * usa orçamento conservador de 30/min e só busca reservas ainda não processadas.
 * No Railway mantenha uma réplica: fila, orçamento e exclusão por quarto
 * são locais ao processo. Escalar exige um limitador/lock distribuído.
 */
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { env } from '../config/env.js';
import * as artax from '../services/artax/adapter.js';
import { obterArtax, registrarSync } from '../services/integracao.service.js';
import * as quartosSvc from '../services/quartos.service.js';
import { solicitar, reconciliarPendenciasArtax } from '../services/limpezas.service.js';
import { syncGuard, checkoutGuard } from '../services/artax/syncGuard.js';
import { createUpcomingCheckinReader } from '../services/proximosCheckins.js';

const reservasProcessadas = (empresaId) => tenantCollection(empresaId, 'artax_reservas');
const lerProximosCheckins = createUpcomingCheckinReader();

/** Abre limpeza para cada unidade de uma reserva em check-out. Idempotente. */
export async function processarCheckout(empresaId, bookingId, client) {
  return checkoutGuard.run(`${empresaId}:${bookingId}`, () => executarCheckout(empresaId, bookingId, client));
}

async function executarCheckout(empresaId, bookingId, client) {
  const marcador = reservasProcessadas(empresaId).doc(String(bookingId));
  if ((await marcador.get()).exists) return { bookingId, ignorada: 'já processada' };

  if (!client) {
    const integ = await obterArtax(empresaId);
    if (!integ) return { bookingId, ignorada: 'integração inativa' };
    client = integ.client;
  }

  const reserva = await artax.obterReserva(client, bookingId);
  if (reserva.status !== artax.BOOKING_STATUS.CHECKOUT) {
    return { bookingId, ignorada: `status ${reserva.status}` };
  }

  const resultado = { bookingId, criadas: 0, semQuarto: [] };
  for (const u of reserva.unidades) {
    const quarto = await quartosSvc.buscarPorUnidadeArtax(empresaId, u);
    if (!quarto) { resultado.semQuarto.push(u.nome || u.unitId); continue; }
    const { criada } = await solicitar(empresaId, {
      quartoId: quarto.id,
      origem: 'checkout',
      chaveUnica: `checkout_${reserva.reservaId}_${quarto.id}`,
      solicitadoPor: 'artax',
    });
    if (criada) resultado.criadas++;
  }
  // Um webhook pode chegar antes da primeira importação dos quartos. Não
  // encerre a reserva ainda: a rotina vai tentar novamente após a importação.
  if (!resultado.semQuarto.length) await marcador.set({ processadaEm: FieldValue.serverTimestamp(), ...resultado });
  return resultado;
}

export async function sincronizarEmpresa(empresaId) {
  return syncGuard.run(empresaId, () => executarEmpresa(empresaId), (resumo, until) => ({
    ...resumo, checkouts: 0, limpezasCheckout: 0, limpezasSujoArtax: 0,
    reutilizada: true, proximaSincronizacaoEm: new Date(until).toISOString(),
  }));
}

async function executarEmpresa(empresaId) {
  const integ = await obterArtax(empresaId);
  if (!integ) return { empresaId, ignorada: 'integração inativa' };
  const { client } = integ;

  const resumo = { empresaId, quartos: null, checkouts: 0, limpezasCheckout: 0, limpezasSujoArtax: 0 };
  try {
    // Reenvie intenções duráveis antes de interpretar um dirty remoto como
    // nova limpeza. Uma conclusão que falhou não pode gerar trabalho duplicado.
    const pendencias = await reconciliarPendenciasArtax(empresaId);
    resumo.reconciliadas = pendencias.reconciliadas;
    // 1. Importe antes de procurar as unidades das reservas em check-out.
    // Capture a revisão ANTES do HTTP. Se uma camareira concluir enquanto
    // consultamos o Artax, o dirty observado não pode reabrir aquela limpeza.
    const revisoes = await quartosSvc.obterRevisoesLimpeza(empresaId);
    const unidades = await artax.listarQuartos(client);
    resumo.quartos = await quartosSvc.sincronizarDoArtax(empresaId, unidades, { revisoesObservadas: revisoes });

    // A single bounded confirmed-list scan supplies every room. The list view
    // only reads this local snapshot; it never queries Artax per room/poll.
    const observadoEm = Date.now();
    try {
      const chegadas = await lerProximosCheckins(empresaId, client, unidades.map(unidade => ({ ...unidade, id: `artax_${unidade.artaxId}` })));
      await quartosSvc.salvarProximosCheckins(empresaId, chegadas, { observadoEm });
      resumo.proximosCheckins = { atualizados: chegadas.completa === true, candidatas: chegadas.candidatas || 0,
        naoMapeadas: chegadas.naoMapeadas || 0, paginas: chegadas.paginas || 0 };
    } catch {
      await quartosSvc.salvarProximosCheckins(empresaId, { completa: false }, { observadoEm });
      resumo.proximosCheckins = { atualizados: false, motivo: 'Próximas entradas indisponíveis nesta sincronização.' };
    }

    // 2. Check-outs de hoje
    const hoje = artax.agoraArtax().data;
    for (const bookingId of await artax.listarCheckouts(client, hoje)) {
      const r = await processarCheckout(empresaId, bookingId, client);
      if (!r.ignorada) { resumo.checkouts++; resumo.limpezasCheckout += r.criadas; }
    }

    // 3. Sujos no Artax sem limpeza aberta no app
    for (const u of unidades.filter((x) => x.statusArtax === artax.STATUS_ARTAX.DIRTY)) {
      const quarto = await quartosSvc.buscarPorArtaxId(empresaId, u.artaxId);
      if (!quarto || quarto.limpezaAtivaId || quarto.ativo === false) continue;
      if (pendencias.quartosBloqueados.has(quarto.id)) continue;
      const { criada } = await solicitar(empresaId, {
        quartoId: quarto.id, origem: 'artax', solicitadoPor: 'artax',
        revisaoObservada: revisoes.get(quarto.id) || 0,
      });
      if (criada) resumo.limpezasSujoArtax++;
    }
    await registrarSync(empresaId);
  } catch (err) {
    resumo.erro = err.message;
    await registrarSync(empresaId, { erro: err.message });
    console.error('[sync] Falha ao sincronizar a propriedade.', {
      empresaId, status: [err.artaxStatus, err.status].find(value => Number.isInteger(value) && value >= 400 && value <= 599) ?? null,
    });
  }
  return resumo;
}

let rodando = false;
async function executar() {
  if (rodando) return;
  rodando = true;
  try {
    const empresas = await db.collection('empresas').where('ativo', '==', true).get();
    for (const e of empresas.docs) await sincronizarEmpresa(e.id);
  } catch (err) {
    console.error('[sync] Não foi possível executar a sincronização das propriedades.');
  } finally {
    rodando = false;
  }
}

export function iniciarJobs() {
  if (!env.jobsEnabled) return console.log('[sync] rotinas desativadas (JOBS_ENABLED=false)');
  setTimeout(executar, 10_000).unref();
  setInterval(executar, env.syncIntervalMin * 60 * 1000).unref();
  console.log(`[sync] Artax a cada ${env.syncIntervalMin} min`);
}
