// Run: node --experimental-vm-modules --test frontend/test/camera.test.mjs
// All media, canvas and DOM objects are synthetic. No device, network or account is used.
import test from 'node:test';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';

const source = await fs.readFile(new URL('../public/assets/js/camera.js', import.meta.url), 'utf8');
const deferred = () => { let resolve; const promise = new Promise(next => { resolve = next; }); return { promise, resolve }; };
const flush = () => new Promise(resolve => setImmediate(resolve));
const makeStream = () => { const track = { stopped: 0, stop() { this.stopped++; } }; return { getTracks: () => [track], track }; };

async function harness({ secure = true, media = true, getUserMedia = async () => makeStream() } = {}) {
  const elements = [], alerts = [], calls = [], revoked = [], drawn = [], stamps = [], encoded = [], screens = new Set();
  class Element {
    constructor(tag) { this.tag = tag; this.hidden = false; this.listeners = new Map(); this.videoWidth = 640; this.videoHeight = 480; this.readyState = 2; }
    addEventListener(name, callback) { if (!this.listeners.has(name)) this.listeners.set(name, []); this.listeners.get(name).push(callback); }
    fire(name = 'click') { for (const listener of this.listeners.get(name) || []) listener(); }
    set innerHTML(value) {
      this.markup = value; this.children = new Map();
      for (const selector of ['video', 'img', '.camera-erro', '.camera-barra', '.camera-confirmar', '.camera-disparo', '.camera-refazer', '.camera-usar', '.camera-cancelar', '.camera-virar']) this.children.set(selector, new Element(selector));
      for (const selector of ['img', '.camera-erro', '.camera-confirmar']) this.children.get(selector).hidden = true;
    }
    querySelector(selector) { return this.children.get(selector); }
    remove() { screens.delete(this); }
  }
  const cameraWindow = new EventTarget(); cameraWindow.isSecureContext = secure;
  const context = vm.createContext({
    window: cameraWindow, navigator: { mediaDevices: media ? { getUserMedia: async options => { calls.push(options); return getUserMedia(); } } : undefined }, Blob, Date,
    alert: message => alerts.push(message),
    // Accessing credentials or persistent session state would fail this harness.
    localStorage: new Proxy({}, { get() { throw new Error('Camera must not access session storage'); } }),
    fetch: () => { throw new Error('Camera must not issue network requests'); },
    URL: { createObjectURL: () => 'blob:synthetic-camera', revokeObjectURL: value => revoked.push(value) },
    document: {
      body: { appendChild: element => screens.add(element) },
      createElement(tag) {
        elements.push(tag);
        if (tag === 'canvas') return { width: 0, height: 0, getContext: () => ({ drawImage: (...values) => drawn.push(values), fillRect() {}, fillText: text => stamps.push(text) }), toBlob(callback, type, quality) { encoded.push({ type, quality, width: this.width, height: this.height }); callback(new Blob(['synthetic-jpeg'], { type })); } };
        return new Element(tag);
      },
    },
  });
  const module = new vm.SourceTextModule(source, { context, identifier: 'isolated-camera.js' });
  await module.link(() => { throw new Error('Unexpected camera dependency'); }); await module.evaluate();
  return { ...module.namespace, elements, alerts, calls, revoked, drawn, stamps, encoded, screens, cameraWindow, screen: () => [...screens][0] };
}

await test('indisponibilidade ou contexto inseguro orienta sem abrir seletor de arquivos', async () => {
  for (const options of [{ secure: false }, { media: false }]) {
    const h = await harness(options);
    assert.equal(h.cameraDisponivel(), false); assert.equal(await h.tirarFoto(), null);
    assert.equal(h.calls.length, 0); assert.equal(h.screens.size, 0); assert.match(h.alerts[0], /https.*permita/i); assert.deepEqual(h.elements, []);
  }
});

