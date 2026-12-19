import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source=await fs.readFile(new URL('../public/assets/js/employee-tasks.js',import.meta.url),'utf8');
const waiting=await fs.readFile(new URL('../public/assets/js/room-wait.js',import.meta.url),'utf8');
const encoded=Buffer.from(waiting).toString('base64');
const {employeeTaskEntries,roomCleaningAvailability,roomConditionsMarkup}=await import('data:text/javascript;base64,'+Buffer.from(`const { sortRoomsByWaiting, roomCheckinInfo, roomServiceAuthorizedDuringStay, roomCleaningAvailability, roomCleaningRestriction, roomConditionsMarkup } = await import('data:text/javascript;base64,${encoded}');\n`+source.slice(source.indexOf('const OPEN ='))+'\nexport { roomConditionsMarkup };').toString('base64'));
const policy={quartos:true,servicoQuarto:true},usuarioId='mine';
const room=(id,status='sujo',extra={})=>({id,numero:id,statusLimpeza:status,servidorAgora:'2026-12-01T12:00:00Z',ocupacao:{aplicavel:false,estado:'indisponivel'},...extra});
const job=(id,extra={})=>({id,quartoId:'r',camareiraId:usuarioId,status:'pendente',servicoId:'limpeza',...extra});
const occupancy=estado=>({aplicavel:true,estado,atualizadoEm:'2026-12-01T12:00:00Z'});

test('management-requested Limpeza is offered in occupied suites while automatic work stays hidden',()=>{
 const authorized={status:'pendente',servicoId:'limpeza',origem:'manual',solicitadoPor:'manager',autorizadaDuranteHospedagem:true};
 const rooms=[
  room('public','sujo',{ocupacao:occupancy('ocupado'),limpezaAtiva:{...authorized,id:'public-work',camareiraId:null}}),
  room('mine','sujo',{ocupacao:occupancy('ocupado'),limpezaAtiva:{...authorized,id:'my-work',camareiraId:usuarioId}}),
  room('other','sujo',{ocupacao:occupancy('ocupado'),limpezaAtiva:{...authorized,id:'other-work',camareiraId:'other'}}),
  room('automatic','sujo',{ocupacao:occupancy('ocupado')}),
  room('untrusted','sujo',{ocupacao:occupancy('ocupado'),limpezaAtiva:{...authorized,id:'untrusted-work',origem:'artax',camareiraId:null}}),
 ];
 const entries=employeeTaskEntries({usuarioId,policy,rooms});
 assert.deepEqual(entries.map(entry=>entry.id),['mine','public','other']);
 assert(entries.every(entry=>entry.blocked===''));
 const personal=employeeTaskEntries({usuarioId,policy,jobs:[job('personal',{...authorized,quartoId:'missing'})]});
 assert.equal(personal[0].blocked,'');
});

test('a canceled tidying returns as pending even when its room stays clean',()=>{
 const returned=job('returned',{quartoId:'r',camareiraId:null,servicoId:'arrumacao',servicoNome:'Arrumação'});
 const entries=employeeTaskEntries({usuarioId,policy,rooms:[room('r','limpo',{limpezaAtivaId:'returned',limpezaAtiva:returned})],jobs:[job('old',{status:'cancelada',servicoId:'arrumacao'})]});
 assert.equal(entries.length,1);assert.equal(entries[0].record.id,'returned');assert.equal(entries[0].record.status,'pendente');assert.equal(entries[0].record.camareiraId,null);assert.equal(entries[0].title,'Arrumação');assert.equal(entries[0].blocked,'');
});

