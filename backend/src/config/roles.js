// Perfis de acesso. Ajustar conforme a regra de negócio for definida.
export const ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin', // dono da plataforma, enxerga todas as empresas
  GESTOR: 'gestor',           // administra uma empresa (governanta / gerente)
  CAMAREIRA: 'camareira',     // usuária operacional
});

export const ROLE_LIST = Object.values(ROLES);
