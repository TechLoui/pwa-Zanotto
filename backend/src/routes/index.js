import { Router } from 'express';
import health from './health.routes.js';
import authRoutes from './auth.routes.js';
import empresas from './empresas.routes.js';
import usuarios from './usuarios.routes.js';
import quartos from './quartos.routes.js';
import limpezas from './limpezas.routes.js';
import financeiro from './financeiro.routes.js';
import servicos from './servicos.routes.js';
import whatsapp from './whatsapp.routes.js';
import integracoes from './integracoes.routes.js';
import publico from './publico.routes.js';
import presenca from './presenca.routes.js';
import marca from './marca.routes.js';
import servicoQuarto from './servicoQuarto.routes.js';
import areas from './areas.routes.js';
import demandas from './demandas.routes.js';

const router = Router();

router.use('/health', health);
router.use('/auth', authRoutes);
router.use('/empresas', empresas);
router.use('/usuarios', usuarios);
router.use('/quartos', quartos);
router.use('/limpezas', limpezas);
router.use('/financeiro', financeiro);
router.use('/servicos', servicos);
router.use('/whatsapp', whatsapp);
router.use('/integracoes', integracoes);
router.use('/publico', publico);
router.use('/presenca', presenca);
router.use('/marca', marca);
router.use('/servico-quarto', servicoQuarto);
router.use('/areas', areas);
router.use('/demandas', demandas);

export default router;
