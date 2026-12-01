/** A shared poller is active for a configured property, independently of devices. */
export function createOperationSync({refreshStatus,refreshArrivals,refreshOccupancy=async()=>{},intervalMs=30000,
  setTimer=setTimeout,clearTimer=clearTimeout,onError=()=>{}}) {
  const entries=new Map();
  async function tick(empresaId,entry){
    if(!entry.active||entry.pending)return;
    entry.pending=Promise.allSettled([Promise.resolve().then(()=>refreshStatus(empresaId)),Promise.resolve().then(()=>refreshArrivals(empresaId)),Promise.resolve().then(()=>refreshOccupancy(empresaId))]);
    try{const results=await entry.pending;for(const result of results)if(result.status==='rejected')onError();}
    finally{
      entry.pending=null;
      if(entry.active){entry.timer=setTimer(()=>tick(empresaId,entry),intervalMs);entry.timer?.unref?.();}
      else if(entries.get(empresaId)===entry)entries.delete(empresaId);
    }
  }
  return{
    start(empresaId){
      let entry=entries.get(empresaId);
      if(entry?.active)return;
      if(!entry){entry={active:false,pending:null,timer:null};entries.set(empresaId,entry);}
      entry.active=true;if(entry.timer)clearTimer(entry.timer);entry.timer=null;
      if(!entry.pending)void tick(empresaId,entry);
    },
    stop(empresaId){const entry=entries.get(empresaId);if(!entry)return;entry.active=false;if(entry.timer)clearTimer(entry.timer);entry.timer=null;if(!entry.pending)entries.delete(empresaId);},
    close(){for(const [empresaId]of entries)this.stop(empresaId);},
  };
}
