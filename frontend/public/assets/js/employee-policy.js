// Product responsibilities remain independent of the legacy technical auth role.
export function employeePermissions(user) {
  if (!user || user.role !== 'camareira') return { quartos: false, servicoQuarto: false };
  const legacyMaid = !user.tipoFuncionarioId || user.tipoFuncionarioId === 'camareira';
  if (!legacyMaid) return { quartos: false, servicoQuarto: false };
  if (user.permissoesOperacionais && typeof user.permissoesOperacionais === 'object') return { quartos: user.permissoesOperacionais.quartos === true, servicoQuarto: user.permissoesOperacionais.servicoQuarto === true };
  return { quartos: true, servicoQuarto: true };
}
export function employeeTypeName(user) {
  return user?.tipoFuncionarioNome || (!user?.tipoFuncionarioId || user.tipoFuncionarioId === 'camareira' ? 'Camareira' : 'Funcionário');
}
export function canSeeEmployeeRoute(user, pathname) {
  if (user?.role !== 'camareira') return true;
  const policy = employeePermissions(user), path = String(pathname || '/').replace(/\/$/,'') || '/';
  if (path === '/quartos' || path === '/servicos' || path === '/limpezas') return policy.quartos;
  if (path === '/servico-de-quarto') return policy.servicoQuarto;
  return true;
}
export function canSeeEmployeeLink(user, pathname, allowedRoles = '') {
  const roles = String(allowedRoles).split(',').map(role=>role.trim()).filter(Boolean);
  return (!roles.length || roles.includes(user?.role)) && canSeeEmployeeRoute(user, pathname);
}
