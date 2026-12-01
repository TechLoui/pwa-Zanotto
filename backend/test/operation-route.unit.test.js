/** HTTP streaming contract with injected auth/profile/watchers; no Firebase or PMS transport. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import express from 'express';
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
process.env.FIREBASE_SERVICE_ACCOUNT=JSON.stringify({project_id:'demo-operation-route',client_email:'test@demo-operation-route.iam.gserviceaccount.com',private_key:privateKey.export({type:'pkcs8',format:'pem'})});
const {createOperationRouter}=await import('../src/routes/operation.routes.js');
async function fixture(options={}){
  const records=[];let stops=0;
  const app=express();
  app.use('/api/operacao',createOperationRouter({
    authenticateRequest(req,res,next){if(!req.headers.authorization)return res.status(401).json({error:'unauthorized'});req.user={uid:'fixture',role:'camareira',empresaId:'one'};next();},
    resolveCompany(req,_res,next){req.empresaId='one';next();},
    checkAccess:async()=>{},
    subscribe(tenant,callbacks){records.push({tenant,callbacks});queueMicrotask(()=>callbacks.onReady({revision:'fixture-ready'}));return()=>stops++;},
    reauthorize:async()=>({uid:'fixture',role:'camareira',empresaId:'one'}),heartbeatMs:1000,validationMs:1000,lifetimeMs:5000,...options,
  }));
  app.use((error,_req,res,_next)=>{res.status(error.status||500).json({error:'rejected'});});
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  return{records,get stops(){return stops;},url:`http://127.0.0.1:${server.address().port}/api/operacao/eventos`,
    async close(){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
}
test('stream requires authentication and live profile access before opening any watcher',async()=>{
  const f=await fixture({checkAccess:async()=>{throw Object.assign(Error('revoked'),{status:403});}});
  try{
    assert.equal((await fetch(f.url)).status,401);
    assert.equal((await fetch(f.url,{headers:{Authorization:'Bearer fixture'}})).status,403);
    assert.equal(f.records.length,0);
  }finally{await f.close();}
});
test('tenant stream emits only ready/invalidations and closing the browser releases subscription',async()=>{
  const f=await fixture(),controller=new AbortController();
  try{
    const response=await fetch(f.url,{headers:{Authorization:'Bearer fixture'},signal:controller.signal});
    assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/text\/event-stream/);assert.match(response.headers.get('cache-control'),/no-store/);
    const reader=response.body.getReader(),decoder=new TextDecoder();
    assert.match(decoder.decode((await reader.read()).value),/event: ready\ndata: \{"revision":"fixture-ready"\}/);
    assert.equal(f.records[0].tenant,'one');
    f.records[0].callbacks.onEvent({revision:'next',collections:['quartos']});
    const frame=decoder.decode((await reader.read()).value);assert.match(frame,/event: operation/);assert(!/camareiraNome|quartoNumero|token|guest|cpf/i.test(frame));
    controller.abort();await reader.cancel().catch(()=>{});await new Promise(resolve=>setTimeout(resolve,20));assert.equal(f.stops,1);
  }finally{controller.abort();await f.close();}
});
test('server revalidates revoked access and ends the stream without retaining heartbeat handles',async()=>{
  let checks=0;const f=await fixture({validationMs:10,checkAccess:async()=>{if(++checks>1)throw Error('revoked');}});
  try{
    const response=await fetch(f.url,{headers:{Authorization:'Bearer fixture'},signal:AbortSignal.timeout(2000)});
    const text=await response.text();assert.match(text,/event: ready/);assert.match(text,/event: unavailable/);assert.equal(f.stops,1);
  }finally{await f.close();}
});
test('bounded stream lifetime requests reconnection and shuts down subscription',async()=>{
  const f=await fixture({lifetimeMs:15});
  try{const response=await fetch(f.url,{headers:{Authorization:'Bearer fixture'},signal:AbortSignal.timeout(2000)});const text=await response.text();assert.match(text,/event: reconnect/);assert.equal(f.stops,1);}
  finally{await f.close();}
});
