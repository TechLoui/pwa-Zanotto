import { Router } from 'express';
import QRCode from 'qrcode';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/quartos.service.js';
import { exigirPermissaoOperacional } from '../services/tiposFuncionario.service.js';

// Everyone can inspect the shared operation map; only management changes rooms/QR.
const router = Router();
router.use(authenticate, resolveTenant);

router.get('/', asyncHandler(async (req, res) => {
  if (req.user.role === ROLES.CAMAREIRA) {
    const user = await exigirPermissaoOperacional(req.empresaId, req.user.uid, null);
    if (!user.permissoesOperacionais.quartos) return res.json(await svc.listarDaExecucao(req.empresaId, req.user.uid));
  }
  res.json(await svc.listar(req.empresaId, { camareira: req.user.role === ROLES.CAMAREIRA }));
}));

router.use(requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR));

router.get('/:id', asyncHandler(async (req, res) => {
  res.json(await svc.buscar(req.empresaId, req.params.id));
}));

router.post('/', asyncHandler(async (req, res) => {
  res.status(201).json(await svc.criar(req.empresaId, req.body || {}));
}));

router.patch('/:id', asyncHandler(async (req, res) => {
  res.json(await svc.atualizar(req.empresaId, req.params.id, req.body || {}));
}));

// QR Code do quarto (imagem em data URL + link) para imprimir a plaquinha
router.get('/:id/qr', asyncHandler(async (req, res) => {
  const quarto = await svc.buscar(req.empresaId, req.params.id);
  const url = `${env.publicAppUrl}/q/${quarto.qrToken}`;
  const dataUrl = await QRCode.toDataURL(url, { width: 512, margin: 2 });
  res.json({ quartoId: quarto.id, numero: quarto.numero, url, dataUrl });
}));

router.post('/:id/qr/regenerar', asyncHandler(async (req, res) => {
  res.json(await svc.regenerarQr(req.empresaId, req.params.id));
}));

export default router;
