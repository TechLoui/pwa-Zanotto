/**
 * Sincronização com o Artax.
 *
 * Caminho principal: webhook "booking_checkout" (routes/webhooks.routes.js) → processarCheckout().
 * Rede de segurança (a cada SYNC_INTERVAL_MIN), por empresa com Artax ativo:
 *   1. check-outs do dia ainda não processados → abre limpeza "checkout";
 *   2. sincroniza quartos e status (GET /housekeeping);
 *   3. unidade "dirty" no Artax sem limpeza aberta no app → abre limpeza "artax".
 *
 * Limite do Artax: 100 req/min (a chave pode ser desativada em 102). O cliente
 * segura em 60/min e só busca o detalhe de reservas ainda não processadas.
 * No Railway mantenha 1 réplica (ou JOBS_ENABLED=false nas extras).
 */
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { env } from '../config/env.js';
import * as artax from '../services/artax/adapter.js';
import { obterArtax, registrarSync } from '../services/integracao.service.js';
import * as quartosSvc from '../services/quartos.service.js';
import { solicitar } from '../services/limpezas.service.js';

const reservasProcessadas = (empresaId) => tenantCollection(empresaId, 'artax_reservas');

/** Abre limpeza para cada unidade de uma reserva em check-out. Idempotente. */
export async function processarCheckout(empresaId, bookingId, client) {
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
  await marcador.set({ processadaEm: FieldValue.serverTimestamp(), ...resultado });
  return resultado;
}

export async function sincronizarEmpresa(empresaId) {
  const integ = await obterArtax(empresaId);
  if (!integ) return { empresaId, ignorada: 'integração inativa' };
  const { client } = integ;

  const resumo = { empresaId, quartos: null, checkouts: 0, limpezasCheckout: 0, limpezasSujoArtax: 0 };
  try {
    // 1. Check-outs de hoje
    const hoje = artax.agoraArtax().data;
    for (const bookingId of await artax.listarCheckouts(client, hoje)) {
      const r = await processarCheckout(empresaId, bookingId, client);
      if (!r.ignorada) { resumo.checkouts++; resumo.limpezasCheckout += r.criadas; }
    }

    // 2. Quartos + status
    const unidades = await artax.listarQuartos(client);
    resumo.quartos = await quartosSvc.sincronizarDoArtax(empresaId, unidades);

    // 3. Sujos no Artax sem limpeza aberta no app
    for (const u of unidades.filter((x) => x.statusArtax === artax.STATUS_ARTAX.DIRTY)) {
      const quarto = await quartosSvc.buscarPorArtaxId(empresaId, u.artaxId);
      if (!quarto || quarto.limpezaAtivaId || quarto.ativo === false) continue;
      const { criada } = await solicitar(empresaId, {
        quartoId: quarto.id, origem: 'artax', solicitadoPor: 'artax',
      });
      if (criada) resumo.limpezasSujoArtax++;
    }
    await registrarSync(empresaId);
  } catch (err) {
    resumo.erro = err.message;
    await registrarSync(empresaId, { erro: err.message });
    console.error(`[sync] empresa ${empresaId}:`, err.message);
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
    console.error('[sync] falha geral:', err);
  } finally {
    rodando = false;
  }
}

export function iniciarJobs() {
  if (!env.jobsEnabled) return console.log('[sync] rotinas desativadas (JOBS_ENABLED=false)');
  setTimeout(executar, 10_000);
  setInterval(executar, env.syncIntervalMin * 60 * 1000).unref();
  console.log(`[sync] Artax a cada ${env.syncIntervalMin} min`);
}
