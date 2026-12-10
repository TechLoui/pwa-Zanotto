// Optional enhancement: never holds authentication, the work clock or navigation.
export function createPushNotifications({ usuario, empresa, api, toast, version }) {
  const accountId = usuario.uid, empresaId = empresa?.id || usuario.empresaId;
  const promptKey = `zanotto:push:prompt:${accountId}`, registrationKey = 'zanotto:push:device';
  let registration, config, pending, preparing, timer, deviceId = null, verified = true, bound = false, leaving = false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const installed = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const supported = () => window.isSecureContext && 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key, value) => { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch {} };
  const permission = () => supported() ? Notification.permission : 'unsupported';
  const dialog = document.createElement('dialog'); dialog.className = 'push-dialog'; dialog.setAttribute('aria-labelledby', 'push-title');
  dialog.innerHTML = `<div class="push-prompt-art"><img src="/assets/img/icons-modern/notifications.webp" width="64" height="64" alt=""></div><h2 id="push-title">Quer receber notificações?</h2><p data-push-copy>Saiba quando um serviço for liberado ou direcionado para você, mesmo com o app fechado.</p><p data-push-status role="status" hidden></p><div class="push-prompt-actions"><button type="button" class="btn btn-primary" data-push-enable>Ativar notificações</button><button type="button" class="btn btn-secundario" data-push-later>Agora não</button></div>`;
  document.body.appendChild(dialog);
  const enable = dialog.querySelector('[data-push-enable]'), later = dialog.querySelector('[data-push-later]'), status = dialog.querySelector('[data-push-status]');
  const close = () => { save(promptKey, version); if (dialog.open) dialog.close(); };
  const message = text => { status.textContent = text; status.hidden = !text; };
  function worker(type, data = {}) {
    return new Promise((resolve, reject) => {
      if (!registration?.active) return reject(Error('O aplicativo ainda está concluindo a atualização. Tente novamente em instantes.'));
      const channel = new MessageChannel(), timeout = setTimeout(() => { channel.port1.close(); reject(Error('Concluindo a atualização do aplicativo. Tente novamente em instantes.')); }, 4000);
      channel.port1.onmessage = event => { clearTimeout(timeout); channel.port1.close(); event.data?.ok ? resolve(event.data) : reject(Error('Não foi possível preparar as notificações.')); };
      registration.active.postMessage({ type, ...data }, [channel.port2]);
    });
  }
  function prepare() {
    if (preparing) return preparing;
    preparing = (async () => {
      if (!supported() || ios && !installed()) return false;
      const [settings, registered] = await Promise.all([api.get('/notificacoes/config'), navigator.serviceWorker.getRegistration('/')]);
      if (!verified || !registered?.active) return false;
      config = settings; registration = registered;
      const capabilities = await worker('ZANOTTO_PUSH_CAPABILITIES');
      if (capabilities.account && capabilities.account !== config.account) {
        await worker('ZANOTTO_PUSH_BINDING', { enabled: false });
        const previous = await registration.pushManager.getSubscription(); await previous?.unsubscribe();
      }
      return true;
    })().finally(() => { preparing = null; });
    return preparing;
  }
  const bytes = value => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)), char => char.charCodeAt(0));
  function subscribe() {
    if (pending) return pending;
    pending = (async () => {
      if (!verified || permission() !== 'granted') return false;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(config.publicKey) });
      if (!verified) return false;
      const result = await api.post('/notificacoes/aparelhos', { subscription: subscription.toJSON() });
      if (!verified) return false;
      deviceId = result.id; save(registrationKey, result.id);
      await worker('ZANOTTO_PUSH_BINDING', { account: result.account, empresaId, enabled: true });
      bound = true;
      document.querySelectorAll('[data-push-settings]').forEach(button => button.setAttribute('aria-label', 'Notificações ativadas'));
      return true;
    })().finally(() => { pending = null; });
    return pending;
  }
  function show(manual = false) {
    if (!verified || document.hidden || document.body.classList.contains('has-active-work') || document.querySelector('dialog[open]')) return;
    if (!manual && (permission() === 'granted' || read(promptKey) === version)) return;
    const needsInstall = ios && !installed(), blocked = permission() === 'denied', unavailable = !supported() && !needsInstall;
    dialog.querySelector('h2').textContent = permission() === 'granted' ? 'Notificações do aplicativo' : 'Quer receber notificações?';
    dialog.querySelector('[data-push-copy]').textContent = needsInstall ? 'No iPhone, instale o Zanotto Hub na tela inicial e abra pelo ícone para ativar os avisos.'
      : blocked ? 'Os avisos estão bloqueados neste aparelho. Libere as notificações do Zanotto Hub nos ajustes do sistema ou nas permissões do navegador.'
        : unavailable ? 'Este navegador não oferece notificações. Abra o aplicativo em um navegador atualizado.'
          : permission() === 'granted' ? 'As notificações estão autorizadas neste aparelho.' : 'Receba avisos de novos serviços, demandas direcionadas e prioridades, mesmo com o app fechado.';
    enable.hidden = blocked || unavailable || permission() === 'granted';
    enable.textContent = needsInstall ? 'Como instalar' : 'Ativar notificações';
    later.textContent = blocked || unavailable || permission() === 'granted' ? 'Entendi' : 'Agora não';
    message(''); dialog.showModal();
  }
  // requestPermission is the first asynchronous action of this direct user gesture.
  enable.addEventListener('click', () => {
    if (ios && !installed()) { close(); document.querySelector('[data-pwa-install]')?.click(); return; }
    if (!config || !registration || !verified) return;
    enable.disabled = true; message('');
    let requested;
    try { requested = Notification.requestPermission(); } catch (error) { enable.disabled = false; message(error.message); return; }
    Promise.resolve(requested).then(async result => {
      if (result !== 'granted') { close(); if (result === 'denied') toast('Notificações não autorizadas. Você pode liberar depois nos ajustes.'); return; }
      close(); // Close our card immediately after the system permission is accepted.
      try { if (await subscribe()) toast('Notificações ativadas neste aparelho.'); }
      catch { toast('Permissão concedida. Toque no sino para concluir a ativação.', true); }
    }).catch(() => message('Não foi possível abrir a permissão. Tente novamente.')).finally(() => { enable.disabled = false; });
  });
  later.addEventListener('click', close);
  dialog.addEventListener('cancel', () => save(promptKey, version));
  async function check(manual = false) {
    if (!verified || document.hidden || document.body.classList.contains('has-active-work')) return;
    if (!manual && (bound && permission() === 'granted' || permission() !== 'granted' && read(promptKey) === version)) return;
    if (!supported() || ios && !installed()) { if (manual || ios) show(manual); return; }
    try {
      if (!await prepare() || !verified) { if (manual) toast('Aguarde a atualização do aplicativo e tente novamente.', true); return; }
      if (permission() === 'granted') { await subscribe(); if (manual) show(true); }
      else show(manual);
    } catch { if (manual) toast('Não foi possível preparar as notificações. Tente novamente.', true); }
  }
  function schedule() { clearTimeout(timer); if (verified) timer = setTimeout(() => { void check(); }, 1200); }
  document.querySelectorAll('[data-push-settings]').forEach(button => { button.hidden = false; button.addEventListener('click', () => { void check(true); }); });
  window.addEventListener('zanotto:suspend', () => { verified = false; clearTimeout(timer); if (dialog.open) dialog.close(); });
  window.addEventListener('zanotto:resume', () => { verified = true; schedule(); });
  window.addEventListener('zanotto:pwa-registration', schedule);
  navigator.serviceWorker?.addEventListener('controllerchange', schedule);
  window.addEventListener('zanotto:work-completed', schedule);
  // Work completion can remove the focus surface without a full page transition.
  const observer = new MutationObserver(schedule); observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  navigator.serviceWorker?.addEventListener('message', event => {
    if (event.data?.type !== 'ZANOTTO_PUSH_OPEN' || event.data.account !== config?.account) return;
    window.dispatchEvent(new CustomEvent('zanotto:operation-change', { detail: { collections: ['quartos', 'limpezas', 'demandas', 'pedidos_quarto'] } }));
    if (document.body.classList.contains('has-active-work')) { toast('Há novidades na sua fila para depois deste atendimento.'); return; }
    const path = event.data.path;
    if (['/demandas', '/servico-de-quarto'].includes(path) && location.pathname !== path) location.assign(path);
  });
  window.__zanottoPushLogout = async () => {
    if (leaving) return;
    leaving = true;
    verified = false; clearTimeout(timer); observer.disconnect(); if (dialog.open) dialog.close();
    registration ||= await navigator.serviceWorker?.getRegistration?.('/');
    await worker('ZANOTTO_PUSH_BINDING', { enabled: false }).catch(() => {});
    const subscription = await registration?.pushManager?.getSubscription();
    await subscription?.unsubscribe().catch(() => {});
    const id = deviceId || read(registrationKey); save(registrationKey, null);
    if (id) await api.del('/notificacoes/aparelhos/' + id).catch(() => {});
  };
  schedule();
  return { check };
}
