import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { produtividade } from '../services/relatorios.service.js';

const router = Router();
router.use(authenticate, requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR), resolveTenant);
router.get('/produtividade', asyncHandler(async (req, res) => {
  // Reports contain management data; neither shared browsers nor proxies may store them.
  res.set('Cache-Control', 'private, no-store');
  res.json(await produtividade(req.empresaId, req.query));
}));
export default router;
