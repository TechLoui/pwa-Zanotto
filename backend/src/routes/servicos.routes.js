import { Router } from 'express';
import { authenticate, resolveTenant } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/servicos.service.js';
import { requireManagementTab } from '../services/operationalManagement.service.js';

const router = Router();
router.use(authenticate, resolveTenant);
router.get('/', requireManagementTab('inicio', 'quartos', 'servicos', 'demandas', 'financeiro', 'relatorios', 'servico_quarto', 'configuracoes'), asyncHandler(async (req, res) => res.json(await svc.listar(req.empresaId))));
router.use(requireManagementTab('configuracoes'));
router.post('/', asyncHandler(async (req, res) => res.status(201).json(await svc.criar(req.empresaId, req.body, req.user))));
router.patch('/:id', asyncHandler(async (req, res) => res.json(await svc.atualizar(req.empresaId, req.params.id, req.body, req.user))));
export default router;
