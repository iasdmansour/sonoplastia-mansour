import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Cache de consultas em memória (por sessão).
 * Objetivo: NÃO sobrecarregar o plano Spark. Nada de "tempo real" ao vivo:
 * os dados são buscados uma vez, reaproveitados por alguns minutos e
 * atualizados ao reabrir o app / puxar para atualizar / depois de uma gravação.
 */
interface Entry {
  t: number;
  v: unknown;
  p?: Promise<unknown>;
}
const store = new Map<string, Entry>();
type Listener = (prefix: string) => void;
const listeners = new Set<Listener>();

export function invalidar(prefix = '') {
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k);
  listeners.forEach((l) => l(prefix));
}

export function limparCache() {
  store.clear();
}

export interface QueryState<T> {
  data: T | undefined;
  loading: boolean;
  error: unknown;
  reload: () => void;
  setData: (v: T) => void;
}

export function useQuery<T>(key: string | null, fn: () => Promise<T>, ttl = 3 * 60_000): QueryState<T> {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const [, force] = useState(0);
  const [state, setState] = useState<{ data?: T; loading: boolean; error?: unknown }>(() => {
    const e = key ? store.get(key) : undefined;
    return { data: e?.v as T | undefined, loading: !e };
  });

  const run = useCallback(
    async (k: string, forcar: boolean) => {
      const e = store.get(k);
      if (e && !forcar && Date.now() - e.t < ttl) {
        setState({ data: e.v as T, loading: false });
        return;
      }
      if (e?.p) {
        try {
          const v = (await e.p) as T;
          setState({ data: v, loading: false });
        } catch (err) {
          setState((s) => ({ ...s, loading: false, error: err }));
        }
        return;
      }
      setState((s) => ({ ...s, loading: s.data === undefined }));
      const p = fnRef.current();
      store.set(k, { t: e?.t ?? 0, v: e?.v, p });
      try {
        const v = await p;
        store.set(k, { t: Date.now(), v });
        setState({ data: v, loading: false });
      } catch (err) {
        const old = store.get(k);
        if (old) store.set(k, { t: old.t, v: old.v });
        setState((s) => ({ data: s.data ?? (old?.v as T | undefined), loading: false, error: err }));
      }
    },
    [ttl],
  );

  useEffect(() => {
    if (!key) {
      setState({ loading: false });
      return;
    }
    void run(key, false);
    const onInv: Listener = (prefix) => {
      if (key.startsWith(prefix)) void run(key, true);
    };
    listeners.add(onInv);
    const onVis = () => {
      if (document.visibilityState === 'visible') void run(key, false);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      listeners.delete(onInv);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [key, run]);

  return {
    data: state.data,
    loading: state.loading,
    error: state.error,
    reload: () => key && void run(key, true),
    setData: (v: T) => {
      if (key) store.set(key, { t: Date.now(), v });
      setState({ data: v, loading: false });
      force((n) => n + 1);
    },
  };
}
