import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { addDoc, collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ArrowRight, Check, CheckCircle2, Clock, HelpCircle, Lock, XCircle } from 'lucide-react';
import { db } from '../lib/firebase';
import { invalidar, useQuery } from '../lib/cache';
import { useAuth } from '../state/Auth';
import { usePublico } from '../state/Config';
import { useAcao } from '../state/acao';
import { useMembros } from '../lib/hooks';
import { aulaLiberada, carregarCurso, idMatricula, lerAula, salvarProgresso, todasAulas } from '../lib/cursos';
import { emitirCertificado } from '../lib/certificados';
import { enviarNotificacao } from '../lib/notify';
import { corrigirProva, sortearProva, type QuestaoSorteada, type ResultadoProva } from '../lib/grade';
import { Banner, Empty, Field, Loading, Modal, Titulo } from '../components/ui';
import Html from '../components/Html';
import Midia from '../components/Midia';
import type { Aula, Curso, Membro, Progresso } from '../types';

type Dados = { curso: Curso | null; prog?: Progresso };

export default function AulaView() {
  const { id = '', aulaId = '' } = useParams();
  const { efetivo } = useAuth();
  const m = efetivo!;
  const nav = useNavigate();
  const { publico } = usePublico();
  const { lista } = useMembros();
  const [run, busy] = useAcao();
  const [duvida, setDuvida] = useState(false);

  const q = useQuery<Dados>(`curso:${id}:${m.email}`, () => carregarCurso(id, m.email), 2 * 60_000);
  const aq = useQuery<Aula | null>(`aula:${id}:${aulaId}`, () => lerAula(id, aulaId), 10 * 60_000);
  const curso = q.data?.curso;
  const prog = q.data?.prog;

  const diretores = useMemo(() => lista.filter((x) => x.perfil === 'diretor' && x.situacao !== 'desativado').map((x) => x.email), [lista]);

  if (q.loading || aq.loading) return <Loading linhas={3} />;
  if (!curso || curso.status !== 'publicado' || !aq.data) return <Empty titulo="Aula não encontrada ou sem acesso" />;
  const aula = aq.data;
  const lista_ = todasAulas(curso);
  const idx = lista_.findIndex((a) => a.id === aulaId);
  const prox = idx >= 0 ? lista_[idx + 1] : undefined;
  const feita = !!prog?.aulas.includes(aulaId);

  if (!aulaLiberada(curso, prog, aulaId)) {
    return <Banner tom="warn" icone={<Lock />}>Conclua a aula anterior para abrir esta. <Link to={`/cursos/${curso.id}`}>Voltar ao curso</Link></Banner>;
  }

  /** Salva o progresso e, se concluiu o curso agora, emite/avisa o certificado. */
  async function aplicar(patch: Parameters<typeof salvarProgresso>[2]): Promise<Progresso> {
    const antes = prog!;
    const novo = await salvarProgresso(curso!, antes, patch);
    const acabou = (novo.status === 'aprovado' || novo.status === 'concluido') && antes.status !== 'aprovado' && antes.status !== 'concluido';
    let final = novo;
    if (acabou && !novo.certificadoCodigo) {
      if (curso!.certificado === 'automatico') {
        const codigo = await emitirCertificado({ curso: curso!, membro: m as Membro, progresso: novo, igreja: publico.nomeIgreja, por: m.email });
        final = { ...novo, certificadoCodigo: codigo };
      } else if (curso!.certificado === 'manual') {
        await enviarNotificacao({ para: diretores, tipo: 'admin', url: '/admin/certificados', titulo: 'Certificado para liberar', corpo: `${m.nome} concluiu “${curso!.titulo}”.` });
        final = { ...novo, certificadoPendente: true };
      }
    }
    q.setData({ curso: curso!, prog: final });
    invalidar(`cursos:${m.email}`);
    return final;
  }

  async function concluirAula() {
    if (feita) return;
    await run(async () => {
      const novo = await aplicar({ aulas: [...prog!.aulas, aulaId] });
      if (novo.certificadoCodigo) nav(`/cursos/${curso!.id}`);
    }, 'Aula concluída!');
  }

  return (
    <div className="col">
      <Titulo sub={<Link to={`/cursos/${curso.id}`}>← {curso.titulo}</Link>}>{aula.titulo}</Titulo>

      {aula.tipo === 'texto' && <div className="card"><Html html={aula.html || ''} /></div>}
      {aula.tipo !== 'texto' && aula.tipo !== 'prova' && (
        <>
          <Midia tipo={aula.tipo} url={aula.url || ''} />
          {aula.descricao && <div style={{ whiteSpace: 'pre-wrap' }}>{aula.descricao}</div>}
        </>
      )}
      {aula.tipo === 'prova' && aula.prova && (
        <ProvaPlayer curso={curso} aula={aula} prog={prog!} aplicar={aplicar} diretores={diretores} />
      )}

      {aula.tipo !== 'prova' && (
        <div className="row wrap">
          <button className="btn primary" disabled={busy || feita} onClick={() => void concluirAula()}>
            <Check size={18} /> {feita ? 'Aula concluída' : 'Marcar como concluída'}
          </button>
          {feita && prox && <button className="btn" onClick={() => nav(`/cursos/${curso.id}/aula/${prox.id}`)}>Próxima aula <ArrowRight size={18} /></button>}
          <button className="btn ghost" onClick={() => setDuvida(true)}><HelpCircle size={18} /> Tenho uma dúvida</button>
        </div>
      )}
      {aula.tipo === 'prova' && (
        <div className="row wrap">
          {feita && prox && <button className="btn" onClick={() => nav(`/cursos/${curso.id}/aula/${prox.id}`)}>Próxima aula <ArrowRight size={18} /></button>}
          <button className="btn ghost" onClick={() => setDuvida(true)}><HelpCircle size={18} /> Tenho uma dúvida</button>
        </div>
      )}

      {duvida && (
        <Duvida
          onClose={() => setDuvida(false)}
          onEnviar={async (texto) => {
            const ok = await run(async () => {
              await addDoc(collection(db, 'pedidos'), {
                email: m.email, nome: m.nome, tipo: 'curso', texto: `[${curso.titulo} › ${aula.titulo}] ${texto}`,
                dados: { cursoId: curso.id, aulaId }, status: 'aberto', criadoEm: serverTimestamp(),
              });
              await enviarNotificacao({ para: diretores, tipo: 'admin', url: '/admin/pedidos', titulo: 'Dúvida em curso', corpo: `${m.nome}: ${curso.titulo}` });
            }, 'Dúvida enviada ao diretor.');
            if (ok) setDuvida(false);
          }}
        />
      )}
    </div>
  );
}

