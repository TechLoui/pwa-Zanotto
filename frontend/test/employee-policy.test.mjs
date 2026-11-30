import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source=await fs.readFile(new URL('../public/assets/js/employee-policy.js',import.meta.url));
const {employeePermissions,employeeTypeName,employeeIsAdmin,canSeeEmployeeRoute,canSeeEmployeeLink,employeeRouteTarget,employeeManagementTabs,employeeCanManage,employeeIsManagementView}=await import('data:text/javascript;base64,'+source.toString('base64'));
test('legacy operational accounts remain Camareira with existing room responsibilities',()=>{
 const user={role:'camareira'};assert.deepEqual(employeePermissions(user),{quartos:true,servicoQuarto:true});assert.equal(employeeTypeName(user),'Camareira');assert.equal(canSeeEmployeeRoute(user,'/demandas'),true);assert.equal(canSeeEmployeeRoute(user,'/historico'),true);
});

test('management comes from the active type and the old individual flag grants nothing',()=>{
 const user={role:'camareira',ativo:true,camareiraAdmin:true,tipoFuncionarioId:'camareira',permissoesOperacionais:{quartos:true,servicoQuarto:true}};
 assert.equal(employeeIsAdmin(user),false);assert.equal(canSeeEmployeeRoute(user,'/admin-operacional'),false);
 for(const gestao of [undefined,{ativa:false,abas:['demandas']},{ativa:true,abas:[]},{ativa:true,abas:['quartos','empresas']}])assert.equal(employeeIsAdmin({...user,gestao}),false);
 assert.equal(employeeRouteTarget(user,'/admin-operacional'),'/demandas');
});
test('a custom Governanta type keeps room work and only the management tabs selected',()=>{
 const user={role:'camareira',ativo:true,tipoFuncionarioId:'governanta',tipoFuncionarioNome:'Governanta',funcaoOperacional:'camareira',permissoesOperacionais:{quartos:true,servicoQuarto:true},gestao:{ativa:true,abas:['quartos','demandas','quartos']}};
 assert.equal(employeeIsAdmin(user),true);assert.equal(employeeTypeName(user),'Governanta');assert.deepEqual(employeePermissions(user),{quartos:true,servicoQuarto:true});
 assert.deepEqual(employeeManagementTabs(user),['quartos','demandas']);
 for(const route of ['/demandas','/admin-operacional','/historico','/quartos','/gestao/demandas'])assert.equal(canSeeEmployeeRoute(user,route),true);
 for(const route of ['/financeiro','/usuarios','/integracao','/whatsapp','/empresas','/configuracoes'])assert.equal(canSeeEmployeeRoute(user,route),false);
 assert.equal(employeeIsManagementView(user,'/demandas'),false);assert.equal(employeeIsManagementView(user,'/gestao/demandas'),true);
 assert.equal(canSeeEmployeeLink(user,'/quartos','super_admin,gestor'),true);
 assert.equal(canSeeEmployeeRoute({...user,ativo:false},'/admin-operacional'),false);
 assert.equal(canSeeEmployeeRoute({...user,gestao:{ativa:false,abas:['quartos']}},'/quartos'),false);
});
test('management for a general employee does not grant room execution and every tab is explicit',()=>{
 const user={role:'camareira',ativo:true,tipoFuncionarioId:'coordenacao',funcaoOperacional:'geral',permissoesOperacionais:{quartos:false,servicoQuarto:false},gestao:{ativa:true,abas:['financeiro','equipe','configuracoes']}};
 assert.equal(employeeIsAdmin(user),true);assert.deepEqual(employeePermissions(user),{quartos:false,servicoQuarto:false});
 for(const route of ['/financeiro','/usuarios','/configuracoes','/configuracoes/servicos'])assert.equal(canSeeEmployeeRoute(user,route),true);
 assert.equal(canSeeEmployeeRoute(user,'/integracao'),false);assert.equal(canSeeEmployeeRoute(user,'/empresas'),false);
 assert.equal(employeeCanManage(user,'propriedade'),false);assert.equal(employeeCanManage({role:'gestor'},'propriedade'),true);
});
test('custom employee types use the two staff tabs without gaining room capabilities',()=>{
 const user={role:'camareira',tipoFuncionarioId:'jardineiro',tipoFuncionarioNome:'Jardineiro',permissoesOperacionais:{quartos:true,servicoQuarto:true}};
 assert.deepEqual(employeePermissions(user),{quartos:false,servicoQuarto:false});assert.equal(employeeTypeName(user),'Jardineiro');
 for(const route of ['/quartos','/servicos','/servico-de-quarto','/financeiro','/usuarios','/'])assert.equal(canSeeEmployeeRoute(user,route),false);
 for(const route of ['/demandas','/historico','/historico/'])assert.equal(canSeeEmployeeRoute(user,route),true);
});
test('server restrictions are respected for the standard maid type and management stays separate',()=>{
 assert.deepEqual(employeePermissions({role:'camareira',tipoFuncionarioId:'camareira',permissoesOperacionais:{quartos:false,servicoQuarto:false}}),{quartos:false,servicoQuarto:false});
 assert.equal(canSeeEmployeeRoute({role:'gestor'},'/quartos'),true);assert.deepEqual(employeePermissions({role:'gestor'}),{quartos:false,servicoQuarto:false});
});
test('room capabilities never reveal navigation reserved to management',()=>{
 const maid={role:'camareira'},garden={role:'camareira',tipoFuncionarioId:'garden'},manager={role:'gestor'};
 assert.equal(canSeeEmployeeLink(maid,'/servicos','super_admin,gestor'),false);
 assert.equal(canSeeEmployeeLink(maid,'/servicos','camareira'),false);
 assert.equal(canSeeEmployeeLink(maid,'/historico','camareira'),true);
 assert.equal(canSeeEmployeeLink(garden,'/servicos','camareira'),false);
 assert.equal(canSeeEmployeeLink(manager,'/servicos','super_admin,gestor'),true);
});

