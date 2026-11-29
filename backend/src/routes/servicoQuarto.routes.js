import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as defaultService from '../services/servicoQuarto.service.js';

export function createServicoQuartoRouter(service = defaultService) {
  const router = Router();
  const gestao = requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR), camareira = requireRole(ROLES.CAMAREIRA);
  router.use(authenticate, resolveTenant);
  router.get('/config', gestao, asyncHandler(async (req, res) => res.json(await service.obterConfig(req.empresaId))));
  router.put('/config', gestao, asyncHandler(async (req, res) => res.json(await service.salvarConfig(req.empresaId, req.body))));
  router.get('/pedidos', gestao, asyncHandler(async (req, res) => res.json(await service.listar(req.empresaId, req.user, req.query))));
  router.get('/fila', camareira, asyncHandler(async (req, res) => res.json(await service.fila(req.empresaId, req.user))));
  router.post('/pedidos/:id/aceitar', camareira, asyncHandler(async (req, res) => res.json(await service.aceitar(req.empresaId, req.params.id, req.user))));
  router.post('/pedidos/:id/preparar', camareira, asyncHandler(async (req, res) => res.json(await service.preparar(req.empresaId, req.params.id, req.user))));
  router.post('/pedidos/:id/iniciar', camareira, asyncHandler(async (req, res) => res.json(await service.iniciar(req.empresaId, req.params.id, req.user))));
  router.post('/pedidos/:id/cancelar', gestao, asyncHandler(async (req, res) => res.json(await service.cancelar(req.empresaId, req.params.id, req.user))));
  return router;
}
export default createServicoQuartoRouter();
