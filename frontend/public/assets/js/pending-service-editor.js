import { createServicePicker } from './service-picker.js';

export const canManageRoomRequest = record => ['pendente', 'em_andamento'].includes(record?.status)
  && ['limpeza', 'arrumacao'].includes(record.servicoId || 'limpeza')
  && record.origem !== 'hospede' && !record.pedidoQuartoId && !record.solicitacaoHospedeId;
export const canEditPendingService = record => record?.status === 'pendente' && !record.iniciadoEm
  && record.origem !== 'hospede' && !record.pedidoQuartoId && !record.solicitacaoHospedeId;

/** Keep one existing request: no new timer, duplicate or loss of its notes. */
export function createPendingServiceEditor({ root, api, getAssignees, ownId, allowCancel = false, allowEdit = true, allowTeam = false, requireCancelReason = false }) {
  const dialog = document.createElement('dialog'); dialog.className = 'pending-service-editor'; dialog.setAttribute('aria-label', 'Gerenciar serviço');
  dialog.innerHTML = '<form novalidate><header><h2>Gerenciar serviço</h2><button type="button" data-editor-close aria-label="Fechar"><span aria-hidden="true">×</span></button></header><p data-editor-room></p><section data-editor-fields><fieldset><legend>Serviço</legend><div data-service-options></div><p data-service-empty hidden></p></fieldset><section data-editor-people hidden><h3>Quem vai receber?</h3><p data-editor-loading role="status"></p><div data-editor-assignees></div></section><p data-editor-running hidden>Atendimento em andamento. Serviço e responsável são preservados até finalizar ou cancelar.</p></section><section data-editor-confirm hidden><h3>Cancelar este serviço?</h3><p>O atendimento será encerrado e o cancelamento ficará registrado.</p></section><section data-editor-reason hidden><label>Motivo do cancelamento<textarea name="motivo" rows="3" minlength="5" maxlength="1000" placeholder="Explique o motivo"></textarea></label></section><p data-editor-error role="alert" hidden></p><footer><button type="button" class="btn btn-secundario" data-editor-back>Voltar</button><button type="button" class="btn btn-secundario" data-editor-cancel hidden>Cancelar serviço</button><button type="submit" class="btn btn-primary" disabled>Salvar alterações</button></footer></form>';
  root.append(dialog);
  const $ = selector => dialog.querySelector(selector), form = $('form'), picker = createServicePicker($('fieldset'));
  const submit = $('[type=submit]'), errorBox = $('[data-editor-error]');
  let record = null, busy = false, loading = false, selected = '', people = [], stage = 'edit', ticket = 0, finish = null, origin = null;
  const editable = () => allowEdit && canEditPendingService(record);
  function controls() {
    picker.disabled = busy || !editable() || stage !== 'edit';
    $('[data-editor-fields]').hidden = stage !== 'edit'; $('[data-editor-confirm]').hidden = stage !== 'confirm'; $('[data-editor-reason]').hidden = stage !== 'reason';
    $('[data-editor-people]').hidden = !getAssignees || !editable(); $('[data-editor-running]').hidden = editable();
    $('[data-editor-cancel]').hidden = !allowCancel || stage !== 'edit'; $('[data-editor-cancel]').disabled = busy;
    dialog.querySelectorAll('[data-editor-close],[data-editor-back],input[name=camareiraId],textarea').forEach(input => { input.disabled = busy; });
    const destinationValid = !getAssignees || allowTeam && selected === '' || people.some(person => person.uid === selected && person.uid !== ownId);
    const changed = picker.value !== (record?.servicoId || 'limpeza') || getAssignees && selected !== (record?.camareiraId || '');
    submit.hidden = stage === 'edit' && !editable();
    submit.disabled = busy || !record || (stage === 'edit' ? loading || !editable() || !picker.value || !destinationValid || !changed : stage === 'reason' && form.elements.motivo.value.trim().length < 5);
    const label = busy ? 'Salvando…' : stage === 'confirm' ? 'Sim, cancelar' : stage === 'reason' ? 'Confirmar cancelamento' : 'Salvar alterações';
    if (submit.textContent !== label) submit.textContent = label;
  }
  const close = () => { if (!busy && dialog.open) dialog.close(); };
  $('[data-editor-close]').addEventListener('click', close);
  $('[data-editor-back]').addEventListener('click', () => { if (busy) return; if (stage === 'edit') close(); else { stage = stage === 'reason' ? 'confirm' : 'edit'; errorBox.hidden = true; controls(); } });
  $('[data-editor-cancel]').addEventListener('click', () => { stage = 'confirm'; errorBox.hidden = true; controls(); });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => { ticket++; const resolve = finish; finish = null; record = null; resolve?.(null); if (origin?.isConnected) origin.focus({ preventScroll: true }); });
  form.addEventListener('change', event => { if (event.target.name === 'camareiraId') selected = event.target.value; errorBox.hidden = true; controls(); });
  form.elements.motivo.addEventListener('input', controls);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || submit.disabled || !record) return;
    if (stage === 'confirm' && requireCancelReason) { stage = 'reason'; controls(); form.elements.motivo.focus(); return; }
    if (stage === 'edit' && !editable()) return;
    const id = record.id, cancel = stage !== 'edit';
    const body = cancel ? (requireCancelReason ? { motivo: form.elements.motivo.value.trim() } : {}) : { servicoId: picker.value, ...(getAssignees ? { camareiraId: selected || null } : {}) };
    busy = true; errorBox.hidden = true; controls();
    try {
      const updated = await api.post(`/limpezas/${encodeURIComponent(id)}/${cancel ? 'cancelar' : 'atribuir'}`, body);
      const resolve = finish; finish = null; busy = false; dialog.close(); resolve?.(updated);
    } catch (error) { errorBox.textContent = error.message || 'Não foi possível atualizar o serviço.'; errorBox.hidden = false; }
    finally { busy = false; controls(); }
  });
  async function loadAssignees(version) {
    if (!getAssignees || !editable()) return;
    loading = true; $('[data-editor-loading]').textContent = 'Consultando camareiras…'; controls();
    try {
      const records = await getAssignees();
      if (!dialog.open || version !== ticket) return;
      people = records.filter(person => person.uid !== ownId && ['livre', 'em_atendimento'].includes(person.status));
      const fragment = document.createDocumentFragment();
      for (const person of [...(allowTeam ? [{ uid: '', nome: 'Disponível para a equipe', status: 'equipe' }] : []), ...people]) {
        const label = document.createElement('label'), input = document.createElement('input'), card = document.createElement('span'), name = document.createElement('strong'), status = document.createElement('small');
        input.type = 'radio'; input.name = 'camareiraId'; input.value = person.uid; input.checked = person.uid === selected;
        name.textContent = person.nome;
        if (person.status === 'em_atendimento') {
          status.className = 'is-busy'; const icon = document.createElement('img');
          icon.src = '/assets/img/icons-modern/progress.webp'; icon.width = 24; icon.height = 24; icon.alt = '';
          status.append(icon, document.createTextNode('Em atendimento · entra na fila'));
        } else status.textContent = person.status === 'equipe' ? 'A primeira que assumir' : '✓ Livre';
        card.append(name, status); label.append(input, card); fragment.append(label);
      }
      $('[data-editor-assignees]').replaceChildren(fragment); $('[data-editor-loading]').textContent = people.length ? '' : 'Nenhuma outra camareira disponível.';
    } catch (error) { if (dialog.open && version === ticket) $('[data-editor-loading]').textContent = error.message || 'Não foi possível consultar a equipe.'; }
    finally { if (version === ticket) { loading = false; controls(); } }
  }
  return {
    open(value, catalog, { startCancel = false } = {}) {
      if (busy || dialog.open || !(canEditPendingService(value) || allowCancel && ['pendente', 'em_andamento'].includes(value?.status))) return Promise.resolve(null);
      record = value; origin = document.activeElement; selected = value.camareiraId || ''; stage = startCancel && allowCancel ? 'confirm' : 'edit';
      people = []; $('[data-editor-assignees]').replaceChildren(); form.elements.motivo.value = '';
      $('[data-editor-room]').textContent = `Quarto ${value.quartoNumero || ''}`;
      picker.setServices(catalog.filter(service => service.ativo !== false), { selectedId: value.servicoId || 'limpeza' });
      errorBox.hidden = true; loading = Boolean(getAssignees && editable()); controls(); dialog.showModal(); picker.focus();
      const pending = new Promise(resolve => { finish = resolve; }); void loadAssignees(++ticket); return pending;
    },
    close,
    dispose() { ticket++; const resolve = finish; finish = null; resolve?.(null); dialog.remove(); },
  };
}
