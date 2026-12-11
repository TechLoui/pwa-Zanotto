// Pure UI selection rules. No browser, network, credentials or business mutations.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const source = await fs.readFile(new URL('../public/assets/js/operational-room-admin.js', import.meta.url), 'utf8');
const ordering = await fs.readFile(new URL('../public/assets/js/room-wait.js', import.meta.url), 'utf8');
const dependency = 'data:text/javascript;base64,' + Buffer.from(ordering).toString('base64');
const moduleSource = source.replace("'./room-wait.js'", JSON.stringify(dependency));
const { operationalRoomIdentity, operationalRoomState, operationalRequestRooms, operationalRequestServices, operationalAssignableMaids, operationalRoomOccupied, operationalManageableRoom } = await import('data:text/javascript;base64,' + Buffer.from(moduleSource).toString('base64'));

test('the request desk opens team room services for management without exposing guest or completed requests', () => {
  const task = { id: 'request', status: 'pendente', servicoId: 'limpeza', origem: 'manual', camareiraId: 'other' };
  assert.equal(operationalManageableRoom({ limpezaAtiva: task }), true);
  assert.equal(operationalManageableRoom({ limpezaAtiva: { ...task, status: 'em_andamento' } }), true);
  for (const invalid of [null, { ...task, id: '' }, { ...task, status: 'concluida' }, { ...task, servicoId: 'extra' },
    { ...task, origem: 'hospede' }, { ...task, pedidoQuartoId: 'guest' }, { ...task, solicitacaoHospedeId: 'guest' }]) {
    assert.equal(operationalManageableRoom({ limpezaAtiva: invalid }), false);
  }
});

test('dispatch warns about a currently occupied suite without hiding either service', () => {
  const now = Date.parse('2026-12-11T13:00:00Z');
  for (const statusLimpeza of ['sujo', 'limpo']) {
    const room = { statusLimpeza, ocupacao: { aplicavel: true, estado: 'ocupado', validaAte: new Date(now + 60000).toISOString() } };
    assert.equal(operationalRoomOccupied(room, now), true);
    assert.equal(operationalRoomOccupied({ ...room, ocupacao: { ...room.ocupacao, estado: 'livre' } }, now), false);
    assert.deepEqual(operationalRequestServices([{ id: 'limpeza', ativo: true }, { id: 'arrumacao', ativo: true }]).map(service => service.id), ['limpeza', 'arrumacao']);
  }
  for (const room of [null, {}, { ocupacao: { estado: 'indisponivel' } }, { ocupacao: { aplicavel: false, estado: 'ocupado' } },
    { ocupacao: { estado: 'ocupado', validaAte: new Date(now - 1).toISOString() } }]) {
    assert.equal(operationalRoomOccupied(room, now), false);
  }
});

test('the dispatch map includes all active room states in numeric order without rearranging its input', () => {
  const input = [
    { id: 'master', numero: 'Suíte Gold Master(23)', statusLimpeza: 'limpo' },
    { id: 'bangalo', numero: 'Bangalô Colonial', statusLimpeza: 'sujo' },
    { id: 'ten', numero: '10', statusLimpeza: 'em_limpeza', limpezaAtivaId: 'running' },
    { id: 'two', numero: 'Suíte Standard(02)', statusLimpeza: 'sujo' },
    { id: 'gone', numero: '01', ativo: false },
    null, { numero: '03' }, { id: '', numero: '04' },
  ];
  const original = [...input];
  assert.deepEqual(operationalRequestRooms(input).map(room => room.id), ['two', 'ten', 'master', 'bangalo']);
  assert.deepEqual(input, original);
  for (const value of [undefined, null, {}, 'rooms']) assert.deepEqual(operationalRequestRooms(value), []);
});

