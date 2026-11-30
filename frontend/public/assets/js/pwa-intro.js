// Decorative startup only. Authentication and work restoration never await this video.
(() => {
  if (window.__zanottoPwaIntro) return;
  window.__zanottoPwaIntro = true;
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const mobile = navigator.userAgentData?.mobile === true
    || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!standalone || !mobile || !window.APP_CONFIG?.pwaIntroVideoUrl) return;

  const key = 'zanotto:pwa-intro:launch';
  const now = Date.now();
  let intent;
  try { intent = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { return; }
  const saveIntent = pending => {
    try { sessionStorage.setItem(key, JSON.stringify({ pending, createdAt: now })); return true; }
    catch { return false; }
  };
  const navigationType = performance.getEntriesByType('navigation')[0]?.type || 'navigate';
  if (navigationType !== 'navigate') { saveIntent(false); return; }
  let internalReferrer = false;
  try { internalReferrer = Boolean(document.referrer) && new URL(document.referrer).origin === location.origin; } catch { /* Treat an unusable referrer as a fresh entry. */ }
  // A fresh launch can start again; internal login/property redirects carry one pending intent.
  if (navigationType === 'navigate' && (!internalReferrer || !intent)) {
    intent = { pending: true, createdAt: now };
    if (!saveIntent(true)) return;
  }
  // Expire only the brief redirect handoff, without polling or retaining account data.
  if (intent?.pending !== true || !Number.isFinite(intent.createdAt) || now - intent.createdAt < 0 || now - intent.createdAt > 60000) return;
  if (navigator.onLine === false || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    saveIntent(false); return;
  }

  let started = false, settled = false, overlay = null, video = null, previousFocus = null;
  let startupTimer = null, maximumTimer = null;
  const listeners = [];
  function listen(target, name, callback, options) {
    target.addEventListener(name, callback, options);
    listeners.push(() => target.removeEventListener(name, callback, options));
  }
  function finish(immediate = false, preserveIntent = false) {
    if (settled) return;
    settled = true;
    if (!preserveIntent) saveIntent(false);
    clearTimeout(startupTimer); clearTimeout(maximumTimer);
    listeners.splice(0).forEach(remove => remove());
    if (video) {
      try { video.pause(); video.removeAttribute('src'); video.load(); } catch { /* A failed media player must not block the application. */ }
    }
    const ending = overlay;
    overlay = null;
    if (ending) {
      if (immediate) ending.remove();
      else { ending.classList.add('is-closing'); setTimeout(() => ending.remove(), 180); }
    }
    if (!immediate && previousFocus?.isConnected && document.hasFocus() && !document.hidden) previousFocus.focus({ preventScroll: true });
  }
  function begin(event) {
    if (started || settled || event.detail?.initial !== true) return;
    started = true;
    if (!saveIntent(false)) { finish(true); return; }
    if (document.hidden || navigator.onLine === false || document.body.classList.contains('has-active-work')
      || document.querySelector('#active-work-surface:not([hidden]),#session-recovery:not([hidden]),dialog[open],.camera')) {
      finish(true); return;
    }

    previousFocus = document.activeElement;
    overlay = document.createElement('section');
    overlay.id = 'pwa-intro'; overlay.className = 'pwa-intro';
    overlay.setAttribute('aria-label', 'Apresentação do Zanotto Hub');
    video = document.createElement('video');
    video.muted = true; video.defaultMuted = true; video.volume = 0;
    video.autoplay = true; video.playsInline = true; video.preload = 'none';
    video.setAttribute('muted', ''); video.setAttribute('playsinline', '');
    video.setAttribute('aria-hidden', 'true'); video.setAttribute('tabindex', '-1');
    video.setAttribute('disablepictureinpicture', ''); video.setAttribute('disableremoteplayback', '');
    const skip = document.createElement('button');
    skip.type = 'button'; skip.className = 'pwa-intro-skip'; skip.dataset.pwaIntroSkip = '';
    skip.textContent = 'Pular'; skip.setAttribute('aria-label', 'Pular apresentação');
    overlay.append(video, skip); document.body.appendChild(overlay);
    listen(skip, 'click', () => finish());
    listen(video, 'ended', () => finish());
    listen(video, 'error', () => finish(true));
    listen(video, 'playing', () => clearTimeout(startupTimer));
    listen(document, 'keydown', keyEvent => {
      if (keyEvent.key === 'Escape') { keyEvent.preventDefault(); finish(); }
      else if (keyEvent.key === 'Tab') { keyEvent.preventDefault(); skip.focus({ preventScroll: true }); }
    });
    // Short bounded startup and an absolute escape hatch cover blocked autoplay and stalled media.
    startupTimer = setTimeout(() => finish(true), 1600);
    maximumTimer = setTimeout(() => finish(true), 7000);
    video.src = window.APP_CONFIG.pwaIntroVideoUrl;
    skip.focus({ preventScroll: true });
    try { video.play()?.catch(() => finish(true)); } catch { finish(true); }
  }
  listen(window, 'zanotto:resume', begin);
  for (const name of ['zanotto:work-focus', 'offline']) listen(window, name, () => finish(true));
  // Before the first ready event, leaving a bootstrap page can be a login/work redirect.
  // Tear down this document while keeping that short handoff pending for its destination.
  for (const name of ['zanotto:suspend', 'pagehide']) listen(window, name, () => finish(true, !started));
  listen(document, 'visibilitychange', () => { if (document.hidden) finish(true, !started); });
})();
