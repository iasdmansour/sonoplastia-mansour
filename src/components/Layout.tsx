import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Award, BarChart3, Bell, BookOpen, CalendarCog, CalendarDays, Eye, GraduationCap, Home, IdCard, Inbox, LayoutDashboard,
  LogOut, Megaphone, Menu, Repeat, Settings, User, Users,
} from 'lucide-react';
import { useAuth } from '../state/Auth';
import { usePublico } from '../state/Config';
import { useNotifs } from '../lib/useNotifs';
import { EqLogo, Modal } from './ui';

type Item = { to: string; nome: string; icon: typeof Home; end?: boolean };

const MEU: Item[] = [
  { to: '/', nome: 'Início', icon: Home, end: true },
  { to: '/escala', nome: 'Escala', icon: CalendarDays },
  { to: '/cursos', nome: 'Cursos', icon: GraduationCap },
  { to: '/carteirinha', nome: 'Carteirinha', icon: IdCard },
  { to: '/avisos', nome: 'Avisos', icon: Bell },
  { to: '/pedidos', nome: 'Trocas e pedidos', icon: Repeat },
  { to: '/perfil', nome: 'Meu perfil', icon: User },
];
const ADMIN: Item[] = [
  { to: '/admin', nome: 'Painel', icon: LayoutDashboard, end: true },
  { to: '/admin/escala', nome: 'Gerar escala', icon: CalendarCog },
  { to: '/admin/membros', nome: 'Membros', icon: Users },
  { to: '/admin/pedidos', nome: 'Pedidos e trocas', icon: Inbox },
  { to: '/admin/avisos', nome: 'Avisos', icon: Megaphone },
  { to: '/admin/cursos', nome: 'Cursos', icon: BookOpen },
  { to: '/admin/certificados', nome: 'Provas e certificados', icon: Award },
  { to: '/admin/relatorios', nome: 'Relatórios', icon: BarChart3 },
  { to: '/admin/config', nome: 'Configurações', icon: Settings },
];

const link = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '');

export default function Layout() {
  const { efetivo, isDiretor, sair, viewAs, setViewAs } = useAuth();
  const { publico } = usePublico();
  const { naoLidas } = useNotifs();
  const nav = useNavigate();
  const [mais, setMais] = useState(false);
  const modoAdmin = isDiretor && efetivo?.perfil === 'diretor';

  const mobile: Item[] = modoAdmin
    ? [ADMIN[0], ADMIN[1], ADMIN[3], ADMIN[4]]
    : [MEU[0], MEU[1], MEU[2], MEU[3], MEU[6]];

  return (
    <>
      {viewAs && (
        <div className="viewas">
          <Eye size={18} /> Visualizando como {viewAs.nome} (somente leitura)
          <button className="btn sm" onClick={() => { setViewAs(null); nav('/admin/membros'); }}>Sair do modo</button>
        </div>
      )}
      <div className="shell">
        <aside className="sidebar">
          <div className="row" style={{ padding: '4px 10px 12px' }}>
            {publico.logo ? <img src={publico.logo} alt="" width={34} height={34} style={{ borderRadius: 10 }} /> : <EqLogo />}
            <div>
              <div style={{ fontWeight: 800 }}>{publico.nomeApp}</div>
              <div className="mut xs">{publico.nomeIgreja}</div>
            </div>
          </div>
          <div className="grp">Minha área</div>
          {MEU.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.end} className={link}>
              <i.icon size={19} /> {i.nome}
              {i.to === '/avisos' && naoLidas > 0 && <span className="badge err" style={{ marginLeft: 'auto' }}>{naoLidas}</span>}
            </NavLink>
          ))}
          {modoAdmin && (
            <>
              <div className="grp">Administração</div>
              {ADMIN.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.end} className={link}><i.icon size={19} /> {i.nome}</NavLink>
              ))}
            </>
          )}
          <div style={{ flex: 1 }} />
          <button className="btn ghost" onClick={() => void sair()}><LogOut size={18} /> Sair</button>
        </aside>

        <main className={`main ${window.location.hash.includes('/admin/cursos/') ? 'wide' : ''}`}>
          <div className="topbar">
            <div className="row grow" style={{ minWidth: 0 }}>
              {publico.logo ? <img src={publico.logo} alt="" width={30} height={30} style={{ borderRadius: 8 }} /> : <EqLogo />}
              <span className="title" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{publico.nomeApp}</span>
            </div>
            <button className="btn ghost icon pill-notif" aria-label="Notificações" onClick={() => nav('/avisos?aba=notificacoes')}>
              <Bell size={20} />
              {naoLidas > 0 && <span className="dot" />}
            </button>
          </div>
          <Outlet />
        </main>

        <nav className="bottomnav">
          {mobile.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.end} className={link}>
              <i.icon size={22} />
              {i.nome === 'Pedidos e trocas' ? 'Pedidos' : i.nome === 'Meu perfil' ? 'Perfil' : i.nome === 'Gerar escala' ? 'Escala' : i.nome}
            </NavLink>
          ))}
          {modoAdmin && <button onClick={() => setMais(true)}><Menu size={22} />Mais</button>}
        </nav>
      </div>

      {mais && (
        <Modal titulo="Menu" onClose={() => setMais(false)}>
          <div className="list">
            {[...ADMIN.slice(2).filter((i) => !mobile.includes(i)), ...MEU].map((i) => (
              <div key={i.to} className="item click" onClick={() => { setMais(false); nav(i.to); }}>
                <i.icon size={20} /> <span className="t">{i.nome}</span>
              </div>
            ))}
            <div className="item click" onClick={() => void sair()}><LogOut size={20} /> <span className="t">Sair</span></div>
          </div>
        </Modal>
      )}
    </>
  );
}
