import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buscarUsuario } from '../services/usuarios.service.js';
import { db } from '../config/firebase.js';
import { forbidden } from '../utils/httpError.js';
import { ROLES } from '../config/roles.js';
import { obterExecucaoAtiva } from '../services/execucaoAtiva.service.js';

const router = Router();

router.get('/execucao-ativa', authenticate, requireRole(ROLES.CAMAREIRA), resolveTenant, asyncHandler(async (req, res) => {
  res.json(await obterExecucaoAtiva(req.empresaId, req.user.uid));
}));

// Dados do usuário logado + empresa (o front chama logo após o login)
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const usuario = await buscarUsuario(req.user.uid);
    if (!usuario.ativo) throw forbidden('Usuário inativo');

    let empresa = null;
    if (usuario.empresaId) {
      const doc = await db.collection('empresas').doc(usuario.empresaId).get();
      empresa = doc.exists ? { id: doc.id, ...doc.data() } : null;
      if (!empresa || !empresa.ativo) throw forbidden('Empresa inativa');
    }
    const atendimentoAtual = usuario.role === ROLES.CAMAREIRA && req.user.role === ROLES.CAMAREIRA
      && usuario.empresaId === req.user.empresaId
      ? await obterExecucaoAtiva(usuario.empresaId, req.user.uid) : undefined;
    res.json({ usuario, empresa, ...(atendimentoAtual ? { atendimentoAtual } : {}) });
  })
);

export default router;
