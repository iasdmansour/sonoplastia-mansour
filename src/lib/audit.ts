import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

/**
 * Registro de "quem fez o quê" (somente diretores enxergam).
 * Fica curto de propósito: o agendador apaga registros com mais de 60 dias.
 */
export async function auditar(quem: string, acao: string, detalhe = '') {
  try {
    await addDoc(collection(db, 'auditoria'), { quem, acao, detalhe: detalhe.slice(0, 300), quando: serverTimestamp() });
  } catch (e) {
    console.warn('auditoria falhou', e);
  }
}
