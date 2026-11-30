import { Router } from 'express';
import { authenticate, resolveTenant } from '../middlewares/auth.js';
import { db, FieldValue } from '../config/firebase.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validarMarca } from '../utils/branding.js';
import { requireManagementTab, exigirAbaGestao } from '../services/operationalManagement.service.js';

const router = Router();
router.use(authenticate, resolveTenant);
router.get('/', asyncHandler(async (req, res) => {
  const doc = await db.collection('empresas').doc(req.empresaId).get();
  res.json({ id: doc.id, nome: doc.data().nome, branding: doc.data().branding || null });
}));
router.put('/', requireManagementTab('propriedade'), asyncHandler(async (req, res) => {
  const branding = validarMarca(req.body);
  await db.runTransaction(async tx => {
    await exigirAbaGestao(req.empresaId, req.user, 'propriedade', { tx });
    tx.update(db.collection('empresas').doc(req.empresaId), { branding, atualizadoEm: FieldValue.serverTimestamp() });
  });
  res.json({ branding });
}));
export default router;
