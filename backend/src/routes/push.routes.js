import { Router } from 'express';
import { authenticate, resolveTenant, requireRole } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requirePushAccess, pushConfig, registerPush, unregisterPush } from '../services/push.service.js';

const router = Router();
router.use(authenticate, requireRole('camareira', 'gestor', 'super_admin'), resolveTenant);
router.use(asyncHandler(async (req, _res, next) => { await requirePushAccess(req.empresaId, req.user); next(); }));
router.get('/config', asyncHandler(async (req, res) => res.json(await pushConfig(req.user))));
router.post('/aparelhos', asyncHandler(async (req, res) => res.status(201).json(await registerPush(req.empresaId, req.user, req.body))));
router.delete('/aparelhos/:id', asyncHandler(async (req, res) => res.json(await unregisterPush(req.user, req.params.id))));
export default router;
