import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { PUBLICO_PADRAO, lerConfigPublico, lerConfig, lerImagens } from '../lib/data';
import { useQuery, invalidar } from '../lib/cache';
import type { ConfigIgreja, ConfigImagens, ConfigPublico } from '../types';
import { CONFIG_PADRAO } from '../lib/data';

interface Ctx {
  publico: ConfigPublico;
  carregado: boolean;
  recarregarPublico: () => Promise<void>;
}
const C = createContext<Ctx>({ publico: PUBLICO_PADRAO, carregado: false, recarregarPublico: async () => {} });
export const usePublico = () => useContext(C);

function luminancia(hex: string) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function aplicarCor(cor: string) {
  const r = document.documentElement.style;
  r.setProperty('--accent', cor);
  r.setProperty('--accent-fg', luminancia(cor) > 0.45 ? '#0b0e14' : '#ffffff');
}

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [publico, setPublico] = useState<ConfigPublico>(PUBLICO_PADRAO);
  const [carregado, setCarregado] = useState(false);

  const recarregarPublico = useCallback(async () => {
    const p = await lerConfigPublico();
    setPublico(p);
    aplicarCor(p.corPrincipal);
    document.title = p.nomeApp;
    setCarregado(true);
  }, []);

  useEffect(() => {
    void recarregarPublico();
  }, [recarregarPublico]);

  return <C.Provider value={{ publico, carregado, recarregarPublico }}>{children}</C.Provider>;
}

/** Configurações operacionais (horários, regras, funções). Só para quem está logado. */
export function useConfig() {
  const q = useQuery<ConfigIgreja>('config', lerConfig, 10 * 60_000);
  return { config: q.data ?? CONFIG_PADRAO, loading: q.loading, reload: () => { invalidar('config'); } };
}

export function useImagens() {
  const q = useQuery<ConfigImagens>('config-imagens', lerImagens, 30 * 60_000);
  return q.data ?? {};
}
