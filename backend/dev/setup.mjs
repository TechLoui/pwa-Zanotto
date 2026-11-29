// Gera (uma vez) a configuração do ambiente local de demonstração:
//   backend/.env.dev                       → API apontando para os emuladores do Firebase
//   frontend/app/config.local.php          → front apontando para a API local + emulador de Auth
// Ambos ficam fora do git. Rode de novo com --force para recriar.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { DEMO_PROJECT, assertDemoFrontendConfig } from './configGuard.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(aqui, '..', '.env.dev');
const phpPath = path.join(aqui, '..', '..', 'frontend', 'app', 'config.local.php');
const force = process.argv.includes('--force');

export const PROJECT = DEMO_PROJECT;

// Check BEFORE creating .env.dev: the next command must never combine a real
// Firebase frontend with demo users, emulators or the fake Artax backend.
try {
  assertDemoFrontendConfig(existsSync(phpPath) ? readFileSync(phpPath, 'utf8') : null, { force });
} catch (error) {
  console.error(`[dev] ${error.message}`);
  process.exit(1);
}

if (force || !existsSync(envPath)) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sa = {
    type: 'service_account',
    project_id: PROJECT,
    client_email: `dev@${PROJECT}.iam.gserviceaccount.com`,
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  };
  const senha = () => randomBytes(6).toString('base64url');
  writeFileSync(envPath, [
    '# Ambiente LOCAL de demonstração (emuladores do Firebase). Gerado por dev/setup.mjs',
    'PORT=3000',
    'NODE_ENV=development',
    'CORS_ORIGINS=http://localhost:8080',
    `FIREBASE_SERVICE_ACCOUNT=${JSON.stringify(sa)}`,
    `FIREBASE_STORAGE_BUCKET=${PROJECT}.appspot.com`,
    `GCLOUD_PROJECT=${PROJECT}`,
    'FIRESTORE_EMULATOR_HOST=127.0.0.1:8085',
    'FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099',
    'FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199',
    'STORAGE_EMULATOR_HOST=http://127.0.0.1:9199',
    `ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`,
    'PUBLIC_APP_URL=http://localhost:8080',
    'API_PUBLIC_URL=http://localhost:3000',
    'ARTAX_BASE_URL=http://127.0.0.1:3999/pms-api/v1',
    'ARTAX_FAKE_PORT=3999',
    `ARTAX_FAKE_API_KEY=dev-${randomBytes(12).toString('hex')}`,
    'JOBS_ENABLED=true',
    'SYNC_INTERVAL_MIN=1',
    'WHATSAPP_DRIVER=console',
    `DEV_SENHA_ADMIN=${senha()}`,
    `DEV_SENHA_GESTOR=${senha()}`,
    `DEV_SENHA_CAMAREIRA=${senha()}`,
    '',
  ].join('\n'));
  console.log('[dev] criado backend/.env.dev');
}

if (force || !existsSync(phpPath)) {
  writeFileSync(phpPath, `<?php
// Gerado por backend/dev/setup.mjs — ambiente LOCAL de demonstração
return [
    'API_URL'                      => 'http://localhost:3000/api',
    'FIREBASE_API_KEY'             => 'demo-key',
    'FIREBASE_AUTH_DOMAIN'         => '${PROJECT}.firebaseapp.com',
    'FIREBASE_PROJECT_ID'          => '${PROJECT}',
    'FIREBASE_APP_ID'              => 'demo-app',
    'FIREBASE_MESSAGING_SENDER_ID' => '0',
    'FIREBASE_AUTH_EMULATOR_URL'   => 'http://127.0.0.1:9099',
];
`);
  console.log('[dev] criado frontend/app/config.local.php');
}
