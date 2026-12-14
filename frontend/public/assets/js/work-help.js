const openStatuses = ['pendente', 'em_andamento'];

export const hasPendingCancellation = record => record?.pedidoCancelamento?.status === 'pendente';

export function cancellationReasonError(value) {
  const reason = typeof value === 'string' ? value.trim() : '';
  return reason.length < 5 ? 'Escreva uma justificativa com pelo menos 5 caracteres.'
    : reason.length > 1000 ? 'A justificativa pode ter até 1000 caracteres.' : '';
}

export function workHelpMarkup(record, esc, kind) {
  return `<div class="work-help"><button type="button" class="work-help-button work-cancel-button" data-work-help data-work-kind="${esc(kind)}" data-work-id="${esc(record.id)}" aria-haspopup="dialog"><span class="work-help-icon" aria-hidden="true">×</span><span>Cancelar serviço</span></button></div>`;
}

export function cancellationRequestMarkup(record, esc, { kind, review = false, formatTime = null } = {}) {
  if (record?.status === 'cancelada' && record.motivoCancelamento) return `<aside class="work-cancellation-request" aria-label="Justificativa do cancelamento"><strong>Justificativa do cancelamento</strong><p>${esc(record.motivoCancelamento)}</p></aside>`;
  if (!hasPendingCancellation(record)) return '';
  const request = record.pedidoCancelamento;
  const time = formatTime && request.solicitadoEm ? formatTime(request.solicitadoEm) : '';
  return `<aside class="work-cancellation-request" aria-label="Pedido de cancelamento"><strong>Cancelamento solicitado</strong><p>${esc(request.motivo || '')}</p>${time ? `<small>Solicitado em ${esc(time)}</small>` : ''}${review && openStatuses.includes(record.status) ? `<div class="work-review-actions"><button type="button" class="btn btn-secundario" data-work-review="aprovar" data-work-kind="${esc(kind)}" data-work-id="${esc(record.id)}">Aprovar cancelamento</button><button type="button" class="btn btn-link" data-work-review="recusar" data-work-kind="${esc(kind)}" data-work-id="${esc(record.id)}">Recusar pedido</button></div>` : ''}</aside>`;
}

