import { useCallback, useState } from 'react';
import { msgErro, useToast } from './Toast';
import { useAuth } from './Auth';

/**
 * Executa uma gravação com tratamento de erro, aviso e bloqueio no modo
 * "ver como membro" (somente leitura).
 */
export function useAcao() {
  const toast = useToast();
  const { leitura } = useAuth();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (fn: () => Promise<unknown>, okMsg?: string): Promise<boolean> => {
      if (leitura) {
        toast.info('Modo visualização: nada foi alterado.');
        return false;
      }
      setBusy(true);
      try {
        await fn();
        if (okMsg) toast.ok(okMsg);
        return true;
      } catch (e) {
        console.warn(e);
        toast.erro(msgErro(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [leitura, toast],
  );
  return [run, busy] as const;
}
