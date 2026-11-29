import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as defaultService from '../services/whatsapp.service.js';

export function createWhatsappRouter(service = defaultService) {
  const router = Router();
  router.use(authenticate, requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR), resolveTenant);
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
