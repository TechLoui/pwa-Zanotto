import { Router } from 'express';
import { authenticate } from '../middlewares/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buscarUsuario } from '../services/usuarios.service.js';
import { db } from '../config/firebase.js';
import { forbidden } from '../utils/httpError.js';

const router = Router();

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
    res.json({ usuario, empresa });
  })
);

export default router;
