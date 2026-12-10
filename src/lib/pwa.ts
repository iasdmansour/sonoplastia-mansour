import { useEffect, useState } from 'react';

interface BIPEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BIPEvent | null = null;
const subs = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BIPEvent;
    subs.forEach((f) => f());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    subs.forEach((f) => f());
  });
}

export const ehIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const ehAndroid = () => /Android/i.test(navigator.userAgent);
export const ehMobile = () => ehIOS() || ehAndroid();

export const estaInstalado = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: fullscreen)').matches ||
  window.matchMedia('(display-mode: minimal-ui)').matches ||
  (navigator as unknown as { standalone?: boolean }).standalone === true;

export function useInstalacao() {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  }, []);
  return {
    instalado: estaInstalado(),
    mobile: ehMobile(),
    ios: ehIOS(),
    android: ehAndroid(),
    podePedir: !!deferred,
    async instalar() {
      if (!deferred) return false;
      await deferred.prompt();
      const r = await deferred.userChoice;
      deferred = null;
      subs.forEach((f) => f());
      return r.outcome === 'accepted';
    },
  };
}

export const emDesenvolvimento = import.meta.env.DEV;

/** Telas de criação de curso só abrem em computador. */
export const ehTelaGrande = () => window.matchMedia('(min-width: 1000px)').matches && !ehMobile();
