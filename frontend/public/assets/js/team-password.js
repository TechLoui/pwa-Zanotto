export const canChangeTeamPassword = (actor, target) => Boolean(actor && target && actor.uid !== target.uid
  && ['gestor', 'super_admin'].includes(actor.role) && ['camareira', 'gestor'].includes(target.role)
  && (actor.role === 'super_admin' || (target.criadoPor ? target.criadoPor === actor.uid : target.role === 'camareira')));

export function createTeamPassword({ usuario, api, toast }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog registration-dialog compact-form-dialog casa-page employee-edit-dialog';
  dialog.setAttribute('aria-labelledby', 'team-password-title');
  dialog.innerHTML = '<div class="dialog-heading"><h2 id="team-password-title">Alterar senha</h2><button type="button" class="btn btn-link" data-password-close>Fechar</button></div><form><p class="employee-edit-person" data-password-person></p><p>A pessoa precisará entrar novamente com a nova senha. Seus serviços e histórico serão preservados.</p><label>Nova senha<input type="password" name="senha" minlength="6" maxlength="128" autocomplete="new-password" required></label><label>Confirmar nova senha<input type="password" name="confirmacao" minlength="6" maxlength="128" autocomplete="new-password" required></label><p class="erro" role="alert" data-password-error hidden></p><footer class="form-actions"><button type="submit" class="btn btn-primary">Confirmar nova senha</button><button type="button" class="btn btn-secundario" data-password-close>Cancelar</button></footer></form>';
  document.body.appendChild(dialog);
  const form = dialog.querySelector('form'), error = dialog.querySelector('[data-password-error]'), submit = form.querySelector('[type=submit]');
  let target = null, busy = false, trigger = null, verified = true;
  const clear = () => { form.reset(); target = null; error.hidden = true; error.textContent = ''; };
  const close = () => { if (!busy) dialog.close(); };
  dialog.querySelectorAll('[data-password-close]').forEach(button => button.addEventListener('click', close));
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => { clear(); if (trigger?.isConnected) trigger.focus({ preventScroll: true }); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !verified || !canChangeTeamPassword(usuario, target) || !form.reportValidity()) return;
    if (form.elements.senha.value !== form.elements.confirmacao.value) { error.textContent = 'As senhas precisam ser iguais.'; error.hidden = false; return; }
    busy = true; error.hidden = true; dialog.querySelectorAll('button,input').forEach(input => { input.disabled = true; }); submit.textContent = 'Alterando…';
    const uid = target.uid;
    try {
      await api.post(`/usuarios/${encodeURIComponent(uid)}/senha`, { senha: form.elements.senha.value, confirmacao: form.elements.confirmacao.value });
      clear(); if (dialog.open) dialog.close(); if (verified) toast('Senha alterada. Informe a nova senha à pessoa.');
    } catch (failure) { form.reset(); if (verified && dialog.open) { error.textContent = failure.message || 'Não foi possível alterar a senha.'; error.hidden = false; } }
    finally { busy = false; submit.textContent = 'Confirmar nova senha'; dialog.querySelectorAll('button,input').forEach(input => { input.disabled = false; }); }
  });
  const suspend = () => { verified = false; clear(); if (dialog.open) dialog.close(); };
  window.addEventListener('zanotto:suspend', suspend);
  window.addEventListener('pagehide', suspend);
  window.addEventListener('zanotto:resume', () => { verified = true; });
  return { open(person, button) { if (!busy && verified && canChangeTeamPassword(usuario, person)) { clear(); target = person; trigger = button; dialog.querySelector('[data-password-person]').textContent = `${person.nome} · ${person.email || ''}`; dialog.showModal(); form.elements.senha.focus(); } } };
}
