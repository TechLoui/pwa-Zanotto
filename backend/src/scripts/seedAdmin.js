// Cria o primeiro super admin da plataforma: npm run seed:admin
import { criarUsuario } from '../services/usuarios.service.js';
import { ROLES } from '../config/roles.js';

const email = process.env.SEED_ADMIN_EMAIL;
const senha = process.env.SEED_ADMIN_PASSWORD;
if (!email || !senha) {
  console.error('Defina SEED_ADMIN_EMAIL e SEED_ADMIN_PASSWORD no .env');
  process.exit(1);
}

try {
  const u = await criarUsuario({ nome: 'Super Admin', email, senha, role: ROLES.SUPER_ADMIN });
  console.log('Super admin criado:', u.uid, u.email);
  process.exit(0);
} catch (err) {
  console.error('Falha ao criar super admin:', err.message);
  process.exit(1);
}
