import { collection, getDocs, limit, orderBy, query, where, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { invalidar, useQuery } from './cache';
import { useAuth } from '../state/Auth';
import type { Notificacao } from '../types';

export function useNotifs() {
  const { membro, patchMembro, leitura } = useAuth();
  const email = membro?.email;
  const q = useQuery<Notificacao[]>(
    email ? `notifs:${email}` : null,
    async () => {
      const s = await getDocs(
        query(collection(db, 'notificacoes'), where('para', 'array-contains', email!), orderBy('criadoEm', 'desc'), limit(25)),
      );
      return s.docs.map((d) => ({ ...(d.data() as Notificacao), id: d.id })).filter((n) => n.enviada);
    },
    5 * 60_000,
  );
  const lidoAte = membro?.notifLidoAte?.toMillis?.() ?? 0;
  const naoLidas = (q.data || []).filter((n) => (n.criadoEm?.toMillis?.() ?? 0) > lidoAte).length;

  async function marcarLidas() {
    if (!email || leitura || !naoLidas) return;
    patchMembro({ notifLidoAte: { toMillis: () => Date.now() } as never });
    try {
      await updateDoc(doc(db, 'membros', email), { notifLidoAte: serverTimestamp() });
    } catch {
      /* sem conexão: tenta na próxima */
    }
  }
  return { ...q, lista: q.data || [], naoLidas, marcarLidas, recarregar: () => invalidar(`notifs:${email}`) };
}
