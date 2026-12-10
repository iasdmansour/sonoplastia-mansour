import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { firebaseConfig } from '../config/firebase.config';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

/**
 * Cache offline persistente: o app abre sem internet e sincroniza ao reconectar.
 * Importante para o plano Spark: leituras repetidas saem do cache do aparelho.
 */
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
