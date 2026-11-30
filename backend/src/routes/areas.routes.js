import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as service from '../services/areas.service.js';
import { requireOperationalManager } from '../services/operationalManagement.service.js';

const router = Router();
router.use(authenticate, requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR, ROLES.CAMAREIRA), resolveTenant);
router.get('/', asyncHandler(async (req,res) => res.json(await service.listar(req.empresaId))));
router.post('/', requireOperationalManager, asyncHandler(async (req,res) => res.status(201).json(await service.criar(req.empresaId, req.body, req.user))));
router.patch('/:id', requireOperationalManager, asyncHandler(async (req,res) => res.json(await service.atualizar(req.empresaId, req.params.id, req.body))));
export default router;
