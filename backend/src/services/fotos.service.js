/**
 * Fotos de limpezas e demandas (comprovação do serviço).
 *
 * - Arquivos separados no Storage: empresas/{empresaId}/{limpezas|demandas}/{id}/{fotoId}.jpg
 * - Metadados no próprio documento da limpeza: fotos: [{ id, path, tipo, tamanho, enviadoPor, enviadoEm }]
 * - O navegador nunca acessa o Storage direto: para ver, o backend gera URL assinada (1h).
 * - Limpezas abertas aceitam edição; demandas exigem execução iniciada pela responsável.
 */
import { db, bucket, tenantCollection } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { randomToken } from '../utils/crypto.js';
import { badRequest, forbidden, notFound } from '../utils/httpError.js';
import { exigirAbaGestao } from './operationalManagement.service.js';
import { obter as obterTipoFuncionario } from './tiposFuncionario.service.js';

export const MAX_FOTOS = 10;
export const MAX_BYTES = 5 * 1024 * 1024;
const ABERTAS = ['pendente', 'em_andamento'];

/** Detecta o tipo pelo conteúdo (não confia no Content-Type enviado). */
export function detectarTipoImagem(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.length > 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

/** Collection is chosen by server code, never by a request parameter. */
export function createFotosService({ colecao = 'limpezas', somenteEmAndamento = false, somenteResponsavelEdita = false } = {}) {
  if (!['limpezas', 'demandas'].includes(colecao)) throw new TypeError('Coleção de fotos inválida');
  const demanda = colecao === 'demandas';
  const refDoServico = (empresaId, id) => {
    if (demanda && (typeof id !== 'string' || !id || id.length > 128 || id.includes('/') || ['.', '..'].includes(id))) throw badRequest('Demanda inválida');
    return tenantCollection(empresaId, colecao).doc(id);
  };

  function validarParaEdicao(doc, user) {
    if (!doc.exists) throw notFound(demanda ? 'Demanda não encontrada' : 'Limpeza não encontrada');
    const l = doc.data();
    if (somenteResponsavelEdita && (user.role !== ROLES.CAMAREIRA || l.camareiraId !== user.uid)) throw forbidden('Somente a camareira responsável pode alterar estas fotos');
    if (user.role === ROLES.CAMAREIRA && l.camareiraId !== user.uid) throw forbidden(demanda ? 'Esta demanda não está atribuída a você' : 'Esta limpeza não está atribuída a você');
    if (!(somenteEmAndamento ? ['em_andamento'] : ABERTAS).includes(l.status)) throw badRequest(demanda ? 'Inicie a demanda antes de enviar fotos; demandas encerradas não podem ser alteradas' : 'Limpeza já encerrada: não é possível alterar fotos');
    return l;
  }

  async function carregarParaEdicao(empresaId, id, user) {
    return validarParaEdicao(await refDoServico(empresaId, id).get(), user);
  }

  async function adicionarFoto(empresaId, limpezaId, user, buffer) {
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw badRequest('Envie a imagem no corpo da requisição');
    if (buffer.length > MAX_BYTES) throw badRequest('Imagem maior que 5 MB');
    const tipo = detectarTipoImagem(buffer);
    if (!tipo) throw badRequest('Formato não suportado (use JPEG, PNG ou WebP)');

    const l = await carregarParaEdicao(empresaId, limpezaId, user);
    if ((l.fotos || []).length >= MAX_FOTOS) throw badRequest(`Máximo de ${MAX_FOTOS} fotos por limpeza`);

    const fotoId = randomToken(9);
    const path = `empresas/${empresaId}/${colecao}/${limpezaId}/${fotoId}.${tipo.ext}`;
    await bucket().file(path).save(buffer, { contentType: tipo.mime, resumable: false, metadata: { cacheControl: 'private, max-age=3600' } });

    const foto = { id: fotoId, path, tipo: tipo.mime, tamanho: buffer.length, enviadoPor: user.uid, enviadoEm: new Date().toISOString() };
    try {
      await db.runTransaction(async (tx) => {
        const ref = refDoServico(empresaId, limpezaId);
        // The upload can outlive a reassignment/conclusion. Check the transaction's
        // current snapshot, including on Firestore retries, before attaching it.
        const atual = validarParaEdicao(await tx.get(ref), user);
        if ((atual.fotos || []).length >= MAX_FOTOS) throw badRequest(`Máximo de ${MAX_FOTOS} fotos por limpeza`);
        tx.update(ref, { fotos: [...(atual.fotos || []), foto] });
      });
    } catch (err) {
      await bucket().file(path).delete({ ignoreNotFound: true }); // não deixa arquivo órfão
      throw err;
    }
    return foto;
  }

  async function removerFoto(empresaId, limpezaId, user, fotoId) {
    await carregarParaEdicao(empresaId, limpezaId, user);
    let removida = null;
    await db.runTransaction(async (tx) => {
      const ref = refDoServico(empresaId, limpezaId);
      // A conclusion may commit after the preflight read. Never remove its proof
      // or let a previous assignee edit after the task changes hands.
      const fotos = validarParaEdicao(await tx.get(ref), user).fotos || [];
      removida = fotos.find((f) => f.id === fotoId);
      if (!removida) throw notFound('Foto não encontrada');
      tx.update(ref, { fotos: fotos.filter((f) => f.id !== fotoId) });
    });
    await bucket().file(removida.path).delete({ ignoreNotFound: true });
    return { removida: fotoId };
  }

  /** Fotos com URL assinada para exibir (válida por 1h). */
  async function listarFotos(empresaId, limpezaId, user) {
    const doc = await refDoServico(empresaId, limpezaId).get();
    if (!doc.exists) throw notFound(demanda ? 'Demanda não encontrada' : 'Limpeza não encontrada');
    const l = doc.data();
    if (user.role === ROLES.CAMAREIRA && l.camareiraId !== user.uid) {
      await exigirAbaGestao(empresaId, user, demanda ? ['demandas', 'relatorios'] : ['servicos', 'relatorios', 'quartos', 'servico_quarto']);
      if (demanda && l.funcaoOperacional !== 'camareira') {
        let tipoId = l.tipoFuncionarioId;
        if (!tipoId && l.camareiraId) { const profile = await db.collection('usuarios').doc(l.camareiraId).get(); if (profile.data()?.empresaId === empresaId) tipoId = profile.data().tipoFuncionarioId ?? 'camareira'; }
        if (!tipoId || (await obterTipoFuncionario(empresaId, tipoId)).permissoes.quartos !== true) throw forbidden();
      }
    }
    const expires = Date.now() + 60 * 60 * 1000;
    return Promise.all((l.fotos || []).map(async (f) => {
      const [url] = await bucket().file(f.path).getSignedUrl({ action: 'read', expires });
      return { id: f.id, tipo: f.tipo, enviadoEm: f.enviadoEm, url };
    }));
  }

  return { adicionarFoto, removerFoto, listarFotos };
}

export const { adicionarFoto, removerFoto, listarFotos } = createFotosService();
export const fotosDemandas = createFotosService({ colecao: 'demandas', somenteEmAndamento: true, somenteResponsavelEdita: true });