test('room identity separates the room number from the suite category and keeps named accommodations readable', () => {
  assert.deepEqual(operationalRoomIdentity({ numero: 'Suíte Gold Master(23)' }), { full: 'Suíte Gold Master(23)', title: '23', category: 'Suíte Gold Master' });
  assert.deepEqual(operationalRoomIdentity({ numero: '09', tipo: 'Suíte Gold | Pousada Casa Zanotto' }), { full: '09', title: '09', category: 'Suíte Gold' });
  assert.deepEqual(operationalRoomIdentity({ numero: 'Bangalô Colonial', tipo: 'Bangalô Colonial' }), { full: 'Bangalô Colonial', title: 'Bangalô Colonial', category: '' });
  assert.deepEqual(operationalRoomIdentity(null), { full: 'Quarto', title: 'Quarto', category: '' });
});

test('a running cleaning remains visibly busy even if the last room snapshot still says clean', () => {
  assert.equal(operationalRoomState({ statusLimpeza: 'limpo', limpezaAtiva: { status: 'em_andamento', camareiraNome: 'Camila' } }), 'em_limpeza');
  assert.equal(operationalRoomState({ statusLimpeza: 'sujo', limpezaAtiva: { status: 'pendente', camareiraNome: 'Camila' } }), 'sujo');
  for (const state of ['limpo', 'em_limpeza', 'sujo']) assert.equal(operationalRoomState({ statusLimpeza: state }), state);
});

test('an explicit Artax observation changes the room card without releasing the running service',()=>{
 const base={id:'room',statusLimpeza:'em_limpeza',limpezaAtivaId:'active',limpezaAtiva:{id:'active',status:'em_andamento',camareiraId:'camila'}};
 const marker=status=>({limpezaId:'active',status,observadoEm:'2026-12-01T12:00:00Z'});
 assert.equal(operationalRoomState({...base,statusArtaxDuranteServico:marker('dirty')}),'sujo');
 assert.equal(operationalRoomState({...base,statusArtaxDuranteServico:marker('clean')}),'limpo');
 assert.equal(operationalRoomState({...base,statusArtaxDuranteServico:{...marker('clean'),limpezaId:'old-service'}}),'em_limpeza');
 assert.equal(base.limpezaAtiva.status,'em_andamento');assert.equal(base.limpezaAtiva.camareiraId,'camila');
});

test('only active Limpeza and Arrumação can be requested, regardless of other catalog names or duplicates', () => {
  const input = [
    { id: 'jardim', nome: 'Limpeza', ativo: true },
    { id: 'arrumacao', nome: 'Arrumação', ativo: true },
    { id: 'limpeza', nome: 'Limpeza', ativo: true },
    { id: 'limpeza', nome: 'Duplicada', ativo: true },
    { id: 'lavanderia', nome: 'Lavanderia', ativo: true },
    { id: 'arrumacao', nome: 'Inativa', ativo: false },
    { id: 'limpeza', ativo: 'true' }, null,
  ];
  assert.deepEqual(operationalRequestServices(input).map(service => [service.id, service.nome]), [['limpeza', 'Limpeza'], ['arrumacao', 'Arrumação']]);
  assert.deepEqual(operationalRequestServices([{ id: 'limpeza', ativo: false }, { id: 'arrumacao' }]), []);
  assert.deepEqual(operationalRequestServices(undefined), []);
});

test('Dayane cannot select herself, while a busy teammate remains available for a queued request', () => {
  const own = { uid: 'dayane', nome: 'Dayane', status: 'livre' };
  const busy = { uid: 'camila', nome: 'Camila', status: 'em_atendimento', pendentes: 1, emAtendimento: { local: 'Quarto 23' } };
  const free = { uid: 'francinete', nome: 'Francinete', status: 'livre', pendentes: 0 };
  const input = [free, own, busy, { ...busy, nome: 'Duplicada' }, { uid: 'invalid', nome: 'Inativa', status: 'inativo' }, { uid: 'empty', nome: ' ', status: 'livre' }, { uid: '', nome: 'Sem acesso', status: 'livre' }, null];
  assert.deepEqual(operationalAssignableMaids(input, 'dayane'), [busy, free]);
  assert.deepEqual(input.slice(0, 3), [free, own, busy]);
  assert.deepEqual(operationalAssignableMaids([own], 'dayane'), []);
  assert.deepEqual(operationalAssignableMaids(undefined, 'dayane'), []);
});
