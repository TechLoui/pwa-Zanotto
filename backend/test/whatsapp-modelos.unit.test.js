import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MODELOS,MAX_MODELO,validarModeloId,validarConteudo,renderizarConteudo,exemploModelo,valoresExemplo} from '../src/services/whatsapp/modelos.validation.js';

test('quatro tipos fixos têm padrão válido, variáveis explícitas e prévia completa',()=>{
  assert.deepEqual(Object.keys(MODELOS),['servico_atribuido','demanda_direcionada','lembrete_servico_quarto','teste_conexao']);
  for(const [id,item] of Object.entries(MODELOS)){
    assert.equal(validarModeloId(id),id);assert.equal(validarConteudo(id,item.padrao),item.padrao);
    assert.ok(exemploModelo(id,item.padrao).length);assert.doesNotMatch(exemploModelo(id,item.padrao),/\{[a-z_]+\}/);
    assert.ok(item.variaveis.every(v=>v.chave&&v.descricao&&v.exemplo));
  }
});
test('recusa modelo arbitrário e nomes de protótipo sem executar nada',()=>{
  for(const id of ['__proto__','constructor','../teste_conexao','',null,{}])assert.throws(()=>validarModeloId(id),error=>error.status===400);
});
test('recusa variáveis de outro contexto, desconhecidas ou com chaves malformadas',()=>{
  for(const text of ['Olá {cpf}','Olá {area}','{}','{{propriedade}}','{propriedade','propriedade}','{nome completo}','{Camareira}','{constructor}']){
    assert.throws(()=>validarConteudo('teste_conexao',text),error=>error.status===400);
  }
});
test('limites e mensagem vazia são rejeitados antes do envio',()=>{
  for(const text of [null,{},'', '   ','x'.repeat(MAX_MODELO+1)])assert.throws(()=>validarConteudo('teste_conexao',text),error=>error.status===400);
  assert.equal(validarConteudo('teste_conexao','  Mensagem\n  '),'Mensagem');
  assert.throws(()=>renderizarConteudo('teste_conexao','{propriedade}',{propriedade:''}),error=>error.status===400);
  assert.throws(()=>renderizarConteudo('teste_conexao','{propriedade}',{propriedade:'x'.repeat(4001)}),error=>error.status===400);
});
test('substituição é literal, única e conserva símbolos dólar e chaves do valor',()=>{
  const value='$& $1 ${process.env.SECRET} {link} <script>não executa</script>';
  assert.equal(renderizarConteudo('demanda_direcionada','{descricao} | {area}',{descricao:value,area:'Deck'}),value+' | Deck');
  assert.equal(renderizarConteudo('servico_atribuido','Quarto {quarto}',{quarto:24}),'Quarto 24');
  assert.throws(()=>renderizarConteudo('teste_conexao','{propriedade}',{propriedade:{nome:'x'}}),error=>error.status===400);
});
test('amostras de links são coerentes com o tipo de atendimento',()=>{
  assert.match(valoresExemplo('demanda_direcionada').link,/\/demandas$/);
  assert.match(valoresExemplo('lembrete_servico_quarto').link,/\/servico-de-quarto\?pedido=exemplo$/);
  assert.equal(exemploModelo('teste_conexao','{link}'),valoresExemplo('teste_conexao').link);
});
