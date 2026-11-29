import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarArea, validarDemanda, validarFiltros, chaveNome, validarId } from '../src/services/demandas.validation.js';

test('área começa sem adicional e com mínimo de cinco minutos',()=>{
  assert.deepEqual(validarArea({nome:' Quiosque piscina '}),{nome:'Quiosque piscina',ativo:true,tempoMinimoMin:5});
  assert.equal(chaveNome('Recepção'),chaveNome('  RECEPCAO  '));
});
test('áreas recusam valores, nomes vazios e mínimos inválidos',()=>{
  for(const input of [{nome:''},{nome:'x',valor:1},{nome:'x',valorAplicado:1},{nome:'x',tempoMinimoMin:0.5},{nome:'x',ativo:'true'}]) assert.throws(()=>validarArea(input));
  assert.deepEqual(validarArea({tempoMinimoMin:0},{parcial:true}),{tempoMinimoMin:0});
});
test('demanda requer área, título, descrição e uma camareira responsável',()=>{
  assert.deepEqual(validarDemanda({areaId:'deck',titulo:' Apoio ',descricao:'Organizar cadeiras',camareiraId:'ana'}),{areaId:'deck',titulo:'Apoio',descricao:'Organizar cadeiras',camareiraId:'ana',chaveUnica:null});
  for(const input of [{areaId:'../deck',titulo:'x',descricao:'x'},{areaId:'deck',titulo:'',descricao:'x'},{areaId:'deck',titulo:'x',descricao:''},{areaId:'deck',titulo:'x',descricao:'x',valor:99}]) assert.throws(()=>validarDemanda(input));
  for(const camareiraId of [undefined,null,'',{},[],'../ana']) assert.throws(()=>validarDemanda({areaId:'deck',titulo:'Apoio',descricao:'Organizar',camareiraId}));
});
test('filtros e IDs não aceitam objetos, caminhos ou situações desconhecidas',()=>{
  for(const input of [{status:'aberta'},{areaId:{x:1}},{camareiraId:'../user'}]) assert.throws(()=>validarFiltros(input));
  for(const id of ['..','a/b','',null,{}]) assert.throws(()=>validarId(id));
  assert.equal(validarDemanda({areaId:'a',titulo:'x',descricao:'y',camareiraId:'ana',chaveUnica:'x'.repeat(128)}).chaveUnica.length,128);
});
