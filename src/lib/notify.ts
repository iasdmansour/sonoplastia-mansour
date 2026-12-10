import { addDoc, collection, doc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import { app, db } from './firebase';
import { vapidKey } from '../config/firebase.config';
import { appConfig } from '../config/app.config';

export interface TipoNotif {
  id: string;
  nome: string;
  obrigatoria: boolean;
}

/** Tipos de notificação. As obrigatórias o membro não consegue desligar. */
export const TIPOS_NOTIF: TipoNotif[] = [
  { id: 'lembrete', nome: 'Lembretes do seu dia de serviço (véspera e horas antes)', obrigatoria: true },
  { id: 'escala_nova', nome: 'Escala nova publicada', obrigatoria: true },
  { id: 'escala_editada', nome: 'Alterações na sua escala', obrigatoria: true },
  { id: 'aviso_importante', nome: 'Avisos importantes do diretor', obrigatoria: true },
  { id: 'aviso', nome: 'Avisos comuns do diretor', obrigatoria: false },
  { id: 'troca', nome: 'Pedidos e respostas de troca de escala', obrigatoria: false },
  { id: 'pedido', nome: 'Respostas aos seus pedidos', obrigatoria: false },
  { id: 'curso_novo', nome: 'Curso novo disponível', obrigatoria: false },
  { id: 'prazo', nome: 'Prazos de cursos e provas', obrigatoria: false },
  { id: 'certificado', nome: 'Certificado emitido', obrigatoria: false },
  { id: 'membro_novo', nome: 'Membro novo na equipe', obrigatoria: false },
  { id: 'conta', nome: 'Avisos sobre a sua conta (situação, foto)', obrigatoria: true },
  { id: 'admin', nome: 'Alertas do diretor (pedidos, problemas, aprovações)', obrigatoria: false },
];

export interface NovaNotif {
  para: string[];
  tipo: string;
  titulo: string;
  corpo: string;
  url?: string;
  prioridade?: 'normal' | 'importante';
  enviarApos?: Date;
  de?: string;
}

/**
 * Coloca uma notificação na fila. Quem envia de fato o push é o agendador
 * gratuito do GitHub (worker/notificar.mjs), a cada ~5 minutos.
 * Se o diretor configurou o "disparo imediato", o envio sai em ~1 minuto.
 */
export async function enviarNotificacao(n: NovaNotif) {
  const para = [...new Set(n.para.map((e) => e.toLowerCase()))];
  if (!para.length) return;
  await addDoc(collection(db, 'notificacoes'), {
    para,
    tipo: n.tipo,
    titulo: n.titulo,
    corpo: n.corpo,
    url: n.url || '',
    prioridade: n.prioridade || 'normal',
    enviada: false,
    de: n.de || '',
    criadoEm: serverTimestamp(),
    ...(n.enviarApos ? { enviarApos: Timestamp.fromDate(n.enviarApos) } : {}),
  });
  if (!n.enviarApos || n.enviarApos.getTime() <= Date.now() + 60_000) void dispararWorker();
}

let ultimoDisparo = 0;
export async function dispararWorker(): Promise<boolean> {
  const tk = localStorage.getItem('gh_dispatch_token');
  if (!tk || Date.now() - ultimoDisparo < 20_000) return false;
  ultimoDisparo = Date.now();
  try {
    const r = await fetch(
      `https://api.github.com/repos/${appConfig.repositorioGithub}/actions/workflows/${appConfig.workflowNotificar}/dispatches`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tk}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({ ref: appConfig.branchGithub }),
      },
    );
    return r.status === 204;
  } catch {
    return false;
  }
}

/* ---------- registro do aparelho para push ---------- */

export type EstadoPush = 'ok' | 'pendente' | 'negado' | 'indisponivel';

export async function pushSuportado(): Promise<boolean> {
  try {
    return 'Notification' in window && 'serviceWorker' in navigator && (await isSupported());
  } catch {
    return false;
  }
}

export function permissaoAtual(): NotificationPermission | 'indisponivel' {
  return 'Notification' in window ? Notification.permission : 'indisponivel';
}

function plataforma(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

/** Pede permissão (se precisar), gera o token FCM e guarda no Firestore. */
export async function registrarPush(email: string, pedir: boolean): Promise<EstadoPush> {
  if (!(await pushSuportado())) return 'indisponivel';
  if (Notification.permission === 'default' && pedir) await Notification.requestPermission();
  if (Notification.permission === 'denied') return 'negado';
  if (Notification.permission !== 'granted') return 'pendente';
  try {
    const reg = await navigator.serviceWorker.ready;
    const messaging = getMessaging(app);
    const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: reg });
    if (!token) return 'pendente';
    const chave = `push_${email}`;
    const antes = localStorage.getItem(chave);
    const agora = Date.now();
    // grava no máximo 1x por semana (poupa escritas do plano Spark), ou quando o token muda
    if (!antes || !antes.startsWith(token.slice(-12)) || agora - Number(antes.split('|')[1] || 0) > 7 * 86400000) {
      await setDoc(
        doc(db, 'dispositivos', email),
        { tokens: { [token.slice(-24)]: { t: token, p: plataforma(), em: serverTimestamp() } }, atualizado: serverTimestamp() },
        { merge: true },
      );
      localStorage.setItem(chave, `${token.slice(-12)}|${agora}`);
    }
    return 'ok';
  } catch (e) {
    console.warn('Falha ao registrar push', e);
    return 'pendente';
  }
}

/** Mostra avisos que chegam com o app aberto. */
export async function ouvirPrimeiroPlano(cb: (t: string, c: string, url?: string) => void) {
  if (!(await pushSuportado())) return () => {};
  return onMessage(getMessaging(app), (p) => {
    const d = p.data || {};
    cb(d.titulo || p.notification?.title || 'Notificação', d.corpo || p.notification?.body || '', d.url);
  });
}
