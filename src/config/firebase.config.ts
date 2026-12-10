/**
 * ============================================================================
 *  CONFIGURAÇÃO DO FIREBASE  (preencha aqui)
 * ============================================================================
 *  Onde achar: Console do Firebase > Configurações do projeto (engrenagem)
 *  > Geral > "Seus apps" > App da Web > "Configuração do SDK".
 *
 *  Estes valores NÃO são segredos: o Firebase foi feito para eles ficarem
 *  no site. Quem protege os dados são as regras do Firestore
 *  (arquivo firebase/firestore.rules).
 *
 *  Enquanto estiverem comentados / com "COLE_AQUI", o app mostra uma tela
 *  avisando que falta configurar.
 * ============================================================================
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyBW-hLq5MItswfiPwu-iRaaTJeQkFZphrA',
  authDomain: 'sonoplastia-mansour.firebaseapp.com',
  projectId: 'sonoplastia-mansour',
  storageBucket: 'sonoplastia-mansour.firebasestorage.app', // não é usado (plano Spark)
  messagingSenderId: '740856080057',
  appId: '1:740856080057:web:0ea151b4b07f4260659d68',
};

/**
 * Chave pública (VAPID) das notificações push.
 * Console do Firebase > Configurações do projeto > Cloud Messaging
 * > "Configuração da Web" > "Pares de chaves" > Gerar par de chaves.
 * (também não é segredo)
 */
export const vapidKey = 'BL4ldKCA6ohhGoTUkhfVwi1yjMVqZ5I64dcivtzU2K8toSxNY8m_GkzmxMscEC69AypmajneiJePKiOQCU2MZF4';

export const firebaseConfigurado = () =>
  [firebaseConfig.apiKey, firebaseConfig.projectId, firebaseConfig.appId, vapidKey].every(
    (v) => v && !v.includes('COLE_AQUI'),
  );