test('another employee remains visible but cannot take priority through checkout, tidying or guest origin',()=>{
 const entries=employeeTaskEntries({usuarioId,policy,rooms:[
  room('other-checkin','sujo',{proximoCheckin:{data:'2026-12-01',reservaId:'fixture'},limpezaAtiva:job('other',{camareiraId:'dayane'})}),
  room('other-tidy','sujo',{limpezaAtiva:job('tidy',{camareiraId:'dayane',servicoId:'arrumacao'})}),
  room('other-guest','em_limpeza',{limpezaAtiva:job('guest',{camareiraId:'dayane',origem:'hospede',status:'em_andamento'})}),
  room('free'),room('own','sujo',{limpezaAtiva:job('mine')})
 ]});
 const ids=entries.map(entry=>entry.id);assert.equal(ids.length,5);
 for(const id of ['other-checkin','other-tidy','other-guest']){
  assert(ids.indexOf(id)>ids.indexOf('free'));assert(ids.indexOf(id)>ids.indexOf('own'));
 }
});

test('the operational queue excludes clean idle rooms and closed records',()=>{
 const entries=employeeTaskEntries({usuarioId,policy,rooms:[room('dirty'),room('clean','limpo'),room('busy','em_limpeza')],demands:[job('closed',{status:'concluida'}),job('cancel',{status:'cancelada'}),job('open',{tipo:'area'})]});
 assert.deepEqual(entries.map(e=>e.id),['open','dirty','busy']);
});
test('directed areas and one-off tasks belong only to their assigned person',()=>{
 const entries=employeeTaskEntries({usuarioId,policy,demands:[job('own-area',{tipo:'area'}),job('own-task',{tipo:'avulsa'}),job('other',{camareiraId:'other'}),job('unassigned',{camareiraId:null})]});
 assert.deepEqual(entries.map(e=>[e.id,e.type]),[['own-area','area'],['own-task','avulsa']]);
});
test('guest requests appear only when released or owned, without duplicating the room',()=>{
 const entries=employeeTaskEntries({usuarioId,policy,rooms:[room('r','limpo')],requests:[{id:'released',quartoId:'r',status:'aguardando_aceite',podeAceitar:true,servicoId:'arrumacao'},{id:'future',status:'agendado',podeAceitar:false},{id:'blocked',status:'aguardando_aceite',podeAceitar:false},{id:'other',status:'aceito',camareiraId:'other'},{id:'mine',status:'aceito',camareiraId:usuarioId,servicoId:'arrumacao'},{id:'done',status:'concluido'}]});
 assert.deepEqual(entries.map(e=>e.id),['released','mine']);
});
test('prepared guest work and other room ownership remain visible as open work',()=>{
 const prepared=job('prepared',{origem:'hospede',pedidoQuartoId:'guest',servicoId:'arrumacao',servicoNome:'Arrumação'});
 const other=job('other',{camareiraId:'other',quartoId:'other-room',origem:'hospede'});
 const entries=employeeTaskEntries({usuarioId,policy,rooms:[room('r','limpo',{limpezaAtiva:prepared}),room('other-room','em_limpeza',{limpezaAtiva:other})],jobs:[prepared]});
 assert.equal(entries.length,2);
 assert.equal(entries.find(e=>e.record.id==='prepared').prepared,true);
 assert.equal(entries.find(e=>e.record.id==='other').record.camareiraId,'other');
 assert.ok(entries.every(e=>e.type==='pedido'));
});
test('own open work is preserved if the compact room snapshot is missing',()=>{
 const entries=employeeTaskEntries({usuarioId,policy,jobs:[job('pending'),job('running',{status:'em_andamento',quartoId:'x'}),job('closed',{status:'concluida'})]});
 assert.deepEqual(entries.map(e=>e.id),['running','pending']);
 assert.equal(entries.find(e=>e.id==='running').blocked,'');
 assert.match(entries.find(e=>e.id==='pending').blocked,/confirmação da ocupação/);
});
test('other employee types receive directed tasks without rooms or guest requests',()=>{
 const entries=employeeTaskEntries({usuarioId,policy:{quartos:false,servicoQuarto:false},rooms:[room('r')],jobs:[job('cleaning')],requests:[{id:'guest',status:'aguardando_aceite',podeAceitar:true}],demands:[job('area',{tipo:'area'})]});
 assert.deepEqual(entries.map(e=>e.id),['area']);
});
test('guest requests lead, followed by personal work and then the stable room waiting order',()=>{
 const rooms=[room('oldest','sujo',{esperaLimpeza:{aguardando:true,desde:'2026-11-29T10:00:00Z',origem:'checkout',referencia:'deteccao'}}),room('assigned','sujo',{limpezaAtiva:job('own',{quartoId:'assigned'})}),room('next','sujo',{esperaLimpeza:{aguardando:true,desde:'2026-11-29T11:00:00Z',origem:'checkout',referencia:'deteccao'}})];
 const demands=[job('my-area',{tipo:'area'}),job('my-task',{tipo:'avulsa'})];
 const requests=[{id:'guest',status:'aguardando_aceite',podeAceitar:true,servicoId:'arrumacao'}];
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
 ],requests:[{id:'guest',status:'aguardando_aceite',podeAceitar:true,servicoId:'arrumacao'}],demands:[job('own-area',{tipo:'area'})]});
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

