import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/servicos.service.js';

const router = Router();
router.use(authenticate, resolveTenant, requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR));
router.get('/', asyncHandler(async (req, res) => res.json(await svc.listar(req.empresaId))));
router.post('/', asyncHandler(async (req, res) => res.status(201).json(await svc.criar(req.empresaId, req.body))));
router.patch('/:id', asyncHandler(async (req, res) => res.json(await svc.atualizar(req.empresaId, req.params.id, req.body))));
export default router;
