import { createApp } from './app.js';
import { env } from './config/env.js';
import { iniciarJobs } from './jobs/artaxSync.job.js';

const app = createApp();
app.listen(env.port, '0.0.0.0', () => {
  console.log(`API rodando na porta ${env.port} (${env.nodeEnv})`);
  iniciarJobs();
});
