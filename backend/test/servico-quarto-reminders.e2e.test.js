import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { createRoomServiceReminderRunner } from '../src/services/servicoQuarto.reminders.js';

assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert.ok(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ type: 'service_account', project_id: project, client_email: `reminders@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const { db } = await import('../src/config/firebase.js');

test('lembretes persistentes isolados e expirados, sem rede externa ou mensagens reais', async t => {
  const empresaId = `reminders-${randomUUID()}`, uid = `maid-${randomUUID()}`, otherId = `reminders-other-${randomUUID()}`;
  const empresa = db.collection('empresas').doc(empresaId), other = db.collection('empresas').doc(otherId), user = db.collection('usuarios').doc(uid), col = empresa.collection('pedidos_quarto');
  let time = Date.parse('2026-11-29T12:00:00Z'); const messages = [];
  const base = { quartoNumero: '23', servicoNome: 'Arrumação', status: 'aceito', camareiraId: uid, camareiraNome: 'Camareira fixture', filaAgendadoPara: null, filaCamareiraId: uid, agendadoPara: new Date(time + 15 * 60_000), proximoLembreteEm: new Date(time - 1000), expiraEm: new Date(time + 8 * 3600_000), proximaExpiracaoEm: new Date(time + 8 * 3600_000), lembreteTentativas: 0, lembreteStatus: 'pendente', lembreteLeaseAte: null, limpezaId: null };
  const runner = createRoomServiceReminderRunner({ db, now: () => time, publicAppUrl: 'https://app.example', notify: async (tenant, phone, text) => { messages.push({ tenant, phone, text }); return { enviado: true }; } });
  await empresa.set({ ativo: true }); await other.set({ ativo: true }); await user.set({ role: 'camareira', empresaId, ativo: true, telefone: '62999990000' });
  t.after(async () => { await Promise.all([db.recursiveDelete(empresa), db.recursiveDelete(other), user.delete()]); });
  async function make(id, patch = {}) { const ref = col.doc(id); await ref.set({ ...base, ...patch }); return ref; }

  await t.test('dois processadores e recargas notificam uma vez só, somente a responsável', async () => {
    const ref = await make('one'); await other.collection('pedidos_quarto').doc('foreign').set(base);
    const count = messages.length; await Promise.all([runner.processarEmpresa(empresaId), runner.processarEmpresa(empresaId)]); await runner.processarEmpresa(empresaId);
    assert.equal(messages.length, count + 1); assert.equal(messages.at(-1).tenant, empresaId); assert.equal(messages.at(-1).phone, '62999990000');
    const p = (await ref.get()).data(); assert.equal(p.lembreteStatus, 'enviado'); assert.equal(p.lembreteTentativas, 1); assert.ok(p.lembreteAppEm); assert.equal(p.proximoLembreteEm, null);
    assert.equal((await other.collection('pedidos_quarto').doc('foreign').get()).data().lembreteStatus, 'pendente');
  });
  await t.test('futuros, em atendimento e cancelados não enviam WhatsApp', async () => {
    await make('future', { proximoLembreteEm: new Date(time + 1000) }); await make('started', { status: 'em_atendimento', limpezaId: 'cleaning' }); await make('canceled', { status: 'cancelado' });
    const count = messages.length; await runner.processarEmpresa(empresaId); assert.equal(messages.length, count);
    await Promise.all(['future', 'started', 'canceled'].map(id => col.doc(id).delete()));
  });
  await t.test('check-out técnico expira aguardando/aceito e limpa lembrete, sem enviar', async () => {
    const refs = await Promise.all(['aguardando_aceite', 'aceito'].map((status, i) => make('expired-' + i, { status, proximaExpiracaoEm: new Date(time - 1), expiraEm: new Date(time - 1) })));
    const count = messages.length; const result = await runner.processarEmpresa(empresaId); assert.equal(result.expirados, 2); assert.equal(messages.length, count);
    for (const ref of refs) { const p = (await ref.get()).data(); assert.equal(p.status, 'expirado'); assert.equal(p.proximoLembreteEm, null); assert.equal(p.proximaExpiracaoEm, null); assert.equal(p.filaAgendadoPara, null); assert.equal(p.filaCamareiraId, null); }
  });
  await t.test('sem confirmação ou destinatária válida mantém aviso no app sem repetir envio', async () => {
    let attempts = 0; const failed = createRoomServiceReminderRunner({ db, now: () => time, publicAppUrl: 'https://app.example', notify: async () => { attempts++; return { enviado: false }; } });
    const ref = await make('failed'); await failed.processarEmpresa(empresaId); await failed.processarEmpresa(empresaId); assert.equal(attempts, 1);
    const p = (await ref.get()).data(); assert.equal(p.lembreteStatus, 'falha'); assert.ok(p.lembreteAppEm);
    await user.update({ ativo: false }); const inactive = await make('inactive'); const count = messages.length; await runner.processarEmpresa(empresaId); assert.equal(messages.length, count); assert.equal((await inactive.get()).data().lembreteStatus, 'falha'); await user.update({ ativo: true });
  });
  await t.test('lease abandonada após tentativa não repete um envio de resultado desconhecido', async () => {
    const ref = await make('uncertain', { lembreteTentativas: 1, lembreteStatus: 'enviando', lembreteLeaseAte: new Date(time + 1000), lembreteAppEm: new Date(time - 1000) });
    const count = messages.length; await runner.processarEmpresa(empresaId); assert.equal((await ref.get()).data().lembreteStatus, 'enviando');
    time += 2000; await runner.processarEmpresa(empresaId); assert.equal(messages.length, count); assert.equal((await ref.get()).data().lembreteStatus, 'falha'); assert.equal((await ref.get()).data().proximoLembreteEm, null);
  });
  await t.test('processador atrasado mantém aviso no painel sem enviar lembrete após o horário', async () => {
    const ref = await make('late', { agendadoPara: new Date(time - 1000) });
    const count = messages.length; await runner.processarEmpresa(empresaId); assert.equal(messages.length, count);
    const p = (await ref.get()).data(); assert.ok(p.lembreteAppEm); assert.equal(p.lembreteStatus, 'falha'); assert.equal(p.proximoLembreteEm, null);
  });
});
