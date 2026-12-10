import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  GoogleAuthProvider, getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, type User,
} from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { emailKey, lerMembro } from '../lib/data';
import { limparCache } from '../lib/cache';
import type { Membro } from '../types';

type Status = 'carregando' | 'deslogado' | 'nao_autorizado' | 'bloqueado' | 'sem_conexao' | 'ok';

interface Ctx {
  status: Status;
  user: User | null;
  membro: Membro | null;
  /** membro "efetivo": quem o diretor está visualizando, ou ele mesmo */
  efetivo: Membro | null;
  viewAs: Membro | null;
  setViewAs: (m: Membro | null) => void;
  /** verdadeiro quando o diretor está no modo "ver como membro" (somente leitura) */
  leitura: boolean;
  isDiretor: boolean;
  entrar: () => Promise<void>;
  sair: () => Promise<void>;
  recarregar: () => Promise<void>;
  patchMembro: (p: Partial<Membro>) => void;
  erro: string;
}

const C = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(C);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('carregando');
  const [user, setUser] = useState<User | null>(null);
  const [membro, setMembro] = useState<Membro | null>(null);
  const [viewAs, setViewAs] = useState<Membro | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async (u: User) => {
    const email = emailKey(u.email || '');
    try {
      const m = await lerMembro(email);
      if (!m) {
        setMembro(null);
        setStatus('nao_autorizado');
        return;
      }
      setMembro(m);
      if (m.situacao === 'desativado') {
        setStatus('bloqueado');
        return;
      }
      setStatus('ok');
      // registra o primeiro acesso / último acesso no máximo 1x por dia (poupa gravações)
      const k = `acesso_${email}`;
      const ult = Number(localStorage.getItem(k) || 0);
      if (!m.uid || m.uid !== u.uid || Date.now() - ult > 24 * 3600 * 1000) {
        localStorage.setItem(k, String(Date.now()));
        updateDoc(doc(db, 'membros', email), { uid: u.uid, ultimoAcesso: serverTimestamp() }).catch(() => {});
      }
    } catch (e) {
      console.warn(e);
      setStatus('sem_conexao');
    }
  }, []);

  useEffect(() => {
    void getRedirectResult(auth).catch(() => {});
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      setViewAs(null);
      if (!u) {
        setMembro(null);
        setStatus('deslogado');
        return;
      }
      setStatus('carregando');
      void carregar(u);
    });
  }, [carregar]);

  const entrar = useCallback(async () => {
    setErro('');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, provider);
    } catch (e) {
      const code = (e as { code?: string }).code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(auth, provider);
        return;
      }
      setErro('Não foi possível entrar com o Google. Tente novamente.');
      console.warn(e);
    }
  }, []);

  const sair = useCallback(async () => {
    limparCache();
    await signOut(auth);
  }, []);

  const recarregar = useCallback(async () => {
    if (auth.currentUser) await carregar(auth.currentUser);
  }, [carregar]);

  const patchMembro = useCallback((p: Partial<Membro>) => setMembro((m) => (m ? { ...m, ...p } : m)), []);

  const value = useMemo<Ctx>(
    () => ({
      status, user, membro, viewAs, setViewAs, entrar, sair, recarregar, patchMembro, erro,
      efetivo: viewAs || membro,
      leitura: !!viewAs,
      isDiretor: membro?.perfil === 'diretor',
    }),
    [status, user, membro, viewAs, entrar, sair, recarregar, patchMembro, erro],
  );
  return <C.Provider value={value}>{children}</C.Provider>;
}
