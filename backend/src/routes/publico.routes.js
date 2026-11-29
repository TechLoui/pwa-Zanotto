/**
 * Rotas públicas (sem login) usadas pelo hóspede ao ler o QR Code do quarto.
 * O token do QR identifica empresa + quarto; nada além do número do quarto é exposto.
 */
import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';
import { resolverQr } from '../services/quartos.service.js';
import { solicitar } from '../services/limpezas.service.js';
import { db } from '../config/firebase.js';
import { listar as listarServicos } from '../services/servicos.service.js';

const router = Router();

// Limite simples em memória: 1 solicitação por QR a cada 2 min por IP
const ultimas = new Map();
const INTERVALO_MS = 2 * 60 * 1000;
function limitar(req, _res, next) {
  const chave = `${req.ip}:${req.params.token}`;
  const agora = Date.now();
  if (agora - (ultimas.get(chave) || 0) < INTERVALO_MS) {
    return next(new HttpError(429, 'Solicitação já enviada. Aguarde alguns minutos.'));
  }
  ultimas.set(chave, agora);
  if (ultimas.size > 5000) ultimas.clear();
  next();
}

async function marcaEmpresa(empresaId) {
  const doc = await db.collection('empresas').doc(empresaId).get();
  return { empresa: doc.data().nome, branding: doc.data().branding || null };
}

router.get('/quarto/:token', asyncHandler(async (req, res) => {
  const { empresaId, quarto } = await resolverQr(req.params.token);
  res.json({
    ...await marcaEmpresa(empresaId),
    quarto: { numero: quarto.numero, nome: quarto.nome || null },
    servicos: await listarServicos(empresaId, { publico: true }),
    limpezaSolicitada: Boolean(quarto.limpezaAtivaId),
  });
}));

router.post('/quarto/:token/solicitar-limpeza', limitar, asyncHandler(async (req, res) => {
  const { empresaId, quarto } = await resolverQr(req.params.token);
  const observacao = String(req.body?.observacao || '').slice(0, 300) || null;
  const { criada } = await solicitar(empresaId, {
    quartoId: quarto.id, origem: 'hospede', observacao, solicitadoPor: 'hospede', servicoId: req.body?.servicoId,
  });
  res.status(criada ? 201 : 200).json({
    ok: true,
    mensagem: criada ? 'Solicitação registrada! Nossa equipe vai acompanhar seu pedido.' : 'Já existe um serviço solicitado para este quarto.',
  });
}));

export default router;
