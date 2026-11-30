import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/financeiro.service.js';
import { requireManagementTab } from '../services/operationalManagement.service.js';

const router = Router();
const gestao = requireManagementTab('financeiro');
const leitura = requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR, ROLES.CAMAREIRA);
const contextoGestao = (req, res, next) => req.query.gestao === '1' ? gestao(req, res, next) : next();
router.use(authenticate, resolveTenant);

// Valor pago por limpeza (padrão + por tipo de quarto) — cadastrado pelo hotel
router.get('/config', requireManagementTab('financeiro', 'configuracoes'), asyncHandler(async (req, res) => {
  res.json(await svc.obterConfig(req.empresaId));
}));

router.put('/config', requireManagementTab('configuracoes'), asyncHandler(async (req, res) => {
  res.json(await svc.salvarConfig(req.empresaId, req.body || {}, req.user));
}));

// ?de=YYYY-MM-DD&ate=YYYY-MM-DD — camareira vê só o próprio
router.get('/resumo', leitura, contextoGestao, asyncHandler(async (req, res) => {
  const camareiraId = req.user.role === ROLES.CAMAREIRA && req.query.gestao !== '1' ? req.user.uid : req.query.camareiraId;
  res.json(await svc.resumo(req.empresaId, { de: req.query.de, ate: req.query.ate, camareiraId, servicoId: req.query.servicoId, pago: req.query.pago }));
}));

router.post('/pagamentos', gestao, asyncHandler(async (req, res) => {
  res.json(await svc.marcarPagamentoRegistros(req.empresaId, req.body?.itens, req.body?.pago, req.user.uid, req.user));
}));
router.get('/registros/:tipo/:id/pagamentos', gestao, asyncHandler(async (req, res) => {
  res.json(await svc.historicoPagamento(req.empresaId, req.params.tipo, req.params.id));
}));

router.get('/lancamentos', leitura, contextoGestao, asyncHandler(async (req, res) => {
  const { de, ate, camareiraId, servicoId, pago } = req.query;
  if (req.user.role === ROLES.CAMAREIRA && req.query.gestao !== '1') {
    const resultado = await svc.meusLancamentos(req.empresaId, req.user.uid, { de, ate, servicoId, pago });
    return res.json(req.query.meta === '1' ? resultado : resultado.itens);
  }
  res.json(await svc.lancamentos(req.empresaId, { de, ate, camareiraId, servicoId, pago }));
}));

export default router;
