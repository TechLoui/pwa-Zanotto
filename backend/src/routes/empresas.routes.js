import { Router } from 'express';
import { authenticate, requireRole } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { db, FieldValue } from '../config/firebase.js';
import { badRequest, notFound } from '../utils/httpError.js';
import { validarMarca } from '../utils/branding.js';

// Gestão das empresas (tenants) — somente super admin
const router = Router();
router.use(authenticate, requireRole(ROLES.SUPER_ADMIN));

const empresas = () => db.collection('empresas');

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const snap = await empresas().orderBy('nome').get();
    res.json(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { nome, documento, branding } = req.body || {};
    if (typeof nome !== 'string' || !nome.trim() || nome.length > 120) throw badRequest('Informe o nome da propriedade (até 120 caracteres)');
    if (documento != null && (typeof documento !== 'string' || documento.length > 30)) throw badRequest('Documento inválido');
    const dados = { nome: nome.trim(), documento: documento || null, ativo: true, ...(branding ? { branding: validarMarca(branding) } : {}) };
    const ref = await empresas().add({ ...dados, criadoEm: FieldValue.serverTimestamp() });
    res.status(201).json({ id: ref.id, ...dados });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const doc = await empresas().doc(req.params.id).get();
    if (!doc.exists) throw notFound('Empresa não encontrada');
    res.json({ id: doc.id, ...doc.data() });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { nome, documento, ativo, branding } = req.body || {};
    const ref = empresas().doc(req.params.id);
    if (!(await ref.get()).exists) throw notFound('Empresa não encontrada');

    const patch = { atualizadoEm: FieldValue.serverTimestamp() };
    if (nome !== undefined) {
      if (typeof nome !== 'string' || !nome.trim() || nome.length > 120) throw badRequest('Nome inválido');
      patch.nome = nome.trim();
    }
    if (documento !== undefined) {
      if (documento !== null && (typeof documento !== 'string' || documento.length > 30)) throw badRequest('Documento inválido');
      patch.documento = documento;
    }
    if (ativo !== undefined) {
      if (typeof ativo !== 'boolean') throw badRequest('Status inválido');
      patch.ativo = ativo;
    }
    if (branding !== undefined) patch.branding = validarMarca(branding);
    await ref.update(patch);

    const doc = await ref.get();
    res.json({ id: doc.id, ...doc.data() });
  })
);

export default router;
