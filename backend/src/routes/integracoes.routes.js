import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/integracao.service.js';
import { sincronizarEmpresa } from '../jobs/artaxSync.job.js';
import { requireManagementTab } from '../services/operationalManagement.service.js';

const router = Router();
router.use(authenticate, resolveTenant);

router.get('/artax', requireManagementTab('integracao'), asyncHandler(async (req, res) => {
  res.json(await svc.obterConfigPublica(req.empresaId));
}));

router.get('/artax/monitoramento', requireManagementTab('integracao'), asyncHandler(async (req, res) => {
  res.json(await svc.obterMonitoramento(req.empresaId));
}));

// { apiKey, clientId?, ativo }
router.put('/artax', requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR), asyncHandler(async (req, res) => {
  res.json(await svc.salvarConfig(req.empresaId, req.body || {}));
}));

// Força uma sincronização agora
router.post('/artax/sincronizar', requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR), asyncHandler(async (req, res) => {
  res.json(await sincronizarEmpresa(req.empresaId));
}));

export default router;
