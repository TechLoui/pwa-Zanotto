import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buscarPerfilUsuario, anexarPermissoesUsuario } from '../services/usuarios.service.js';
import { db } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { obterExecucaoAtiva, voltarAoInicio } from '../services/execucaoAtiva.service.js';
import { carregarContextoSessao } from '../services/contextoSessao.js';

const router = Router();

router.get('/execucao-ativa', authenticate, requireRole(ROLES.CAMAREIRA), resolveTenant, asyncHandler(async (req, res) => {
  res.json(await obterExecucaoAtiva(req.empresaId, req.user.uid));
}));

router.post('/voltar-inicio', authenticate, requireRole(ROLES.CAMAREIRA), resolveTenant, asyncHandler(async (req, res) => {
  res.json(await voltarAoInicio(req.empresaId, req.user, req.body));
}));

// Dados do usuário logado + empresa (o front chama logo após o login)
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json(await carregarContextoSessao(req.user, {
      buscarPerfil: buscarPerfilUsuario, anexarPermissoes: anexarPermissoesUsuario,
      async buscarEmpresa(id) { const doc = await db.collection('empresas').doc(id).get(); return doc.exists ? { id: doc.id, ...doc.data() } : null; },
      obterAtendimento: obterExecucaoAtiva,
    }));
  })
);

export default router;
