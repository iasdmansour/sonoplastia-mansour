import { useNavigate, useParams } from 'react-router-dom';
import { Award, Check, Circle, FileText, Headphones, Image as Img, Lock, PlayCircle, ScrollText } from 'lucide-react';
import { useAuth } from '../state/Auth';
import { useQuery } from '../lib/cache';
import { aulaLiberada, carregarCurso, concluido, percentual, prazoVencido, todasAulas } from '../lib/cursos';
import { fmtDataBR } from '../lib/time';
import { Badge, Banner, Empty, Loading, Titulo } from '../components/ui';
import CertificadoBotao from '../components/CertificadoBotao';
import type { AulaTipo, Curso, Progresso } from '../types';

export const iconeAula = (t: AulaTipo) =>
  t === 'video' ? <PlayCircle size={18} /> : t === 'audio' ? <Headphones size={18} /> : t === 'imagem' ? <Img size={18} /> : t === 'pdf' ? <FileText size={18} /> : t === 'prova' ? <ScrollText size={18} /> : <FileText size={18} />;

export default function CursoView() {
  const { id = '' } = useParams();
  const { efetivo } = useAuth();
  const email = efetivo!.email;
  const nav = useNavigate();
  const q = useQuery<{ curso: Curso | null; prog?: Progresso }>(`curso:${id}:${email}`, () => carregarCurso(id, email), 2 * 60_000);

  if (q.loading) return <Loading linhas={3} />;
  const curso = q.data?.curso;
  const prog = q.data?.prog;
  if (!curso || curso.status !== 'publicado') return <Empty titulo="Curso não encontrado ou sem acesso" />;
  const pct = concluido(prog) ? 100 : percentual(curso, prog);
  const total = todasAulas(curso).length;

  return (
    <div className="col">
      <Titulo sub={curso.cargaHoraria ? `Carga horária: ${curso.cargaHoraria} h` : undefined}>{curso.titulo}</Titulo>
      {curso.descricao && <p style={{ whiteSpace: 'pre-wrap' }}>{curso.descricao}</p>}
      <div className="row wrap">
        {curso.obrigatorio && <Badge tom="warn">Obrigatório</Badge>}
        {curso.prazo && !concluido(prog) && <Badge tom={prazoVencido(curso) ? 'err' : undefined}>Prazo: {fmtDataBR(curso.prazo)}</Badge>}
        {concluido(prog) && <Badge tom="ok">Concluído{prog?.notaFinal !== undefined ? ` · nota ${prog.notaFinal}` : ''}</Badge>}
        {prog?.status === 'reprovado' && <Badge tom="err">Reprovado</Badge>}
      </div>
      <div><div className="progress"><i style={{ width: `${pct}%` }} /></div><div className="mut xs" style={{ marginTop: 4 }}>{pct}% · {prog?.aulas.length ?? 0} de {total} aulas</div></div>

      {curso.exigeRefazerVersao && (prog?.aulas.length ?? 0) === 0 && (
        <Banner tom="info">Este curso foi atualizado e o diretor pediu que todos refaçam.</Banner>
      )}

      {prog?.certificadoCodigo ? (
        <div className="card col gap-sm">
          <h3 className="row"><Award size={20} /> Seu certificado</h3>
          <div className="mut sm">Código: <b>{prog.certificadoCodigo}</b></div>
          <CertificadoBotao codigo={prog.certificadoCodigo} />
        </div>
      ) : prog?.certificadoPendente ? (
        <Banner tom="info" icone={<Award />}>Você concluiu o curso! O diretor vai liberar o certificado em breve.</Banner>
      ) : null}

      <div className="card pad0 aula-lista">
        {curso.modulos.map((m) => (
          <div key={m.id}>
            <div className="mod-t">{m.titulo}</div>
            <div className="list">
              {m.aulas.map((a) => {
                const feita = !!prog?.aulas.includes(a.id);
                const lib = aulaLiberada(curso, prog, a.id);
                const nota = prog?.notas[a.id];
                return (
                  <div key={a.id} className={`item ${lib ? 'click' : 'trancada'} ${feita ? 'feita' : ''}`} onClick={() => lib && nav(`/cursos/${curso.id}/aula/${a.id}`)}>
                    {feita ? <Check size={18} className="ok" /> : lib ? <Circle size={18} /> : <Lock size={18} />}
                    {iconeAula(a.tipo)}
                    <div className="grow">{a.titulo}</div>
                    {nota && <Badge tom={nota.pendente ? undefined : nota.aprovado ? 'ok' : 'err'}>{nota.pendente ? 'em correção' : `${nota.nota}`}</Badge>}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {!total && <div className="pad" style={{ padding: 16 }}>Este curso ainda não tem aulas.</div>}
      </div>
    </div>
  );
}
