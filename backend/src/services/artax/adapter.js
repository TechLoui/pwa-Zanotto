/**
 * Adaptador Artax → modelo do app. O resto do sistema só usa estas funções.
 *
 * Endpoints usados (Artax PMS API v1.1):
 *   GET   /housekeeping                    unidades por categoria + status (dirty|clean), 20 por página
 *   PATCH /housekeeping/units/status       { units: [{ unit_id, status }] } (até 100)
 *   POST  /housekeeping                    cria ordem: { start_date, time, obs, units[], employee_id? }
 *   PUT   /housekeeping/{unitId}           fecha ordem: { start_date, end_date, time, obs } → unidade fica clean
 *   GET   /bookings?status=4&checkout=…    reservas em check-out
 *   GET   /booking/{id}                    detalhe com rooms[].unit_id / rooms[].name
 */

export const STATUS_APP = Object.freeze({
  SUJO: 'sujo',
  EM_LIMPEZA: 'em_limpeza', // só existe no app; o Artax tem apenas dirty/clean
  LIMPO: 'limpo',
});

export const STATUS_ARTAX = Object.freeze({ DIRTY: 'dirty', CLEAN: 'clean' });

export const BOOKING_STATUS = Object.freeze({
  PRE_RESERVA: 1, CONFIRMADO: 2, HOSPEDADO: 3, CHECKOUT: 4, CANCELADO: 5, NO_SHOW: 6,
});

/** Data/hora atual no fuso do hotel (Brasília) nos formatos do Artax. */
export function agoraArtax(date = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).map((x) => [x.type, x.value])
  );
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

/**
 * Todas as unidades (quartos) com status de limpeza.
 * @returns {Promise<Array<{ artaxId, numero, tipo, tipoId, andar, statusArtax, tempoLimpezaMin }>>}
 */
export async function listarQuartos(client) {
  const unidades = [];
  let page = 1;
  let totalPages = 1;
  do {
    const r = await client.get('/housekeeping', { page });
    totalPages = Number(r?.total_pages) || 1;
    for (const [tipoId, cat] of Object.entries(r?.data || {})) {
      for (const u of cat.units || []) {
        unidades.push({
          artaxId: String(u.id),
          numero: String(u.name),
          tipo: cat.room_name || null,
          tipoId: String(tipoId),
          andar: u.floor ?? null,
          statusArtax: u.status || null,
          tempoLimpezaMin: u.cleaning_time ?? null,
        });
      }
    }
    page++;
  } while (page <= totalPages && page <= 50);
  return unidades;
}

export async function atualizarStatus(client, itens) {
  // itens: [{ artaxId, status: 'dirty'|'clean' }]
  for (let i = 0; i < itens.length; i += 100) {
    await client.patch('/housekeeping/units/status', {
      units: itens.slice(i, i + 100).map((x) => ({ unit_id: Number(x.artaxId), status: x.status })),
    });
  }
}

/**
 * Cria ordem de governança para a unidade.
 * Retorna { criada, start_date } — criada=false se já havia ordem pendente na data (422).
 */
export async function criarOrdem(client, artaxId, { obs, employeeId, startDate } = {}) {
  const { data, hora } = agoraArtax();
  const inicio = startDate || data;
  try {
    await client.post('/housekeeping', {
      start_date: inicio,
      time: hora,
      units: [Number(artaxId)],
      ...(obs ? { obs: String(obs).slice(0, 1000) } : {}),
      ...(employeeId ? { employee_id: Number(employeeId) } : {}),
    });
    return { criada: true, start_date: inicio };
  } catch (err) {
    if (err.artaxStatus === 422 && !err.details && /already.*pending|pending.*housekeeping|j[aá].*existe|ordem.*pendente/i.test(err.message)) {
      return { criada: false, start_date: inicio, jaExistia: true };
    }
    throw err;
  }
}

/** Fecha a ordem (o Artax marca a unidade como clean). Se não houver ordem aberta, só marca clean. */
export async function fecharOrdem(client, artaxId, { startDate, obs } = {}) {
  const { data, hora } = agoraArtax();
  if (startDate) {
    try {
      await client.put(`/housekeeping/${Number(artaxId)}`, {
        start_date: startDate, end_date: data, time: hora, ...(obs ? { obs } : {}),
      });
      return { fechada: true };
    } catch (err) {
      if (err.artaxStatus !== 422) throw err;
    }
  }
  await atualizarStatus(client, [{ artaxId, status: STATUS_ARTAX.CLEAN }]);
  return { fechada: false, marcadaLimpa: true };
}

/** Reserva com as unidades ocupadas. */
export async function obterReserva(client, bookingId) {
  const r = await client.get(`/booking/${Number(bookingId)}`);
  return {
    reservaId: String(r.booking_id),
    status: r.status,
    checkout: r.checkout,
    unidades: (r.rooms || []).map((x) => ({ unitId: x.unit_id != null ? String(x.unit_id) : null, nome: x.name ? String(x.name) : null })),
  };
}

/** IDs de reservas com status Check-out e data de saída no dia informado. */
export async function listarCheckouts(client, data) {
  const ids = [];
  let page = 1;
  let totalPages = 1;
  do {
    const r = await client.get('/bookings', { status: BOOKING_STATUS.CHECKOUT, checkout: data, per_page: 100, page });
    totalPages = Number(r?.total_pages) || 1;
    (r?.bookings || []).forEach((b) => ids.push(String(b.booking_id)));
    page++;
  } while (page <= totalPages && page <= 10);
  return [...new Set(ids)];
}
