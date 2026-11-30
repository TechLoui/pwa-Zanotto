import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/servicos.service.js';
import { requireOperationalManager } from '../services/operationalManagement.service.js';

const router = Router();
router.use(authenticate, resolveTenant);
router.get('/', requireOperationalManager, asyncHandler(async (req, res) => res.json(await svc.listar(req.empresaId))));
router.use(requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR));
router.post('/', asyncHandler(async (req, res) => res.status(201).json(await svc.criar(req.empresaId, req.body))));
router.patch('/:id', asyncHandler(async (req, res) => res.json(await svc.atualizar(req.empresaId, req.params.id, req.body))));
export default router;
