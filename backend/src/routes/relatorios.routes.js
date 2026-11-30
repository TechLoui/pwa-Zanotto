import { Router } from 'express';
import { authenticate, resolveTenant } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { produtividade } from '../services/relatorios.service.js';
import { requireManagementTab } from '../services/operationalManagement.service.js';

const router = Router();
router.use(authenticate, resolveTenant, requireManagementTab('relatorios'));
router.get('/produtividade', asyncHandler(async (req, res) => {
  // Reports contain management data; neither shared browsers nor proxies may store them.
  res.set('Cache-Control', 'private, no-store');
  res.json(await produtividade(req.empresaId, req.query));
}));
export default router;
