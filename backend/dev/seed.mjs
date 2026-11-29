/**
 * Dados de demonstração no emulador (idempotente: não recria se já existir).
 * Grava os acessos em backend/dev/ACESSOS-DEV.md (fora do git).
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { auth, db } from '../src/config/firebase.js';
import { criarUsuario } from '../src/services/usuarios.service.js';
import { salvarConfig as salvarFinanceiro } from '../src/services/financeiro.service.js';
import { salvarConfig as salvarOperacao } from '../src/services/operacao.service.js';
import { salvarConfig as salvarArtax } from '../src/services/integracao.service.js';
import * as quartos from '../src/services/quartos.service.js';
import * as limpezas from '../src/services/limpezas.service.js';
import { sincronizarEmpresa } from '../src/jobs/artaxSync.job.js';
import { checkin } from '../src/services/presenca.service.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const E = process.env;
const ACESSOS = [
  { perfil: 'Super admin (plataforma)', email: 'admin@demo.local', senha: E.DEV_SENHA_ADMIN },
  { perfil: 'Gestor — Hotel Demonstração', email: 'gestora@demo.local', senha: E.DEV_SENHA_GESTOR },
  { perfil: 'Camareira — Ana (já em turno)', email: 'ana@demo.local', senha: E.DEV_SENHA_CAMAREIRA },
  { perfil: 'Camareira — Bia (já em turno)', email: 'bia@demo.local', senha: E.DEV_SENHA_CAMAREIRA },
  { perfil: 'Camareira — Carla (fora do turno: faça o check-in por ela)', email: 'carla@demo.local', senha: E.DEV_SENHA_CAMAREIRA },
];

function escreverAcessos(empresaId) {
  writeFileSync(path.join(aqui, 'ACESSOS-DEV.md'), [
    '# Acessos do ambiente LOCAL de demonstração',
    '',
    'Só funcionam no emulador local (http://localhost:8080). Gerados por `backend/dev/setup.mjs`.',
    '',
    '| Perfil | E-mail | Senha |',
    '|---|---|---|',
    ...ACESSOS.map((a) => `| ${a.perfil} | \`${a.email}\` | \`${a.senha}\` |`),
    '',
    '## Simular check-out no Artax de demonstração',
    '',
    '```powershell',
    `Invoke-RestMethod -Method Post -Uri http://127.0.0.1:3999/__dev/checkout/103 -ContentType application/json -Body '{"empresaId":"${empresaId}"}'`,
    '```',
    '',
  ].join('\n'));
}

export async function seed() {
  const existente = await auth.getUserByEmail('admin@demo.local').catch(() => null);
  if (existente) {
    const emp = await db.collection('empresas').where('nome', '==', 'Hotel Demonstração').limit(1).get();
    if (!emp.empty) escreverAcessos(emp.docs[0].id);
    return console.log('[seed] dados de demonstração já existem');
  }

  const criar = (i, role, empresaId, extra = {}) =>
    criarUsuario({ nome: extra.nome, email: ACESSOS[i].email, senha: ACESSOS[i].senha, role, empresaId, telefone: extra.telefone });

  await criar(0, 'super_admin', null, { nome: 'Admin Plataforma' });
  const empRef = await db.collection('empresas').add({ nome: 'Hotel Demonstração', documento: '00.000.000/0001-00', ativo: true, criadoEm: new Date() });
  const empresaId = empRef.id;
  await criar(1, 'gestor', empresaId, { nome: 'Gestora Marta' });
  const ana = await criar(2, 'camareira', empresaId, { nome: 'Ana Souza', telefone: '11988887777' });
  const bia = await criar(3, 'camareira', empresaId, { nome: 'Bia Lima', telefone: '11977776666' });
  const carla = await criar(4, 'camareira', empresaId, { nome: 'Carla Dias', telefone: '11966665555' });

  await salvarFinanceiro(empresaId, { valorPadrao: 25, valoresPorTipo: { Luxo: 35, 'Suíte': 50 } });
  await salvarOperacao(empresaId, { minFotosConclusao: 1 });
  await salvarArtax(empresaId, { apiKey: E.ARTAX_FAKE_API_KEY, ativo: true });

  // Importa os quartos do Artax de demonstração (o 202 já vem sujo)
  const sync = await sincronizarEmpresa(empresaId);
  console.log('[seed] sync Artax:', JSON.stringify(sync));

  const lista = await quartos.listar(empresaId);
  const porNumero = Object.fromEntries(lista.map((q) => [q.numero, q]));

  // Ana e Bia chegam: a limpeza do 202 (que estava na fila) vai para uma delas
  await checkin(empresaId, ana.uid);
  await checkin(empresaId, bia.uid);

  // Algumas limpezas — o rodízio divide entre Ana e Bia
  await limpezas.solicitar(empresaId, { quartoId: porNumero['101'].id, origem: 'hospede', observacao: 'Trocar toalhas, por favor', solicitadoPor: 'hospede' });
  await limpezas.solicitar(empresaId, { quartoId: porNumero['301'].id, origem: 'manual', solicitadoPor: 'seed' });
  const l102 = await limpezas.solicitar(empresaId, { quartoId: porNumero['102'].id, origem: 'manual', solicitadoPor: 'seed' });
  const dona = { uid: l102.limpeza.camareiraId, role: 'camareira' };
  await limpezas.iniciar(empresaId, l102.limpeza.id, dona);
  await limpezas.concluir(empresaId, l102.limpeza.id, { uid: 'seed', role: 'gestor' }, { observacao: 'Exemplo concluído pelo seed' });
  void carla;

  escreverAcessos(empresaId);
  console.log('[seed] dados de demonstração criados — acessos em backend/dev/ACESSOS-DEV.md');
}
