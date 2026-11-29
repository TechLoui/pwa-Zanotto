/**
 * Distribuição justa das limpezas entre as camareiras EM TURNO (check-in feito).
 *
 * Regra: recebe a limpeza quem tem MENOS limpezas atribuídas no dia; empate → sorteio.
 * Como elas ganham por limpeza, isso iguala as oportunidades entre as presentes
 * (sorteio puro poderia dar várias seguidas para a mesma pessoa).
 *
 * Tudo roda dentro da transação do Firestore que cria/reatribui a limpeza, então
 * duas limpezas abertas ao mesmo tempo não "enxergam" a mesma contagem.
 *
 *   empresas/{id}/presenca/{uid}            { disponivel, nome, telefone, turnoId, desde }
 *   empresas/{id}/distribuicao/{YYYY-MM-DD} { contagem: { [uid]: n } }
 */
import { randomInt } from 'node:crypto';
import { FieldValue, tenantCollection } from '../config/firebase.js';
import { agoraArtax } from './artax/adapter.js';

export const presencaCol = (empresaId) => tenantCollection(empresaId, 'presenca');
export const contadorRef = (empresaId, dia) => tenantCollection(empresaId, 'distribuicao').doc(dia);
export const diaAtual = () => agoraArtax().data;

/**
 * Lê presentes + contagem do dia (somente leituras — chamar antes de qualquer escrita na tx).
 * Retorna uma função escolher({ excluir }) que não faz I/O.
 */
export async function prepararEscolha(tx, empresaId) {
  const dia = diaAtual();
  const [presentes, cont] = await Promise.all([
    tx.get(presencaCol(empresaId).where('disponivel', '==', true)),
    tx.get(contadorRef(empresaId, dia)),
  ]);
  const contagem = { ...(cont.data()?.contagem || {}) };
  const candidatas = presentes.docs.map((d) => ({ uid: d.id, ...d.data() }));

  return {
    dia,
    candidatas,
    escolher({ excluir } = {}) {
      const lista = candidatas.filter((c) => c.uid !== excluir);
      if (!lista.length) return null;
      const menor = Math.min(...lista.map((c) => contagem[c.uid] || 0));
      const empatadas = lista.filter((c) => (contagem[c.uid] || 0) === menor);
      const escolhida = empatadas[randomInt(empatadas.length)];
      contagem[escolhida.uid] = menor + 1; // vale para próximas escolhas na mesma tx
      return escolhida;
    },
  };
}

/** Soma/subtrai 1 na contagem do dia da camareira (escrita na tx). */
export function ajustarContagem(tx, empresaId, dia, uid, delta) {
  if (!uid || !dia) return;
  tx.set(contadorRef(empresaId, dia), { contagem: { [uid]: FieldValue.increment(delta) } }, { merge: true });
}
