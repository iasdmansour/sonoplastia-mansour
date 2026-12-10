import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { ConfigProvider } from './state/Config';
import { ToastProvider, useToast } from './state/Toast';
import { AuthProvider, useAuth } from './state/Auth';
import { PortaoInstalacao, PortaoNotificacoes, Splash, TelaSemAcesso } from './components/Gate';
import Layout from './components/Layout';
import { Loading } from './components/ui';
import Login from './pages/Login';
import { firebaseConfigurado } from './config/firebase.config';
import { ouvirPrimeiroPlano } from './lib/notify';
import { invalidar } from './lib/cache';

const Inicio = lazy(() => import('./pages/Inicio'));
const Escala = lazy(() => import('./pages/Escala'));
const Cursos = lazy(() => import('./pages/Cursos'));
const CursoView = lazy(() => import('./pages/CursoView'));
const AulaView = lazy(() => import('./pages/AulaView'));
const Avisos = lazy(() => import('./pages/Avisos'));
const Carteirinha = lazy(() => import('./pages/Carteirinha'));
const Pedidos = lazy(() => import('./pages/Pedidos'));
const Perfil = lazy(() => import('./pages/Perfil'));
const Painel = lazy(() => import('./pages/admin/Painel'));
const EscalaAdmin = lazy(() => import('./pages/admin/EscalaAdmin'));
const Membros = lazy(() => import('./pages/admin/Membros'));
const PedidosAdmin = lazy(() => import('./pages/admin/PedidosAdmin'));
const AvisosAdmin = lazy(() => import('./pages/admin/AvisosAdmin'));
const CursosAdmin = lazy(() => import('./pages/admin/CursosAdmin'));
const Estudio = lazy(() => import('./pages/admin/Estudio'));
const Certificados = lazy(() => import('./pages/admin/Certificados'));
const Relatorios = lazy(() => import('./pages/admin/Relatorios'));
const Config = lazy(() => import('./pages/admin/Config'));

function SoDiretor({ children }: { children: ReactNode }) {
  const { isDiretor, viewAs } = useAuth();
  return isDiretor && !viewAs ? <>{children}</> : <Navigate to="/" replace />;
}

function Rotas() {
  const nav = useNavigate();
  const toast = useToast();

  useEffect(() => {
    // clique em notificação com o app aberto: o service worker manda a rota
    const f = (e: MessageEvent) => {
      if (e.data?.tipo === 'navegar') {
        const u = String(e.data.url || '').replace(/^#/, '');
        if (u) nav(u.startsWith('/') ? u : `/${u}`);
      }
    };
    navigator.serviceWorker?.addEventListener('message', f);
    let off: (() => void) | undefined;
    void ouvirPrimeiroPlano((t, c) => {
      toast.info(c ? `${t}: ${c}` : t);
      invalidar('notifs');
    }).then((u) => (off = u));
    return () => {
      navigator.serviceWorker?.removeEventListener('message', f);
      off?.();
    };
  }, [nav, toast]);

  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Inicio />} />
          <Route path="escala" element={<Escala />} />
          <Route path="cursos" element={<Cursos />} />
          <Route path="cursos/:id" element={<CursoView />} />
          <Route path="cursos/:id/aula/:aulaId" element={<AulaView />} />
          <Route path="avisos" element={<Avisos />} />
          <Route path="carteirinha" element={<Carteirinha />} />
          <Route path="pedidos" element={<Pedidos />} />
          <Route path="perfil" element={<Perfil />} />
          <Route path="admin" element={<SoDiretor><Painel /></SoDiretor>} />
          <Route path="admin/escala" element={<SoDiretor><EscalaAdmin /></SoDiretor>} />
          <Route path="admin/membros" element={<SoDiretor><Membros /></SoDiretor>} />
          <Route path="admin/pedidos" element={<SoDiretor><PedidosAdmin /></SoDiretor>} />
          <Route path="admin/avisos" element={<SoDiretor><AvisosAdmin /></SoDiretor>} />
          <Route path="admin/cursos" element={<SoDiretor><CursosAdmin /></SoDiretor>} />
          <Route path="admin/cursos/:id" element={<SoDiretor><Estudio /></SoDiretor>} />
          <Route path="admin/certificados" element={<SoDiretor><Certificados /></SoDiretor>} />
          <Route path="admin/relatorios" element={<SoDiretor><Relatorios /></SoDiretor>} />
          <Route path="admin/config" element={<SoDiretor><Config /></SoDiretor>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

function Porteiro() {
  const { status } = useAuth();
  if (status === 'carregando') return <Splash><div className="spin lg" /></Splash>;
  if (status === 'deslogado') return <Login />;
  if (status !== 'ok') return <TelaSemAcesso tipo={status} />;
  return (
    <PortaoNotificacoes>
      <Rotas />
    </PortaoNotificacoes>
  );
}

function FaltaConfigurar() {
  return (
    <div className="splash">
      <div className="box card" style={{ textAlign: 'left' }}>
        <h2>Falta configurar o Firebase</h2>
        <p className="mut">
          Abra o arquivo <code>src/config/firebase.config.ts</code>, cole os dados do seu projeto Firebase (e a chave VAPID) e
          publique de novo. O passo a passo está no <code>LEIAME.md</code>.
        </p>
      </div>
    </div>
  );
}

export default function App() {
  if (!firebaseConfigurado()) return <FaltaConfigurar />;
  return (
    <HashRouter>
      <ConfigProvider>
        <ToastProvider>
          <PortaoInstalacao>
            <AuthProvider>
              <Porteiro />
            </AuthProvider>
          </PortaoInstalacao>
        </ToastProvider>
      </ConfigProvider>
    </HashRouter>
  );
}
