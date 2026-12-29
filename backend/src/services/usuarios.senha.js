import { badRequest, forbidden } from '../utils/httpError.js';

export function validarNovaSenha(senha, confirmacao) {
  if (typeof senha !== 'string' || senha.length < 6 || senha.length > 128 || !senha.trim()) {
    throw badRequest('Defina uma senha de 6 a 128 caracteres.');
  }
  if (senha !== confirmacao) throw badRequest('A confirmação deve ser igual à nova senha.');
  return senha;
}

/** Read live profiles; a delegated employee never gains control of credentials. */
export function exigirTrocaSenha(actor, target, empresaId) {
  if (!actor || actor.ativo !== true || !['gestor', 'super_admin'].includes(actor.role)) throw forbidden('Somente o administrador pode alterar senhas.');
  if (actor.role !== 'super_admin' && actor.empresaId !== empresaId) throw forbidden('Propriedade não autorizada.');
  if (!target || target.empresaId !== empresaId || !['camareira', 'gestor'].includes(target.role) || target.uid === actor.uid) throw forbidden('Não é permitido alterar a senha deste usuário por aqui.');
  if (actor.role !== 'super_admin' && (target.criadoPor ? target.criadoPor !== actor.uid : target.role !== 'camareira')) {
    throw forbidden('Você só pode alterar senhas dos usuários que cadastrou.');
  }
}
