// Product responsibilities remain independent of the legacy technical auth role.
export function employeePermissions(user) {
  if (!user || user.role !== 'camareira') return { quartos: false, servicoQuarto: false };
  const legacyMaid = !user.tipoFuncionarioId || user.tipoFuncionarioId === 'camareira';
  if (!legacyMaid) return { quartos: false, servicoQuarto: false };
  if (user.permissoesOperacionais && typeof user.permissoesOperacionais === 'object') return { quartos: user.permissoesOperacionais.quartos === true, servicoQuarto: user.permissoesOperacionais.servicoQuarto === true };
  return { quartos: true, servicoQuarto: true };
}
export function employeeTypeName(user) {
  if (employeeIsAdmin(user)) return 'Camareira Adm';
  return user?.tipoFuncionarioNome || (!user?.tipoFuncionarioId || user.tipoFuncionarioId === 'camareira' ? 'Camareira' : 'Funcionário');
}
export function employeeIsAdmin(user) {
  return user?.role === 'camareira' && user.camareiraAdmin === true && user.ativo !== false && employeePermissions(user).quartos;
}
export function canSeeEmployeeRoute(user, pathname) {
  if (user?.role !== 'camareira') return true;
  const path = String(pathname || '/').replace(/\/$/,'') || '/';
  return path === '/demandas' || path === '/historico' || path === '/admin-operacional' && employeeIsAdmin(user);
}
/** Legacy bookmarks converge to the two staff pages, without changing permissions. */
export function employeeRouteTarget(user, pathname) {
  if (user?.role !== 'camareira' || canSeeEmployeeRoute(user, pathname)) return null;
  const path = String(pathname || '/').replace(/\/$/,'') || '/';
  return ['/servicos', '/limpezas', '/financeiro'].includes(path) ? '/historico' : '/demandas';
}
export function canSeeEmployeeLink(user, pathname, allowedRoles = '') {
  const roles = String(allowedRoles).split(',').map(role=>role.trim()).filter(Boolean);
  return (!roles.length || roles.includes(user?.role)) && canSeeEmployeeRoute(user, pathname);
}
