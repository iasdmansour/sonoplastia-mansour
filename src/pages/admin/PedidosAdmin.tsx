import { useState } from 'react';
import { collection, doc, getDocs, query, runTransaction, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { Check, Inbox, Wrench, X } from 'lucide-react';
import { db } from '../../lib/firebase';
import { invalidar, useQuery } from '../../lib/cache';
import { useAuth } from '../../state/Auth';
import { useConfig } from '../../state/Config';
import { useAcao } from '../../state/acao';
import { useEscala, useMembros } from '../../lib/hooks';
import { cultoDoSlot, decidirTroca, descCulto, trocasParaAprovar } from '../../lib/trocas';
import { parseSlotKey } from '../../lib/escalaGen';
import { enviarNotificacao } from '../../lib/notify';
import { auditar } from '../../lib/audit';
import { fmtDataBR, fmtRelativo } from '../../lib/time';
import { Badge, Empty, Field, Loading, Modal, Tabs, Titulo } from '../../components/ui';
import type { Disponibilidade, Pedido, PedidoTipo, Problema, Troca } from '../../types';

const NOME_TIPO: Record<PedidoTipo, string> = {
  indisponivel: 'Não posso nesta data', servir_mais: 'Quer servir mais', ausencia: 'Ausência prolongada',
  curso: 'Curso / dúvida de curso', duvida: 'Dúvida', outro: 'Outro assunto',
};

export default function PedidosAdmin() {
  const [aba, setAba] = useState<'trocas' | 'pedidos' | 'problemas'>('pedidos');
  const trocas = useQuery<Troca[]>('adm:trocas', trocasParaAprovar, 60_000);
  const pedidos = useQuery<Pedido[]>('adm:pedidos', async () => {
    const s = await getDocs(query(collection(db, 'pedidos'), where('status', '==', 'aberto')));
    return s.docs.map((d) => ({ ...(d.data() as Pedido), id: d.id })).sort((a, b) => (a.criadoEm?.toMillis() ?? 0) - (b.criadoEm?.toMillis() ?? 0));
  }, 60_000);
  const probs = useQuery<Problema[]>('adm:problemas', async () => {
    const s = await getDocs(query(collection(db, 'problemas'), where('status', '==', 'aberto')));
    return s.docs.map((d) => ({ ...(d.data() as Problema), id: d.id })).sort((a, b) => (a.criadoEm?.toMillis() ?? 0) - (b.criadoEm?.toMillis() ?? 0));
  }, 60_000);
  const n = (x?: unknown[]) => (x?.length ? ` (${x.length})` : '');
  return (
    <div className="col">
      <Titulo>Pedidos e trocas</Titulo>
      <Tabs valor={aba} onChange={setAba} opcoes={[
        { id: 'pedidos', nome: `Pedidos${n(pedidos.data)}` },
        { id: 'trocas', nome: `Trocas a aprovar${n(trocas.data)}` },
        { id: 'problemas', nome: `Problemas${n(probs.data)}` },
      ]} />
      {aba === 'trocas' && (trocas.loading ? <Loading linhas={2} /> : !(trocas.data || []).length ? (
        <Empty icone={<Inbox />} titulo="Nenhuma troca esperando aprovação">As trocas só chegam aqui se “exigir aprovação do diretor” estiver ligado em Configurações.</Empty>
      ) : (trocas.data || []).map((t) => <TrocaAprovar key={t.id} t={t} />))}
      {aba === 'pedidos' && (pedidos.loading ? <Loading linhas={2} /> : !(pedidos.data || []).length ? <Empty icone={<Inbox />} titulo="Nenhum pedido em aberto" /> : (pedidos.data || []).map((p) => <PedidoCard key={p.id} p={p} />))}
      {aba === 'problemas' && (probs.loading ? <Loading linhas={2} /> : !(probs.data || []).length ? <Empty icone={<Wrench />} titulo="Nenhum problema em aberto" /> : (probs.data || []).map((p) => <ProblemaCard key={p.id} p={p} />))}
    </div>
  );
}

function TrocaAprovar({ t }: { t: Troca }) {
  const { config } = useConfig();
  const { mapa } = useMembros();
  const esc = useEscala(t.mes);
  const [run, busy] = useAcao();
  const nome = (e?: string) => (e ? mapa.get(e)?.nome || e : '—');
  const fn = (k: string) => config.funcoes.find((f) => f.id === parseSlotKey(k).funcaoId)?.nome || '';
  const cDe = t.slotDe ? cultoDoSlot(esc.data, t.slotDe) : undefined;
  const cPara = t.slotPara ? cultoDoSlot(esc.data, t.slotPara) : undefined;
  const texto = t.tipo === 'troca'
    ? `${nome(t.de)} (${descCulto(cDe)}, ${fn(t.slotDe)}) ⇄ ${nome(t.para)} (${descCulto(cPara)}, ${fn(t.slotPara!)})`
    : t.tipo === 'assumir'
      ? `${nome(t.de)} assume a vaga de ${nome(t.para)} em ${descCulto(cPara)} (${fn(t.slotPara!)})`
      : `${nome(t.para)} assume a vaga de ${nome(t.de)} em ${descCulto(cDe)} (${fn(t.slotDe)})`;
  const decidir = (ok: boolean) => run(async () => {
    const erro = await decidirTroca(t, ok, { config, membros: mapa });
    if (erro) throw new Error(erro);
    invalidar('adm:trocas'); invalidar('escala:'); invalidar('trocas');
  }, ok ? 'Troca aprovada e escala atualizada.' : 'Troca recusada.');
  return (
    <div className="card col gap-sm">
      <div className="row between wrap"><Badge tom="warn">Aguardando você</Badge><span className="mut xs">{fmtRelativo(t.criadoEm)}</span></div>
      <div>{esc.loading ? 'Carregando…' : texto}</div>
      {t.motivo && <div className="mut sm">Motivo: {t.motivo}</div>}
      <div className="row"><button className="btn ok sm" disabled={busy} onClick={() => void decidir(true)}><Check size={16} /> Aprovar</button><button className="btn danger sm" disabled={busy} onClick={() => void decidir(false)}><X size={16} /> Recusar</button></div>
    </div>
  );
}

function PedidoCard({ p }: { p: Pedido }) {
  const { membro } = useAuth();
  const [run, busy] = useAcao();
  const [abrir, setAbrir] = useState<null | boolean>(null);
  const [resp, setResp] = useState('');
  const data = p.dados?.data;

  async function decidir(aprovar: boolean) {
    const ok = await run(async () => {
      await updateDoc(doc(db, 'pedidos', p.id), { status: aprovar ? 'aprovado' : 'recusado', resposta: resp.trim(), decididoEm: serverTimestamp() });
      // pedido de indisponibilidade aprovado entra direto na lista que o gerador respeita
      if (aprovar && data && (p.tipo === 'indisponivel' || p.tipo === 'ausencia')) {
        await runTransaction(db, async (tx) => {
          const ref = doc(db, 'disponibilidade', p.email);
          const s = await tx.get(ref);
          const d = (s.exists() ? (s.data() as Disponibilidade) : { datas: [], recorrente: [] });
          if (!d.datas.includes(data)) tx.set(ref, { ...d, datas: [...d.datas, data].sort(), atualizadoEm: serverTimestamp() });
        });
      }
      await enviarNotificacao({
        para: [p.email], tipo: 'pedido', url: '/pedidos',
        titulo: aprovar ? 'Seu pedido foi aprovado' : 'Seu pedido foi respondido',
        corpo: resp.trim() || (aprovar ? 'O diretor aprovou.' : 'O diretor não pôde atender desta vez.'),
      });
      await auditar(membro!.nome, aprovar ? 'Aprovou pedido' : 'Recusou pedido', `${p.nome}: ${NOME_TIPO[p.tipo]}`);
      invalidar('adm:pedidos');
    }, 'Resposta enviada.');
    if (ok) setAbrir(null);
  }

  return (
    <div className="card col gap-sm">
      <div className="row between wrap"><b>{p.nome}</b><span className="mut xs">{fmtRelativo(p.criadoEm)}</span></div>
      <div className="row wrap"><Badge>{NOME_TIPO[p.tipo]}</Badge>{data && <Badge tom="info">{fmtDataBR(data)}</Badge>}</div>
      {p.texto && <div style={{ whiteSpace: 'pre-wrap' }}>{p.texto}</div>}
      <div className="row"><button className="btn ok sm" onClick={() => setAbrir(true)}>Aprovar</button><button className="btn sm" onClick={() => setAbrir(false)}>Responder / recusar</button></div>
      {abrir !== null && (
        <Modal
          titulo={abrir ? 'Aprovar pedido' : 'Responder pedido'}
          onClose={() => setAbrir(null)}
          rodape={<><button className="btn ghost" onClick={() => setAbrir(null)}>Cancelar</button><button className={`btn ${abrir ? 'ok' : 'danger'}`} disabled={busy} onClick={() => void decidir(abrir)}>{abrir ? 'Aprovar' : 'Recusar'}</button></>}
        >
          {abrir && data && (p.tipo === 'indisponivel' || p.tipo === 'ausencia') && <div className="banner info">Ao aprovar, {fmtDataBR(data)} entra nas indisponibilidades de {p.nome.split(' ')[0]}.</div>}
          <Field label="Mensagem para a pessoa (opcional)"><textarea value={resp} onChange={(e) => setResp(e.target.value)} /></Field>
        </Modal>
      )}
    </div>
  );
}

function ProblemaCard({ p }: { p: Problema }) {
  const [run, busy] = useAcao();
  return (
    <div className="card col gap-sm">
      <div className="row between wrap"><b>{p.titulo}</b><span className="mut xs">{fmtRelativo(p.criadoEm)}</span></div>
      <div className="mut sm">Relatado por {p.nome}</div>
      {p.descricao && <div style={{ whiteSpace: 'pre-wrap' }}>{p.descricao}</div>}
      <button className="btn ok sm" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => run(async () => {
        await updateDoc(doc(db, 'problemas', p.id), { status: 'resolvido', resolvidoEm: serverTimestamp() });
        await enviarNotificacao({ para: [p.email], tipo: 'pedido', url: '/pedidos', titulo: 'Problema resolvido', corpo: p.titulo });
        invalidar('adm:problemas');
      }, 'Marcado como resolvido.')}>Marcar como resolvido</button>
    </div>
  );
}
