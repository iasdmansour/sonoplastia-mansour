import { useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, getDocs, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore';
import { BellRing, Megaphone, Pin, Plus, Trash2 } from 'lucide-react';
import { db } from '../../lib/firebase';
import { invalidar, useQuery } from '../../lib/cache';
import { useAuth } from '../../state/Auth';
import { useAcao } from '../../state/acao';
import { useToast } from '../../state/Toast';
import { useMembros } from '../../lib/hooks';
import { enviarNotificacao } from '../../lib/notify';
import { auditar } from '../../lib/audit';
import { listarTurmas } from '../../lib/membros';
import { fmtRelativo, fmtTs } from '../../lib/time';
import { Badge, Check, Chips, Empty, Field, Loading, Modal, Titulo } from '../../components/ui';
import type { Aviso, Turma } from '../../types';

type Publico = 'todos' | 'ativos' | 'turma' | 'pessoas';

export default function AvisosAdmin() {
  const q = useQuery<Aviso[]>('adm:avisos', async () => {
    const s = await getDocs(collection(db, 'avisos'));
    return s.docs.map((d) => ({ ...(d.data() as Aviso), id: d.id })).sort((a, b) => (b.criadoEm?.toMillis() ?? 0) - (a.criadoEm?.toMillis() ?? 0));
  }, 2 * 60_000);
  const [novo, setNovo] = useState(false);
  const [leitura, setLeitura] = useState<Aviso | null>(null);
  const toast = useToast();
  const [run] = useAcao();

  return (
    <div className="col">
      <Titulo acao={<button className="btn primary" onClick={() => setNovo(true)}><Plus size={17} /> Novo aviso</button>}>Avisos</Titulo>
      {q.loading ? <Loading linhas={3} /> : !(q.data || []).length ? (
        <Empty icone={<Megaphone />} titulo="Nenhum aviso ainda">Os avisos aparecem no mural dos membros e chegam como notificação.</Empty>
      ) : (q.data || []).map((a) => (
        <div key={a.id} className="card col gap-sm">
          <div className="row between wrap">
            <h3 className="row">{a.fixado && <Pin size={16} />} {a.titulo}</h3>
            <span className="mut xs">{fmtRelativo(a.criadoEm)}</span>
          </div>
          <div className="row wrap">
            {a.importante && <Badge tom="warn">importante</Badge>}
            {a.exigeLeitura && <Badge tom="info">exige confirmação</Badge>}
            {a.enviarApos && a.enviarApos.toMillis() > Date.now() && <Badge>agendado: {fmtTs(a.enviarApos)}</Badge>}
            <Badge>{a.alvo} · {a.destinatarios.length}</Badge>
          </div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{a.texto}</div>
          <div className="row wrap">
            {a.exigeLeitura && <button className="btn sm" onClick={() => setLeitura(a)}>Ver quem leu</button>}
            <button className="btn sm" onClick={() => run(async () => { await updateDoc(doc(db, 'avisos', a.id), { fixado: !a.fixado }); invalidar('adm:avisos'); invalidar('avisos:'); })}>{a.fixado ? 'Desafixar' : 'Fixar'}</button>
            <button className="btn sm danger" onClick={async () => {
              if (!(await toast.confirmar(`Apagar o aviso “${a.titulo}”?`, { perigo: true, ok: 'Apagar' }))) return;
              await run(async () => {
                const l = await getDocs(collection(db, 'avisos', a.id, 'leituras'));
                await Promise.all(l.docs.map((d) => deleteDoc(d.ref)));
                await deleteDoc(doc(db, 'avisos', a.id));
                invalidar('adm:avisos'); invalidar('avisos:');
              }, 'Aviso apagado.');
            }}><Trash2 size={15} /></button>
          </div>
        </div>
      ))}
      {novo && <NovoAviso onClose={() => setNovo(false)} />}
      {leitura && <Leituras aviso={leitura} onClose={() => setLeitura(null)} />}
    </div>
  );
}

function NovoAviso({ onClose }: { onClose: () => void }) {
  const { membro } = useAuth();
  const { lista } = useMembros();
  const turmasQ = useQuery<Turma[]>('turmas', listarTurmas, 5 * 60_000);
  const [run, busy] = useAcao();
  const toast = useToast();
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [importante, setImportante] = useState(false);
  const [fixado, setFixado] = useState(false);
  const [exige, setExige] = useState(false);
  const [publico, setPublico] = useState<Publico>('todos');
  const [turmaIds, setTurmaIds] = useState<string[]>([]);
  const [pessoas, setPessoas] = useState<string[]>([]);
  const [quando, setQuando] = useState('');

  const ativos = useMemo(() => lista.filter((m) => m.situacao !== 'desativado'), [lista]);
  const destinatarios = useMemo(() => {
    if (publico === 'todos') return ativos.map((m) => m.email);
    if (publico === 'ativos') return ativos.filter((m) => m.situacao === 'ativo').map((m) => m.email);
    if (publico === 'turma') return [...new Set((turmasQ.data || []).filter((t) => turmaIds.includes(t.id)).flatMap((t) => t.membros))].filter((e) => ativos.some((m) => m.email === e));
    return pessoas;
  }, [publico, ativos, turmasQ.data, turmaIds, pessoas]);

  async function publicar() {
    if (!titulo.trim() || !texto.trim()) return toast.erro('Preencha o título e o texto.');
    if (!destinatarios.length) return toast.erro('Escolha para quem é o aviso.');
    const depois = quando ? new Date(`${quando}:00-03:00`) : null;
    if (depois && depois.getTime() < Date.now()) return toast.erro('A data de envio já passou.');
    const alvo = publico === 'todos' ? 'Toda a equipe' : publico === 'ativos' ? 'Só ativos' : publico === 'turma' ? 'Turma(s)' : 'Pessoas escolhidas';
    const ok = await run(async () => {
      await addDoc(collection(db, 'avisos'), {
        titulo: titulo.trim(), texto: texto.trim(), importante, fixado, exigeLeitura: exige, destinatarios, alvo,
        autor: membro!.nome, criadoEm: serverTimestamp(), ...(depois ? { enviarApos: Timestamp.fromDate(depois) } : {}),
      });
      await enviarNotificacao({
        para: destinatarios.filter((e) => e !== membro!.email), tipo: importante ? 'aviso_importante' : 'aviso', url: '/avisos',
        titulo: titulo.trim(), corpo: texto.trim().slice(0, 140), prioridade: importante ? 'importante' : 'normal', de: membro!.email,
        ...(depois ? { enviarApos: depois } : {}),
      });
      await auditar(membro!.nome, 'Publicou aviso', titulo.trim());
      invalidar('adm:avisos'); invalidar('avisos:');
    }, depois ? 'Aviso agendado.' : 'Aviso publicado e notificação enviada.');
    if (ok) onClose();
  }

  return (
    <Modal wide titulo="Novo aviso" onClose={onClose} rodape={<><button className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy} onClick={() => void publicar()}><BellRing size={17} /> {quando ? 'Agendar' : 'Publicar'}</button></>}>
      <div className="col">
        <Field label="Título"><input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={90} /></Field>
        <Field label="Mensagem"><textarea rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} /></Field>
        <Field label="Para quem">
          <Chips unico valor={[publico]} onChange={(v) => setPublico(v[0])} opcoes={[{ id: 'todos', nome: 'Toda a equipe' }, { id: 'ativos', nome: 'Só ativos' }, { id: 'turma', nome: 'Turma' }, { id: 'pessoas', nome: 'Pessoas' }]} />
        </Field>
        {publico === 'turma' && <Chips valor={turmaIds} onChange={setTurmaIds} opcoes={(turmasQ.data || []).map((t) => ({ id: t.id, nome: t.nome }))} />}
        {publico === 'pessoas' && <Chips valor={pessoas} onChange={setPessoas} opcoes={ativos.map((m) => ({ id: m.email, nome: m.nome.split(' ').slice(0, 2).join(' ') }))} />}
        <div className="mut xs">{destinatarios.length} destinatário(s)</div>
        <Check checked={importante} onChange={setImportante}>Importante (a notificação chega mesmo no horário de silêncio)</Check>
        <Check checked={fixado} onChange={setFixado}>Fixar no topo do mural</Check>
        <Check checked={exige} onChange={setExige}>Exigir confirmação de leitura (“Li e entendi”)</Check>
        <Field label="Agendar envio (opcional)" hint="Deixe vazio para enviar agora. Horário de Brasília."><input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function Leituras({ aviso, onClose }: { aviso: Aviso; onClose: () => void }) {
  const { mapa } = useMembros();
  const q = useQuery<string[]>(`adm:leituras:${aviso.id}`, async () => {
    const s = await getDocs(collection(db, 'avisos', aviso.id, 'leituras'));
    return s.docs.map((d) => d.id);
  }, 60_000);
  const [run, busy] = useAcao();
  const leram = new Set(q.data || []);
  const faltam = aviso.destinatarios.filter((e) => !leram.has(e) && mapa.has(e));
  return (
    <Modal titulo="Confirmações de leitura" onClose={onClose} rodape={
      <><button className="btn ghost" onClick={onClose}>Fechar</button>
      <button className="btn primary" disabled={busy || !faltam.length} onClick={() => run(async () => {
        await enviarNotificacao({ para: faltam, tipo: 'aviso_importante', url: '/avisos', titulo: 'Lembrete: confirme a leitura', corpo: aviso.titulo, prioridade: 'importante' });
      }, 'Lembrete enviado.')}>Lembrar quem falta</button></>
    }>
      {q.loading ? <Loading /> : (
        <div className="col">
          <b>Faltam ({faltam.length})</b>
          <div>{faltam.map((e) => mapa.get(e)?.nome).join(', ') || '—'}</div>
          <b>Já leram ({aviso.destinatarios.filter((e) => leram.has(e)).length})</b>
          <div className="mut">{aviso.destinatarios.filter((e) => leram.has(e)).map((e) => mapa.get(e)?.nome || e).join(', ') || '—'}</div>
        </div>
      )}
    </Modal>
  );
}
