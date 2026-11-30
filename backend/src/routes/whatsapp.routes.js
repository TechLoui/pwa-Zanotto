import { Router } from 'express';
import { authenticate, resolveTenant } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as defaultService from '../services/whatsapp.service.js';
import * as modelos from '../services/whatsapp/modelos.service.js';
import { requireManagementTab } from '../services/operationalManagement.service.js';

export function createWhatsappRouter(service = defaultService) {
  const router = Router();
  router.use(authenticate, resolveTenant, requireManagementTab('whatsapp'));
  router.get('/modelos', asyncHandler(async (req, res) => res.json(await modelos.listarModelos(req.empresaId))));
  router.patch('/modelos/:id', asyncHandler(async (req, res) => res.json(await modelos.salvarModelo(req.empresaId, req.params.id, req.body?.conteudo, req.user))));
  router.post('/modelos/:id/restaurar', asyncHandler(async (req, res) => res.json(await modelos.restaurarModelo(req.empresaId, req.params.id, req.user))));
  router.post('/modelos/:id/previa', asyncHandler(async (req, res) => res.json(await modelos.previaModelo(req.empresaId, req.params.id, req.body?.conteudo))));
  for (const path of ['/config', '/estado']) router.get(path, asyncHandler(async (req, res) => res.json(await service.obterConfig(req.empresaId))));
  router.put('/config', asyncHandler(async (req, res) => res.json(await service.salvarConfig(req.empresaId, req.body))));
  router.post('/conectar', asyncHandler(async (req, res) => res.json(await service.conectar(req.empresaId))));
  router.post('/desconectar', asyncHandler(async (req, res) => res.json(await service.desconectar(req.empresaId))));
  router.post('/teste', asyncHandler(async (req, res) => {
    const result = await service.testar(req.empresaId, req.body?.telefone);
    res.status(result.enviado ? 200 : 502).json({ ...result, ...(result.enviado ? {} : { error: result.motivo }) });
  }));
  return router;
}
export default createWhatsappRouter();
