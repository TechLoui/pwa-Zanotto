import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source=await fs.readFile(new URL('../public/assets/js/employee-policy.js',import.meta.url));
const {employeePermissions,employeeTypeName,employeeIsAdmin,canSeeEmployeeRoute,canSeeEmployeeLink,employeeRouteTarget}=await import('data:text/javascript;base64,'+source.toString('base64'));
test('legacy operational accounts remain Camareira with existing room responsibilities',()=>{
 const user={role:'camareira'};assert.deepEqual(employeePermissions(user),{quartos:true,servicoQuarto:true});assert.equal(employeeTypeName(user),'Camareira');assert.equal(canSeeEmployeeRoute(user,'/demandas'),true);assert.equal(canSeeEmployeeRoute(user,'/historico'),true);
});

test('Camareira Adm adds only the operational admin tab and preserves operational identity',()=>{
 const user={role:'camareira',ativo:true,camareiraAdmin:true,tipoFuncionarioId:'camareira',permissoesOperacionais:{quartos:true,servicoQuarto:true}};
 assert.equal(employeeIsAdmin(user),true);assert.equal(employeeTypeName(user),'Camareira Adm');
 for(const route of ['/demandas','/admin-operacional','/historico'])assert.equal(canSeeEmployeeRoute(user,route),true);
 for(const route of ['/financeiro','/usuarios','/integracao','/whatsapp','/empresas','/configuracoes'])assert.equal(canSeeEmployeeRoute(user,route),false);
 for(const change of [{camareiraAdmin:false},{ativo:false},{tipoFuncionarioId:'jardineiro'},{permissoesOperacionais:{quartos:false,servicoQuarto:false}}])assert.equal(canSeeEmployeeRoute({...user,...change},'/admin-operacional'),false);
 assert.equal(canSeeEmployeeLink(user,'/admin-operacional','camareira'),true);
 assert.equal(employeeRouteTarget({...user,camareiraAdmin:false},'/admin-operacional'),'/demandas');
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
