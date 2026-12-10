import { useMemo, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, getDocs, query, updateDoc, where } from 'firebase/firestore';
import { Award, Ban, Copy, RotateCcw, Search } from 'lucide-react';
import { db } from '../../lib/firebase';
import { invalidar, useQuery } from '../../lib/cache';
import { useAuth } from '../../state/Auth';
import { usePublico } from '../../state/Config';
import { useAcao } from '../../state/acao';
import { useToast } from '../../state/Toast';
import { useMembros } from '../../lib/hooks';
import { emitirCertificado, revogarCertificado, urlValidacao } from '../../lib/certificados';
import { concluido, idMatricula, lerAula, lerCurso, percentual, salvarProgresso, todasAulas } from '../../lib/cursos';
import { notaDeItens } from '../../lib/grade';
import { enviarNotificacao } from '../../lib/notify';
import { auditar } from '../../lib/audit';
import { fmtDataBR } from '../../lib/time';
import { Badge, Empty, Field, Loading, Modal, Tabs, Titulo } from '../../components/ui';
import CertificadoBotao from '../../components/CertificadoBotao';
import type { Certificado, Curso, Progresso, Tentativa } from '../../types';

export default function Certificados() {
  const [aba, setAba] = useState<'corrigir' | 'liberar' | 'emitidos' | 'progresso'>('corrigir');
  const pend = useQuery<Tentativa[]>('adm:tentativas', async () => {
    const s = await getDocs(query(collection(db, 'tentativas'), where('status', '==', 'pendente')));
    return s.docs.map((d) => ({ ...(d.data() as Tentativa), id: d.id }));
  }, 60_000);
  const lib = useQuery<Progresso[]>('adm:liberar', async () => {
    const s = await getDocs(query(collection(db, 'progresso'), where('certificadoPendente', '==', true)));
    return s.docs.map((d) => ({ ...(d.data() as Progresso), id: d.id })).filter((p) => !p.certificadoCodigo);
  }, 60_000);
  const n = (x?: unknown[]) => (x?.length ? ` (${x.length})` : '');
  return (
    <div className="col">
      <Titulo>Provas e certificados</Titulo>
      <Tabs valor={aba} onChange={setAba} opcoes={[
        { id: 'corrigir', nome: `Provas a corrigir${n(pend.data)}` }, { id: 'liberar', nome: `A liberar${n(lib.data)}` },
        { id: 'emitidos', nome: 'Emitidos' }, { id: 'progresso', nome: 'Progresso dos alunos' },
      ]} />
      {aba === 'corrigir' && <Corrigir q={pend} />}
      {aba === 'liberar' && <Liberar q={lib} />}
      {aba === 'emitidos' && <Emitidos />}
      {aba === 'progresso' && <ProgressoAlunos />}
    </div>
  );
}

/* ---------- correção ---------- */

function Corrigir({ q }: { q: ReturnType<typeof useQuery<Tentativa[]>> }) {
  const [aberta, setAberta] = useState<Tentativa | null>(null);
  if (q.loading) return <Loading linhas={2} />;
  if (!(q.data || []).length) return <Empty icone={<Award />} titulo="Nenhuma prova esperando correção" />;
  return (
    <>
      {(q.data || []).map((t) => (
        <div key={t.id} className="card row between wrap">
          <div><b>{t.nome}</b><div className="mut sm">{t.questoes.filter((x) => x.tipo === 'dissertativa').length} questão(ões) dissertativa(s)</div></div>
          <button className="btn primary sm" onClick={() => setAberta(t)}>Corrigir</button>
        </div>
      ))}
      {aberta && <CorrigirModal t={aberta} onClose={() => setAberta(null)} />}
    </>
  );
}

