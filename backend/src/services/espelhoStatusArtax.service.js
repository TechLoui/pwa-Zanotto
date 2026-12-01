/** Shared incoming status mirror; bounded GET housekeeping, never a full PMS synchronization. */
import {randomUUID,createHash} from 'node:crypto';
import {db,FieldValue,tenantCollection} from '../config/firebase.js';
import {obterArtax} from './integracao.service.js';
import {createSharedStatusMirror,patchObservedRoomStatus} from './statusArtaxMirror.js';

const mirrorRef=empresaId=>tenantCollection(empresaId,'config').doc('status_artax');
const rooms=empresaId=>tenantCollection(empresaId,'quartos');
const epoch=value=>value?.toMillis?.()??Date.parse(value||'');
const versionTime=value=>Number.isFinite(epoch(value))?epoch(value):null;
const companyRef=empresaId=>db.collection('empresas').doc(empresaId);
const integrationRef=empresaId=>tenantCollection(empresaId,'integracoes').doc('artax');
const configured=data=>data?.ativo===true&&((data.authMode||'api_key')==='legacy'?Boolean(data.clientIdEnc&&data.clientSecretEnc):(data.authMode||'api_key')==='api_key'&&Boolean(data.apiKeyEnc));
const identity=data=>createHash('sha256').update(JSON.stringify([data?.authMode||'api_key',data?.apiKeyEnc||null,data?.clientIdEnc||null,data?.clientSecretEnc||null])).digest('hex');
const publicResult=data=>({success:data?.success===true,changed:data?.changed||0,complete:data?.complete===true,
  inactive:data?.inactive===true,
  updatedAt:data?.updatedAt?.toDate?.().toISOString()||null,pages:data?.pages||0,totalPages:data?.totalPages||0,
  protected:data?.protected||0,revisionSkipped:data?.revisionSkipped||0,unknownUnits:data?.unknownUnits||0,
  missingUnits:data?.missingUnits||0,ignoredStatuses:data?.ignoredStatuses||0,
  ...(data?.error?{error:String(data.error)}:{})});

