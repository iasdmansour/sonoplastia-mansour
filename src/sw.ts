/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';
import { firebaseConfig } from './config/firebase.config';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<string | { url: string; revision: string | null }> };

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

/* ----- Notificações push (FCM) -----
 * As mensagens chegam só com "data" (sem "notification") para o app controlar
 * a exibição e evitar notificação duplicada. Funciona com o app fechado e o
 * aparelho recebe assim que voltar a ter internet.
 */
try {
  const app = initializeApp(firebaseConfig);
  const messaging = getMessaging(app);
  onBackgroundMessage(messaging, (payload) => {
    const d = (payload.data || {}) as Record<string, string>;
    const titulo = d.titulo || payload.notification?.title || 'Sonoplastia';
    const corpo = d.corpo || payload.notification?.body || '';
    return self.registration.showNotification(titulo, {
      body: corpo,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: d.tag || d.tipo || 'sonoplastia',
      data: { url: d.url || '' },
    });
  });
} catch (e) {
  // sem configuração do Firebase ainda: o app funciona, só não recebe push
  console.warn('FCM indisponível no service worker', e);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url: string = (event.notification.data && event.notification.data.url) || '';
  event.waitUntil(
    (async () => {
      const lista = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of lista) {
        if ('focus' in c) {
          c.postMessage({ tipo: 'navegar', url });
          return c.focus();
        }
      }
      // o app usa rotas com # (compatível com o GitHub Pages)
      const rota = url ? `#${url.startsWith('/') ? url : `/${url}`}` : '';
      return self.clients.openWindow(new URL(rota, self.registration.scope).href);
    })(),
  );
});
