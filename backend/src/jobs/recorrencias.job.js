import { processarRecorrencias } from '../services/recorrencias.service.js';
let timer=null,start=null,running=false;
async function tick(){if(running)return;running=true;try{await processarRecorrencias();}catch{console.warn('[recorrencias] Não foi possível verificar as próximas demandas.');}finally{running=false;}}
export function iniciarRecorrencias(){if(timer||process.env.RECORRENCIAS_JOBS_ENABLED==='false')return;start=setTimeout(tick,15000);start.unref();timer=setInterval(tick,60000);timer.unref();}
export function pararRecorrencias(){clearTimeout(start);clearInterval(timer);start=timer=null;}
