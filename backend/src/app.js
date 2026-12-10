import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import routes from './routes/index.js';
import webhooks from './routes/webhooks.routes.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { wakePushCompany } from './jobs/push.job.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1); // Railway fica atrás de proxy
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins.length ? env.corsOrigins : false,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Empresa-Id'],
      exposedHeaders: ['Date'],
    })
  );
  app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  // Webhooks precisam do corpo bruto (validação HMAC) — antes do express.json
  app.use('/api/webhooks', express.raw({ type: '*/*', limit: '256kb' }), webhooks);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', (req, res, next) => {
    if (['POST', 'PATCH', 'DELETE'].includes(req.method) && /^\/(?:limpezas|demandas|servico-quarto|quartos|operacao\/cancelamentos)(?:\/|$)/.test(req.path)) {
      res.once('finish', () => { if (res.statusCode < 300 && req.empresaId) wakePushCompany(req.empresaId); });
    }
    next();
  });

  app.get('/', (_req, res) => res.json({ app: 'camareira-api', status: 'ok' }));
  app.use('/api', routes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
