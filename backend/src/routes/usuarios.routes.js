import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { forbidden, badRequest } from '../utils/httpError.js';
import * as svc from '../services/usuarios.service.js';
import { checkout } from '../services/presenca.service.js';
import { requireOperationalManager } from '../services/operationalManagement.service.js';

// Usuários da empresa — gestor (da própria empresa) ou super admin (via X-Empresa-Id)
const router = Router();
router.use(authenticate, resolveTenant);
router.get('/operacionais', requireOperationalManager, asyncHandler(async (req, res) => {
  const pessoas = await svc.listarUsuariosDaEmpresa(req.empresaId);
  res.json(pessoas.filter(person => person.ativo === true && person.role === ROLES.CAMAREIRA
    && (req.user.role !== ROLES.CAMAREIRA || person.tipoFuncionarioId === 'camareira'))
    .map(({ uid, nome, role, tipoFuncionarioId, tipoFuncionarioNome, ativo }) => ({ uid, nome, role, tipoFuncionarioId, tipoFuncionarioNome, ativo })));
}));
router.use(requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await svc.listarUsuariosDaEmpresa(req.empresaId));
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { nome, email, senha, role, telefone, tipoFuncionarioId, camareiraAdmin } = req.body || {};
    if (role === ROLES.SUPER_ADMIN) throw badRequest('Não é possível criar super admin por aqui');
    const usuario = await svc.criarUsuario({ nome, email, senha, role, telefone, tipoFuncionarioId, camareiraAdmin, empresaId: req.empresaId });
    res.status(201).json(usuario);
  })
);

router.patch(
  '/:uid',
  asyncHandler(async (req, res) => {
    const alvo = await svc.buscarUsuario(req.params.uid);
    if (alvo.empresaId !== req.empresaId) throw forbidden('Usuário de outra empresa');
    const atualizado = await svc.atualizarUsuario(req.params.uid, req.body || {});
    // Camareira desativada sai do turno e as limpezas não iniciadas vão para outra
    if (atualizado.role === ROLES.CAMAREIRA && req.body?.ativo === false) {
      await checkout(req.empresaId, req.params.uid, { encerradoPor: req.user.uid, forcar: true });
    }
    res.json(atualizado);
  })
);

export default router;
