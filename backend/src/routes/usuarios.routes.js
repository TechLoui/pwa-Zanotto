import { Router } from 'express';
import { authenticate, resolveTenant, requireRole } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { forbidden, badRequest } from '../utils/httpError.js';
import * as svc from '../services/usuarios.service.js';
import { checkout } from '../services/presenca.service.js';
import { requireManagementTab } from '../services/operationalManagement.service.js';

// Usuários da empresa — gestor (da própria empresa) ou super admin (via X-Empresa-Id)
const router = Router();
router.use(authenticate, resolveTenant);
const leituraEquipe = requireManagementTab('inicio', 'quartos', 'servicos', 'equipe', 'demandas', 'financeiro', 'relatorios', 'servico_quarto');
const leituraOperacionais = requireManagementTab('inicio', 'quartos', 'solicitacoes', 'servicos', 'equipe', 'demandas', 'financeiro', 'relatorios', 'servico_quarto');
const resumoPessoa = ({ uid, nome, role, tipoFuncionarioId, tipoFuncionarioNome, funcaoOperacional, permissoesOperacionais, ativo }) =>
  ({ uid, nome, role, tipoFuncionarioId, tipoFuncionarioNome, funcaoOperacional, permissoesOperacionais, ativo });
router.get('/operacionais', leituraOperacionais, asyncHandler(async (req, res) => {
  const pessoas = await svc.listarUsuariosDaEmpresa(req.empresaId);
  res.json(pessoas.filter(person => person.ativo === true && person.role === ROLES.CAMAREIRA
    && (req.user.role !== ROLES.CAMAREIRA || person.permissoesOperacionais?.quartos === true)).map(resumoPessoa));
}));

router.get(
  '/',
  leituraEquipe,
  asyncHandler(async (req, res) => {
    const pessoas = await svc.listarUsuariosDaEmpresa(req.empresaId);
    if (req.user.role !== ROLES.CAMAREIRA) return res.json(pessoas);
    if (req.user.gestao?.abas?.includes('equipe')) return res.json(pessoas.filter(person => person.role === ROLES.CAMAREIRA));
    res.json(pessoas.map(resumoPessoa));
  })
);

router.post(
  '/',
  requireManagementTab('equipe'),
  asyncHandler(async (req, res) => {
    const { nome, email, senha, role, telefone, tipoFuncionarioId, camareiraAdmin } = req.body || {};
    if (role === ROLES.SUPER_ADMIN) throw badRequest('Não é possível criar super admin por aqui');
    await svc.exigirDelegacaoUsuario(req.empresaId, req.user, req.body || {});
    const usuario = await svc.criarUsuario({ nome, email, senha, role, telefone, tipoFuncionarioId, camareiraAdmin, empresaId: req.empresaId, solicitante: req.user });
    res.status(201).json(usuario);
  })
);

router.patch(
  '/:uid',
  requireManagementTab('equipe'),
  asyncHandler(async (req, res) => {
    const alvo = await svc.buscarUsuario(req.params.uid);
    if (alvo.empresaId !== req.empresaId) throw forbidden('Usuário de outra empresa');
    await svc.exigirDelegacaoUsuario(req.empresaId, req.user, req.body || {}, alvo);
    const atualizado = await svc.atualizarUsuario(req.params.uid, req.body || {}, { solicitante: req.user, empresaId: req.empresaId });
    // Camareira desativada sai do turno e as limpezas não iniciadas vão para outra
    if (atualizado.role === ROLES.CAMAREIRA && req.body?.ativo === false) {
      await checkout(req.empresaId, req.params.uid, { encerradoPor: req.user.uid, forcar: true });
    }
    res.json(atualizado);
  })
);

router.post('/:uid/senha', requireRole(ROLES.GESTOR, ROLES.SUPER_ADMIN), asyncHandler(async (req, res) => {
  res.json(await svc.alterarSenhaUsuario(req.params.uid, req.body || {}, { solicitante: req.user, empresaId: req.empresaId }));
}));

export default router;
