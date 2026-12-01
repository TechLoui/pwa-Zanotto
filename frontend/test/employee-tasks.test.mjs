import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source=await fs.readFile(new URL('../public/assets/js/employee-tasks.js',import.meta.url),'utf8');
const waiting=await fs.readFile(new URL('../public/assets/js/room-wait.js',import.meta.url),'utf8');
const encoded=Buffer.from(waiting).toString('base64');
const {employeeTaskEntries}=await import('data:text/javascript;base64,'+Buffer.from(`const { sortRoomsByWaiting, roomCheckinInfo } = await import('data:text/javascript;base64,${encoded}');\n`+source.slice(source.indexOf('const OPEN ='))).toString('base64'));
const policy={quartos:true,servicoQuarto:true},usuarioId='mine';
const room=(id,status='sujo',extra={})=>({id,numero:id,statusLimpeza:status,...extra});
const job=(id,extra={})=>({id,quartoId:'r',camareiraId:usuarioId,status:'pendente',...extra});

test('the operational queue excludes clean idle rooms and closed records',()=>{
 const entries=employeeTaskEntries({usuarioId,policy,rooms:[room('dirty'),room('clean','limpo'),room('busy','em_limpeza')],demands:[job('closed',{status:'concluida'}),job('cancel',{status:'cancelada'}),job('open',{tipo:'area'})]});
 assert.deepEqual(entries.map(e=>e.id),['open','dirty','busy']);
});
test('directed areas and one-off tasks belong only to their assigned person',()=>{
 const entries=employeeTaskEntries({usuarioId,policy,demands:[job('own-area',{tipo:'area'}),job('own-task',{tipo:'avulsa'}),job('other',{camareiraId:'other'}),job('unassigned',{camareiraId:null})]});
 assert.deepEqual(entries.map(e=>[e.id,e.type]),[['own-area','area'],['own-task','avulsa']]);
});
test('guest requests appear only when released or owned, without duplicating the room',()=>{
 const entries=employeeTaskEntries({usuarioId,policy,rooms:[room('r','limpo')],requests:[{id:'released',quartoId:'r',status:'aguardando_aceite',podeAceitar:true},{id:'future',status:'agendado',podeAceitar:false},{id:'blocked',status:'aguardando_aceite',podeAceitar:false},{id:'other',status:'aceito',camareiraId:'other'},{id:'mine',status:'aceito',camareiraId:usuarioId},{id:'done',status:'concluido'}]});
 assert.deepEqual(entries.map(e=>e.id),['released','mine']);
});
test('prepared guest work and other room ownership remain visible as open work',()=>{
 const prepared=job('prepared',{origem:'hospede',pedidoQuartoId:'guest',servicoNome:'Arrumação'});
 const other=job('other',{camareiraId:'other',quartoId:'other-room',origem:'hospede'});
 const entries=employeeTaskEntries({usuarioId,policy,rooms:[room('r','limpo',{limpezaAtiva:prepared}),room('other-room','em_limpeza',{limpezaAtiva:other})],jobs:[prepared]});
 assert.equal(entries.length,2);
 assert.equal(entries.find(e=>e.record.id==='prepared').prepared,true);
 assert.equal(entries.find(e=>e.record.id==='other').record.camareiraId,'other');
 assert.ok(entries.every(e=>e.type==='pedido'));
});
test('own open work is preserved if the compact room snapshot is missing',()=>{
 const entries=employeeTaskEntries({usuarioId,policy,jobs:[job('pending'),job('running',{status:'em_andamento',quartoId:'x'}),job('closed',{status:'concluida'})]});
 assert.deepEqual(entries.map(e=>e.id),['pending','running']);
});
test('other employee types receive directed tasks without rooms or guest requests',()=>{
 const entries=employeeTaskEntries({usuarioId,policy:{quartos:false,servicoQuarto:false},rooms:[room('r')],jobs:[job('cleaning')],requests:[{id:'guest',status:'aguardando_aceite',podeAceitar:true}],demands:[job('area',{tipo:'area'})]});
 assert.deepEqual(entries.map(e=>e.id),['area']);
});
test('guest requests lead, followed by personal work and then the stable room waiting order',()=>{
 const rooms=[room('oldest','sujo',{esperaLimpeza:{aguardando:true,desde:'2026-11-29T10:00:00Z',origem:'checkout',referencia:'deteccao'}}),room('assigned','sujo',{limpezaAtiva:job('own',{quartoId:'assigned'})}),room('next','sujo',{esperaLimpeza:{aguardando:true,desde:'2026-11-29T11:00:00Z',origem:'checkout',referencia:'deteccao'}})];
 const demands=[job('my-area',{tipo:'area'}),job('my-task',{tipo:'avulsa'})];
 const requests=[{id:'guest',status:'aguardando_aceite',podeAceitar:true}];
 const entries=employeeTaskEntries({usuarioId,policy,rooms,demands,requests,now:Date.parse('2026-11-29T12:00:00Z')});
 assert.deepEqual(entries.map(e=>e.id),['guest','assigned','my-area','my-task','oldest','next']);
 assert.deepEqual(rooms.map(r=>r.id),['oldest','assigned','next']);
});

test('nearest confirmed room check-in wins over ownership while guest requests remain first',()=>{
 const now=Date.parse('2026-12-01T12:00:00Z');
 const arrival=data=>({data,precisao:'dia',origem:'artax',atualizadoEm:new Date(now).toISOString()});
 const entries=employeeTaskEntries({usuarioId,policy,now,rooms:[
  room('tomorrow','sujo',{numero:'02',proximoCheckin:arrival('2026-12-02'),limpezaAtiva:job('owned',{quartoId:'tomorrow'})}),
  room('unknown','sujo',{numero:'01',limpezaAtiva:job('own-unknown',{quartoId:'unknown'})}),
  room('today','sujo',{numero:'23',proximoCheckin:arrival('2026-12-01')}),
  room('running','em_limpeza',{numero:'03',proximoCheckin:arrival('2026-12-01'),limpezaAtiva:job('other-running',{camareiraId:'other',status:'em_andamento'})}),
 ],requests:[{id:'guest',status:'aguardando_aceite',podeAceitar:true}],demands:[job('own-area',{tipo:'area'})]});
 assert.deepEqual(entries.map(entry=>entry.id),['guest','today','tomorrow','unknown','own-area','running']);
});

test('same-day check-in room ties keep waiting age then room number and do not use the device clock',()=>{
 const now=Date.parse('2026-12-01T12:00:00Z'),checkin={data:'2026-12-01',precisao:'dia',origem:'artax',atualizadoEm:new Date(now).toISOString()};
 const entries=employeeTaskEntries({usuarioId,policy,now,rooms:[
  room('10','sujo',{proximoCheckin:checkin,esperaLimpeza:{aguardando:true,desde:'2026-12-01T09:00:00Z'}}),
  room('02','sujo',{proximoCheckin:checkin,esperaLimpeza:{aguardando:true,desde:'2026-12-01T09:00:00Z'}}),
  room('23','sujo',{proximoCheckin:checkin,esperaLimpeza:{aguardando:true,desde:'2026-12-01T08:00:00Z'}}),
 ]});
 assert.deepEqual(entries.map(entry=>entry.id),['23','02','10']);
});
