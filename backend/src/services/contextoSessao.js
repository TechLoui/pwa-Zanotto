import { ROLES } from '../config/roles.js';
import { forbidden } from '../utils/httpError.js';

/** Independent session reads share no cached authorization or operation state. */
export async function carregarContextoSessao(user, { buscarPerfil, anexarPermissoes, buscarEmpresa, obterAtendimento }) {
  const perfil = await buscarPerfil(user.uid);
  if (!perfil.ativo) throw forbidden('Usuário inativo');
  const acompanhaAtendimento = perfil.role === ROLES.CAMAREIRA && user.role === ROLES.CAMAREIRA
    && perfil.empresaId === user.empresaId;
  const [usuario, empresa, atendimentoAtual] = await Promise.all([
    anexarPermissoes(perfil),
    perfil.empresaId ? buscarEmpresa(perfil.empresaId) : null,
    acompanhaAtendimento ? obterAtendimento(perfil.empresaId, user.uid) : undefined,
  ]);
  if (perfil.empresaId && (!empresa || !empresa.ativo)) throw forbidden('Empresa inativa');
  return { usuario, empresa, ...(atendimentoAtual ? { atendimentoAtual } : {}) };
}