function CorrigirModal({ t, onClose }: { t: Tentativa; onClose: () => void }) {
  const { membro } = useAuth();
  const { publico } = usePublico();
  const { mapa } = useMembros();
  const [run, busy] = useAcao();
  const [ganhos, setGanhos] = useState<Record<string, number>>({});
  const toast = useToast();

  async function salvar() {
    const itens = t.questoes.map((q) => (q.tipo === 'dissertativa' ? { ...q, ganho: Math.max(0, Math.min(q.pontos, ganhos[q.id] ?? 0)) } : q));
    if (t.questoes.some((q) => q.tipo === 'dissertativa' && ganhos[q.id] === undefined)) return toast.erro('Dê uma nota (pode ser 0) para cada questão dissertativa.');
    const ok = await run(async () => {
      const { nota } = notaDeItens(itens);
      const [curso, aula, ps] = await Promise.all([lerCurso(t.cursoId), lerAula(t.cursoId, t.aulaId), getDoc(doc(db, 'progresso', idMatricula(t.cursoId, t.email)))]);
      if (!curso || !aula?.prova || !ps.exists()) throw new Error('Curso, prova ou progresso não encontrado.');
      const prog = { ...(ps.data() as Progresso), id: ps.id };
      const aprovado = nota >= aula.prova.notaMinima;
      const usadas = prog.notas[t.aulaId]?.tentativas ?? 1;
      const limite = aula.prova.tentativas > 0 ? aula.prova.tentativas : Infinity;
      const novoProg = await salvarProgresso(curso, prog, {
        notas: { ...prog.notas, [t.aulaId]: { nota, tentativas: usadas, aprovado } },
        aulas: aprovado && !prog.aulas.includes(t.aulaId) ? [...prog.aulas, t.aulaId] : prog.aulas,
        reprovado: !aprovado && usadas >= limite,
      });
      await updateDoc(doc(db, 'tentativas', t.id), { questoes: itens, nota, status: 'corrigida' });
      const antes = concluido(prog);
      if (concluido(novoProg) && !antes && !novoProg.certificadoCodigo) {
        const aluno = mapa.get(t.email);
        if (curso.certificado === 'automatico' && aluno) await emitirCertificado({ curso, membro: aluno, progresso: novoProg, igreja: publico.nomeIgreja, por: membro!.email });
        else if (curso.certificado === 'manual') await updateDoc(doc(db, 'progresso', novoProg.id), { certificadoPendente: true });
      }
      await enviarNotificacao({ para: [t.email], tipo: 'curso_novo', url: `/cursos/${t.cursoId}`, titulo: 'Sua prova foi corrigida', corpo: `Nota ${nota} — ${aprovado ? 'aprovado(a)!' : 'não atingiu a nota mínima.'}` });
      await auditar(membro!.nome, 'Corrigiu prova', `${t.nome}: ${nota}`);
      invalidar('adm:tentativas'); invalidar('adm:liberar'); invalidar('curso:'); invalidar('cursos:');
    }, 'Correção enviada ao aluno.');
    if (ok) onClose();
  }

  return (
    <Modal wide titulo={`Prova de ${t.nome}`} onClose={onClose} rodape={<><button className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy} onClick={() => void salvar()}>Salvar correção</button></>}>
      <div className="col">
        {t.questoes.map((q, i) => (
          <div key={q.id} className="questao">
            <b>{i + 1}. {q.enunciado}</b>
            {q.tipo === 'dissertativa' ? (
              <>
                <div className="banner info" style={{ whiteSpace: 'pre-wrap' }}>{q.resposta || '(em branco)'}</div>
                <Field label={`Nota de 0 a ${q.pontos}`}><input type="number" min={0} max={q.pontos} step={0.5} style={{ width: 120 }} value={ganhos[q.id] ?? ''} onChange={(e) => setGanhos({ ...ganhos, [q.id]: Number(e.target.value) })} /></Field>
              </>
            ) : (
              <div className="mut sm">{q.ganho ? '✓ Acertou' : '✗ Errou'} ({q.ganho ?? 0}/{q.pontos})</div>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* ---------- liberar certificado manual ---------- */

function Liberar({ q }: { q: ReturnType<typeof useQuery<Progresso[]>> }) {
  const { membro } = useAuth();
  const { publico } = usePublico();
  const { mapa } = useMembros();
  const [run, busy] = useAcao();
  if (q.loading) return <Loading linhas={2} />;
  if (!(q.data || []).length) return <Empty icone={<Award />} titulo="Nenhum certificado esperando liberação" />;
  return (
    <>
      {(q.data || []).map((p) => (
        <div key={p.id} className="card row between wrap">
          <div><b>{mapa.get(p.email)?.nome || p.email}</b><div className="mut sm">Concluiu o curso{p.notaFinal !== undefined ? ` · nota ${p.notaFinal}` : ''}</div></div>
          <div className="row">
            <button className="btn ok sm" disabled={busy} onClick={() => run(async () => {
              const curso = await lerCurso(p.cursoId);
              const aluno = mapa.get(p.email);
              if (!curso || !aluno) throw new Error('Curso ou aluno não encontrado.');
              await emitirCertificado({ curso, membro: aluno, progresso: p, igreja: publico.nomeIgreja, por: membro!.email });
              await auditar(membro!.nome, 'Liberou certificado', `${aluno.nome} · ${curso.titulo}`);
              invalidar('adm:liberar'); invalidar('adm:certs'); invalidar('curso:'); invalidar('cursos:');
            }, 'Certificado emitido e aluno avisado.')}>Liberar</button>
            <button className="btn sm" disabled={busy} onClick={() => run(async () => { await updateDoc(doc(db, 'progresso', p.id), { certificadoPendente: false }); invalidar('adm:liberar'); invalidar('cursos:'); invalidar('curso:'); }, 'Removido da fila.')}>Não liberar</button>
          </div>
        </div>
      ))}
    </>
  );
}

/* ---------- emitidos ---------- */

function Emitidos() {
  const { membro } = useAuth();
  const toast = useToast();
  const [run, busy] = useAcao();
  const [busca, setBusca] = useState('');
  const q = useQuery<Certificado[]>('adm:certs', async () => {
    const s = await getDocs(collection(db, 'certificados'));
    return s.docs.map((d) => d.data() as Certificado).sort((a, b) => (b.emitidoEm?.toMillis() ?? 0) - (a.emitidoEm?.toMillis() ?? 0));
  }, 2 * 60_000);
  const vis = useMemo(() => (q.data || []).filter((c) => !busca.trim() || `${c.nome} ${c.cursoTitulo} ${c.codigo}`.toLowerCase().includes(busca.toLowerCase())), [q.data, busca]);
  return (
    <>
      <div className="field" style={{ position: 'relative', margin: 0 }}><Search size={16} style={{ position: 'absolute', left: 12, top: 13, opacity: 0.6 }} /><input style={{ paddingLeft: 36 }} placeholder="Buscar por nome, curso ou código" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
      {q.loading ? <Loading linhas={3} /> : !vis.length ? <Empty titulo="Nenhum certificado" /> : vis.map((c) => (
        <div key={c.codigo} className="card col gap-sm">
          <div className="row between wrap"><b>{c.nome}</b><Badge tom={c.status === 'valido' ? 'ok' : 'err'}>{c.status === 'valido' ? 'Válido' : 'Revogado'}</Badge></div>
          <div className="mut sm">{c.cursoTitulo} · concluído em {fmtDataBR(c.dataConclusao)} · {c.codigo}</div>
          <div className="row wrap">
            <CertificadoBotao codigo={c.codigo} cert={c} />
            <button className="btn sm" onClick={() => void navigator.clipboard.writeText(urlValidacao(c.codigo)).then(() => toast.ok('Link de validação copiado.'))}><Copy size={15} /> Link de validação</button>
            <button className={`btn sm ${c.status === 'valido' ? 'danger' : ''}`} disabled={busy} onClick={async () => {
              const revogar = c.status === 'valido';
              if (revogar && !(await toast.confirmar(`Revogar o certificado de ${c.nome}? O site de validação passará a mostrar “revogado”.`, { perigo: true, ok: 'Revogar' }))) return;
              await run(async () => { await revogarCertificado(c.codigo, membro!.nome, revogar); invalidar('adm:certs'); }, revogar ? 'Certificado revogado.' : 'Certificado restaurado.');
            }}>{c.status === 'valido' ? <><Ban size={15} /> Revogar</> : <><RotateCcw size={15} /> Restaurar</>}</button>
          </div>
        </div>
      ))}
    </>
  );
}

/* ---------- progresso ---------- */

function ProgressoAlunos() {
  const { mapa } = useMembros();
  const { membro } = useAuth();
  const toast = useToast();
  const [run, busy] = useAcao();
  const cursos = useQuery<Curso[]>('adm:cursos-simples', async () => {
    const s = await getDocs(collection(db, 'cursos'));
    return s.docs.map((d) => ({ ...(d.data() as Curso), id: d.id })).sort((a, b) => a.titulo.localeCompare(b.titulo));
  }, 2 * 60_000);
  const [cid, setCid] = useState('');
  const curso = (cursos.data || []).find((c) => c.id === cid);
  const q = useQuery<{ emails: string[]; prog: Record<string, Progresso> }>(cid ? `adm:prog:${cid}` : null, async () => {
    const [ms, ps] = await Promise.all([
      getDocs(query(collection(db, 'matriculas'), where('cursoId', '==', cid))),
      getDocs(query(collection(db, 'progresso'), where('cursoId', '==', cid))),
    ]);
    return { emails: ms.docs.map((d) => d.data().email as string), prog: Object.fromEntries(ps.docs.map((d) => [(d.data() as Progresso).email, { ...(d.data() as Progresso), id: d.id }])) };
  }, 60_000);

  async function novaTentativa(p: Progresso, aulaId: string) {
    await run(async () => {
      const n = { ...p.notas, [aulaId]: { ...(p.notas[aulaId] || { nota: 0, aprovado: false }), tentativas: 0, pendente: false, aprovado: false } };
      await updateDoc(doc(db, 'progresso', p.id), { notas: n, status: 'andamento' });
      await enviarNotificacao({ para: [p.email], tipo: 'curso_novo', url: `/cursos/${p.cursoId}`, titulo: 'Nova chance na prova', corpo: 'O diretor liberou novas tentativas para você.' });
      await auditar(membro!.nome, 'Liberou nova tentativa', `${p.email}`);
      invalidar(`adm:prog:${cid}`); invalidar('curso:'); invalidar('cursos:');
    }, 'Tentativas liberadas.');
  }

  return (
    <>
      <Field label="Curso">
        <select value={cid} onChange={(e) => setCid(e.target.value)}>
          <option value="">Escolha…</option>
          {(cursos.data || []).map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
        </select>
      </Field>
      {cid && (q.loading ? <Loading linhas={3} /> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Aluno</th><th>Progresso</th><th>Situação</th><th>Nota</th><th /></tr></thead>
          <tbody>
            {(q.data?.emails || []).map((e) => {
              const p = q.data!.prog[e];
              const provas = curso ? todasAulas(curso).filter((a) => a.tipo === 'prova') : [];
              return (
                <tr key={e}>
                  <td>{mapa.get(e)?.nome || e}</td>
                  <td>{curso ? (concluido(p) ? 100 : percentual(curso, p)) : 0}%</td>
                  <td>{!p ? <Badge>não começou</Badge> : p.status === 'reprovado' ? <Badge tom="err">reprovado</Badge> : concluido(p) ? <Badge tom="ok">concluído</Badge> : <Badge tom="info">em andamento</Badge>}{p?.certificadoCodigo && ' 🎓'}</td>
                  <td>{p?.notaFinal ?? '—'}</td>
                  <td>
                    {p && provas.map((a) => (
                      <button key={a.id} className="btn sm" disabled={busy} title={`Liberar novas tentativas em “${a.titulo}”`} onClick={() => void novaTentativa(p, a.id)}>↻ {a.titulo}</button>
                    ))}
                    {p && <button className="btn sm danger" disabled={busy} onClick={async () => {
                      if (!(await toast.confirmar(`Zerar todo o progresso de ${mapa.get(e)?.nome || e} neste curso?`, { perigo: true, ok: 'Zerar' }))) return;
                      await run(async () => { await deleteDoc(doc(db, 'progresso', p.id)); await auditar(membro!.nome, 'Zerou progresso', e); invalidar(`adm:prog:${cid}`); invalidar('curso:'); invalidar('cursos:'); }, 'Progresso zerado.');
                    }}>Zerar</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      ))}
    </>
  );
}
