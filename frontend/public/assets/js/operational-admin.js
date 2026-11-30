/** Room requests for Camareira Adm; execution stays in Governança. */
export function createOperationalAdmin({ api, state, toast, createWizard, createServicePicker, createMaidAssigneePicker }) {
  const root = document.getElementById('operational-admin'); if (!root) return;
  root.hidden = false;
  const form = document.getElementById('operational-room-form'), dialog = document.getElementById('operational-room-dialog');
  const error = document.getElementById('operational-room-error'), trigger = document.getElementById('operational-room-new');
  const service = createServicePicker(document.getElementById('operational-room-service'));
  const assignee = createMaidAssigneePicker(document.getElementById('operational-room-assignee'), { api, contextKey: () => `${state.usuario.uid}|${state.usuario.empresaId}` });
  let busy = false, loading = false, verified = true, generation = 0, cache = null, pending = null;
  const wizard = createWizard(form, { dialog, errorElement: error, validateStep(index) {
    if (loading || !verified) return 'Aguarde a consulta dos dados.';
    if (!index && (!form.quartoId.value || !service.value)) return 'Escolha o quarto e o serviço.';
    if (index && !assignee.ready) return 'Consulte as camareiras antes de solicitar.';
    return true;
  } });
  function controls() {
    const locked = busy || loading || !verified;
    wizard.setBusy(locked); service.disabled = locked; assignee.disabled = locked;
    form.querySelectorAll('[data-wizard-next],[data-wizard-submit]').forEach(button => { button.disabled = locked || !assignee.ready || !cache?.services.length || !cache?.rooms.length; });
    trigger.disabled = busy || !verified;
  }
  function showError(message = '') { error.textContent = message; error.hidden = !message; }
  async function open() {
    if (busy || !verified) return;
    const version = ++generation; form.reset(); wizard.reset(); showError(); dialog.showModal(); loading = true; controls();
    try {
      if (!cache || performance.now() - cache.at >= 60000) {
        if (!pending) { const request = Promise.all([api.get('/quartos'), api.get('/servicos')]); pending = request; request.finally(() => { if (pending === request) pending = null; }).catch(() => {}); }
        const [rooms, services] = await pending;
        if (version !== generation || !verified || !dialog.open) return;
        if (!Array.isArray(rooms) || !Array.isArray(services)) throw Error('Não foi possível confirmar os quartos e serviços.');
        cache = { at: performance.now(), rooms: rooms.filter(room => room.ativo !== false && !room.limpezaAtivaId), services: services.filter(item => item.ativo === true) };
      }
      const select = form.quartoId; select.replaceChildren(new Option('Escolha o quarto', ''));
      cache.rooms.forEach(room => select.add(new Option(String(room.numero || room.nome || 'Quarto'), room.id)));
      service.setServices(cache.services, { selectedId: cache.services.some(item => item.id === 'limpeza') ? 'limpeza' : '' });
      await assignee.load({ reset: true });
      if (version !== generation || !verified || !dialog.open) return;
      if (!cache.rooms.length) showError('Todos os quartos já têm um serviço aberto. Confira a Governança.');
      else if (!cache.services.length) showError('Nenhum serviço está disponível. Confira com a gestão.');
    } catch (err) { if (version === generation && verified) showError(err.message); }
    finally { if (version === generation) { loading = false; controls(); } }
  }
  trigger.addEventListener('click', () => { void open(); });
  document.getElementById('operational-room-assignee').addEventListener('assigneestate', controls);
  dialog.querySelectorAll('[data-operational-room-close]').forEach(button => button.addEventListener('click', () => { if (!busy) dialog.close(); }));
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => { generation++; assignee.close(); loading = false; if (verified) trigger.focus({ preventScroll: true }); });
  form.addEventListener('submit', async event => {
    event.preventDefault(); if (busy || loading || !verified || !wizard.isLast() || !form.reportValidity() || !service.value || !assignee.ready) return;
    const version = generation, body = { quartoId: form.quartoId.value, servicoId: service.value, observacao: form.observacao.value.trim(), ...(assignee.value ? { camareiraId: assignee.value } : {}) };
    busy = true; controls(); showError();
    try { const response = await api.post('/limpezas', body); if (version !== generation || !verified) return; cache = null; assignee.invalidate(); dialog.close(); toast(response.criada === false ? 'Este quarto já tem um serviço aberto.' : 'Serviço solicitado'); }
    catch (err) { if (version === generation && verified) showError(err.message); }
    finally { busy = false; controls(); }
  });
  window.addEventListener('zanotto:suspend', () => { verified = false; generation++; cache = null; pending = null; loading = false; if (dialog.open) dialog.close(); controls(); });
  window.addEventListener('zanotto:resume', () => { verified = true; controls(); });
  controls();
}
