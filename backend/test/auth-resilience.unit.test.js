/** No network: exercise the actual auth middleware with an injected SDK method. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';

const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
process.env.FIREBASE_SERVICE_ACCOUNT=JSON.stringify({type:'service_account',project_id:'demo-auth-resilience',client_email:'auth-test@demo-auth-resilience.iam.gserviceaccount.com',private_key:privateKey.export({type:'pkcs8',format:'pem'})});
const {auth}=await import('../src/config/firebase.js');
const {authenticate}=await import('../src/middlewares/auth.js');

async function verifyWith(verify,headers={authorization:'Bearer fixture-token'}){
  const original=auth.verifyIdToken,req={headers,user:{uid:'stale-request-user'}},calls=[];let protectedCalls=0,error;
  auth.verifyIdToken=async(...args)=>{calls.push(args);return verify(...args);};
  try{await authenticate(req,{},err=>{error=err;if(!err)protectedCalls++;});}
  finally{auth.verifyIdToken=original;}
  return{req,calls,error,protectedCalls};
}

test('falha transitória ou desconhecida do Firebase recusa acesso com 503 sem invalidar a sessão',async()=>{
  for(const [code,message]of [
    ['app/network-error','PRIVATE transport error'],['auth/internal-error','PRIVATE Firebase response'],
    ['ECONNRESET','PRIVATE socket closed'],['auth/invalid-credential','PRIVATE server credential configuration'],
    ['auth/argument-error','Error fetching public keys for Google certs: PRIVATE response'],
    ['auth/argument-error','Error while making request: PRIVATE getaddrinfo failure'],
    [undefined,'PRIVATE unexpected exception'],
  ]){const result=await verifyWith(()=>{const error=new Error(message);if(code)error.code=code;throw error;});assert.equal(result.error.status,503);assert.equal(result.protectedCalls,0);assert.equal(result.req.user,undefined);assert.equal(result.error.message.includes('PRIVATE'),false);assert.equal(result.error.details,undefined);}
});

test('token comprovadamente inválido, expirado, revogado ou usuário bloqueado continua 401',async()=>{
  for(const code of ['auth/id-token-expired','auth/id-token-revoked','auth/invalid-id-token','auth/argument-error','auth/invalid-argument','auth/user-disabled','auth/user-not-found']){
    const result=await verifyWith(()=>{const error=new Error('PRIVATE rejection details');error.code=code;throw error;});assert.equal(result.error.status,401);assert.equal(result.protectedCalls,0);assert.equal(result.req.user,undefined);assert.equal(result.error.message,'Token inválido ou expirado');
  }
});

test('sem token não consulta o SDK e perfil ausente continua proibido',async()=>{
  const absent=await verifyWith(()=>{throw new Error('SDK should not be called');},{});assert.equal(absent.error.status,401);assert.equal(absent.calls.length,0);assert.equal(absent.protectedCalls,0);
  const noRole=await verifyWith(()=>({uid:'no-role',email:'fixture@example.test'}));assert.equal(noRole.error.status,403);assert.equal(noRole.protectedCalls,0);
});

test('token válido ainda verifica revogação e libera somente o perfil verificado',async()=>{
  const result=await verifyWith(()=>({uid:'maid-1',email:'fixture@example.test',role:'camareira',empresaId:'property-1'}));
  assert.equal(result.error,undefined);assert.equal(result.protectedCalls,1);assert.deepEqual(result.calls,[['fixture-token',true]]);assert.deepEqual(result.req.user,{uid:'maid-1',email:'fixture@example.test',role:'camareira',empresaId:'property-1'});
});
