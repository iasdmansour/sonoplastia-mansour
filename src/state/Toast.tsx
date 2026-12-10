import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal } from '../components/ui';

interface T {
  id: number;
  tipo: 'ok' | 'err' | 'info';
  msg: string;
}
interface ToastApi {
  ok: (m: string) => void;
  erro: (m: string) => void;
  info: (m: string) => void;
  confirmar: (msg: string, opts?: { titulo?: string; ok?: string; perigo?: boolean }) => Promise<boolean>;
}
const Ctx = createContext<ToastApi>(null as unknown as ToastApi);
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<T[]>([]);
  const seq = useRef(0);
  const [conf, setConf] = useState<null | { msg: string; titulo?: string; ok?: string; perigo?: boolean; res: (v: boolean) => void }>(null);

  const push = useCallback((tipo: T['tipo'], msg: string) => {
    const id = ++seq.current;
    setList((l) => [...l, { id, tipo, msg }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), tipo === 'err' ? 6000 : 3200);
  }, []);

  const api: ToastApi = {
    ok: (m) => push('ok', m),
    erro: (m) => push('err', m),
    info: (m) => push('info', m),
    confirmar: (msg, opts) => new Promise((res) => setConf({ msg, ...opts, res })),
  };

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`toast ${t.tipo}`}>{t.msg}</div>
        ))}
      </div>
      {conf && (
        <Modal
          titulo={conf.titulo || 'Confirmar'}
          onClose={() => {
            conf.res(false);
            setConf(null);
          }}
          rodape={
            <>
              <button className="btn ghost" onClick={() => { conf.res(false); setConf(null); }}>Cancelar</button>
              <button className={`btn ${conf.perigo ? 'danger' : 'primary'}`} onClick={() => { conf.res(true); setConf(null); }}>
                {conf.ok || 'Confirmar'}
              </button>
            </>
          }
        >
          <p>{conf.msg}</p>
        </Modal>
      )}
    </Ctx.Provider>
  );
}

export function msgErro(e: unknown): string {
  const err = e as { code?: string; message?: string };
  const c = err?.code || '';
  if (c.includes('permission-denied')) return 'Sem permissão para essa ação.';
  if (c.includes('unavailable') || c.includes('network')) return 'Sem conexão. Tente de novo quando estiver online.';
  if (c.includes('resource-exhausted')) return 'Limite diário do Firebase (plano Spark) atingido. Tente amanhã.';
  return err?.message || 'Algo deu errado.';
}
