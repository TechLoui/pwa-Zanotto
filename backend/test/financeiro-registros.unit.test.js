import test from 'node:test';import assert from 'node:assert/strict';
import { validarFiltrosFinanceiro,validarItensPagamento,registroAvulsoFinanceiro,valorFinanceiroCentavos,valorHistoricoCentavos } from '../src/services/financeiro.registros.js';
const bad=fn=>assert.throws(fn,e=>e.status===400);
test('financial filters reject coercion, impossible dates and unsafe identifiers',()=>{
 for(const de of ['2026-02-30','2026-13-01',[],{},null])bad(()=>validarFiltrosFinanceiro({de}));
 bad(()=>validarFiltrosFinanceiro({de:'2026-11-02',ate:'2026-11-01'}));
 for(const camareiraId of [[],{},'bad/id'])bad(()=>validarFiltrosFinanceiro({camareiraId}));
 bad(()=>validarFiltrosFinanceiro({pago:'yes'}));
 validarFiltrosFinanceiro({de:'2024-02-29',ate:'2024-03-01',camareiraId:'worker-one',servicoId:'__avulsas__',pago:false});
});
test('mixed payment identities are scoped by collection and deduplicated safely',()=>{
 assert.deepEqual(validarItensPagamento([{tipo:'limpeza',id:'same'},{tipo:'demanda',id:'same'},{tipo:'demanda',id:'same'}],true,'admin'),[{tipo:'limpeza',id:'same'},{tipo:'demanda',id:'same'}]);
 for(const itens of [null,[],[{tipo:'usuarios',id:'one'}],[{tipo:'demanda',id:'../one'}],[{tipo:'demanda',id:[]}],Array.from({length:201},()=>({tipo:'limpeza',id:'one'}))])bad(()=>validarItensPagamento(itens,true,'admin'));
 bad(()=>validarItensPagamento([{tipo:'demanda',id:'one'}],'true','admin'));
 bad(()=>validarItensPagamento([{tipo:'demanda',id:'one'}],true,'bad/author'));
});
test('one-off ledger preserves final historical value and never turns areas into payable work',()=>{
 const raw={id:'same',tipo:'avulsa',status:'concluida',titulo:'Podar o jardim',camareiraId:'gardener',camareiraNome:'Pessoa',valor:27.5,valorAplicado:99,pago:true,pagoEm:'2026-11-29T12:00:00Z',fotos:['private'],descricao:'private',telefone:'private'};
 const item=registroAvulsoFinanceiro(raw);assert.equal(item.id,'demanda:same');assert.equal(item.registroId,'same');assert.equal(item.valor,27.5);assert.equal(item.tituloTarefa,'Podar o jardim');assert.equal(item.servicoId,'__avulsas__');assert.equal(item.pago,true);assert.equal(item.tipoRegistro,'demanda');assert.equal(item.quartoNumero,null);
 assert.ok(!Object.hasOwn(item,'fotos')&&!Object.hasOwn(item,'telefone')&&!Object.hasOwn(item,'descricao'));
 assert.equal(registroAvulsoFinanceiro({...raw,tipo:'area'}),null);assert.equal(registroAvulsoFinanceiro({...raw,tipo:undefined}),null);assert.equal(registroAvulsoFinanceiro({...raw,status:'em_andamento'}),null);
 assert.equal(registroAvulsoFinanceiro({...raw,valor:0}).valor,0);assert.equal(registroAvulsoFinanceiro({...raw,valor:null,valorAplicado:null}).valor,null);
 assert.equal(registroAvulsoFinanceiro({...raw,valor:null}).valor,99);
});
test('historical money rejects coercion and preserves explicit zero and a known snapshot',()=>{
 for(const value of [false,true,'','  ',null,undefined,[],{},-1,Infinity,NaN,Number.MAX_VALUE])assert.equal(valorFinanceiroCentavos(value),null);
 assert.equal(valorFinanceiroCentavos('6.05'),605);assert.equal(valorHistoricoCentavos({valor:0,valorAplicado:99}),0);
 assert.equal(valorHistoricoCentavos({valor:null,valorAplicado:25.5}),2550);assert.equal(valorHistoricoCentavos({valor:false,valorAplicado:25.5}),null);
});
