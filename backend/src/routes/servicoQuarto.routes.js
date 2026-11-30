import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as defaultService from '../services/servicoQuarto.service.js';
import { tenantCollection } from '../config/firebase.js';
import { createRoomServiceNoticeReader } from '../services/servicoQuarto.avisos.js';
import { requireManagementTab } from '../services/operationalManagement.service.js';

const defaultNotices = createRoomServiceNoticeReader({ collectionFor: empresaId => tenantCollection(empresaId, 'pedidos_quarto') });

export function createServicoQuartoRouter(service = defaultService, readNotices = defaultNotices) {
  const router = Router();
  const gestao = requireManagementTab('servico_quarto'), camareira = requireRole(ROLES.CAMAREIRA);
  router.use(authenticate, resolveTenant);
  router.get('/config', requireManagementTab('servico_quarto', 'configuracoes'), asyncHandler(async (req, res) => res.json(await service.obterConfig(req.empresaId))));
  router.put('/config', gestao, asyncHandler(async (req, res) => res.json(await service.salvarConfig(req.empresaId, req.body, req.user))));
  router.get('/pedidos', gestao, asyncHandler(async (req, res) => res.json(await service.listar(req.empresaId, req.user, req.query))));
  router.get('/avisos', requireManagementTab('inicio', 'quartos', 'servico_quarto'), asyncHandler(async (req, res) => res.json(await readNotices(req.empresaId))));
  router.get('/fila', camareira, asyncHandler(async (req, res) => res.json(await service.fila(req.empresaId, req.user))));
  router.post('/pedidos/:id/aceitar', camareira, asyncHandler(async (req, res) => res.json(await service.aceitar(req.empresaId, req.params.id, req.user))));
  router.post('/pedidos/:id/preparar', camareira, asyncHandler(async (req, res) => res.json(await service.preparar(req.empresaId, req.params.id, req.user))));
  router.post('/pedidos/:id/iniciar', camareira, asyncHandler(async (req, res) => res.json(await service.iniciar(req.empresaId, req.params.id, req.user))));
  router.post('/pedidos/:id/cancelar', gestao, asyncHandler(async (req, res) => res.json(await service.cancelar(req.empresaId, req.params.id, req.user))));
  return router;
}
export default createServicoQuartoRouter();
