/** Fresh vacancy proof for legacy integration fixtures; never used by application code. */
import { createHash } from 'node:crypto';
import { encrypt } from '../../src/utils/crypto.js';

export async function marcarQuartoLivreFixture(empresa, id, artaxId) {
  const integration = empresa.collection('integracoes').doc('artax'), sourceDoc = await integration.get();
  let source = sourceDoc.data();
  if (!source) {
    source = { ativo: true, authMode: 'api_key', apiKeyEnc: encrypt('vacancy-fixture-only-' + empresa.id), atualizadoEm: new Date() };
    await integration.set(source);
  }
  const fonteIdentidade = createHash('sha256').update(JSON.stringify([source.authMode || 'api_key', source.apiKeyEnc || null, source.clientIdEnc || null, source.clientSecretEnc || null])).digest('hex');
  const ref = empresa.collection('config').doc('ocupacao_atual'), previous = (await ref.get()).data() || {}, now = Date.now();
  await ref.set({ completa: true, observadoEm: new Date(now - 10), atualizadoEm: new Date(now),
    dia: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now),
    fonteIdentidade, fonteAtualizadaEm: source.atualizadoEm?.toMillis?.() ?? source.atualizadoEm?.getTime?.() ?? null,
    proximaTentativaEm: new Date(now + 180000), unidades: { ...(previous.unidades || {}), [id]: String(artaxId) },
    quartos: { ...(previous.quartos || {}), [id]: { estado: 'livre', saidaPrevista: null } } });
}
