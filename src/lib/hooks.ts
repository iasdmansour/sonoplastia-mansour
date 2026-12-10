import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from './firebase';
import { useQuery } from './cache';
import { lerEscala, lerFoto, listarMembros, listarModelos, type Foto } from './data';
import { useAuth } from '../state/Auth';
import type { Aviso, EscalaDoc, Membro, ModeloCulto } from '../types';
import { useMemo } from 'react';

export function useMembros() {
  const q = useQuery<Membro[]>('membros', listarMembros, 5 * 60_000);
  const lista = q.data || [];
  const mapa = useMemo(() => new Map(lista.map((m) => [m.email, m])), [q.data]);
  return { ...q, lista, mapa };
}

export function useEscala(mes: string) {
  return useQuery<EscalaDoc | null>(`escala:${mes}`, () => lerEscala(mes), 3 * 60_000);
}

export function useModelos() {
  return useQuery<ModeloCulto[]>('modelos', listarModelos, 10 * 60_000);
}

export function useFoto(email?: string) {
  return useQuery<Foto>(email ? `foto:${email}` : null, () => lerFoto(email!), 30 * 60_000);
}

export function useAvisos() {
  const { membro } = useAuth();
  const email = membro?.email;
  return useQuery<Aviso[]>(
    email ? `avisos:${email}` : null,
    async () => {
      const s = await getDocs(query(collection(db, 'avisos'), where('destinatarios', 'array-contains', email!)));
      const agora = Date.now();
      return s.docs
        .map((d) => ({ ...(d.data() as Aviso), id: d.id }))
        .filter((a) => !a.enviarApos || a.enviarApos.toMillis() <= agora)
        .sort((a, b) => Number(b.fixado) - Number(a.fixado) || (b.criadoEm?.toMillis() ?? 0) - (a.criadoEm?.toMillis() ?? 0))
        .slice(0, 40);
    },
    5 * 60_000,
  );
}

export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] || nome;
