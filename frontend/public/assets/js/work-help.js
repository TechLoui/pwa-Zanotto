const openStatuses = ['pendente', 'em_andamento'];

export const hasPendingCancellation = record => record?.pedidoCancelamento?.status === 'pendente';

export function workHelpMarkup(record, esc, kind) {
  return `<div class="work-help"><button type="button" class="work-help-button" data-work-help data-work-kind="${esc(kind)}" data-work-id="${esc(record.id)}" aria-haspopup="dialog"><span class="work-help-icon" aria-hidden="true">!</span><span>Ajuda</span></button>${hasPendingCancellation(record) ? '<p class="work-help-pending" role="status">Cancelamento solicitado. Aguarde a análise da gestão.</p>' : ''}</div>`;
}

export function cancellationRequestMarkup(record, esc, { kind, review = false, formatTime = null } = {}) {
  if (!hasPendingCancellation(record)) return '';
  const request = record.pedidoCancelamento;
  const time = formatTime && request.solicitadoEm ? formatTime(request.solicitadoEm) : '';
  return `<aside class="work-cancellation-request" aria-label="Pedido de cancelamento"><strong>Cancelamento solicitado</strong><p>${esc(request.motivo || '')}</p>${time ? `<small>Solicitado em ${esc(time)}</small>` : ''}${review && openStatuses.includes(record.status) ? `<div class="work-review-actions"><button type="button" class="btn btn-secundario" data-work-review="aprovar" data-work-kind="${esc(kind)}" data-work-id="${esc(record.id)}">Aprovar cancelamento</button><button type="button" class="btn btn-link" data-work-review="recusar" data-work-kind="${esc(kind)}" data-work-id="${esc(record.id)}">Recusar pedido</button></div>` : ''}</aside>`;
}

// This dialog only sends a request. The active service is kept until the
// manager approves cancellation or its owner completes it normally.
export function createWorkHelpController({ root = document, api, toast, getRecord, isAvailable = () => true, onBusy = () => {}, onRequested = () => {}, onReviewed = () => {} }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog work-help-dialog';
  dialog.dataset.workHelpDialog = '';
  dialog.setAttribute('aria-labelledby', 'work-help-title');
  dialog.innerHTML = `<form novalidate><h2 id="work-help-title">Ajuda com o serviço</h2><p class="work-help-context"></p><section data-work-help-intro><p>Se precisar interromper este cuidado, você pode pedir o cancelamento à gestão.</p><p class="work-help-guidance">O serviço continua sob sua responsabilidade até a gestão aprovar o pedido. Você também pode continuar e finalizar normalmente.</p><div class="form-actions"><button type="button" class="btn btn-secundario" data-work-help-next>Solicitar cancelamento</button><button type="button" class="btn btn-link" data-work-help-close>Voltar ao serviço</button></div></section><section data-work-help-request hidden><label for="work-help-reason">Por que precisa cancelar?</label><textarea id="work-help-reason" name="motivo" rows="4" maxlength="1000" required placeholder="Explique o que aconteceu para a gestão analisar."></textarea><p class="work-help-guidance">Enviar o pedido não cancela o serviço.</p><p class="erro" role="alert" data-work-help-error hidden></p><div class="form-actions"><button type="submit" class="btn btn-primary">Enviar pedido</button><button type="button" class="btn btn-secundario" data-work-help-close>Voltar ao serviço</button></div></section><section data-work-help-pending hidden><p class="work-help-pending" role="status">Seu pedido já foi enviado. Aguarde a análise da gestão.</p><blockquote data-work-help-pending-reason></blockquote><button type="button" class="btn btn-secundario" disabled>Pedido enviado</button><button type="button" class="btn btn-link" data-work-help-close>Voltar ao serviço</button></section></form>`;
  document.body.append(dialog);
  dialog.querySelector('h2').tabIndex = -1;
  const form = dialog.querySelector('form');
  const reason = form.elements.namedItem('motivo');
  const error = dialog.querySelector('[data-work-help-error]');
  const drafts = new Map();
  let current = null, trigger = null, busy = false, sessionVerified = true;
  const deferredUpdates = [];
  const keyOf = (kind, id) => `${kind}:${id}`;
  const endpoint = kind => kind === 'demanda' ? 'demandas' : 'limpezas';
  function syncControls() {
    const blocked = busy || !sessionVerified;
    dialog.setAttribute('aria-busy', String(blocked));
    dialog.querySelectorAll('button,textarea').forEach(control => { control.disabled = blocked || (control.textContent === 'Pedido enviado'); });
    onBusy(blocked);
  }
  function setBusy(next) { busy = next; syncControls(); }
  function showStep(step) {
    for (const name of ['intro', 'request', 'pending']) dialog.querySelector(`[data-work-help-${name}]`).hidden = step !== name;
  }
  function open(kind, id, button) {
    const record = getRecord(kind, id);
    if (busy || !sessionVerified || !record || !openStatuses.includes(record.status) || !isAvailable(record)) return;
    current = { kind, id }; trigger = button;
    dialog.querySelector('.work-help-context').textContent = kind === 'demanda' ? `${record.titulo || 'Demanda'} · ${record.areaNome || 'Área da casa'}` : `${record.servicoNome || 'Serviço'} · Quarto ${record.quartoNumero || ''}`;
    reason.value = drafts.get(keyOf(kind, id)) || '';
    reason.setCustomValidity(''); error.hidden = true;
    if (hasPendingCancellation(record)) {
      dialog.querySelector('[data-work-help-pending-reason]').textContent = record.pedidoCancelamento.motivo || '';
      showStep('pending');
    } else showStep('intro');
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
  reason.addEventListener('input', () => { reason.setCustomValidity(''); if (current) drafts.set(keyOf(current.kind, current.id), reason.value); });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    if (current) drafts.set(keyOf(current.kind, current.id), reason.value);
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
    if (hasPendingCancellation(record)) { showStep('pending'); return; }
    const motivo = reason.value.trim();
    reason.setCustomValidity(motivo ? '' : 'Explique por que precisa cancelar.');
    if (!form.reportValidity()) return;
    drafts.set(keyOf(kind, id), reason.value); error.hidden = true; setBusy(true);
    try {
      const updated = await api.post(`/${endpoint(kind)}/${encodeURIComponent(id)}/solicitar-cancelamento`, { motivo });
      drafts.delete(keyOf(kind, id)); reason.value = '';
      if (sessionVerified) { await onRequested(updated, kind); toast('Pedido enviado à gestão. O serviço continua sob sua responsabilidade.'); }
      else deferredUpdates.push(() => onRequested(updated, kind));
      dialog.close();
    } catch (failure) { error.textContent = failure.message || 'Não foi possível enviar o pedido. Tente novamente.'; error.hidden = false; }
    finally { setBusy(false); }
  });
  window.addEventListener('zanotto:suspend', () => { sessionVerified = false; dialog.close(); syncControls(); });
  window.addEventListener('zanotto:resume', () => { sessionVerified = true; syncControls(); for (const update of deferredUpdates.splice(0)) Promise.resolve().then(update).catch(() => {}); });
  return { dialog, close: () => { if (!busy) dialog.close(); } };
}