test('legacy bookmarks converge to the correct staff tab without redirecting management',()=>{
 const maid={role:'camareira'};
 for(const path of ['/','/quartos','/servico-de-quarto','/usuarios'])assert.equal(employeeRouteTarget(maid,path),'/demandas');
 for(const path of ['/servicos','/limpezas','/financeiro','/financeiro/'])assert.equal(employeeRouteTarget(maid,path),'/historico');
 for(const path of ['/demandas','/historico'])assert.equal(employeeRouteTarget(maid,path),null);
 for(const role of ['gestor','super_admin'])for(const path of ['/','/quartos','/financeiro','/servicos'])assert.equal(employeeRouteTarget({role},path),null);
});

test('a room request coordinator uses Admin without gaining the full demand manager',()=>{
 const user={role:'camareira',ativo:true,tipoFuncionarioId:'governanta',tipoFuncionarioNome:'Governanta',funcaoOperacional:'camareira',permissoesOperacionais:{quartos:true,servicoQuarto:true},gestao:{ativa:true,abas:['solicitacoes']}};
 assert.equal(employeeIsAdmin(user),true);
 assert.deepEqual(employeeManagementTabs(user),['solicitacoes']);
 assert.equal(employeeCanManage(user,'solicitacoes'),true);
 assert.deepEqual(employeePermissions(user),{quartos:true,servicoQuarto:true});
 for(const path of ['/demandas','/historico','/admin-operacional'])assert.equal(employeeRouteTarget(user,path),null);
 assert.equal(employeeIsManagementView(user,'/admin-operacional'),true);
 for(const path of ['/demandas','/historico'])assert.equal(employeeIsManagementView(user,path),false);
 for(const path of ['/gestao/demandas','/quartos','/servico-de-quarto','/usuarios','/financeiro','/relatorios','/configuracoes','/configuracoes/servicos','/whatsapp','/integracao','/propriedade','/empresas']){
  assert.equal(canSeeEmployeeRoute(user,path),false,path);
  assert.equal(employeeIsManagementView(user,path),false,path);
  assert.notEqual(employeeRouteTarget(user,path),null,path);
 }
 assert.equal(canSeeEmployeeLink(user,'/gestao/demandas','camareira'),false);
});

test('room request coordination is revoked with the employee type and cannot come from an individual flag',()=>{
 const user={role:'camareira',ativo:true,tipoFuncionarioId:'governanta',funcaoOperacional:'camareira',camareiraAdmin:true,gestao:{ativa:true,abas:['solicitacoes']}};
 for(const revoked of [{...user,ativo:false},{...user,gestao:{ativa:false,abas:['solicitacoes']}},{...user,gestao:undefined},{...user,gestao:{ativa:true,abas:['solicitacoes','empresas']}}]){
  assert.equal(employeeIsAdmin(revoked),false);
  assert.equal(employeeIsManagementView(revoked,'/admin-operacional'),false);
  assert.equal(employeeRouteTarget(revoked,'/admin-operacional'),'/demandas');
 }
});

test('room request permission adds no hidden grants to other administrative tabs',()=>{
 const user={role:'camareira',ativo:true,tipoFuncionarioId:'coordenacao',funcaoOperacional:'geral',permissoesOperacionais:{quartos:false,servicoQuarto:false},gestao:{ativa:true,abas:['solicitacoes','financeiro','equipe']}};
 assert.deepEqual(employeeManagementTabs(user),['solicitacoes','financeiro','equipe']);
 assert.deepEqual(employeePermissions(user),{quartos:false,servicoQuarto:false});
 for(const path of ['/admin-operacional','/financeiro','/usuarios'])assert.equal(canSeeEmployeeRoute(user,path),true,path);
 assert.equal(canSeeEmployeeRoute(user,'/gestao/demandas'),false);
 assert.equal(employeeCanManage(user,'demandas'),false);
 assert.equal(employeeCanManage(user,'configuracoes'),false);
 for(const role of ['gestor','super_admin'])for(const path of ['/gestao/demandas','/quartos','/configuracoes'])assert.equal(employeeRouteTarget({role},path),null);
});
