import { Router } from 'express';
import { authenticate, resolveTenant } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/servicos.service.js';
import { requireManagementTab } from '../services/operationalManagement.service.js';
import { solicitanteLimitado, catalogoSolicitacoes } from '../services/solicitacoes.validation.js';

const router = Router();
const abasLeituraCatalogo = ['inicio', 'quartos', 'servicos', 'demandas', 'financeiro', 'relatorios', 'servico_quarto', 'configuracoes'];
router.use(authenticate, resolveTenant);
router.get('/', requireManagementTab(...abasLeituraCatalogo, 'solicitacoes'), asyncHandler(async (req, res) => {
  const itens = await svc.listar(req.empresaId);
  const apenasSolicitacoes = solicitanteLimitado(req.user) && !req.user.gestao.abas.some(aba => abasLeituraCatalogo.includes(aba));
  res.json(apenasSolicitacoes ? catalogoSolicitacoes(itens) : itens);
}));
router.use(requireManagementTab('configuracoes'));
router.post('/', asyncHandler(async (req, res) => res.status(201).json(await svc.criar(req.empresaId, req.body, req.user))));
router.patch('/:id', asyncHandler(async (req, res) => res.json(await svc.atualizar(req.empresaId, req.params.id, req.body, req.user))));
export default router;
