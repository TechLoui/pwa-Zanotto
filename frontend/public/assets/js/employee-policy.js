// The server derives both operational function and management access from the live employee type.
export const EMPLOYEE_MANAGEMENT_TABS = Object.freeze([
  { id: 'solicitacoes', label: 'Solicitar serviços', icon: 'housekeeping', href: '/admin-operacional' },
  { id: 'inicio', label: 'Início', icon: 'overview', href: '/' },
  { id: 'quartos', label: 'Quartos', icon: 'rooms', href: '/quartos' },
  { id: 'servicos', label: 'Serviços', icon: 'services', href: '/servicos' },
  { id: 'equipe', label: 'Equipe', icon: 'team', href: '/usuarios' },
  { id: 'demandas', label: 'Demandas', icon: 'demands', href: '/gestao/demandas' },
  { id: 'financeiro', label: 'Financeiro', icon: 'finance-dollar', href: '/financeiro' },
  { id: 'relatorios', label: 'Relatórios', icon: 'reports', href: '/relatorios' },
  { id: 'servico_quarto', label: 'Serviço de quarto', icon: 'room-service', href: '/servico-de-quarto' },
  { id: 'configuracoes', label: 'Configurações', icon: 'settings', href: '/configuracoes' },
  { id: 'whatsapp', label: 'WhatsApp', icon: 'whatsapp', href: '/whatsapp' },
  { id: 'integracao', label: 'Integração Artax', icon: 'integration', href: '/integracao' },
  { id: 'propriedade', label: 'Perfil da propriedade', icon: 'properties', href: '/propriedade' },
]);
const tabIds = new Set(EMPLOYEE_MANAGEMENT_TABS.map(tab => tab.id));
const cleanPath = path => String(path || '/').split('?')[0].replace(/\/$/, '') || '/';
export function employeeManagementTabs(user) {
  if (user?.role !== 'camareira' || user.ativo === false || user.gestao?.ativa !== true || !Array.isArray(user.gestao.abas)) return [];
  if (user.gestao.abas.some(id => !tabIds.has(id))) return [];
  return [...new Set(user.gestao.abas)];
}
export function employeeCanManage(user, tab) {
  return ['super_admin', 'gestor'].includes(user?.role) || employeeManagementTabs(user).includes(tab);
}
export function managementRouteTab(pathname) {
  const path = cleanPath(pathname);
  if (path === '/configuracoes/servicos') return 'configuracoes';
  return EMPLOYEE_MANAGEMENT_TABS.find(tab => tab.href === path)?.id || null;
}
export function employeeIsManagementView(user, pathname = typeof location === 'undefined' ? '/' : location.pathname) {
  const tab = managementRouteTab(pathname);
  return user?.role === 'camareira' && Boolean(tab) && employeeCanManage(user, tab);
}
export function employeePermissions(user) {
  if (!user || user.role !== 'camareira') return { quartos: false, servicoQuarto: false };
  const legacyMaid = !user.tipoFuncionarioId || user.tipoFuncionarioId === 'camareira';
  if (!(user.funcaoOperacional ? user.funcaoOperacional === 'camareira' : legacyMaid)) return { quartos: false, servicoQuarto: false };
  if (user.permissoesOperacionais && typeof user.permissoesOperacionais === 'object') return { quartos: user.permissoesOperacionais.quartos === true, servicoQuarto: user.permissoesOperacionais.servicoQuarto === true };
  return { quartos: true, servicoQuarto: true };
}
export function employeeTypeName(user) {
  return user?.tipoFuncionarioNome || (!user?.tipoFuncionarioId || user.tipoFuncionarioId === 'camareira' ? 'Camareira' : 'Funcionário');
}
export function employeeIsAdmin(user) {
  return employeeManagementTabs(user).length > 0;
}
export function canSeeEmployeeRoute(user, pathname) {
  if (user?.role !== 'camareira') return true;
  const path = cleanPath(pathname);
  return path === '/demandas' || path === '/historico' || path === '/admin-operacional' && employeeIsAdmin(user) || employeeIsManagementView(user, path);
}
/** Legacy bookmarks converge to the two staff pages, without changing permissions. */
export function employeeRouteTarget(user, pathname) {
  if (user?.role !== 'camareira' || canSeeEmployeeRoute(user, pathname)) return null;
  const path = cleanPath(pathname);
  return ['/servicos', '/limpezas', '/financeiro'].includes(path) ? '/historico' : '/demandas';
}
export function canSeeEmployeeLink(user, pathname, allowedRoles = '') {
  const roles = String(allowedRoles).split(',').map(role=>role.trim()).filter(Boolean);
  return (!roles.length || roles.includes(user?.role) || employeeIsManagementView(user, pathname)) && canSeeEmployeeRoute(user, pathname);
}
