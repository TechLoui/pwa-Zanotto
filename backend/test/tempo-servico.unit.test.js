import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validarServico,validarTempoMinimo} from '../src/services/servicos.validation.js';
import {camposInicioComTempo,comRelogioExecucao,exigirTempoParaConcluir,temporizacaoExecucao} from '../src/services/tempoExecucao.js';

test('tempo mínimo aceita minutos inteiros e preserva updates parciais',()=>{
  assert.equal(validarTempoMinimo(5),5);assert.equal(validarTempoMinimo('5'),5);assert.equal(validarTempoMinimo(0),0);assert.equal(validarTempoMinimo(1440),1440);
  for(const value of [null,true,false,{},[],NaN,Infinity,-1,1.1,1441,'','  ','cinco'])assert.throws(()=>validarTempoMinimo(value),error=>error.status===400);
  assert.deepEqual(validarServico({tempoMinimoMin:5},{parcial:true}),{tempoMinimoMin:5});
  assert.equal(Object.hasOwn(validarServico({nome:'Mudou'},{parcial:true}),'tempoMinimoMin'),false);
  assert.equal(validarServico({nome:'Novo'}).tempoMinimoMin,0);
});

test('o mínimo inicia na execução e usa um único instante persistido',()=>{
  const now=Date.parse('2026-11-29T12:00:00.000Z'),timing=camposInicioComTempo(5,now);
  assert.equal(timing.iniciadoEm.toISOString(),'2026-11-29T12:00:00.000Z');assert.equal(timing.conclusaoLiberadaEm.toISOString(),'2026-11-29T12:05:00.000Z');assert.equal(timing.tempoMinimoMinAplicado,5);
  const execution={status:'em_andamento',...timing};
  assert.equal(temporizacaoExecucao(execution,now).restanteSegundos,300);
  assert.throws(()=>exigirTempoParaConcluir(execution,now+299999),error=>error.status===400&&error.details.codigo==='TEMPO_MINIMO_SERVICO'&&error.details.restanteSegundos===1);
  assert.doesNotThrow(()=>exigirTempoParaConcluir(execution,now+300000));
  assert.equal(comRelogioExecucao(execution,now+300000).podeConcluirPorTempo,true);
});

test('reabrir e avançar relógio não altera os dados persistidos nem reinicia duração',()=>{
  const start=Date.parse('2026-11-29T12:00:00Z'),execution={status:'em_andamento',...camposInicioComTempo(5,start)},before=JSON.stringify(execution);
  assert.equal(comRelogioExecucao(execution,start+120000).podeConcluirPorTempo,false);
  const reopened=comRelogioExecucao(execution,start+600000);assert.equal(reopened.podeConcluirPorTempo,true);assert.equal(reopened.conclusaoLiberadaEm,'2026-11-29T12:05:00.000Z');assert.equal(JSON.stringify(execution),before);
});

test('legado em andamento com início válido usa mínimo zero sem inventar início',()=>{
  const legacy={status:'em_andamento',iniciadoEm:'2026-11-29T11:00:00.000Z'};
  assert.doesNotThrow(()=>exigirTempoParaConcluir(legacy,Date.parse('2026-11-29T12:00:00Z')));
  const projected=comRelogioExecucao(legacy,Date.parse('2026-11-29T12:00:00Z'));assert.equal(projected.tempoMinimoMinAplicado,0);assert.equal(projected.conclusaoLiberadaEm,legacy.iniciadoEm);
});

test('histórico concluído mantém contador válido e encerrado, inclusive legado com início válido',()=>{
  const start=Date.parse('2026-11-29T12:00:00Z'),end=start+420000;
  const completed={status:'concluida',...camposInicioComTempo(5,start),concluidoEm:new Date(end)};
  const dto=comRelogioExecucao(completed,end+3600000);
  assert.equal(dto.temporizacaoValida,true);assert.equal(dto.podeConcluirPorTempo,false);assert.equal(dto.tempoMinimoMinAplicado,5);assert.equal(dto.conclusaoLiberadaEm,'2026-11-29T12:05:00.000Z');
  assert.equal(new Date(dto.concluidoEm).getTime()-new Date(dto.iniciadoEm).getTime(),420000,'o histórico usa o fim persistido, não o relógio de leitura');
  const legacy=comRelogioExecucao({status:'concluida',iniciadoEm:new Date(start),concluidoEm:new Date(end)},end+3600000);
  assert.equal(legacy.temporizacaoValida,true);assert.equal(legacy.tempoMinimoMinAplicado,0);assert.equal(legacy.conclusaoLiberadaEm,'2026-11-29T12:00:00.000Z');
  for(const concluidoEm of [null,'inválido',new Date(start-1)])assert.equal(comRelogioExecucao({...completed,concluidoEm},end).temporizacaoValida,false);
});

test('sem início, prazo corrompido e início futuro nunca liberam uma conclusão',()=>{
  const now=Date.parse('2026-11-29T12:00:00Z'),base={status:'em_andamento',...camposInicioComTempo(5,now-600000)};
  for(const value of [{...base,iniciadoEm:null},{...base,iniciadoEm:'inválido'},{...base,conclusaoLiberadaEm:'inválido'},{...base,conclusaoLiberadaEm:new Date(now-1)},{...base,tempoMinimoMinAplicado:null},{...base,...camposInicioComTempo(0,now+60000)}]){
    assert.throws(()=>exigirTempoParaConcluir(value,now),error=>error.status===400);assert.equal(comRelogioExecucao(value,now).podeConcluirPorTempo,false);
  }
  assert.throws(()=>exigirTempoParaConcluir({status:'pendente',...camposInicioComTempo(0,now-60000)},now),error=>error.status===400);
});
