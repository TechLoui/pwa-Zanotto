import test from 'node:test';import assert from 'node:assert/strict';import{validarContatoPessoa,validarCamareiraAdmin}from'../src/services/usuarios.validation.js';

test('individual Camareira Adm input never grants type management',()=>{
 const profile={role:'camareira',ativo:true,tipoFuncionarioId:'camareira'};
 assert.throws(()=>validarCamareiraAdmin(true,profile),error=>error.status===400);assert.equal(validarCamareiraAdmin(undefined,profile),false);
 for(const value of ['true','on',1,null,{},[]])assert.throws(()=>validarCamareiraAdmin(value,profile),error=>error.status===400);
 for(const patch of [{role:'gestor'},{ativo:false},{tipoFuncionarioId:'jardineiro'}])assert.throws(()=>validarCamareiraAdmin(true,{...profile,...patch}),error=>error.status===400);
 assert.equal(validarCamareiraAdmin(false,{...profile,ativo:false}),false);
});
test('person names are real trimmed text before profile mutation',()=>{
 for(const nome of [{},[],true,1,null,'','  ','x'.repeat(161)])assert.throws(()=>validarContatoPessoa({nome}),e=>e.status===400);
 assert.deepEqual(validarContatoPessoa({nome:'  Dayane  '}),{nome:'Dayane'});assert.deepEqual(validarContatoPessoa({}, {parcial:true}),{});
});
test('phone editing preserves valid formatting and permits explicit removal',()=>{
 for(const telefone of [{},[],true,123,'abc','----','1234','9'.repeat(16)])assert.throws(()=>validarContatoPessoa({telefone},{parcial:true}),e=>e.status===400);
 assert.deepEqual(validarContatoPessoa({telefone:'+55 (62) 99999-0000'},{parcial:true}),{telefone:'+55 (62) 99999-0000'});
 for(const telefone of [null,''])assert.deepEqual(validarContatoPessoa({telefone},{parcial:true}),{telefone:null});
});