await test('permissão negada ou câmera indisponível mantém orientação e nunca oferece galeria', async () => {
  for (const [name, expected] of [['NotAllowedError', /permita.*configurações/i], ['SecurityError', /permita/i], ['NotFoundError', /nenhuma câmera/i], ['NotReadableError', /outros aplicativos/i]]) {
    const h = await harness({ getUserMedia: async () => { throw Object.assign(new Error('synthetic'), { name }); } });
    const pending = h.tirarFoto(); await flush();
    assert.equal(h.screen().querySelector('.camera-erro').hidden, false); assert.match(h.screen().querySelector('.camera-erro').textContent, expected);
    assert.equal(h.elements.includes('input'), false); assert.doesNotMatch(h.screen().markup, /type\s*=\s*["']?file|galeria/i);
    h.screen().querySelector('.camera-cancelar').fire(); assert.equal(await pending, null);
  }
});

await test('captura ao vivo usa vídeo, produz Blob JPEG carimbado e encerra a câmera', async () => {
  const stream = makeStream(), h = await harness({ getUserMedia: async () => stream });
  const pending = h.tirarFoto({ legenda: 'Casa de teste · Quarto 101' }); await flush();
  assert.equal(h.calls.length, 1); assert.equal(h.calls[0].audio, false); assert.equal(h.calls[0].video.facingMode.ideal, 'environment');
  h.screen().querySelector('.camera-disparo').fire();
  assert.equal(h.drawn[0][0], h.screen().querySelector('video')); assert.match(h.stamps[0], /Casa de teste · Quarto 101/);
  assert.equal(h.encoded[0].type, 'image/jpeg'); assert.equal(h.encoded[0].quality, 0.75); assert.equal(stream.track.stopped, 1);
  assert.equal(h.screen().querySelector('.camera-confirmar').hidden, false); h.screen().querySelector('.camera-usar').fire();
  const photo = await pending; assert.ok(photo instanceof Blob); assert.equal(photo.type, 'image/jpeg'); assert.equal(h.screens.size, 0); assert.deepEqual(h.revoked, ['blob:synthetic-camera']); assert.equal(h.elements.includes('input'), false);
});

await test('cancelar com permissão pendente encerra também a stream que chegar depois', async () => {
  const permission = deferred(), stream = makeStream(), h = await harness({ getUserMedia: () => permission.promise });
  const pending = h.tirarFoto(); h.screen().querySelector('.camera-cancelar').fire(); assert.equal(await pending, null);
  permission.resolve(stream); await flush(); assert.equal(stream.track.stopped, 1); assert.equal(h.screens.size, 0);
});

await test('trocar câmera descarta a stream anterior sem deixar tracks ativas', async () => {
  const first = deferred(), second = deferred(), oldStream = makeStream(), newStream = makeStream(); let request = 0;
  const h = await harness({ getUserMedia: () => (++request === 1 ? first.promise : second.promise) });
  const pending = h.tirarFoto(); h.screen().querySelector('.camera-virar').fire(); second.resolve(newStream); await flush(); first.resolve(oldStream); await flush();
  assert.equal(oldStream.track.stopped, 1); assert.equal(newStream.track.stopped, 0); assert.equal(h.calls[1].video.facingMode.ideal, 'user');
  h.screen().querySelector('.camera-cancelar').fire(); await pending; assert.equal(newStream.track.stopped, 1);
});

await test('sair da página cancela a captura e para as tracks sem acessar sessão', async () => {
  const stream = makeStream(), h = await harness({ getUserMedia: async () => stream });
  const pending = h.tirarFoto(); await flush(); h.cameraWindow.dispatchEvent(new Event('pagehide'));
  assert.equal(await pending, null); assert.equal(stream.track.stopped, 1); assert.equal(h.screens.size, 0);
});

await test('suspender a sessão fecha a câmera, para tracks e remove os listeners da captura', async () => {
  const stream = makeStream(), h = await harness({ getUserMedia: async () => stream });
  const pending = h.tirarFoto(); await flush();
  assert.equal(getEventListeners(h.cameraWindow, 'pagehide').length, 1); assert.equal(getEventListeners(h.cameraWindow, 'zanotto:suspend').length, 1);
  h.cameraWindow.dispatchEvent(new Event('zanotto:suspend'));
  assert.equal(await pending, null); assert.equal(stream.track.stopped, 1); assert.equal(h.screens.size, 0);
  assert.equal(getEventListeners(h.cameraWindow, 'pagehide').length, 0); assert.equal(getEventListeners(h.cameraWindow, 'zanotto:suspend').length, 0);
  h.cameraWindow.dispatchEvent(new Event('pagehide')); h.cameraWindow.dispatchEvent(new Event('zanotto:suspend'));
  assert.equal(stream.track.stopped, 1);
});

await test('suspensão com getUserMedia pendente encerra a stream tardia sem reabrir a tela', async () => {
  const permission = deferred(), stream = makeStream(), h = await harness({ getUserMedia: () => permission.promise });
  const pending = h.tirarFoto(); const screen = h.screen(), video = screen.querySelector('video');
  h.cameraWindow.dispatchEvent(new Event('zanotto:suspend')); assert.equal(await pending, null); assert.equal(h.screens.size, 0);
  permission.resolve(stream); await flush();
  assert.equal(stream.track.stopped, 1); assert.equal(video.srcObject, null); assert.equal(h.screens.size, 0);
});
