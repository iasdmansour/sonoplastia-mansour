import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Bell, BellRing, Check, GraduationCap, Megaphone, Pin, Repeat } from 'lucide-react';
import { db } from '../lib/firebase';
import { invalidar, useQuery } from '../lib/cache';
import { useAuth } from '../state/Auth';
import { useAcao } from '../state/acao';
import { useAvisos } from '../lib/hooks';
import { useNotifs } from '../lib/useNotifs';
import { fmtRelativo } from '../lib/time';
import { Badge, Empty, Loading, Tabs, Titulo } from '../components/ui';

const icone = (t: string) =>
  t.startsWith('aviso') ? <Megaphone size={18} /> : t === 'troca' ? <Repeat size={18} /> : t === 'curso_novo' || t === 'certificado' || t === 'prazo' ? <GraduationCap size={18} /> : <BellRing size={18} />;

export default function Avisos() {
  const [sp, setSp] = useSearchParams();
  const aba = sp.get('aba') === 'notificacoes' ? 'notificacoes' : 'avisos';
  const { efetivo } = useAuth();
  const email = efetivo!.email;
  const avisos = useAvisos();
  const notifs = useNotifs();
  const nav = useNavigate();
  const [run, busy] = useAcao();

  const lidos = useQuery<string[]>(
    avisos.data ? `leituras:${email}:${avisos.data.length}` : null,
    async () => {
      const exige = (avisos.data || []).filter((a) => a.exigeLeitura);
      const r = await Promise.all(exige.map((a) => getDoc(doc(db, 'avisos', a.id, 'leituras', email))));
      return exige.filter((_, i) => r[i].exists()).map((a) => a.id);
    },
  );

  useEffect(() => {
    if (aba === 'notificacoes') void notifs.marcarLidas();
  }, [aba, notifs.naoLidas]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="col">
      <Titulo>Avisos</Titulo>
      <Tabs
        valor={aba}
        onChange={(v) => setSp(v === 'avisos' ? {} : { aba: v })}
        opcoes={[{ id: 'avisos', nome: 'Mural' }, { id: 'notificacoes', nome: `Notificações${notifs.naoLidas ? ` (${notifs.naoLidas})` : ''}` }]}
      />

      {aba === 'avisos' ? (
        avisos.loading ? (
          <Loading linhas={3} />
        ) : !(avisos.data || []).length ? (
          <Empty icone={<Bell />} titulo="Nenhum aviso" />
        ) : (
          (avisos.data || []).map((a) => {
            const lido = lidos.data?.includes(a.id);
            return (
              <div key={a.id} className="card col gap-sm">
                <div className="row between wrap">
                  <h3 className="row">{a.fixado && <Pin size={16} />} {a.titulo}</h3>
                  <span className="mut xs">{fmtRelativo(a.criadoEm)}</span>
                </div>
                <div className="row wrap">
                  {a.importante && <Badge tom="warn">importante</Badge>}
                  {a.fixado && <Badge tom="info">fixado</Badge>}
                </div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{a.texto}</div>
                {a.exigeLeitura &&
                  (lido ? (
                    <Badge tom="ok"><Check size={13} /> Leitura confirmada</Badge>
                  ) : (
                    <button
                      className="btn sm primary"
                      style={{ alignSelf: 'flex-start' }}
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await setDoc(doc(db, 'avisos', a.id, 'leituras', email), { email, nome: efetivo!.nome, em: serverTimestamp() });
                          invalidar(`leituras:${email}`);
                          lidos.setData([...(lidos.data || []), a.id]);
                        }, 'Leitura confirmada.')
                      }
                    >
                      Li e entendi
                    </button>
                  ))}
              </div>
            );
          })
        )
      ) : notifs.loading ? (
        <Loading linhas={4} />
      ) : !notifs.lista.length ? (
        <Empty icone={<BellRing />} titulo="Nenhuma notificação ainda" />
      ) : (
        <div className="card pad0">
          <div className="list">
            {notifs.lista.map((n) => (
              <div key={n.id} className={`item ${n.url ? 'click' : ''}`} onClick={() => n.url && nav(n.url.replace(/^#/, ''))}>
                {icone(n.tipo)}
                <div className="grow">
                  <div className="t">{n.titulo}</div>
                  <div className="mut sm">{n.corpo}</div>
                </div>
                <span className="mut xs">{fmtRelativo(n.criadoEm)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
