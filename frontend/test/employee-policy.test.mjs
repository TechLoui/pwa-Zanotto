import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source=await fs.readFile(new URL('../public/assets/js/employee-policy.js',import.meta.url));
const {employeePermissions,employeeTypeName,canSeeEmployeeRoute}=await import('data:text/javascript;base64,'+source.toString('base64'));
test('legacy operational accounts remain Camareira with existing room responsibilities',()=>{
 const user={role:'camareira'};assert.deepEqual(employeePermissions(user),{quartos:true,servicoQuarto:true});assert.equal(employeeTypeName(user),'Camareira');assert.equal(canSeeEmployeeRoute(user,'/quartos'),true);
});
test('custom employee type only sees its own operational routes, including money',()=>{
 const user={role:'camareira',tipoFuncionarioId:'jardineiro',tipoFuncionarioNome:'Jardineiro',permissoesOperacionais:{quartos:true,servicoQuarto:true}};
 assert.deepEqual(employeePermissions(user),{quartos:false,servicoQuarto:false});assert.equal(employeeTypeName(user),'Jardineiro');
 for(const route of ['/quartos','/servicos','/servico-de-quarto'])assert.equal(canSeeEmployeeRoute(user,route),false);
 for(const route of ['/','/demandas','/financeiro'])assert.equal(canSeeEmployeeRoute(user,route),true);
});
test('server restrictions are respected for the standard maid type and management stays separate',()=>{
 assert.deepEqual(employeePermissions({role:'camareira',tipoFuncionarioId:'camareira',permissoesOperacionais:{quartos:false,servicoQuarto:false}}),{quartos:false,servicoQuarto:false});
 assert.equal(canSeeEmployeeRoute({role:'gestor'},'/quartos'),true);assert.deepEqual(employeePermissions({role:'gestor'}),{quartos:false,servicoQuarto:false});
});
