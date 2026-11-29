import { db, FieldValue, tenantCollection } from '../../config/firebase.js';
import { env } from '../../config/env.js';
import { badRequest } from '../../utils/httpError.js';
import { toJson } from '../../utils/serialize.js';
import { MODELOS, validarModeloId, validarConteudo, renderizarConteudo, exemploModelo, valoresExemplo } from './modelos.validation.js';

const ref = empresaId=>tenantCollection(empresaId,'config').doc('whatsapp_modelos');
const validTenant = id => typeof id==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);

export function createModelosService({
  read = async empresaId => {
    const [config, empresa] = await Promise.all([ref(empresaId).get(),db.collection('empresas').doc(empresaId).get()]);
    return {config:config.data()||{},propriedade:empresa.data()?.nome||'Sua propriedade'};
  },
  write = async (empresaId,id,conteudo,user) => ref(empresaId).set({
    modelos:{[id]:conteudo===null?FieldValue.delete():conteudo},
    atualizadoEm:FieldValue.serverTimestamp(),atualizadoPor:user?.uid||null,
  },{merge:true}),
  now = Date.now, cacheMs = 60000, maxCache = 500,
} = {}) {
  const cache=new Map(),versions=new Map();
  function tenant(id) {if(!validTenant(id))throw badRequest('Propriedade inválida');return id;}
  function invalidate(id) {cache.delete(id);versions.set(id,(versions.get(id)||0)+1);}
  async function load(id) {
    tenant(id);
    const found=cache.get(id);
    if(found && found.expires>now()) return found.promise;
    if(cache.size>=maxCache)cache.delete(cache.keys().next().value);
    const version=versions.get(id)||0;
    const entry={expires:now()+cacheMs,promise:null};
    entry.promise=Promise.resolve().then(()=>read(id)).then(value=>{
      if(version!==(versions.get(id)||0))return load(id);
      return value;
    }).catch(error=>{if(cache.get(id)===entry)cache.delete(id);throw error;});
    cache.set(id,entry);
    return entry.promise;
  }
  function model(id,state) {
    const definition=MODELOS[validarModeloId(id)],custom=state.config?.modelos?.[id];
    // Corrupt legacy data must not turn an operational notification into code or
    // prevent all other catalogue models from loading. Use the shipped fallback.
    let content=definition.padrao;
    if(custom!==undefined) {try {const valid=validarConteudo(id,custom);exemploModelo(id,valid);content=valid;}catch{}}
    return {id,nome:definition.nome,descricao:definition.descricao,conteudo:content,padrao:definition.padrao,
      personalizado:custom!==undefined && content!==definition.padrao,
      variaveis:definition.variaveis.map(v=>({...v,exemplo:valoresExemplo(id)[v.chave]})),exemplo:exemploModelo(id,content)};
  }
  async function listarModelos(empresaId) {
    const state=await load(empresaId);
    return {modelos:Object.keys(MODELOS).map(id=>model(id,state)),atualizadoEm:toJson(state.config?.atualizadoEm)||null};
  }
  async function salvarModelo(empresaId,id,conteudo,user) {
    tenant(empresaId);validarModeloId(id);const valid=validarConteudo(id,conteudo);
    // Validate the sample too, so an obviously oversized expansion is caught
    // while editing; actual event values are checked again immediately at send.
    exemploModelo(id,valid);
    await write(empresaId,id,valid,user);invalidate(empresaId);
    return model(id,await load(empresaId));
  }
  async function restaurarModelo(empresaId,id,user) {
    tenant(empresaId);validarModeloId(id);
    await write(empresaId,id,null,user);invalidate(empresaId);
    return model(id,await load(empresaId));
  }
  async function previaModelo(empresaId,id,conteudo) {
    tenant(empresaId);
    return {mensagem:exemploModelo(id,validarConteudo(id,conteudo))};
  }
  async function renderizarModelo(empresaId,id,variables={}) {
    validarModeloId(id);
    const state=await load(empresaId),item=model(id,state);
    const page=id==='demanda_direcionada'?'/demandas':id==='lembrete_servico_quarto'?'/servico-de-quarto':'/';
    const fallback={propriedade:state.propriedade||'Sua propriedade',camareira:'Equipe',primeiro_nome:'Equipe',
      quarto:'Não informado',servico:'Serviço',origem:'solicitação da governança',observacao:'Sem observações',
      area:'Área adicional',demanda:'Demanda',descricao:'Sem orientações adicionais',horario:'horário agendado',link:new URL(page,env.publicAppUrl).href};
    return renderizarConteudo(id,item.conteudo,{...fallback,...variables});
  }
  return {listarModelos,salvarModelo,restaurarModelo,previaModelo,renderizarModelo};
}

export const {listarModelos,salvarModelo,restaurarModelo,previaModelo,renderizarModelo}=createModelosService();
