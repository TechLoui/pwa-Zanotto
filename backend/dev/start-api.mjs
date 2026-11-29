// API local de demonstração: Artax falso + dados de exemplo + servidor.
// Uso: npm run dev:api   (com os emuladores rodando: npm run dev:emulators)
import { iniciarArtaxFake } from './artax-fake.mjs';

const E = process.env;
await iniciarArtaxFake({
  port: Number(E.ARTAX_FAKE_PORT) || 3999,
  apiKey: E.ARTAX_FAKE_API_KEY,
  webhookUrlDe: (empresaId) => `http://127.0.0.1:${E.PORT || 3000}/api/webhooks/artax/${empresaId}`,
});
console.log(`[dev] Artax de demonstração em http://127.0.0.1:${E.ARTAX_FAKE_PORT || 3999}`);

// Espera os emuladores responderem
for (let i = 0; i < 60; i++) {
  const ok = await fetch(`http://${E.FIRESTORE_EMULATOR_HOST}/`).then(() => true).catch(() => false);
  if (ok) break;
  if (i === 0) console.log('[dev] aguardando emuladores do Firebase…');
  await new Promise((r) => setTimeout(r, 1000));
}

const { seed } = await import('./seed.mjs');
await seed();
await import('../src/server.js');
