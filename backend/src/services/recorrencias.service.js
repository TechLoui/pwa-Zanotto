import { createHash } from 'node:crypto';
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { docToJson } from '../utils/serialize.js';
import { badRequest,notFound } from '../utils/httpError.js';
import { validarId } from './demandas.validation.js';
import { validarRecorrencia,proximaOcorrencia,ocorrenciaVencida } from './recorrencias.validation.js';
import { prepararConteudoDemanda,avisarDemanda,exigirEscopoDemanda } from './demandas.service.js';
import { exigirGestaoOperacional } from './operationalManagement.service.js';

const rules=empresaId=>tenantCollection(empresaId,'demandas_recorrentes');
const queue=db.collection('demandas_recorrentes_fila');
const queueId=(empresaId,id)=>createHash('sha256').update(`${empresaId}:${id}`).digest('hex');
const safe=doc=>{const {perfilCriador,camareiraAdminCriadora,...value}=docToJson(doc);return value;};
function updateQueue(tx,empresaId,id,rule){const ref=queue.doc(queueId(empresaId,id));if(rule.ativo&&rule.proximaEm)tx.set(ref,{empresaId,recorrenciaId:id,proximaEm:rule.proximaEm,ocorrenciaEm:rule.proximaEm,revisao:rule.revisao||0,tentativas:0});else tx.delete(ref);}
export async function listarRecorrencias(empresaId,user){user=await exigirGestaoOperacional(empresaId,user);const snapshot=await rules(empresaId).get();let docs=snapshot.docs;if(user.role==='camareira'){const legacy=docs.some(doc=>!doc.data().tipoFuncionarioId),profiles=legacy?await db.collection('usuarios').where('empresaId','==',empresaId).get():null,map=new Map(profiles?.docs.map(doc=>[doc.id,doc.data()])||[]);docs=docs.filter(doc=>(doc.data().tipoFuncionarioId||((map.get(doc.data().camareiraId)?.tipoFuncionarioId)||'camareira'))==='camareira'&&(doc.data().tipoFuncionarioId||map.get(doc.data().camareiraId)?.role==='camareira'));}return docs.map(safe).sort((a,b)=>Number(b.ativo)-Number(a.ativo)||a.titulo.localeCompare(b.titulo,'pt-BR'));}
export async function salvarRecorrencia(empresaId,id,input,user,{now=Date.now()}={}){
 const ref=id?rules(empresaId).doc(validarId(id,'Recorrência')):rules(empresaId).doc();
 await db.runTransaction(async tx=>{
  user=await exigirGestaoOperacional(empresaId,user,{tx});
  const previous=id?await tx.get(ref):null;if(id&&!previous.exists)throw notFound('Recorrência não encontrada');
  const old=previous?.data();
  if(old)await exigirEscopoDemanda(tx,empresaId,old,user);
  const patchOnly=old&&Object.keys(input||{}).every(key=>key==='ativo');
  const data=validarRecorrencia(patchOnly?{...old,...input,valor:old.valorAplicado}:input);
  // Validate current area/type/recipient in the same transaction, before publishing a schedule.
  const prepared=!patchOnly||data.ativo?await prepararConteudoDemanda(tx,empresaId,data,user,'recorrencia_validacao'):null;
  const next=proximaOcorrencia(data.agenda,Number(now)-1),proximaEm=next==null?null:new Date(next);
  const rule={...data,tipoFuncionarioId:prepared?.demanda.tipoFuncionarioId||old?.tipoFuncionarioId||data.tipoFuncionarioId,tipoFuncionarioNome:prepared?.demanda.tipoFuncionarioNome||old?.tipoFuncionarioNome||null,ativo:data.ativo&&Boolean(proximaEm),proximaEm,ultimoErro:null,
    criadoPor:old?.criadoPor||user.uid,perfilCriador:user.role,camareiraAdminCriadora:user.camareiraAdmin===true,
    revisao:(old?.revisao||0)+1,atualizadoEm:FieldValue.serverTimestamp(),...(!old?{criadoEm:FieldValue.serverTimestamp()}:{}),
    ...(old?{ultimaOcorrenciaEm:old.ultimaOcorrenciaEm||null}:{}),};
  tx.set(ref,rule,{merge:true});updateQueue(tx,empresaId,ref.id,rule);
 });
 return safe(await ref.get());
}
/** Fences pauses/edits and writes the occurrence + next cursor atomically. */
export async function materializarRecorrencia(empresaId,id,{now=Date.now()}={}){
 const ref=rules(empresaId).doc(validarId(id,'Recorrência')),fila=queue.doc(queueId(empresaId,id));
 const result=await db.runTransaction(async tx=>{
  const [snapshot,empresa]=await Promise.all([tx.get(ref),tx.get(db.collection('empresas').doc(empresaId))]);
  if(!snapshot.exists||empresa.data()?.ativo!==true){tx.delete(fila);return{criada:false};}
  const rule=snapshot.data();
  if(!rule.ativo||!rule.proximaEm){tx.delete(fila);return{criada:false};}
  const cursor=rule.proximaEm.toMillis?.()??Date.parse(rule.proximaEm);if(cursor>now)return{criada:false};
  const slot=ocorrenciaVencida(rule.agenda,now),next=proximaOcorrencia(rule.agenda,now),proximaEm=next==null?null:new Date(next);
  if(slot==null||slot<cursor){const patch={proximaEm,ativo:Boolean(next),atualizadoEm:FieldValue.serverTimestamp()};tx.update(ref,patch);updateQueue(tx,empresaId,id,{...patch,revisao:rule.revisao||0});return{criada:false};}
  const occurrenceId='rec_'+createHash('sha256').update(`${id}:${slot}`).digest('hex'),occurrence=tenantCollection(empresaId,'demandas').doc(occurrenceId),exists=await tx.get(occurrence);
  let prepared=null;
  if(!exists.exists){const actor={uid:rule.criadoPor,role:rule.perfilCriador,camareiraAdmin:rule.camareiraAdminCriadora,gestaoOperacional:rule.camareiraAdminCriadora};prepared=await prepararConteudoDemanda(tx,empresaId,rule,actor,occurrenceId);}
  const patch={proximaEm,ativo:Boolean(next),ultimaOcorrenciaEm:new Date(slot),ultimaDemandaId:occurrenceId,ultimoErro:null,atualizadoEm:FieldValue.serverTimestamp()};
  if(prepared){tx.create(occurrence,{...prepared.demanda,recorrenciaId:id,recorrenciaTitulo:rule.titulo,agendadoPara:new Date(slot)});prepared.gravarFila();}
  tx.update(ref,patch);updateQueue(tx,empresaId,id,{...patch,revisao:rule.revisao||0});
  return{criada:Boolean(prepared),id:occurrenceId,...(prepared||{})};
 });
 if(result.criada&&result.camareira)await avisarDemanda(empresaId,result.id,result.camareira,result.demanda,1);
 return{criada:result.criada,id:result.id||null};
}
/** One indexed due queue, at most twenty rules per pass; no tenant-wide scan. */
export async function processarRecorrencias({now=Date.now(),limit=20,materializar=materializarRecorrencia}={}){
 const due=await queue.where('proximaEm','<=',new Date(now)).orderBy('proximaEm').limit(Math.max(1,Math.min(20,limit))).get();let criadas=0,pausadas=0;
 for(const doc of due.docs){const entry=doc.data();try{const result=await materializar(entry.empresaId,entry.recorrenciaId,{now});if(result.criada)criadas++;}
  catch(error){await db.runTransaction(async tx=>{const ref=rules(entry.empresaId).doc(entry.recorrenciaId),[current,queued]=await Promise.all([tx.get(ref),tx.get(doc.ref)]),expected=entry.ocorrenciaEm||entry.proximaEm;
    if(!current.exists||!queued.exists||!current.data().ativo||(current.data().revisao||0)!==(entry.revisao||0)||(queued.data().revisao||0)!==(entry.revisao||0)||current.data().proximaEm?.toMillis?.()!==expected?.toMillis?.()||queued.data().proximaEm?.toMillis?.()!==entry.proximaEm?.toMillis?.())return;
    if([400,403,404].includes(error.status)){tx.update(ref,{ativo:false,ultimoErro:'Confira a área e o responsável antes de reativar.',atualizadoEm:FieldValue.serverTimestamp()});tx.delete(doc.ref);pausadas++;}
    else{const attempts=(queued.data().tentativas||0)+1;tx.update(doc.ref,{proximaEm:new Date(now+Math.min(300000,60000*2**Math.min(attempts-1,3))),tentativas:attempts,ultimaFalhaEm:new Date(now)});}
  });if(![400,403,404].includes(error.status))console.warn('[recorrencias] Uma ocorrência aguarda nova tentativa.');}
 }
 return{consultadas:due.size,criadas,pausadas};
}