function Duvida({ onClose, onEnviar }: { onClose: () => void; onEnviar: (t: string) => Promise<void> }) {
  const [t, setT] = useState('');
  return (
    <Modal titulo="Tenho uma dúvida" onClose={onClose} rodape={<><button className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={!t.trim()} onClick={() => void onEnviar(t.trim())}>Enviar ao diretor</button></>}>
      <Field label="Qual é a sua dúvida?"><textarea autoFocus value={t} onChange={(e) => setT(e.target.value)} /></Field>
    </Modal>
  );
}

/* ====================== PROVA ====================== */

const dtBRT = (s?: string) => (s ? new Date(s.length === 16 ? `${s}:00-03:00` : s).getTime() : NaN);
const mmss = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function ProvaPlayer({ curso, aula, prog, aplicar, diretores }: {
  curso: Curso; aula: Aula; prog: Progresso; aplicar: (p: Parameters<typeof salvarProgresso>[2]) => Promise<Progresso>; diretores: string[];
}) {
  const { efetivo } = useAuth();
  const m = efetivo!;
  const prova = aula.prova!;
  const [run, busy] = useAcao();
  const [qs, setQs] = useState<QuestaoSorteada[] | null>(null);
  const [resp, setResp] = useState<Record<string, string>>({});
  const [fim, setFim] = useState(0);
  const [agora, setAgora] = useState(Date.now());
  const [res, setRes] = useState<ResultadoProva | null>(null);
  const respRef = useRef(resp);
  respRef.current = resp;

  const anterior = prog.notas[aula.id];
  const usadas = anterior?.tentativas ?? 0;
  const limite = prova.tentativas > 0 ? prova.tentativas : Infinity;
  const aprovada = !!anterior?.aprovado;
  const abre = dtBRT(prova.abreEm);
  const fecha = dtBRT(prova.fechaEm);
  const fora = (!Number.isNaN(abre) && Date.now() < abre) || (!Number.isNaN(fecha) && Date.now() > fecha);
  const esgotada = !aprovada && !anterior?.pendente && usadas >= limite;
  const faltam = limite === Infinity ? null : Math.max(0, limite - usadas);

  useEffect(() => {
    if (!qs || !fim) return;
    const t = setInterval(() => {
      setAgora(Date.now());
      if (Date.now() >= fim) {
        clearInterval(t);
        void enviar(true);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [qs, fim]); // eslint-disable-line react-hooks/exhaustive-deps

  function iniciar() {
    const sorteadas = sortearProva(prova);
    if (!sorteadas.length) return;
    setQs(sorteadas);
    setResp({});
    setRes(null);
    if (prova.tempoMin > 0) setFim(Date.now() + prova.tempoMin * 60_000);
    else setFim(0);
  }

  async function enviar(auto = false) {
    if (!qs) return;
    const sorteio = qs;
    const r = corrigirProva(sorteio, respRef.current);
    setQs(null);
    setFim(0);
    setRes(r);
    await run(async () => {
      const aprovado = !r.pendente && r.nota >= prova.notaMinima;
      const tentativas = usadas + 1;
      const esgotou = !aprovado && !r.pendente && tentativas >= limite;
      // um documento por (membro, aula), sobrescrito a cada tentativa: não cria histórico longo
      await setDoc(doc(db, 'tentativas', idMatricula(curso.id, m.email) + `__${aula.id}`), {
        email: m.email, nome: m.nome, cursoId: curso.id, aulaId: aula.id, questoes: r.itens, nota: r.nota,
        status: r.pendente ? 'pendente' : 'corrigida', criadoEm: serverTimestamp(),
      });
      const notas = { ...prog.notas, [aula.id]: { nota: r.nota, tentativas, aprovado, ...(r.pendente ? { pendente: true } : {}) } };
      await aplicar({
        notas,
        aulas: aprovado && !prog.aulas.includes(aula.id) ? [...prog.aulas, aula.id] : prog.aulas,
        ...(esgotou ? { reprovado: true } : {}),
      });
      if (r.pendente) {
        await enviarNotificacao({ para: diretores, tipo: 'admin', url: '/admin/certificados', titulo: 'Prova para corrigir', corpo: `${m.nome} enviou respostas dissertativas em “${curso.titulo}”.` });
      }
    }, auto ? 'Tempo esgotado: a prova foi enviada.' : 'Prova enviada.');
  }

  /* ---- telas ---- */
  if (res) {
    const aprovado = !res.pendente && res.nota >= prova.notaMinima;
    return (
      <div className="col">
        <div className="card col center" style={{ alignItems: 'center', padding: 24 }}>
          {res.pendente ? <Clock size={48} /> : aprovado ? <CheckCircle2 size={48} style={{ color: 'var(--ok)' }} /> : <XCircle size={48} style={{ color: 'var(--err)' }} />}
          <h2>{res.pendente ? 'Prova enviada!' : aprovado ? 'Aprovado!' : 'Não foi desta vez'}</h2>
          <div style={{ fontSize: '2rem', fontWeight: 800 }}>{res.nota}{res.pendente ? '*' : ''}</div>
          <div className="mut sm">
            {res.pendente ? '*Nota parcial: o diretor ainda vai corrigir as questões dissertativas e você será avisado.' : `Nota mínima: ${prova.notaMinima}`}
          </div>
          {!aprovado && !res.pendente && (faltam ?? 1) - 1 > 0 && <div className="mut sm">Você ainda pode tentar mais {limite === Infinity ? 'vezes' : `${limite - usadas - 1}x`}.</div>}
        </div>
        {prova.mostrarErros && (
          <div className="col">
            <h3>Revisão</h3>
            {res.itens.map((it, i) => (
              <div key={it.id} className={`questao ${it.tipo === 'dissertativa' ? '' : it.ganho ? 'certa' : 'errada'}`}>
                <b>{i + 1}. {it.enunciado}</b>
                {it.tipo === 'dissertativa' ? (
                  <div className="mut sm">Sua resposta: {it.resposta || '(em branco)'}</div>
                ) : (
                  it.opcoes.map((o) => (
                    <div key={o.id} className={`opcao ${o.id === it.correta ? 'gabarito' : ''} ${o.id === it.resposta ? 'on' : ''}`}>
                      {o.id === it.correta ? <Check size={16} /> : o.id === it.resposta ? <XCircle size={16} /> : <span style={{ width: 16 }} />} {o.texto}
                    </div>
                  ))
                )}
              </div>
            ))}
          </div>
        )}
        <div className="row"><button className="btn" onClick={() => setRes(null)}>Fechar</button></div>
      </div>
    );
  }

  if (qs) {
    const respondidas = qs.filter((q) => respRef.current[q.id]?.trim()).length;
    return (
      <div className="col">
        <div className="row between card" style={{ position: 'sticky', top: 8, zIndex: 5 }}>
          <span>{respondidas}/{qs.length} respondidas</span>
          {fim > 0 && <span className="timer"><Clock size={16} style={{ verticalAlign: 'middle' }} /> {mmss(fim - agora)}</span>}
        </div>
        {qs.map((q, i) => (
          <div key={q.id} className="questao">
            <b>{i + 1}. {q.enunciado}</b>
            {q.tipo === 'dissertativa' ? (
              <textarea rows={5} value={resp[q.id] || ''} onChange={(e) => setResp({ ...resp, [q.id]: e.target.value })} placeholder="Escreva sua resposta" />
            ) : (
              (q.tipo === 'vf' && !q.opcoes.length ? [{ id: 'v', texto: 'Verdadeiro' }, { id: 'f', texto: 'Falso' }] : q.opcoes).map((o) => (
                <label key={o.id} className={`opcao ${resp[q.id] === o.id ? 'on' : ''}`}>
                  <input type="radio" name={q.id} checked={resp[q.id] === o.id} onChange={() => setResp({ ...resp, [q.id]: o.id })} /> <span>{o.texto}</span>
                </label>
              ))
            )}
          </div>
        ))}
        <button className="btn primary" disabled={busy} onClick={() => {
          if (respondidas < qs.length && !confirm(`Você respondeu ${respondidas} de ${qs.length}. Enviar assim mesmo?`)) return;
          void enviar();
        }}>Enviar prova</button>
      </div>
    );
  }

  return (
    <div className="card col">
      <h3>Prova</h3>
      <ul style={{ margin: 0, paddingLeft: 18 }} className="sm">
        <li>Nota mínima para passar: <b>{prova.notaMinima}</b></li>
        <li>{prova.sortear > 0 ? `${Math.min(prova.sortear, prova.questoes.length)} questões sorteadas` : `${prova.questoes.length} questões`}</li>
        {prova.tempoMin > 0 && <li>Tempo: {prova.tempoMin} min (não dá para pausar)</li>}
        <li>{limite === Infinity ? 'Tentativas ilimitadas' : `Tentativas: ${usadas} de ${limite} usadas`}</li>
      </ul>
      {anterior && <div className="banner info">Última nota: <b>{anterior.nota}</b>{anterior.pendente ? ' (aguardando correção do diretor)' : anterior.aprovado ? ' · aprovado' : ''}</div>}
      {fora && <Banner tom="warn">Esta prova só fica disponível {Number.isNaN(abre) ? '' : `a partir de ${prova.abreEm?.replace('T', ' ')} `}{Number.isNaN(fecha) ? '' : `até ${prova.fechaEm?.replace('T', ' ')}`}.</Banner>}
      {esgotada && <Banner tom="err">Suas tentativas acabaram. Fale com o diretor para liberar uma nova.</Banner>}
      {anterior?.pendente && <Banner tom="info">Aguarde a correção das questões dissertativas.</Banner>}
      <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={fora || esgotada || aprovada || !!anterior?.pendente || !prova.questoes.length} onClick={iniciar}>
        {aprovada ? 'Prova aprovada' : usadas ? 'Fazer outra tentativa' : 'Começar prova'}
      </button>
    </div>
  );
}
