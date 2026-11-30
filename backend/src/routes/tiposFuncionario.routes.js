import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as service from '../services/tiposFuncionario.service.js';
import { requireOperationalManager } from '../services/operationalManagement.service.js';

const router = Router();
router.use(authenticate, resolveTenant);
router.get('/', requireOperationalManager, asyncHandler(async (req, res) => {
  const itens = await service.listar(req.empresaId);
  res.json(req.user.role === ROLES.CAMAREIRA ? itens.filter(tipo => tipo.id === 'camareira') : itens);
}));
router.use(requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR));
router.post('/', asyncHandler(async (req, res) => res.status(201).json(await service.criar(req.empresaId, req.body, req.user))));
router.patch('/:id', asyncHandler(async (req, res) => res.json(await service.atualizar(req.empresaId, req.params.id, req.body))));
export default router;