test('occupied and unknown dirty suites never become implicit cleaning or tidy offers',()=>{
 const entries=employeeTaskEntries({usuarioId,policy,rooms:[
  room('occupied','sujo',{ocupacao:occupancy('ocupado')}),
  room('unknown','sujo',{ocupacao:occupancy('indisponivel')}),
  room('missing','sujo',{ocupacao:undefined}),
  room('vacant','sujo',{ocupacao:occupancy('livre')}),
  room('local'),
 ]});
 assert.deepEqual(entries.map(entry=>entry.id),['local','vacant']);
 assert.equal(roomCleaningAvailability({statusLimpeza:'sujo',proximoCheckin:{data:'2026-12-02'}}).allowed,false);
});

test('explicit reception tidy requests precede the nearest cleaning check-in and expose the note',()=>{
 const now=Date.parse('2026-12-01T12:00:00Z');
 const rooms=[
  room('clean-today','sujo',{ocupacao:occupancy('livre'),proximoCheckin:{data:'2026-12-01',precisao:'dia',origem:'artax',atualizadoEm:new Date(now).toISOString()}}),
  room('tidy-later','limpo',{ocupacao:{aplicavel:true,estado:'ocupado'},limpezaAtiva:{id:'tidy',status:'pendente',servicoId:'arrumacao',servicoNome:'Arrumação',origem:'manual',solicitadoEm:'2026-12-01T11:50:00Z',observacao:'Hóspede autorizou a partir das 14h.'}}),
  room('tidy-first','sujo',{ocupacao:{aplicavel:true,estado:'ocupado'},limpezaAtiva:{id:'first',status:'pendente',servicoId:'arrumacao',servicoNome:'Arrumação',origem:'manual',solicitadoEm:'2026-12-01T11:40:00Z'}}),
 ];
 const before=structuredClone(rooms);
 const entries=employeeTaskEntries({usuarioId,policy,rooms,now});
 assert.deepEqual(entries.map(entry=>entry.id),['tidy-first','tidy-later','clean-today']);
 assert.equal(entries[1].record.observacao,'Hóspede autorizou a partir das 14h.');
 assert.equal(entries[1].blocked,'');
 assert.deepEqual(rooms,before);
});

test('occupied pending cleaning remains only in its owners queue and running work is preserved',()=>{
 const pending=job('pending',{quartoId:'owned'}),running=job('running',{quartoId:'running',status:'em_andamento',iniciadoEm:'2026-12-01T11:50:00Z',fotos:[{id:'photo'}]});
 const entries=employeeTaskEntries({usuarioId,policy,jobs:[pending,running],rooms:[
  room('owned','sujo',{ocupacao:occupancy('ocupado'),limpezaAtiva:pending}),
  room('running','sujo',{ocupacao:occupancy('ocupado'),limpezaAtiva:running}),
  room('unassigned','sujo',{ocupacao:occupancy('ocupado'),limpezaAtiva:job('unassigned',{camareiraId:null,quartoId:'unassigned'})}),
 ]});
 assert.deepEqual(entries.map(entry=>entry.id),['running','owned']);
 assert.match(entries[1].blocked,/checkout ou uma solicitação da gestão/);
 assert.equal(entries[0].blocked,'');
 assert.equal(entries[0].record,running);
});

