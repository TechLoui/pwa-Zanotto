import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/presenca.service.js';
import { requireManagementTab } from '../services/operationalManagement.service.js';

const router = Router();
const gestao = requireManagementTab('equipe');
const camareira = requireRole(ROLES.CAMAREIRA);
router.use(authenticate, resolveTenant);

// Legacy compatibility only; these endpoints do not control the operation.
router.get('/eu', camareira, asyncHandler(async (req, res) => {
  res.json(await svc.minhaPresenca(req.empresaId, req.user.uid));
}));
router.post('/checkin', camareira, asyncHandler(async (req, res) => {
  res.json(await svc.checkin(req.empresaId, req.user.uid));
}));
router.post('/checkout', camareira, asyncHandler(async (req, res) => {
  res.json(await svc.checkout(req.empresaId, req.user.uid));
}));

// Legacy management reads are retained without assigning work.
router.get('/', gestao, asyncHandler(async (req, res) => {
  res.json(await svc.painel(req.empresaId));
}));
router.get('/turnos', gestao, asyncHandler(async (req, res) => {
  res.json(await svc.listarTurnos(req.empresaId, req.query));
}));
router.post('/:uid/checkout', requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR), asyncHandler(async (req, res) => {
  res.json(await svc.checkout(req.empresaId, req.params.uid, { encerradoPor: req.user.uid }));
}));

export default router;