export function createStatusMirrorService({now=Date.now,integration=obterArtax}={}) {
  return createSharedStatusMirror({now,integration,
    async claim(empresaId,{now:time,intervalMs,integration}) {
      const ref=mirrorRef(empresaId),token=randomUUID();
      return db.runTransaction(async tx=>{
        const [current,company,source]=await tx.getAll(ref,companyRef(empresaId),integrationRef(empresaId));
        const data=current.data(),sourceData=source.data(),nextAt=epoch(data?.nextAllowedAt);
        if(company.data()?.ativo!==true||!configured(sourceData))return{claimed:false,nextAt:time+intervalMs,result:{success:false,inactive:true,changed:0,complete:false}};
        if(integration?.config&&(identity(integration.config)!==identity(sourceData)||versionTime(integration.config.atualizadoEm)!==versionTime(sourceData.atualizadoEm)))return{claimed:false,nextAt:time+intervalMs,result:{success:false,ignored:true,changed:0,complete:false}};
        if(Number.isFinite(nextAt)&&nextAt>time)return{claimed:false,nextAt,result:publicResult(data)};
        tx.set(ref,{attemptedAt:new Date(time),nextAllowedAt:new Date(time+intervalMs),leaseId:token},{merge:true});
        return{claimed:true,token,observedAt:time,integrationIdentity:identity(sourceData),integrationUpdatedAt:versionTime(sourceData.atualizadoEm)};
      });
    },
    async capture(empresaId) {
      const snapshot=await rooms(empresaId).select('artaxId','limpezaRevisao','ativo').limit(500).get();
      if(snapshot.size>=500)throw Error('Room limit exceeded');
      return snapshot.docs.filter(doc=>doc.data().ativo!==false&&doc.data().artaxId!=null).map(doc=>({id:doc.id,artaxId:String(doc.data().artaxId),revision:doc.data().limpezaRevisao||0}));
    },
    async apply(empresaId,observed,remote,lease,time,intervalMs) {
      const ref=mirrorRef(empresaId),byArtax=new Map();
      for(const room of observed){if(!byArtax.has(room.artaxId))byArtax.set(room.artaxId,[]);byArtax.get(room.artaxId).push(room);}
      const matched=remote.units.flatMap(unit=>byArtax.get(unit.artaxId)?.length===1?[{...byArtax.get(unit.artaxId)[0],status:unit.status}]:[]);
      return db.runTransaction(async tx=>{
        const [state,company,integration,...documents]=await tx.getAll(ref,companyRef(empresaId),integrationRef(empresaId),...matched.map(room=>rooms(empresaId).doc(room.id)));
        const data=state.data();
        if(data?.leaseId!==lease.token)return{...publicResult(data),ignored:true};
        const source=integration.data(),sourceUpdated=versionTime(source?.atualizadoEm);
        const inactive=company.data()?.ativo!==true||!configured(source);
        if(inactive||identity(source)!==lease.integrationIdentity||sourceUpdated!==lease.integrationUpdatedAt){
          const result={success:false,inactive,ignored:true,changed:0,complete:false,error:inactive?'Integração indisponível.':'A configuração da integração mudou durante a consulta.'};
          tx.set(ref,{...result,nextAllowedAt:new Date(time+intervalMs)},{merge:true});return result;
        }
        const result={success:true,inactive:false,changed:0,complete:remote.complete,pages:remote.pages,totalPages:remote.totalPages,
          protected:0,revisionSkipped:0,unknownUnits:remote.units.length-matched.length,missingUnits:observed.length-matched.length,ignoredStatuses:remote.ignored,observedUnits:remote.units.length};
        documents.forEach((document,index)=>{
          const record=matched[index];
          if(!document.exists||String(document.data().artaxId)!==record.artaxId){result.unknownUnits++;return;}
          const observation=patchObservedRoomStatus(document.data(),{status:record.status,revision:record.revision,observedAt:lease.observedAt});
          if(observation.reason==='changed')result.changed++;
          if(observation.reason==='protected')result.protected++;
          if(observation.reason==='revision')result.revisionSkipped++;
          if(observation.patch)tx.update(document.ref,{...observation.patch,sincronizadoEm:FieldValue.serverTimestamp()});
        });
        result.complete=result.complete&&result.unknownUnits===0&&result.missingUnits===0&&result.ignoredStatuses===0;
        tx.set(ref,{...result,updatedAt:FieldValue.serverTimestamp(),nextAllowedAt:new Date(time+intervalMs),error:null},{merge:true});
        return{...result,updatedAt:new Date(time).toISOString()};
      });
    },
    async failed(empresaId,lease,time,retryMs) {
      const ref=mirrorRef(empresaId),result={success:false,changed:0,complete:false,error:'Não foi possível atualizar os status do Artax.'};
      return db.runTransaction(async tx=>{
        const current=await tx.get(ref);
        if(current.data()?.leaseId!==lease.token)return{...publicResult(current.data()),ignored:true};
        tx.set(ref,{...result,nextAllowedAt:new Date(time+retryMs),failedAt:FieldValue.serverTimestamp()},{merge:true});return result;
      });
    },
  });
}

// `force` is deliberately unable to bypass the shared property cooldown.
const sharedMirror=createStatusMirrorService();
export const refreshSharedArtaxStatus=(empresaId,_options={})=>sharedMirror(empresaId);
// The daemon schedules its next tick after the entire shared scan completes.
// HTTP callers keep the bounded five-second wait above, without creating a second scan.
export const refreshSharedArtaxStatusInBackground=empresaId=>sharedMirror(empresaId,{awaitCompletion:true});

export async function readSharedArtaxStatus(empresaId) {
  return publicResult((await mirrorRef(empresaId).get()).data());
}