test('scheduled guest tidy survives occupancy while unreleased or full-cleaning guest requests stay unavailable',()=>{
 const entries=employeeTaskEntries({usuarioId,policy,rooms:[room('occupied','sujo',{ocupacao:{aplicavel:true,estado:'ocupado'}})],requests:[
  {id:'tidy',quartoId:'occupied',status:'aguardando_aceite',servicoId:'arrumacao',podeAceitar:true,agendadoParaISO:'2026-12-01T14:00:00Z'},
  {id:'future',quartoId:'occupied',status:'aguardando_aceite',servicoId:'arrumacao',podeAceitar:false},
  {id:'clean',quartoId:'occupied',status:'aguardando_aceite',servicoId:'limpeza',podeAceitar:true},
 ]});
 assert.deepEqual(entries.map(entry=>entry.id),['tidy']);
 assert.equal(entries[0].record.agendadoParaISO,'2026-12-01T14:00:00Z');
});

test('vacancy proof expires after 90 seconds using only the server time and across Brasília midnight',()=>{
 const suite=room('vacant','sujo',{ocupacao:occupancy('livre')});
 assert.equal(roomCleaningAvailability(suite,Date.parse('2026-12-01T12:01:30Z')).allowed,true);
 assert.equal(roomCleaningAvailability(suite,Date.parse('2026-12-01T12:01:30.001Z')).allowed,false);
 assert.equal(roomCleaningAvailability({...suite,servidorAgora:undefined}).allowed,false);
 assert.equal(roomCleaningAvailability({...suite,ocupacao:{...occupancy('livre'),atualizadoEm:'2026-12-01T02:59:50Z'}},Date.parse('2026-12-01T03:00:01Z')).allowed,false);
 assert.equal(roomCleaningAvailability({...suite,ocupacao:{...occupancy('livre'),atualizadoEm:'2026-12-01T12:01:01Z'}}).allowed,false);
 assert.equal(roomCleaningAvailability({...suite,ocupacao:{...occupancy('livre'),validaAte:'2026-12-01T12:00:20Z'}},Date.parse('2026-12-01T12:00:21Z')).allowed,false);
 assert.equal(roomCleaningAvailability({...suite,ocupacao:{...occupancy('livre'),validaAte:null}}).allowed,false);
});

test('occupation icon remains separate from housekeeping restrictions and stale occupancy', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const busy = room('busy', 'limpo', { ocupacao: occupancy('ocupado'), restricaoLimpeza: 'manutencao' });
  assert.match(roomConditionsMarkup(busy, now), /team\.webp[^]*Com hóspede[^]*settings\.webp[^]*Em manutenção/);
  assert.match(roomConditionsMarkup(busy, now + 91000), /Ocupação a confirmar/);
  assert.match(roomConditionsMarkup(room('free', 'sujo', { ocupacao: occupancy('livre') }), now), /Sem hóspede/);
  const own = job('assigned', { quartoId: 'busy', servicoId: 'arrumacao' });
  const entries = employeeTaskEntries({ usuarioId, policy, now, jobs: [own], rooms: [
    { ...busy, limpezaAtiva: own },
    room('unavailable', 'sujo', { restricaoLimpeza: 'bloqueado' }),
  ] });
  assert.equal(entries.length, 1);
  assert.match(entries[0].blocked, /manutenção/);
  assert.equal(roomCleaningAvailability(room('local', 'sujo', { restricaoLimpeza: 'bloqueado' }), now).allowed, false);
});
