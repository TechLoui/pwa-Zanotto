/** Only status/occupancy/arrival reads from Artax. Runs even when every panel is closed. */
import {db,tenantCollection} from '../config/firebase.js';
import {createOperationSync} from '../services/operationSync.js';
import {refreshSharedArtaxStatusInBackground} from '../services/espelhoStatusArtax.service.js';
import {atualizarProximosCheckins} from '../services/atualizacaoCheckins.service.js';
import {precisaAtualizarCheckins} from '../services/proximosCheckins.js';
import {refreshSharedOccupancyInBackground} from '../services/ocupacaoArtax.service.js';
import {wakePushCompany} from './push.job.js';

const refreshWithPush = refresh => async empresaId => {
  const result = await refresh(empresaId);
  wakePushCompany(empresaId);
  return result;
};

async function refreshArrivals(empresaId){
  const snapshot=(await tenantCollection(empresaId,'config').doc('proximos_checkins').get()).data();
  if(!precisaAtualizarCheckins(snapshot,Date.now()))return;
  const rooms=await tenantCollection(empresaId,'quartos').select('numero','nome','artaxId','ativo').get();
  await atualizarProximosCheckins(empresaId,rooms.docs.map(doc=>({id:doc.id,...doc.data()})),snapshot);
}

const worker=createOperationSync({refreshStatus:refreshWithPush(refreshSharedArtaxStatusInBackground),refreshArrivals:refreshWithPush(refreshArrivals),refreshOccupancy:refreshWithPush(refreshSharedOccupancyInBackground),
  onError:()=>console.warn('[operation-sync] A atualização será tentada novamente no próximo intervalo.')});
const integrations=new Map();
let companies=null;
const enabled=config=>config?.ativo===true&&(config.authMode==='legacy'
  ?Boolean(config.clientIdEnc&&config.clientSecretEnc):Boolean(config.apiKeyEnc));

export function iniciarSincronizacaoOperacional(){
  if(companies)return;
  companies=db.collection('empresas').where('ativo','==',true).onSnapshot(snapshot=>{
    const active=new Set(snapshot.docs.map(doc=>doc.id));
    for(const [id,unsubscribe]of integrations)if(!active.has(id)){unsubscribe();integrations.delete(id);worker.stop(id);}
    for(const id of active)if(!integrations.has(id)){
      const unsubscribe=tenantCollection(id,'integracoes').doc('artax').onSnapshot(doc=>{
        if(enabled(doc.data()))worker.start(id);else worker.stop(id);
      },()=>{worker.stop(id);console.warn('[operation-sync] Não foi possível acompanhar a configuração da integração.');});
      integrations.set(id,unsubscribe);
    }
  },()=>console.warn('[operation-sync] Não foi possível acompanhar as propriedades ativas.'));
}

export function pararSincronizacaoOperacional(){
  companies?.();companies=null;
  for(const unsubscribe of integrations.values())unsubscribe();integrations.clear();worker.close();
}
