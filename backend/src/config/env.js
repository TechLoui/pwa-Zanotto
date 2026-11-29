function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  return value;
}

export const env = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigins: (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  firebaseServiceAccount: () => JSON.parse(required('FIREBASE_SERVICE_ACCOUNT')),
  // Bucket do Storage (Console > Storage). Padrão: <project_id>.firebasestorage.app
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',

  // URL pública do front (usada no link do QR Code e nas mensagens de WhatsApp)
  publicAppUrl: (process.env.PUBLIC_APP_URL || 'http://localhost:8080').replace(/\/$/, ''),
  // URL pública desta API (usada para montar a URL do webhook do Artax)
  apiPublicUrl: (process.env.API_PUBLIC_URL || `http://localhost:${Number(process.env.PORT) || 3000}`).replace(/\/$/, ''),

  // Chave para criptografar credenciais de integração (Artax) gravadas no Firestore
  encryptionKey: () => required('ENCRYPTION_KEY'),

  artaxBaseUrl: (process.env.ARTAX_BASE_URL || 'https://artaxnet.com/pms-api/v1').replace(/\/$/, ''),

  // Rotina de sincronização com o Artax
  jobsEnabled: process.env.JOBS_ENABLED !== 'false',
  syncIntervalMin: Math.max(1, Math.min(60, Number(process.env.SYNC_INTERVAL_MIN) || 5)),

  // WhatsApp: "console" (só loga) ou "webhook" (POST para o provedor)
  whatsapp: {
    driver: process.env.WHATSAPP_DRIVER || 'console',
    webhookUrl: process.env.WHATSAPP_WEBHOOK_URL || '',
    token: process.env.WHATSAPP_TOKEN || '',
  },
};
