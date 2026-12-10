import { useNavigate } from 'react-router-dom';
import { Award, BookOpen, Clock, Lock } from 'lucide-react';
import { useAuth } from '../state/Auth';
import { useQuery } from '../lib/cache';
import { cursoAberto, concluido, faltaPrerequisito, listarMeusCursos, percentual, prazoVencido, type CursoDoMembro } from '../lib/cursos';
import { fmtDataBR } from '../lib/time';
import { Badge, Empty, Loading, Titulo } from '../components/ui';

export default function Cursos() {
  const { efetivo } = useAuth();
  const email = efetivo!.email;
  const q = useQuery<CursoDoMembro[]>(`cursos:${email}`, () => listarMeusCursos(email), 5 * 60_000);
  const nav = useNavigate();
  const todos = q.data || [];

  return (
    <div className="col">
      <Titulo>Cursos</Titulo>
      {q.loading ? (
        <Loading linhas={3} />
      ) : !todos.length ? (
        <Empty icone={<BookOpen />} titulo="Nenhum curso liberado para você">Quando o diretor liberar um curso, você recebe um aviso.</Empty>
      ) : (
        <div className="grid c2">
          {todos.map(({ curso: c, prog }) => {
            const falta = faltaPrerequisito(c, todos);
            const aberto = cursoAberto(c);
            const bloqueado = !aberto || falta.length > 0;
            const pct = concluido(prog) ? 100 : percentual(c, prog);
            return (
              <div key={c.id} className={`card curso-card ${bloqueado ? 'trancado' : ''}`} onClick={() => !bloqueado && nav(`/cursos/${c.id}`)}>
                <div className="capa" style={c.capaUrl ? { backgroundImage: `url("${c.capaUrl.replace(/"/g, '%22')}")` } : undefined}>
                  {!c.capaUrl && (bloqueado ? <Lock size={36} /> : <BookOpen size={36} />)}
                </div>
                <div className="corpo">
                  <h3>{c.titulo}</h3>
                  <div className="row wrap">
                    {c.obrigatorio && <Badge tom="warn">Obrigatório</Badge>}
                    {concluido(prog) && <Badge tom="ok">Concluído</Badge>}
                    {prog?.status === 'reprovado' && <Badge tom="err">Reprovado</Badge>}
                    {prog?.certificadoCodigo && <Badge tom="info"><Award size={13} /> Certificado</Badge>}
                    {prog?.certificadoPendente && !prog.certificadoCodigo && <Badge>Certificado em análise</Badge>}
                    {c.prazo && !concluido(prog) && <Badge tom={prazoVencido(c) ? 'err' : undefined}><Clock size={13} /> até {fmtDataBR(c.prazo)}</Badge>}
                  </div>
                  {!aberto && <div className="mut sm">Abre em {c.abreEm?.replace('T', ' às ')}</div>}
                  {aberto && falta.length > 0 && <div className="mut sm">Antes, conclua: {falta.join(', ')}</div>}
                  {!bloqueado && (
                    <>
                      <div className="progress"><i style={{ width: `${pct}%` }} /></div>
                      <div className="mut xs">{pct}% concluído</div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
