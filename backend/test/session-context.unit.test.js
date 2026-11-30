import {test} from 'node:test';
import assert from 'node:assert/strict';
import {carregarContextoSessao} from '../src/services/contextoSessao.js';

const user={uid:'maid',role:'camareira',empresaId:'house'};
const profile={...user,ativo:true,camareiraAdmin:true};

test('perfil validado inicia tipo, empresa e retomada em paralelo e preserva a resposta',async()=>{
  const calls=[],gates=new Map(),pause=name=>new Promise(resolve=>gates.set(name,resolve));
  const company={id:'house',ativo:true},work={execucao:{tipo:'limpeza',id:'running'},trabalho:null};
  const expectedUser={...profile,permissoesOperacionais:{quartos:true,servicoQuarto:true}};
  const request=carregarContextoSessao(user,{
    async buscarPerfil(uid){calls.push(['profile',uid]);return profile;},
    async anexarPermissoes(value){calls.push(['type',value]);await pause('type');return expectedUser;},
    async buscarEmpresa(id){calls.push(['company',id]);await pause('company');return company;},
    async obterAtendimento(id,uid){calls.push(['work',id,uid]);await pause('work');return work;},
  });
  await Promise.resolve();assert.deepEqual(calls.map(call=>call[0]),['profile','type','company','work']);
  gates.get('work')();gates.get('company')();gates.get('type')();
  assert.deepEqual(await request,{usuario:expectedUser,empresa:company,atendimentoAtual:work});
});

test('perfil inativo impede todas as leituras de contexto e não expõe atendimento',async()=>{
  let downstream=0;
  await assert.rejects(carregarContextoSessao(user,{
    async buscarPerfil(){return{...profile,ativo:false};},
    async anexarPermissoes(){downstream++;},async buscarEmpresa(){downstream++;},async obterAtendimento(){downstream++;},
  }),error=>error.status===403&&error.message==='Usuário inativo');assert.equal(downstream,0);
});

test('empresa inativa ou ausente continua recusada e falha de leitura não retorna contexto parcial',async()=>{
  for(const company of [null,{id:'house',ativo:false}])await assert.rejects(carregarContextoSessao(user,{
    async buscarPerfil(){return profile;},async anexarPermissoes(){return profile;},async buscarEmpresa(){return company;},async obterAtendimento(){return{execucao:null,trabalho:null};},
  }),error=>error.status===403);
  await assert.rejects(carregarContextoSessao(user,{
    async buscarPerfil(){return profile;},async anexarPermissoes(){throw Error('read failed');},async buscarEmpresa(){return{id:'house',ativo:true};},async obterAtendimento(){return{execucao:null,trabalho:null};},
  }),/read failed/);
});

test('token com perfil ou empresa divergente não consulta a execução; super admin não lê empresa inexistente',async()=>{
  for(const tokenUser of [{...user,role:'gestor'},{...user,empresaId:'different'}]){
    let workReads=0;
    const context=await carregarContextoSessao(tokenUser,{
      async buscarPerfil(){return profile;},async anexarPermissoes(){return profile;},async buscarEmpresa(){return{id:'house',ativo:true};},async obterAtendimento(){workReads++;},
    });assert.equal(workReads,0);assert.equal('atendimentoAtual' in context,false);
  }
  let companyReads=0,workReads=0;
  const admin={uid:'admin',role:'super_admin',empresaId:null,ativo:true};
  const context=await carregarContextoSessao(admin,{
    async buscarPerfil(){return admin;},async anexarPermissoes(){return admin;},async buscarEmpresa(){companyReads++;},async obterAtendimento(){workReads++;},
  });assert.deepEqual(context,{usuario:admin,empresa:null});assert.equal(companyReads,0);assert.equal(workReads,0);
});
