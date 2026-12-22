import express, { Router } from 'express';
import { authenticate, requireRole, resolveTenant } from '../middlewares/auth.js';
import { ROLES } from '../config/roles.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/limpezas.service.js';
import * as fotos from '../services/fotos.service.js';
import * as operacao from '../services/operacao.service.js';
import * as frigobar from '../services/frigobar.service.js';
import * as servicoQuartoPadrao from '../services/servicoQuarto.service.js';
import { badRequest } from '../utils/httpError.js';
import { requireManagementTab } from '../services/operationalManagement.service.js';

export function createLimpezasRouter(servicoQuarto = servicoQuartoPadrao) {
const router = Router();
const operacaoGerencial = requireManagementTab('quartos', 'demandas');
const solicitacaoGerencial = requireManagementTab('quartos', 'demandas', 'solicitacoes');
const leituraGerencial = requireManagementTab('inicio', 'quartos', 'servicos', 'demandas', 'financeiro', 'relatorios');
const contextoGestao = (req, res, next) => req.query.gestao === '1' ? leituraGerencial(req, res, next) : next();
router.use(authenticate, resolveTenant);

const ehCamareira = (req) => req.user.role === ROLES.CAMAREIRA && req.query.gestao !== '1';

router.post('/assumir', requireRole(ROLES.CAMAREIRA), asyncHandler(async (req, res) => {
  const result = await svc.assumir(req.empresaId, req.body?.quartoId, req.user);
  res.status(result.criada ? 201 : 200).json(result);
}));

// Regras (mínimo de fotos para finalizar) — camareira lê, gestor altera
router.get('/regras', asyncHandler(async (req, res) => {
  res.json(await operacao.obterConfig(req.empresaId));
}));

router.get('/frigobar/catalogo', requireRole(ROLES.CAMAREIRA), asyncHandler(async (req, res) => {
  res.json(await frigobar.listarProdutosFrigobar(req.empresaId));
}));
router.get('/frigobar/produtos', requireManagementTab('servicos'), asyncHandler(async (req, res) => {
  res.json(await frigobar.listarProdutosFrigobar(req.empresaId, { gestao: true }));
}));
router.post('/frigobar/produtos', requireManagementTab('servicos'), asyncHandler(async (req, res) => {
  res.status(201).json(await frigobar.salvarProdutoFrigobar(req.empresaId, req.user, req.body || {}));
}));
router.put('/frigobar/produtos/:id', requireManagementTab('servicos'), asyncHandler(async (req, res) => {
  res.json(await frigobar.salvarProdutoFrigobar(req.empresaId, req.user, req.body || {}, req.params.id));
}));
router.get('/frigobar/pendentes', requireManagementTab('servicos'), asyncHandler(async (req, res) => {
  res.json(await frigobar.listarReposicoesPendentes(req.empresaId));
}));
router.put('/:id/frigobar', requireRole(ROLES.CAMAREIRA), asyncHandler(async (req, res) => {
  res.json(await frigobar.registrarReposicao(req.empresaId, req.params.id, req.user, req.body || {}));
}));
router.post('/:id/frigobar/conferir', requireManagementTab('servicos'), asyncHandler(async (req, res) => {
  res.json(await frigobar.conferirReposicao(req.empresaId, req.params.id, req.user));
}));
router.post('/:id/pausa', requireRole(ROLES.CAMAREIRA), asyncHandler(async (req, res) => {
  res.json(await svc.alterarPausa(req.empresaId, req.params.id, req.user, req.body || {}));
}));
router.put('/regras', requireManagementTab('configuracoes'), asyncHandler(async (req, res) => {
  res.json(await operacao.salvarConfig(req.empresaId, req.body || {}, req.user));
}));

// Fotos: corpo = bytes da imagem (Content-Type image/jpeg|png|webp), uma por requisição
const corpoImagem = express.raw({ type: ['image/*', 'application/octet-stream'], limit: fotos.MAX_BYTES + 1024 });
router.post('/:id/fotos', corpoImagem, asyncHandler(async (req, res) => {
  res.status(201).json(await fotos.adicionarFoto(req.empresaId, req.params.id, req.user, req.body, { capturaId: req.query.capturaId }));
}));
router.get('/:id/fotos', asyncHandler(async (req, res) => {
  res.json(await fotos.listarFotos(req.empresaId, req.params.id, req.user));
}));
router.delete('/:id/fotos/:fotoId', asyncHandler(async (req, res) => {
  res.json(await fotos.removerFoto(req.empresaId, req.params.id, req.user, req.params.fotoId));
}));

// Abertas (pendente / em andamento)
router.get('/responsaveis', requireManagementTab('inicio', 'quartos', 'solicitacoes', 'servicos', 'demandas', 'equipe'), asyncHandler(async (req, res) => {
  res.json(await svc.listarResponsaveis(req.empresaId));
}));

router.get('/ativas', (req, res, next) => req.query.gestao === '1'
  ? requireManagementTab('inicio', 'quartos', 'solicitacoes', 'servicos', 'demandas', 'financeiro', 'relatorios')(req, res, next) : next(), asyncHandler(async (req, res) => {
  const camareiraId = ehCamareira(req) ? req.user.uid : req.query.camareiraId;
  res.json(await svc.listarAtivas(req.empresaId, { camareiraId }));
}));

// Histórico: ?de=YYYY-MM-DD&ate=YYYY-MM-DD&status=&camareiraId=&quartoId=&meta=1
router.get('/', contextoGestao, asyncHandler(async (req, res) => {
  const filtros = { ...req.query, meta: req.query.meta === '1' };
  if (ehCamareira(req)) filtros.camareiraId = req.user.uid;
  res.json(await svc.listar(req.empresaId, filtros));
}));

// Gestor abre uma limpeza manualmente
router.post('/', solicitacaoGerencial, asyncHandler(async (req, res) => {
  const { quartoId, observacao, servicoId, camareiraId } = req.body || {};
  const r = await svc.solicitar(req.empresaId, {
    quartoId, observacao, servicoId, camareiraId, origem: 'manual', solicitadoPor: req.user.uid, gestaoOperacionalPor: req.user,
  });
  res.status(r.criada ? 201 : 200).json(r);
}));

router.post('/:id/iniciar', asyncHandler(async (req, res) => {
  const limpeza = await svc.buscar(req.empresaId, req.params.id);
  if (limpeza.pedidoQuartoId) {
    if (!['pendente', 'em_andamento'].includes(limpeza.status)) throw badRequest('Este atendimento já foi encerrado. Atualize a tela.');
    const result = await servicoQuarto.iniciar(req.empresaId, limpeza.pedidoQuartoId, req.user, { limpezaEsperadaId: limpeza.id });
    return res.json(result.limpeza);
  }
  res.json(await svc.iniciar(req.empresaId, req.params.id, req.user));
}));

router.post('/:id/concluir', asyncHandler(async (req, res) => {
  res.json(await svc.concluir(req.empresaId, req.params.id, req.user, req.body || {}));
}));

router.post('/:id/concluir-gestao', requireManagementTab('quartos', 'demandas', 'solicitacoes', 'servicos'), asyncHandler(async (req, res) => {
  res.json(await svc.concluirPelaGestao(req.empresaId, req.params.id, req.user, req.body || {}));
}));

router.post('/:id/cancelar', requireRole(ROLES.SUPER_ADMIN, ROLES.GESTOR, ROLES.CAMAREIRA), asyncHandler(async (req, res) => {
  res.json(await svc.cancelar(req.empresaId, req.params.id, req.user, req.body || {}));
}));

router.post('/:id/solicitar-cancelamento', requireRole(ROLES.CAMAREIRA), asyncHandler(async (req, res) => {
  res.json(await svc.solicitarCancelamento(req.empresaId, req.params.id, req.user, req.body || {}));
}));

router.post('/:id/recusar-cancelamento', requireManagementTab('servicos', 'demandas'), asyncHandler(async (req, res) => {
  res.json(await svc.recusarCancelamento(req.empresaId, req.params.id, req.user));
}));

router.get('/:id/orientacao', asyncHandler(async (req, res) => {
  res.json(await svc.obterOrientacao(req.empresaId, req.params.id, req.user));
}));

router.post('/:id/atribuir', requireManagementTab('quartos', 'demandas', 'solicitacoes', 'servicos'), asyncHandler(async (req, res) => {
  res.json(await svc.atribuir(req.empresaId, req.params.id, req.body?.camareiraId, {
    servicoId: req.body?.servicoId, observacao: req.body?.observacao,
    orientacaoRevisaoEsperada: req.body?.orientacaoRevisaoEsperada, gestaoOperacionalPor: req.user,
  }));
}));

router.get('/:id/pagamentos', requireManagementTab('financeiro'), asyncHandler(async (req, res) => {
  res.json(await svc.listarPagamentos(req.empresaId, req.params.id));
}));

// { ids: [...], pago: true|false }
router.post('/pagamento', requireManagementTab('financeiro'), asyncHandler(async (req, res) => {
  res.json(await svc.marcarPagamento(req.empresaId, req.body?.ids, req.body?.pago, req.user.uid, req.user));
}));

return router;
}

export default createLimpezasRouter();
