/** Authenticated tenant-only invalidations. Payloads contain no operational records. */
import {Router} from 'express';
import {authenticate,resolveTenant,requireRole} from '../middlewares/auth.js';
import {auth,db} from '../config/firebase.js';
import {ROLES} from '../config/roles.js';
import {asyncHandler} from '../utils/asyncHandler.js';
import {forbidden} from '../utils/httpError.js';
import {subscribeOperationEvents} from '../services/operationEvents.service.js';

async function checkLiveAccess(empresaId,user) {
  const [person,company]=await db.getAll(db.collection('usuarios').doc(user.uid),db.collection('empresas').doc(empresaId),{fieldMask:['ativo','role','empresaId']});
  const profile=person.data();
  if(!person.exists||profile.ativo!==true||profile.role!==user.role||!company.exists||company.data().ativo!==true
    ||user.role!==ROLES.SUPER_ADMIN&&profile.empresaId!==empresaId)throw forbidden('Seu acesso a esta propriedade foi alterado');
}

export function createOperationRouter({authenticateRequest=authenticate,resolveCompany=resolveTenant,
  checkAccess=checkLiveAccess,subscribe=subscribeOperationEvents,
  reauthorize=token=>auth.verifyIdToken(token,true),heartbeatMs=20000,validationMs=60000,lifetimeMs=55*60000}={}) {
  const router=Router();
  router.get('/eventos',authenticateRequest,requireRole(ROLES.SUPER_ADMIN,ROLES.GESTOR,ROLES.CAMAREIRA),resolveCompany,asyncHandler(async(req,res)=>{
    const user={...req.user},empresaId=req.empresaId;
    await checkAccess(empresaId,user);
    res.status(200).set({'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store, no-transform',
      'Connection':'keep-alive','X-Accel-Buffering':'no'});
    res.flushHeaders();
    let closed=false,unsubscribe=()=>{},validating=false;
    const timers=[];
    function cleanup(){if(closed)return;closed=true;for(const timer of timers)clearInterval(timer);unsubscribe();}
    function send(event,data){
      if(closed||res.destroyed||res.writableEnded)return;
      if(res.writableLength>65536){res.end();cleanup();return;}
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
    res.on('close',cleanup);res.on('finish',cleanup);req.on('aborted',cleanup);
    try{
      unsubscribe=subscribe(empresaId,{
        onReady:data=>send('ready',data),
        onEvent:data=>send('operation',data),
        onError:()=>{send('unavailable',{retry:true});res.end();cleanup();},
      });
      if(closed)unsubscribe();
    }catch{send('unavailable',{retry:true});res.end();cleanup();return;}
    if(closed)return;
    const heartbeat=setInterval(()=>{if(!closed)res.write(': heartbeat\n\n');},heartbeatMs);heartbeat.unref?.();timers.push(heartbeat);
    const validation=setInterval(async()=>{
      if(closed||validating)return;validating=true;
      try{
        const token=req.headers.authorization.slice('Bearer '.length),decoded=await reauthorize(token);
        if(decoded.uid!==user.uid||decoded.role!==user.role||user.role!==ROLES.SUPER_ADMIN&&decoded.empresaId!==empresaId)throw forbidden();
        await checkAccess(empresaId,user);
      }catch{send('unavailable',{retry:true});res.end();cleanup();}
      finally{validating=false;}
    },validationMs);validation.unref?.();timers.push(validation);
    const expiration=setTimeout(()=>{send('reconnect',{retry:true});res.end();cleanup();},lifetimeMs);expiration.unref?.();timers.push(expiration);
  }));
  return router;
}
export default createOperationRouter();
