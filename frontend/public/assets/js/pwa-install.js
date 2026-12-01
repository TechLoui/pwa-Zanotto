// Global bootstrap: installation must not depend on authentication or page modules.
(() => {
  if (window.__zanottoPwaInstall) return;
  window.__zanottoPwaInstall = true;

  const dialog = document.getElementById('pwa-install-dialog');
  if (!dialog) return;
  const entries = [...document.querySelectorAll('[data-pwa-install]')];
  const nativeButton = dialog.querySelector('[data-pwa-native-install]');
  const manual = dialog.querySelector('[data-pwa-manual]');
  const status = dialog.querySelector('[data-pwa-install-status]');
  const readiness = dialog.querySelector('[data-pwa-readiness]');
  const reportButton = dialog.querySelector('[data-pwa-diagnostics]');
  const reportField = dialog.querySelector('[data-pwa-report]');
  const displayMode = window.matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)');
  let installed = displayMode.matches || navigator.standalone === true;
  let deferredPrompt = null;
  let busy = false;
  let opener = null;
  let receivedInstallEvent = false;
  let workerError = null;
  let installError = null;
  const androidChrome = /Android/.test(navigator.userAgent || '') && /Chrome|Chromium/.test(navigator.userAgent || '');

  const hasNativeInstall = () => window.isSecureContext && (typeof navigator.install === 'function' || deferredPrompt !== null);
  const setStatus = message => {
    status.textContent = message;
    status.hidden = !message;
  };
  const closeGuide = () => {
    if (dialog.open) dialog.close();
  };
  const update = () => {
    entries.forEach(button => {
      button.hidden = installed;
      button.setAttribute('aria-disabled', String(busy));
    });
    nativeButton.hidden = installed || !hasNativeInstall();
    nativeButton.setAttribute('aria-disabled', String(busy));
    if (readiness) {
      const ready = hasNativeInstall();
      readiness.hidden = installed || !window.isSecureContext || Boolean(installError) || (!ready && !androidChrome);
      readiness.classList.toggle('is-ready', ready);
      readiness.textContent = ready
        ? 'Pronto para instalar. Toque em Instalar agora.'
        : 'O Chrome ainda não liberou a instalação nesta aba. Na primeira visita, isso pode levar cerca de 30 segundos.';
      // Keep the ready action prominent instead of retaining a menu-only guide.
      manual.hidden = ready && !installError;
    }
    if (installed) closeGuide();
  };

  function buildGuide() {
    const ua = navigator.userAgent || '';
    const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/.test(ua);
    const webview = /; wv\)|\bFBAN\b|\bFBAV\b|Instagram|WhatsApp/i.test(ua);
    let intro = 'Instale para abrir a plataforma direto pelo ícone no seu dispositivo.';
    let steps;
    if (!window.isSecureContext) {
      intro = 'Para instalar, abra a plataforma pelo endereço seguro.';
      steps = ['Acesse https://app.grupozanottohotelaria.com.br.', 'Toque em Instalar aplicativo novamente.'];
    } else if (ios) {
      steps = ['Abra esta página no Safari.', 'Toque em Compartilhar e em Adicionar à Tela de Início.', 'Confirme em Adicionar.'];
    } else if (android) {
      steps = [webview ? 'Abra esta página no Chrome, fora do aplicativo de mensagens.' : 'Abra o menu ⋮ do Chrome e role até as últimas opções.', 'Toque em Instalar e criar atalho → Instalar.', 'Em algumas versões, a opção aparece como Instalar aplicativo ou Adicionar à tela inicial.'];
    } else {
      steps = ['Abra esta página no Chrome ou no Microsoft Edge.', 'Use o ícone de instalação na barra de endereço ou a opção de instalar no menu do navegador.', 'Confirme a instalação na janela do navegador.'];
    }
    const description = document.createElement('p');
    description.textContent = intro;
    description.hidden = androidChrome && !hasNativeInstall();
    const list = document.createElement('ol');
    steps.forEach(text => {
      const item = document.createElement('li');
      item.textContent = text;
      list.append(item);
    });
    manual.replaceChildren(description, list);
  }

  function showGuide(button, message = '') {
    if (installed) return;
    if (button?.matches('[data-pwa-install]')) opener = button;
    buildGuide();
    setStatus(message);
    update();
    if (!dialog.open) dialog.showModal();
  }

  async function requestInstall(button) {
    if (installed || busy) return;
    opener = button?.matches('[data-pwa-install]') ? button : opener;
    if (!hasNativeInstall()) { showGuide(button); return; }
    installError = null;
    busy = true;
    setStatus('Confirme a instalação na janela do navegador.');
    update();
    try {
      if (deferredPrompt) {
        // A captured event confirms that this browser can install the current app.
        const prompt = deferredPrompt;
        deferredPrompt = null; // A beforeinstallprompt event can only be used once.
        update();
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice.outcome === 'accepted') installed = true;
        else if (!installed) showGuide(button, 'Você pode instalar quando quiser.');
      } else {
        // Keep this call synchronous with the original click (user activation).
        await navigator.install();
        installed = true;
      }
    } catch (error) {
      installError = error?.name || 'Error';
      if (!installed) showGuide(button, error?.name === 'AbortError'
        ? 'A instalação foi cancelada ou o navegador não permitiu concluir. Você pode tentar novamente.'
        : 'A instalação não foi concluída. Use as instruções abaixo ou tente novamente.');
    } finally {
      busy = false;
      update();
    }
  }

  window.addEventListener('beforeinstallprompt', event => {
    if (installed || typeof event.prompt !== 'function') return;
    event.preventDefault();
    receivedInstallEvent = true;
    deferredPrompt = event;
    update();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferredPrompt = null;
    update();
  });
  displayMode.addEventListener?.('change', () => {
    installed = displayMode.matches || navigator.standalone === true;
    update();
  });
  entries.forEach(button => button.addEventListener('click', () => { void requestInstall(button); }));
  nativeButton.addEventListener('click', () => { void requestInstall(nativeButton); });
  dialog.querySelectorAll('[data-pwa-close]').forEach(button => button.addEventListener('click', closeGuide));
  dialog.addEventListener('click', event => { if (event.target === dialog) {
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeGuide();
  } });
  dialog.addEventListener('close', () => { if (opener?.isConnected && !opener.hidden) opener.focus({ preventScroll: true }); });
  reportButton?.addEventListener('click', async () => {
    let registration;
    try {
      registration = await navigator.serviceWorker?.getRegistration?.('/');
    } catch { /* A local registration lookup may be unavailable in a restricted browser. */ }
    const report = {
      app: 'Zanotto Hub', build: window.APP_CONFIG?.frontendVersion || 'pwa51',
      page: location.origin + (location.pathname === '/login' ? '/login' : '/painel'),
      browser: navigator.userAgent,
      secure: window.isSecureContext,
      online: navigator.onLine,
      displayMode: displayMode.matches || navigator.standalone === true ? 'app' : 'browser',
      manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href') || null,
      nativeInstallApi: typeof navigator.install === 'function',
      installEventReceived: receivedInstallEvent,
      promptAvailable: deferredPrompt !== null,
      serviceWorker: {
        controller: navigator.serviceWorker?.controller?.scriptURL || null,
        state: registration?.active?.state || registration?.installing?.state || null,
        registrationError: workerError,
      },
      lastInstallError: installError,
    };
    reportField.value = JSON.stringify(report, null, 2);
    reportField.hidden = false;
    try {
      await navigator.clipboard.writeText(reportField.value);
      setStatus('Diagnóstico copiado. Envie para o suporte.');
    } catch {
      reportField.focus();
      reportField.select();
      setStatus('Selecione e copie o diagnóstico abaixo.');
    }
  });
  update();

  // Register without awaiting Firebase, login, API calls, or the window load event.
  if (window.isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(registration => {
      window.dispatchEvent(new CustomEvent('zanotto:pwa-registration', { detail: registration }));
    }).catch(error => {
      workerError = error?.name || 'Error';
      console.warn('Não foi possível iniciar o aplicativo.', error);
    });
  }
})();
