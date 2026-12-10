import { useState } from 'react';
import { addDoc, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
import { ArrowLeftRight, Check, Wrench, X } from 'lucide-react';
import { db } from '../lib/firebase';
import { invalidar, useQuery } from '../lib/cache';
import { useAuth } from '../state/Auth';
import { useConfig } from '../state/Config';
import { useAcao } from '../state/acao';
import { useEscala, useMembros } from '../lib/hooks';
import { assumirAberta, cancelarTroca, cultoDoSlot, descCulto, minhasTrocas, responderTroca, trocasAbertas } from '../lib/trocas';
import { enviarNotificacao } from '../lib/notify';
import { fmtRelativo } from '../lib/time';
import { Badge, Empty, Field, Loading, Tabs, Titulo } from '../components/ui';
import { parseSlotKey } from '../lib/escalaGen';
import type { Pedido, PedidoTipo, Problema, Troca } from '../types';

const STATUS_TROCA: Record<string, [string, 'ok' | 'warn' | 'err' | 'info' | undefined]> = {
  aguardando_colega: ['Aguardando a pessoa', 'warn'],
  aguardando_diretor: ['Aguardando o diretor', 'warn'],
  aberta: ['Aberta para a equipe', 'info'],
  aplicada: ['Concluída', 'ok'],
  recusada: ['Recusada', 'err'],
  cancelada: ['Cancelada', undefined],
};

export default function Pedidos() {
  const [aba, setAba] = useState<'trocas' | 'pedidos' | 'problemas'>('trocas');
  return (
    <div className="col">
      <Titulo>Trocas e pedidos</Titulo>
      <Tabs valor={aba} onChange={setAba} opcoes={[{ id: 'trocas', nome: 'Trocas' }, { id: 'pedidos', nome: 'Pedidos' }, { id: 'problemas', nome: 'Problemas' }]} />
      {aba === 'trocas' ? <Trocas /> : aba === 'pedidos' ? <PedidosAoDiretor /> : <Problemas />}
    </div>
  );
}

/* ---------------- trocas ---------------- */

function Trocas() {
  const { efetivo } = useAuth();
  const email = efetivo!.email;
  const mine = useQuery<Troca[]>(`trocas:${email}`, () => minhasTrocas(email));
  const abertas = useQuery<Troca[]>('trocas:abertas', trocasAbertas);
  if (mine.loading || abertas.loading) return <Loading linhas={3} />;
  const recebidas = (mine.data || []).filter((t) => t.para === email && t.status === 'aguardando_colega');
  const outras = (abertas.data || []).filter((t) => t.de !== email);
  const minhas = (mine.data || []).filter((t) => t.de === email || (t.para === email && t.status !== 'aguardando_colega'));
  return (
    <>
      {recebidas.length > 0 && (
        <div className="col">
          <h3>Esperando a sua resposta</h3>
          {recebidas.map((t) => <TrocaCard key={t.id} t={t} modo="receber" />)}
        </div>
      )}
      {efetivo!.situacao === 'ativo' && outras.length > 0 && (
        <div className="col">
          <h3>Colegas precisando de substituto</h3>
          {outras.map((t) => <TrocaCard key={t.id} t={t} modo="assumir" />)}
        </div>
      )}
      <div className="col">
        <h3>Meus pedidos</h3>
        {minhas.length === 0 ? (
          <Empty icone={<ArrowLeftRight />} titulo="Nenhum pedido de troca">Para pedir uma troca, abra a Escala e toque em “Trocar” no seu dia.</Empty>
        ) : (
          minhas.map((t) => <TrocaCard key={t.id} t={t} modo="meu" />)
        )}
      </div>
    </>
  );
}

function TrocaCard({ t, modo }: { t: Troca; modo: 'receber' | 'assumir' | 'meu' }) {
  const { efetivo } = useAuth();
  const email = efetivo!.email;
  const { config } = useConfig();
  const { mapa, lista } = useMembros();
  const esc = useEscala(t.mes);
  const [run, busy] = useAcao();
  const diretores = lista.filter((m) => m.perfil === 'diretor' && m.situacao !== 'desativado').map((m) => m.email);
  const ctx = { config, membros: mapa };
  const nome = (e?: string) => (e ? mapa.get(e)?.nome || e : '—');
  const cDe = t.slotDe ? cultoDoSlot(esc.data, t.slotDe) : undefined;
  const cPara = t.slotPara ? cultoDoSlot(esc.data, t.slotPara) : undefined;
  const fn = (k: string) => config.funcoes.find((f) => f.id === parseSlotKey(k).funcaoId)?.nome || '';
  const [msg, tom] = STATUS_TROCA[t.status] || [t.status, undefined];

  const texto =
    t.tipo === 'troca'
      ? `${nome(t.de)} fica em ${descCulto(cPara)} (${fn(t.slotPara!)}) e ${nome(t.para)} fica em ${descCulto(cDe)} (${fn(t.slotDe)}).`
      : t.tipo === 'assumir'
        ? `${nome(t.de)} quer ficar no lugar de ${nome(t.para)} em ${descCulto(cPara)} (${fn(t.slotPara!)}).`
        : `${nome(t.de)} precisa de um substituto em ${descCulto(cDe)} (${fn(t.slotDe)}).`;

  async function finalizar(f: () => Promise<string | null>, ok: string) {
    await run(async () => {
      const erro = await f();
      if (erro) throw new Error(erro);
      invalidar('trocas');
      invalidar('escala:');
    }, ok);
  }

  return (
    <div className="card col gap-sm">
      <div className="row between wrap">
        <Badge tom={tom}>{msg}</Badge>
        <span className="mut xs">{fmtRelativo(t.criadoEm)}</span>
      </div>
      <div>{esc.loading ? 'Carregando…' : texto}</div>
      {t.motivo && <div className="mut sm">Motivo: {t.motivo}</div>}
      <div className="row wrap">
        {modo === 'receber' && (
          <>
            <button className="btn ok sm" disabled={busy} onClick={() => finalizar(() => responderTroca(t, true, ctx, diretores), config.trocas.aprovacaoDiretor ? 'Aceito. Agora o diretor precisa aprovar.' : 'Troca feita! Sua escala foi atualizada.')}><Check size={16} /> Aceitar</button>
            <button className="btn danger sm" disabled={busy} onClick={() => finalizar(() => responderTroca(t, false, ctx, diretores), 'Pedido recusado.')}><X size={16} /> Recusar</button>
          </>
        )}
        {modo === 'assumir' && (
          <button className="btn primary sm" disabled={busy} onClick={() => finalizar(() => assumirAberta(t, email, ctx, diretores), config.trocas.aprovacaoDiretor ? 'Pedido enviado ao diretor.' : 'Pronto, a vaga agora é sua!')}>Assumir esta vaga</button>
        )}
        {modo === 'meu' && ['aguardando_colega', 'aberta'].includes(t.status) && t.de === email && (
          <button className="btn sm" disabled={busy} onClick={() => finalizar(async () => { await cancelarTroca(t); return null; }, 'Pedido cancelado.')}>Cancelar pedido</button>
        )}
      </div>
    </div>
  );
}

/* ---------------- pedidos ao diretor ---------------- */

const TIPOS_PEDIDO: { id: PedidoTipo; nome: string }[] = [
  { id: 'indisponivel', nome: 'Não posso nesta data' },
  { id: 'servir_mais', nome: 'Quero servir mais vezes' },
  { id: 'ausencia', nome: 'Ausência prolongada (viagem, férias)' },
  { id: 'curso', nome: 'Pedir acesso a um curso' },
  { id: 'outro', nome: 'Outro assunto' },
];

function PedidosAoDiretor() {
  const { efetivo } = useAuth();
  const email = efetivo!.email;
  const { lista } = useMembros();
  const [run, busy] = useAcao();
  const [tipo, setTipo] = useState<PedidoTipo>('indisponivel');
  const [data, setData] = useState('');
  const [texto, setTexto] = useState('');
  const q = useQuery<Pedido[]>(`pedidos:${email}`, async () => {
    const s = await getDocs(query(collection(db, 'pedidos'), where('email', '==', email)));
    return s.docs.map((d) => ({ ...(d.data() as Pedido), id: d.id })).sort((a, b) => (b.criadoEm?.toMillis() ?? 0) - (a.criadoEm?.toMillis() ?? 0)).slice(0, 30);
  });

  async function enviar() {
    if (!texto.trim() && !data) return;
    const ok = await run(async () => {
      await addDoc(collection(db, 'pedidos'), {
        email, nome: efetivo!.nome, tipo, texto: texto.trim(), dados: data ? { data } : {}, status: 'aberto', criadoEm: serverTimestamp(),
      });
      await enviarNotificacao({
        para: lista.filter((m) => m.perfil === 'diretor' && m.situacao !== 'desativado').map((m) => m.email),
        tipo: 'admin', url: '/admin/pedidos', titulo: 'Novo pedido de membro',
        corpo: `${efetivo!.nome}: ${TIPOS_PEDIDO.find((t) => t.id === tipo)?.nome}`,
      });
      invalidar(`pedidos:${email}`);
    }, 'Pedido enviado ao diretor.');
    if (ok) {
      setTexto('');
      setData('');
    }
  }

  return (
    <>
      <div className="card col">
        <h3>Novo pedido</h3>
        <Field label="Tipo">
          <select value={tipo} onChange={(e) => setTipo(e.target.value as PedidoTipo)}>
            {TIPOS_PEDIDO.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </select>
        </Field>
        {(tipo === 'indisponivel' || tipo === 'ausencia') && <Field label="Data (ou início)"><input type="date" value={data} onChange={(e) => setData(e.target.value)} /></Field>}
        <Field label="Explique"><textarea value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Conte ao diretor o que você precisa" /></Field>
        <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={enviar}>Enviar ao diretor</button>
      </div>
      <h3>Meus pedidos</h3>
      {q.loading ? <Loading linhas={2} /> : !(q.data || []).length ? <Empty titulo="Você ainda não fez pedidos" /> : (
        (q.data || []).map((p) => (
          <div key={p.id} className="card col gap-sm">
            <div className="row between wrap">
              <b>{TIPOS_PEDIDO.find((t) => t.id === p.tipo)?.nome || 'Pedido'}</b>
              <Badge tom={p.status === 'aprovado' ? 'ok' : p.status === 'recusado' ? 'err' : 'warn'}>{p.status === 'aberto' ? 'Aguardando' : p.status === 'aprovado' ? 'Aprovado' : 'Recusado'}</Badge>
            </div>
            {p.texto && <div className="sm">{p.texto}</div>}
            {p.resposta && <div className="banner info sm">Resposta do diretor: {p.resposta}</div>}
            <span className="mut xs">{fmtRelativo(p.criadoEm)}</span>
          </div>
        ))
      )}
    </>
  );
}

/* ---------------- problemas ---------------- */

function Problemas() {
  const { efetivo } = useAuth();
  const email = efetivo!.email;
  const { lista } = useMembros();
  const [run, busy] = useAcao();
  const [titulo, setTitulo] = useState('');
  const [desc, setDesc] = useState('');
  const q = useQuery<Problema[]>(`problemas:${email}`, async () => {
    const s = await getDocs(query(collection(db, 'problemas'), where('email', '==', email)));
    return s.docs.map((d) => ({ ...(d.data() as Problema), id: d.id })).sort((a, b) => (b.criadoEm?.toMillis() ?? 0) - (a.criadoEm?.toMillis() ?? 0)).slice(0, 20);
  });
  return (
    <>
      <div className="card col">
        <h3 className="row"><Wrench size={18} /> Reportar problema em equipamento</h3>
        <Field label="O que está com problema?"><input type="text" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: microfone 3 chiando" /></Field>
        <Field label="Detalhes"><textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Onde, quando, o que aconteceu…" /></Field>
        <button
          className="btn primary"
          style={{ alignSelf: 'flex-start' }}
          disabled={busy || !titulo.trim()}
          onClick={async () => {
            const ok = await run(async () => {
              await addDoc(collection(db, 'problemas'), { email, nome: efetivo!.nome, titulo: titulo.trim(), descricao: desc.trim(), status: 'aberto', criadoEm: serverTimestamp() });
              await enviarNotificacao({
                para: lista.filter((m) => m.perfil === 'diretor' && m.situacao !== 'desativado').map((m) => m.email),
                tipo: 'admin', prioridade: 'importante', url: '/admin/pedidos', titulo: 'Problema reportado', corpo: `${efetivo!.nome}: ${titulo.trim()}`,
              });
              invalidar(`problemas:${email}`);
            }, 'Problema reportado ao diretor.');
            if (ok) { setTitulo(''); setDesc(''); }
          }}
        >
          Enviar
        </button>
      </div>
      <h3>Meus relatos</h3>
      {(q.data || []).map((p) => (
        <div key={p.id} className="card row between wrap">
          <div><b>{p.titulo}</b><div className="mut sm">{p.descricao}</div></div>
          <Badge tom={p.status === 'resolvido' ? 'ok' : 'warn'}>{p.status === 'resolvido' ? 'Resolvido' : 'Aberto'}</Badge>
        </div>
      ))}
      {!q.loading && !(q.data || []).length && <Empty titulo="Nenhum relato" />}
    </>
  );
}
