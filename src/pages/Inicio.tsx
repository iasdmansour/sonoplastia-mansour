import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CalendarDays, GraduationCap, IdCard, LayoutDashboard, Pin, Repeat } from 'lucide-react';
import { useAuth } from '../state/Auth';
import { useConfig } from '../state/Config';
import { useAvisos, useEscala, useMembros, primeiroNome } from '../lib/hooks';
import { servicosDe } from '../lib/escalaUtil';
import { addMeses, fmtDataLonga, fmtRelativo, mesAtual, parseData } from '../lib/time';
import { Badge, Banner, Sec } from '../components/ui';

export default function Inicio() {
  const { efetivo, isDiretor, viewAs } = useAuth();
  const { config } = useConfig();
  const mes = mesAtual();
  const e1 = useEscala(mes);
  const e2 = useEscala(addMeses(mes, 1));
  const { mapa } = useMembros();
  const avisos = useAvisos();

  const meus = useMemo(() => servicosDe(efetivo?.email || '', [e1.data, e2.data]).slice(0, 4), [e1.data, e2.data, efetivo?.email]);
  const prox = meus[0];
  const fn = (id: string) => config.funcoes.find((f) => f.id === id)?.nome || id;
  const nm = (e: string) => mapa.get(e)?.nome.split(' ')[0] || e;

  return (
    <div className="col gap-lg">
      <div>
        <h1>Olá, {primeiroNome(efetivo?.nome || '')}</h1>
        <div className="mut">
          {efetivo?.situacao === 'treinamento' ? 'Você está em treinamento na equipe.' : 'Que bom ter você na equipe de sonoplastia.'}
        </div>
      </div>

      {isDiretor && !viewAs && (
        <Link to="/admin" className="card row" style={{ color: 'inherit' }}>
          <LayoutDashboard /> <div className="grow"><b>Painel do diretor</b><div className="mut sm">Pedidos, escala e avisos</div></div>
        </Link>
      )}

      <div className="card accent">
        <div className="row between" style={{ marginBottom: 10 }}>
          <h3>Seu próximo serviço</h3>
          <Link to="/escala" className="sm">Ver escala</Link>
        </div>
        {prox ? (
          <div className="col gap-sm">
            <div style={{ fontSize: '1.25rem', fontWeight: 800 }}>{fmtDataLonga(prox.culto.data)}</div>
            <div className="row wrap">
              <Badge tom="info">{prox.culto.horario}</Badge>
              <Badge>{prox.culto.nome}</Badge>
              <Badge tom="ok">{fn(prox.funcaoId)}</Badge>
            </div>
            {prox.colegas.length > 0 && (
              <div className="mut sm">Com {prox.colegas.map((c) => `${nm(c.email)} (${fn(c.funcaoId)})`).join(', ')}</div>
            )}
            {prox.culto.obs && <div className="sm">{prox.culto.obs}</div>}
          </div>
        ) : (
          <div className="mut">
            {e1.loading ? 'Carregando…' : efetivo?.situacao === 'treinamento' ? 'Em treinamento você ainda não entra na escala.' : 'Você não está escalado nos próximos dias.'}
          </div>
        )}
        {meus.length > 1 && (
          <div className="col gap-sm" style={{ marginTop: 12 }}>
            {meus.slice(1).map((s) => (
              <div key={s.key} className="row sm" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                <CalendarDays size={16} /> {fmtDataLonga(s.culto.data)} · {s.culto.horario} · {fn(s.funcaoId)}
              </div>
            ))}
          </div>
        )}
      </div>

      {efetivo?.situacao === 'treinamento' && (
        <Banner tom="info" icone={<GraduationCap />}>
          Faça os cursos liberados para você em <Link to="/cursos">Cursos</Link>. Quando concluir, o diretor muda sua situação para ativo.
        </Banner>
      )}

      <div className="grid c3">
        <Link to="/cursos" className="card row" style={{ color: 'inherit' }}><GraduationCap /> <b>Cursos</b></Link>
        <Link to="/carteirinha" className="card row" style={{ color: 'inherit' }}><IdCard /> <b>Carteirinha</b></Link>
        <Link to="/pedidos" className="card row" style={{ color: 'inherit' }}><Repeat /> <b>Trocas e pedidos</b></Link>
      </div>

      <div>
        <Sec acao={<Link to="/avisos" className="sm">Ver todos</Link>}>Avisos</Sec>
        <div className="card pad0">
          <div className="list">
            {(avisos.data || []).slice(0, 3).map((a) => (
              <div key={a.id} className="item">
                {a.fixado ? <Pin size={18} /> : <Bell size={18} />}
                <div className="grow">
                  <div className="t">{a.titulo} {a.importante && <Badge tom="warn">importante</Badge>}</div>
                  <div className="mut sm" style={{ whiteSpace: 'pre-wrap' }}>{a.texto.length > 140 ? a.texto.slice(0, 140) + '…' : a.texto}</div>
                </div>
                <span className="mut xs">{fmtRelativo(a.criadoEm)}</span>
              </div>
            ))}
            {!avisos.loading && !(avisos.data || []).length && <div className="empty">Nenhum aviso por enquanto.</div>}
          </div>
        </div>
      </div>
      <div className="mut xs center">{parseData(mes).y}</div>
    </div>
  );
}