// Only the owner can confirm cancellation, with a required reason.
export function createWorkHelpController({ root = document, api, toast, getRecord, usuarioId, empresaId, isAvailable = () => true, onBusy = () => {}, onRequested = () => {}, onReviewed = () => {} }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog work-help-dialog';
  dialog.dataset.workHelpDialog = '';
  dialog.setAttribute('aria-labelledby', 'work-help-title');
  dialog.innerHTML = `<form novalidate><h2 id="work-help-title">Cancelar serviço?</h2><p class="work-help-context"></p><section data-work-help-intro><p>Confirme para informar o motivo. O cancelamento ficará registrado no histórico.</p><p class="work-help-guidance" data-work-cancel-guidance></p><div class="form-actions"><button type="button" class="btn btn-secundario" data-work-help-next>Sim, cancelar</button><button type="button" class="btn btn-link" data-work-help-close>Continuar serviço</button></div></section><section data-work-help-request hidden><label for="work-help-reason">Justificativa do cancelamento</label><textarea id="work-help-reason" name="motivo" rows="4" minlength="5" maxlength="1000" required placeholder="Descreva o motivo (mínimo de 5 caracteres)."></textarea><p class="erro" role="alert" data-work-help-error hidden></p><div class="form-actions"><button type="submit" class="btn work-cancel-confirm">Confirmar cancelamento</button><button type="button" class="btn btn-secundario" data-work-help-close>Continuar serviço</button></div></section></form>`;
  document.body.append(dialog);
  dialog.querySelector('h2').tabIndex = -1;
  const form = dialog.querySelector('form');
  const reason = form.elements.namedItem('motivo');
  const error = dialog.querySelector('[data-work-help-error]');
  const drafts = new Map();
  let current = null, trigger = null, busy = false, sessionVerified = true;
  const deferredUpdates = [];
  const keyOf = (kind, id) => `${kind}:${id}`;
  const draftKey = (kind,id) => usuarioId && empresaId ? `zanotto:work-reason:${[usuarioId,empresaId,kind,id].map(encodeURIComponent).join(':')}` : null;
  function readDraft(kind,id) { try { const key=draftKey(kind,id), value=key && localStorage.getItem(key); return typeof value==='string' && value.length<=1000 ? value : null; } catch { return null; } }
  function saveDraft(kind,id,value) {
    if (value) drafts.set(keyOf(kind,id),value); else drafts.delete(keyOf(kind,id));
    try { const key=draftKey(kind,id); if (key) { if (value) localStorage.setItem(key,value.slice(0,1000)); else localStorage.removeItem(key); } } catch {}
  }
  const endpoint = kind => kind === 'demanda' ? 'demandas' : 'limpezas';
  function syncControls() {
    const blocked = busy || !sessionVerified;
    dialog.setAttribute('aria-busy', String(blocked));
    dialog.querySelectorAll('button,textarea').forEach(control => { control.disabled = blocked; });
    onBusy(blocked);
  }
  function setBusy(next) { busy = next; syncControls(); }
  function showStep(step) {
    for (const name of ['intro', 'request']) dialog.querySelector(`[data-work-help-${name}]`).hidden = step !== name;
    dialog.querySelector('h2').textContent = step === 'intro' ? 'Cancelar serviço?' : 'Por que precisa cancelar?';
  }
  function open(kind, id, button) {
    const record = getRecord(kind, id);
    if (busy || !sessionVerified || !record || !openStatuses.includes(record.status) || !isAvailable(record)) return;
    current = { kind, id }; trigger = button;
    dialog.querySelector('.work-help-context').textContent = kind === 'demanda' ? `${record.titulo || 'Demanda'} · ${record.areaNome || 'Área da casa'}` : `${record.servicoNome || 'Serviço'} · Quarto ${record.quartoNumero || ''}`;
    reason.value = readDraft(kind,id) ?? drafts.get(keyOf(kind, id)) ?? record.pedidoCancelamento?.motivo ?? '';
    reason.setCustomValidity(''); error.hidden = true;
    const directed = kind === 'limpeza' ? record.atribuicao === 'manual' && !record.pedidoQuartoId && !record.solicitacaoHospedeId
      : record.destino !== 'equipe' && Boolean(record.camareiraId);
    dialog.querySelector('[data-work-cancel-guidance]').textContent = directed
      ? 'A gestão será avisada e poderá redirecionar ou cancelar a solicitação.'
      : 'Você poderá escolher o próximo atendimento após confirmar.';
    showStep('intro');
    dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector('h2').focus({ preventScroll: true });
  }
  root.addEventListener('click', async event => {
    const help = event.target.closest('[data-work-help]');
    if (help && !help.disabled) { open(help.dataset.workKind, help.dataset.workId, help); return; }
    const button = event.target.closest('[data-work-review]');
    if (!button || button.disabled || busy || !sessionVerified) return;
    const { workKind: kind, workId: id, workReview: decision } = button.dataset;
    const record = getRecord(kind, id);
    if (!record || !isAvailable(record) || !openStatuses.includes(record.status) || !hasPendingCancellation(record)) return;
    const approval = decision === 'aprovar';
    const title = kind === 'demanda' ? record.titulo || 'esta demanda' : `o serviço do quarto ${record.quartoNumero || ''}`;
    if (!confirm(approval ? `Aprovar o cancelamento de ${title}? O atendimento será encerrado como cancelado.` : `Recusar o pedido de cancelamento de ${title}? O atendimento continuará sob a mesma responsabilidade.`)) return;
    setBusy(true); button.disabled = true;
    try {
      const updated = await api.post(`/${endpoint(kind)}/${encodeURIComponent(id)}/${approval ? 'cancelar' : 'recusar-cancelamento'}`, {});
      toast(approval ? 'Cancelamento aprovado' : 'Pedido de cancelamento recusado');
      if (sessionVerified) await onReviewed(updated, kind); else deferredUpdates.push(() => onReviewed(updated, kind));
    } catch (failure) { toast(failure.message || 'Não foi possível analisar o pedido. Tente novamente.', true); }
    finally { setBusy(false); if (button.isConnected) button.disabled = false; }
  });
  dialog.querySelector('[data-work-help-next]').addEventListener('click', () => { showStep('request'); reason.focus(); });
  dialog.querySelectorAll('[data-work-help-close]').forEach(button => button.addEventListener('click', () => { if (!busy) dialog.close(); }));
  reason.addEventListener('input', () => { reason.setCustomValidity(''); if (current) saveDraft(current.kind,current.id,reason.value); });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    if (current) saveDraft(current.kind,current.id,reason.value);
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    else if (current) {
      const visibleHelp = document.querySelector(`.work-screen-root [data-work-help][data-work-kind="${CSS.escape(current.kind)}"][data-work-id="${CSS.escape(current.id)}"]`);
      const originalCard = document.querySelector(`[${current.kind === 'demanda' ? 'data-demand-id' : 'data-my-cleaning-id'}="${CSS.escape(current.id)}"]`);
      (visibleHelp || originalCard)?.focus({ preventScroll: true });
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !sessionVerified || !current) return;
    const { kind, id } = current, record = getRecord(kind, id);
    if (!record || !openStatuses.includes(record.status) || !isAvailable(record)) return;
    const motivo = reason.value.trim();
    reason.setCustomValidity(cancellationReasonError(motivo));
    if (!form.reportValidity()) return;
    saveDraft(kind,id,reason.value); error.hidden = true; setBusy(true);
    try {
      const updated = await api.post(`/${endpoint(kind)}/${encodeURIComponent(id)}/cancelar`, { motivo });
      saveDraft(kind,id,''); reason.value = '';
      if (sessionVerified) { await onRequested(updated, kind); toast('Atendimento cancelado. Justificativa registrada no histórico.'); }
      else deferredUpdates.push(() => onRequested(updated, kind));
      dialog.close();
    } catch (failure) { error.textContent = failure.message || 'Não foi possível enviar o pedido. Tente novamente.'; error.hidden = false; }
    finally { setBusy(false); }
  });
  window.addEventListener('zanotto:suspend', () => { sessionVerified = false; dialog.close(); syncControls(); });
  window.addEventListener('zanotto:resume', () => { sessionVerified = true; syncControls(); for (const update of deferredUpdates.splice(0)) Promise.resolve().then(update).catch(() => {}); });
  return { dialog, close: () => { if (!busy) dialog.close(); } };
}
