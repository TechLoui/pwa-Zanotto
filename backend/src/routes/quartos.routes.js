import { Router } from 'express';
import QRCode from 'qrcode';
import { authenticate, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/quartos.service.js';
import { exigirPermissaoOperacional } from '../services/tiposFuncionario.service.js';
import { requireManagementTab } from '../services/operationalManagement.service.js';
import { solicitanteLimitado } from '../services/solicitacoes.validation.js';

// Everyone can inspect the shared operation map; only management changes rooms/QR.
const router = Router();
router.use(authenticate, resolveTenant);

const abasLeituraQuartos = ['inicio', 'quartos', 'servicos', 'demandas', 'financeiro', 'relatorios', 'servico_quarto'];
const contextoGestao = (req, res, next) => req.query.gestao === '1'
  ? requireManagementTab(...abasLeituraQuartos, 'solicitacoes')(req, res, next) : next();
router.get('/', contextoGestao, asyncHandler(async (req, res) => {
  if (req.user.role === ROLES.CAMAREIRA && req.query.gestao !== '1') {
    const user = await exigirPermissaoOperacional(req.empresaId, req.user.uid, null);
    if (!user.permissoesOperacionais.quartos) return res.json(await svc.listarDaExecucao(req.empresaId, req.user.uid));
  }
  const apenasSolicitacoes = solicitanteLimitado(req.user) && !req.user.gestao.abas.some(aba => abasLeituraQuartos.includes(aba));
  res.json(await svc.listar(req.empresaId, { camareira: req.user.role === ROLES.CAMAREIRA && (req.query.gestao !== '1' || apenasSolicitacoes) }));
}));

router.get('/:id', requireManagementTab('quartos', 'servico_quarto'), asyncHandler(async (req, res) => {
  res.json(await svc.buscar(req.empresaId, req.params.id));
}));

router.post('/', requireManagementTab('quartos'), asyncHandler(async (req, res) => {
  res.status(201).json(await svc.criar(req.empresaId, req.body || {}, undefined, req.user));
}));

router.patch('/:id', requireManagementTab('quartos'), asyncHandler(async (req, res) => {
  res.json(await svc.atualizar(req.empresaId, req.params.id, req.body || {}, req.user));
}));

// QR Code do quarto (imagem em data URL + link) para imprimir a plaquinha
router.get('/:id/qr', requireManagementTab('servico_quarto'), asyncHandler(async (req, res) => {
  const quarto = await svc.buscar(req.empresaId, req.params.id);
  const url = `${env.publicAppUrl}/q/${quarto.qrToken}`;
  const dataUrl = await QRCode.toDataURL(url, { width: 512, margin: 2 });
  res.json({ quartoId: quarto.id, numero: quarto.numero, url, dataUrl });
}));

router.post('/:id/qr/regenerar', requireManagementTab('servico_quarto'), asyncHandler(async (req, res) => {
  res.json(await svc.regenerarQr(req.empresaId, req.params.id, req.user));
}));

export default router;
