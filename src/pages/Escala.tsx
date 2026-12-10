import { useMemo, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { CalendarOff, CheckCheck, ChevronLeft, ChevronRight, MessageCircle, Repeat, UserPlus } from 'lucide-react';
import { db } from '../lib/firebase';
import { invalidar, useQuery } from '../lib/cache';
import { useAuth } from '../state/Auth';
import { useConfig } from '../state/Config';
import { useAcao } from '../state/acao';
import { useToast } from '../state/Toast';
import { useEscala, useMembros } from '../lib/hooks';
import { hashVagasDe, parseSlotKey } from '../lib/escalaGen';
import { vagasPreenchidas } from '../lib/escalaUtil';
import { lerDisp } from '../lib/data';
import { criarTroca, minhasTrocas, podeSolicitar } from '../lib/trocas';
import { addMeses, DIAS_CURTO, diaSemana, fmtDataCurta, fmtMes, fmtMesTitulo, hojeBRT, mesAtual, parseData, toDate } from '../lib/time';
import { Avatar, Badge, Banner, Chips, Empty, Field, Loading, Modal, Titulo } from '../components/ui';
import type { CultoEscala, Ciencia, Disponibilidade, EscalaDoc } from '../types';

const zap = (tel?: string) => (tel ? `https://wa.me/55${tel.replace(/\D/g, '').replace(/^55/, '')}` : '');

export default function Escala() {
  const { efetivo, isDiretor, viewAs } = useAuth();
  const email = efetivo!.email;
  const { config } = useConfig();
  const [mes, setMes] = useState(mesAtual());
  const [soMinhas, setSo] = useState(false);
  const q = useEscala(mes);
  const { mapa } = useMembros();
  const [run, busy] = useAcao();
  const toast = useToast();
  const [trocar, setTrocar] = useState<string | null>(null);
  const [assumir, setAssumir] = useState<{ key: string; de: string } | null>(null);
  const [disp, setDisp] = useState(false);

  const esc = q.data;
  const ciencia = useQuery<Ciencia | null>(`ciencia:${mes}:${email}`, async () => {
    const s = await getDoc(doc(db, 'ciencias', `${mes}_${email}`));
    return s.exists() ? (s.data() as Ciencia) : null;
  });
  const hash = esc ? hashVagasDe(email, esc.slots) : '';
  const meusSlots = esc ? Object.values(esc.slots).filter((v) => v === email).length : 0;
  const precisaCiencia = !!esc && meusSlots > 0 && ciencia.data?.hash !== hash;
  const fn = (id: string) => config.funcoes.find((f) => f.id === id)?.nome || id;
  const hoje = hojeBRT();

  const cultos = useMemo(() => {
    if (!esc) return [];
    return esc.cultos.filter((c) => !soMinhas || vagasPreenchidas(esc, c).some((v) => v.email === email));
  }, [esc, soMinhas, email]);

  async function confirmarCiencia() {
    await run(async () => {
      await setDoc(doc(db, 'ciencias', `${mes}_${email}`), { mes, email, hash, em: serverTimestamp() });
      invalidar(`ciencia:${mes}:${email}`);
    }, 'Ciência registrada. Obrigado!');
  }

  return (
    <div className="col">
      <Titulo
        acao={
          <>
            <button className="btn sm" onClick={() => setDisp(true)}><CalendarOff size={16} /> Minhas indisponibilidades</button>
            {isDiretor && !viewAs && <a className="btn sm primary" href="#/admin/escala">Gerenciar escala</a>}
          </>
        }
      >
        Escala
      </Titulo>

      <div className="row between">
        <button className="btn icon" onClick={() => setMes(addMeses(mes, -1))} aria-label="Mês anterior"><ChevronLeft /></button>
        <div style={{ fontWeight: 700 }}>{fmtMesTitulo(mes)}</div>
        <button className="btn icon" onClick={() => setMes(addMeses(mes, 1))} aria-label="Próximo mês"><ChevronRight /></button>
      </div>
      <label className="check"><input type="checkbox" checked={soMinhas} onChange={(e) => setSo(e.target.checked)} /> Mostrar só os meus dias</label>

      {precisaCiencia && (
        <Banner tom="warn" icone={<CheckCheck />}>
          <div className="row between wrap">
            <span>Você está escalado(a) {meusSlots}x neste mês. Confirme que está ciente.</span>
            <button className="btn sm primary" disabled={busy} onClick={confirmarCiencia}>Estou ciente</button>
          </div>
        </Banner>
      )}
      {!precisaCiencia && meusSlots > 0 && ciencia.data && <Badge tom="ok">Ciência confirmada neste mês</Badge>}

      {q.loading ? (
        <Loading linhas={3} />
      ) : !esc || !esc.cultos.length ? (
        <Empty titulo="Escala ainda não publicada">Quando o diretor publicar a escala de {fmtMes(mes)}, ela aparece aqui e você recebe um aviso.</Empty>
      ) : !cultos.length ? (
        <Empty titulo="Você não está escalado neste mês" />
      ) : (
        cultos.map((c) => <CultoCard key={c.id} c={c} esc={esc} />)
      )}

      {trocar && esc && <ModalTroca esc={esc} slot={trocar} onClose={() => setTrocar(null)} />}
      {assumir && esc && <ModalAssumir esc={esc} slot={assumir.key} dono={assumir.de} onClose={() => setAssumir(null)} />}
      {disp && <ModalDisp onClose={() => setDisp(false)} prazo={config.prazoIndisponibilidade} />}
    </div>
  );

  function CultoCard({ c, esc }: { c: CultoEscala; esc: EscalaDoc }) {
    const vagas = vagasPreenchidas(esc, c);
    const minha = vagas.some((v) => v.email === email);
    const passou = c.data < hoje;
    const futuro = toDate(c.data, c.horario).getTime() > Date.now();
    return (
      <div className={`culto ${minha ? 'mine' : ''}`} style={passou ? { opacity: 0.6 } : undefined}>
        <div className="head">
          <div className="date-box"><b>{parseData(c.data).d}</b><span>{DIAS_CURTO[diaSemana(c.data)]}</span></div>
          <div className="grow">
            <div className="t" style={{ fontWeight: 700 }}>{c.nome}</div>
            <div className="mut sm">{fmtDataCurta(c.data)} · {c.horario}{c.extra ? ' · evento extra' : ''}</div>
          </div>
          {minha && <Badge tom="info">Você</Badge>}
        </div>
        {c.obs && <div className="slot sm mut">{c.obs}</div>}
        {vagas.map((v) => {
          const m = v.email ? mapa.get(v.email) : undefined;
          const eu = v.email === email;
          const junto = minha && !eu && !!v.email;
          return (
            <div key={v.key} className={`slot ${eu ? 'me' : ''} ${!v.email ? 'vazia' : ''}`}>
              <div className="fn">{fn(v.funcaoId)}</div>
              {v.email ? <Avatar nome={m?.nome || v.email} /> : null}
              <div className="grow nm">
                {v.email ? (m?.nome || v.email) : 'Vaga em aberto'}
                {junto && m?.telefone && (
                  <a href={zap(m.telefone)} target="_blank" rel="noreferrer" style={{ marginLeft: 8 }} aria-label="WhatsApp">
                    <MessageCircle size={16} style={{ verticalAlign: 'middle' }} />
                  </a>
                )}
              </div>
              {eu && futuro && !leituraFix() && (
                <button className="btn sm" onClick={() => setTrocar(v.key)}><Repeat size={15} /> Trocar</button>
              )}
              {!eu && v.email && futuro && !minha && efetivo?.situacao === 'ativo' && config.trocas.ativa && !leituraFix() && (
                <button className="btn sm ghost" onClick={() => setAssumir({ key: v.key, de: v.email })} title="Ficar no lugar dessa pessoa">
                  <UserPlus size={15} /> Assumir
                </button>
              )}
            </div>
          );
        })}
      </div>
    );
  }
  function leituraFix() {
    return !!viewAs;
  }
}

/* ---------------- troca ---------------- */

function ModalTroca({ esc, slot, onClose }: { esc: EscalaDoc; slot: string; onClose: () => void }) {
  const { efetivo } = useAuth();
  const email = efetivo!.email;
  const { config } = useConfig();
  const { mapa } = useMembros();
  const [run, busy] = useAcao();
  const toast = useToast();
  const [tipo, setTipo] = useState<'troca' | 'aberta'>('troca');
  const [alvo, setAlvo] = useState('');
  const [motivo, setMotivo] = useState('');
  const minhas = useQuery(`trocas:${email}`, () => minhasTrocas(email));
  const culto = esc.cultos.find((c) => parseSlotKey(slot).cultoId === c.id);
  const fn = (id: string) => config.funcoes.find((f) => f.id === id)?.nome || id;
  const bloqueio = podeSolicitar(culto, config);
  const usadas = (minhas.data || []).filter((t) => t.de === email && t.mes === esc.mes && !['recusada', 'cancelada'].includes(t.status)).length;
  const limite = usadas >= config.trocas.maxMes ? `Você já fez ${usadas} pedidos de troca neste mês (limite de ${config.trocas.maxMes}).` : null;

  const opcoes = useMemo(() => {
    const meuCultoId = culto?.id;
    return Object.entries(esc.slots)
      .filter(([k, v]) => {
        if (!v || v === email) return false;
        const c = esc.cultos.find((x) => parseSlotKey(k).cultoId === x.id);
        if (!c || c.id === meuCultoId || toDate(c.data, c.horario).getTime() < Date.now()) return false;
        // ninguém pode ficar duas vezes no mesmo culto
        const euNele = Object.entries(esc.slots).some(([kk, vv]) => vv === email && parseSlotKey(kk).cultoId === c.id);
        const eleNoMeu = Object.entries(esc.slots).some(([kk, vv]) => vv === v && parseSlotKey(kk).cultoId === meuCultoId);
        return !euNele && !eleNoMeu;
      })
      .map(([k, v]) => {
        const c = esc.cultos.find((x) => parseSlotKey(k).cultoId === x.id)!;
        const fid = parseSlotKey(k).funcaoId;
        return { k, v, rotulo: `${fmtDataCurta(c.data)} ${c.horario} · ${mapa.get(v)?.nome || v} (${fn(fid)})`, ord: c.data + c.horario };
      })
      .sort((a, b) => a.ord.localeCompare(b.ord));
  }, [esc, slot, email, mapa]);

  async function enviar() {
    if (bloqueio || limite) return;
    const ok = await run(async () => {
      if (tipo === 'troca') {
        if (!alvo) throw new Error('Escolha com quem e em que data você quer trocar.');
        const outro = esc.slots[alvo];
        await criarTroca({ tipo: 'troca', slotDe: slot, slotPara: alvo, de: email, para: outro, motivo }, esc, { config, membros: mapa });
      } else {
        await criarTroca({ tipo: 'aberta', slotDe: slot, de: email, motivo }, esc, { config, membros: mapa });
      }
      invalidar(`trocas:${email}`);
    }, tipo === 'troca' ? 'Pedido enviado. Você será avisado quando a pessoa responder.' : 'Pedido aberto publicado para a equipe.');
    if (ok) onClose();
    else toast.info('Nada foi enviado.');
  }

  return (
    <Modal
      titulo="Pedir troca"
      onClose={onClose}
      rodape={
        <>
          <button className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={busy || !!bloqueio || !!limite} onClick={enviar}>Enviar pedido</button>
        </>
      }
    >
      <p className="mut sm">
        {culto && `${fmtDataCurta(culto.data)} · ${culto.horario} · ${culto.nome}`}
      </p>
      {(bloqueio || limite) && <Banner tom="warn">{bloqueio || limite}</Banner>}
      <div className="col" style={{ marginTop: 10 }}>
        <Chips unico valor={[tipo]} onChange={(v) => setTipo(v[0])} opcoes={[{ id: 'troca', nome: 'Trocar de data com alguém' }, { id: 'aberta', nome: 'Preciso de substituto' }]} />
        {tipo === 'troca' ? (
          <Field label="Em qual data (e com quem) você quer ficar?" hint="A pessoa precisa aceitar. Você não pode pedir para alguém ficar no seu lugar, só trocar por uma data dela.">
            <select value={alvo} onChange={(e) => setAlvo(e.target.value)}>
              <option value="">Escolha…</option>
              {opcoes.map((o) => <option key={o.k} value={o.k}>{o.rotulo}</option>)}
            </select>
          </Field>
        ) : (
          <div className="banner info">Todos os membros disponíveis recebem um aviso e o primeiro que assumir fica com a vaga.</div>
        )}
        <Field label="Motivo (opcional)"><textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: viagem de trabalho" /></Field>
        {config.trocas.aprovacaoDiretor && <div className="mut xs">Depois que a pessoa aceitar, o diretor ainda precisa aprovar.</div>}
      </div>
    </Modal>
  );
}

function ModalAssumir({ esc, slot, dono, onClose }: { esc: EscalaDoc; slot: string; dono: string; onClose: () => void }) {
  const { efetivo } = useAuth();
  const email = efetivo!.email;
  const { config } = useConfig();
  const { mapa } = useMembros();
  const [run, busy] = useAcao();
  const [motivo, setMotivo] = useState('');
  const culto = esc.cultos.find((c) => parseSlotKey(slot).cultoId === c.id);
  const bloqueio = podeSolicitar(culto, config);
  return (
    <Modal
      titulo="Assumir esta vaga"
      onClose={onClose}
      rodape={
        <>
          <button className="btn ghost" onClick={onClose}>Cancelar</button>
          <button
            className="btn primary"
            disabled={busy || !!bloqueio}
            onClick={async () => {
              const ok = await run(async () => {
                await criarTroca({ tipo: 'assumir', slotDe: '', slotPara: slot, de: email, para: dono, motivo }, esc, { config, membros: mapa });
                invalidar(`trocas:${email}`);
              }, 'Pedido enviado. Quando a pessoa aceitar, a vaga passa para você.');
              if (ok) onClose();
            }}
          >
            Quero assumir
          </button>
        </>
      }
    >
      <p>
        Você vai ficar no lugar de <b>{mapa.get(dono)?.nome || dono}</b> em {culto && `${fmtDataCurta(culto.data)} às ${culto.horario}`}. Ela(e) precisa aceitar.
      </p>
      {bloqueio && <Banner tom="warn">{bloqueio}</Banner>}
      <Field label="Recado (opcional)"><textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Field>
    </Modal>
  );
}

/* ---------------- indisponibilidade ---------------- */

function ModalDisp({ onClose, prazo }: { onClose: () => void; prazo: number | null }) {
  const { efetivo } = useAuth();
  const email = efetivo!.email;
  const q = useQuery<Disponibilidade>(`disp:${email}`, () => lerDisp(email));
  const [run, busy] = useAcao();
  const [datas, setDatas] = useState<string[] | null>(null);
  const [rec, setRec] = useState<number[] | null>(null);
  const [nova, setNova] = useState('');
  const hoje = hojeBRT();
  const d = datas ?? (q.data?.datas || []).filter((x) => x >= hoje);
  const r = rec ?? q.data?.recorrente ?? [];

  return (
    <Modal
      titulo="Minhas indisponibilidades"
      onClose={onClose}
      rodape={
        <>
          <button className="btn ghost" onClick={onClose}>Fechar</button>
          <button
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              const ok = await run(async () => {
                await setDoc(doc(db, 'disponibilidade', email), { datas: [...new Set(d)].sort(), recorrente: r, atualizadoEm: serverTimestamp() });
                invalidar(`disp:${email}`);
              }, 'Indisponibilidades salvas.');
              if (ok) onClose();
            }}
          >
            Salvar
          </button>
        </>
      }
    >
      <p className="mut sm">
        Informe quando você <b>não pode</b> servir. O gerador de escala evita esses dias. É opcional{prazo ? `, mas o diretor gera a escala por volta do dia ${prazo}` : ''}.
      </p>
      <div className="col">
        <Field label="Dias da semana em que nunca posso">
          <Chips valor={r} onChange={setRec} opcoes={DIAS_CURTO.map((n, i) => ({ id: i, nome: n }))} />
        </Field>
        <Field label="Datas específicas">
          <div className="row">
            <input type="date" min={hoje} value={nova} onChange={(e) => setNova(e.target.value)} />
            <button className="btn" onClick={() => { if (nova && !d.includes(nova)) setDatas([...d, nova].sort()); setNova(''); }}>Adicionar</button>
          </div>
        </Field>
        <div className="chips">
          {d.map((x) => (
            <button key={x} className="chip on" onClick={() => setDatas(d.filter((y) => y !== x))} title="Remover">
              {fmtDataCurta(x)} ×
            </button>
          ))}
          {!d.length && <span className="mut sm">Nenhuma data marcada.</span>}
        </div>
      </div>
    </Modal>
  );
}
