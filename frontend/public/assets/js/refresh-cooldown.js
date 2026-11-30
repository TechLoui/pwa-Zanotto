// Only explicit button presses consume the interval. This helper never requests data.
export function createManualRefresh(button, onRefresh, { label = 'Atualizar pedidos', intervalMs = 180000 } = {}) {
  let end = 0, busy = false, externalBusy = false, timer = 0;
  const remaining = () => Math.max(0, Math.ceil((end - performance.now()) / 1000));
  function render() {
    const seconds = remaining(), time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    button.disabled = busy || externalBusy || seconds > 0; button.setAttribute('aria-busy', String(busy || externalBusy));
    button.textContent = busy || externalBusy ? 'Atualizando…' : seconds ? `${label} · ${time}` : label;
    button.title = seconds ? `Nova atualização manual em ${time}` : label;
    if (seconds && !document.hidden && !timer) timer = setInterval(render, 1000);
    else if ((!seconds || document.hidden) && timer) { clearInterval(timer); timer = 0; }
  }
  button.addEventListener('click', async () => {
    if (busy || externalBusy || remaining()) return;
    end = performance.now() + intervalMs; busy = true; render();
    try { await onRefresh(); } finally { busy = false; render(); }
  });
  document.addEventListener('visibilitychange', render); window.addEventListener('pageshow', render);
  window.addEventListener('pagehide', () => { clearInterval(timer); timer = 0; });
  render();
  const controller = { setBusy(value) { externalBusy = Boolean(value); render(); }, remaining };
  return window.__zanottoOwnPageController?.(controller) ?? controller;
}
