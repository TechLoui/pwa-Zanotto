import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as service from '../services/tiposFuncionario.service.js';
import { requireManagementTab } from '../services/operationalManagement.service.js';

const router = Router();
router.use(authenticate, resolveTenant);
router.get('/', requireManagementTab('equipe', 'demandas', 'quartos', 'servicos', 'financeiro', 'relatorios'), asyncHandler(async (req, res) => {
  const itens = await service.listar(req.empresaId);
  const restricted = req.user.role === ROLES.CAMAREIRA && !req.user.gestao?.abas?.includes('equipe');
  res.json(restricted ? itens.filter(tipo => tipo.permissoes?.quartos === true) : itens);
}));
router.use(requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR));
router.post('/', asyncHandler(async (req, res) => res.status(201).json(await service.criar(req.empresaId, req.body, req.user))));
router.patch('/:id', asyncHandler(async (req, res) => res.json(await service.atualizar(req.empresaId, req.params.id, req.body))));
export default router;
