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
  assert.deepEqual(validarDemanda({areaId:'deck',titulo:' Apoio ',descricao:'Organizar cadeiras',camareiraId:'ana'}),{tipo:'area',areaId:'deck',local:null,titulo:'Apoio',descricao:'Organizar cadeiras',destino:'direcionada',camareiraId:'ana',tipoFuncionarioId:null,valorAplicado:0,tempoMinimoMin:null,chaveUnica:null});
  for(const input of [{areaId:'../deck',titulo:'x',descricao:'x'},{areaId:'deck',titulo:'',descricao:'x'},{areaId:'deck',titulo:'x',descricao:''},{areaId:'deck',titulo:'x',descricao:'x',valor:99}]) assert.throws(()=>validarDemanda(input));
  for(const camareiraId of [undefined,null,'',{},[],'../ana']) assert.throws(()=>validarDemanda({areaId:'deck',titulo:'Apoio',descricao:'Organizar',camareiraId}));
});
test('tarefa avulsa não requer área ou catálogo e congela preço e mínimo próprios',()=>{
  assert.deepEqual(validarDemanda({tipo:'avulsa',titulo:' Jardinar ',descricao:'Cuidar das plantas',camareiraId:'ana'}),{tipo:'avulsa',areaId:null,local:'',titulo:'Jardinar',descricao:'Cuidar das plantas',destino:'direcionada',camareiraId:'ana',tipoFuncionarioId:null,valorAplicado:0,tempoMinimoMin:5,chaveUnica:null});
  const value=validarDemanda({tipo:'avulsa',titulo:'x',descricao:'y',camareiraId:'ana',local:' Jardim ',valor:12.50,tempoMinimoMin:8});
  assert.equal(value.local,'Jardim');assert.equal(value.valorAplicado,12.5);assert.equal(value.tempoMinimoMin,8);
  for(const input of [{valor:-1},{valor:true},{valor:'x'},{tempoMinimoMin:0.5},{local:{}},{areaId:'deck'}])assert.throws(()=>validarDemanda({tipo:'avulsa',titulo:'x',descricao:'y',camareiraId:'ana',...input}));
});
test('filtros e IDs não aceitam objetos, caminhos ou situações desconhecidas',()=>{
  for(const input of [{status:'aberta'},{areaId:{x:1}},{camareiraId:'../user'}]) assert.throws(()=>validarFiltros(input));
  for(const id of ['..','a/b','',null,{}]) assert.throws(()=>validarId(id));
  assert.equal(validarDemanda({areaId:'a',titulo:'x',descricao:'y',camareiraId:'ana',chaveUnica:'x'.repeat(128)}).chaveUnica.length,128);
});
