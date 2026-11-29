import { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { db, FieldValue } from '../config/firebase.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validarMarca } from '../utils/branding.js';

const router = Router();
router.use(authenticate, resolveTenant);
router.get('/', asyncHandler(async (req, res) => {
  const doc = await db.collection('empresas').doc(req.empresaId).get();
  res.json({ id: doc.id, nome: doc.data().nome, branding: doc.data().branding || null });
}));
router.put('/', requireRole(ROLES.GESTOR, ROLES.SUPER_ADMIN), asyncHandler(async (req, res) => {
  const branding = validarMarca(req.body);
  await db.collection('empresas').doc(req.empresaId).update({ branding, atualizadoEm: FieldValue.serverTimestamp() });
  res.json({ branding });
}));
export default router;
