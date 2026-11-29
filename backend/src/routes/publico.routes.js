/** Existing room QR tokens remain valid; ordering now requires a verified stay. */
import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';
import * as defaultService from '../services/servicoQuarto.service.js';

export function createPublicoRouter(service = defaultService) {
  const router = Router();
  router.get('/quarto/:token', asyncHandler(async (req, res) => res.json(await service.dadosPublicos(req.params.token))));
  router.post('/quarto/:token/validar-hospedagem', asyncHandler(async (req, res) => res.json(await service.validarHospedagem(req.params.token, req.body, req.ip))));
  router.get('/quarto/:token/pedidos', asyncHandler(async (req, res) => res.json(await service.listarPublico(req.params.token, req.headers.authorization))));
  router.post('/quarto/:token/pedidos', asyncHandler(async (req, res) => {
    const result = await service.solicitarPublico(req.params.token, req.headers.authorization, req.body);
    res.status(result.criado ? 201 : 200).json(result);
  }));
  // Old anonymous clients must never bypass occupancy verification or scheduling.
  router.post('/quarto/:token/solicitar-limpeza', asyncHandler(async (req) => {
    await service.dadosPublicos(req.params.token); // Preserve inactive tenant/invalid QR 404, without contacting the PMS.
    throw new HttpError(410, 'Valide sua hospedagem pelo QR Code para agendar um serviço.');
  }));
  return router;
}
export default createPublicoRouter();
