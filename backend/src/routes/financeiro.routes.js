import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/financeiro.service.js';

const router = Router();
const gestao = requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR);
router.use(authenticate, resolveTenant);

// Valor pago por limpeza (padrão + por tipo de quarto) — cadastrado pelo hotel
router.get('/config', gestao, asyncHandler(async (req, res) => {
  res.json(await svc.obterConfig(req.empresaId));
}));

router.put('/config', gestao, asyncHandler(async (req, res) => {
  res.json(await svc.salvarConfig(req.empresaId, req.body || {}));
}));

// ?de=YYYY-MM-DD&ate=YYYY-MM-DD — camareira vê só o próprio
router.get('/resumo', asyncHandler(async (req, res) => {
  const camareiraId = req.user.role === ROLES.CAMAREIRA ? req.user.uid : req.query.camareiraId;
  res.json(await svc.resumo(req.empresaId, { de: req.query.de, ate: req.query.ate, camareiraId, servicoId: req.query.servicoId, pago: req.query.pago }));
}));

router.get('/lancamentos', gestao, asyncHandler(async (req, res) => {
  const { de, ate, camareiraId, servicoId, pago } = req.query;
  res.json(await svc.lancamentos(req.empresaId, { de, ate, camareiraId, servicoId, pago }));
}));

export default router;
