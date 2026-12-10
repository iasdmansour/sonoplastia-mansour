import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { AlertTriangle, CalendarPlus, Check, ChevronLeft, ChevronRight, ClipboardCopy, Dices, Pencil, Save, Send, Settings2, Trash2, Undo2, Wand2 } from 'lucide-react';
import { db } from '../../lib/firebase';
import { invalidar, useQuery } from '../../lib/cache';
import { useAuth } from '../../state/Auth';
import { useConfig, usePublico } from '../../state/Config';
import { useAcao } from '../../state/acao';
import { useToast } from '../../state/Toast';
import { useEscala, useMembros, useModelos } from '../../lib/hooks';
import { listarDisp, lerEscala } from '../../lib/data';
import { afetadosPorEdicao } from '../../lib/escalaUtil';
import { contarSlots, cultosDoMes, gerarEscala, hashVagasDe, idCulto, ordenarCultos, parseSlotKey, vagasDoCulto, type MembroGer } from '../../lib/escalaGen';
import { enviarNotificacao } from '../../lib/notify';
import { auditar } from '../../lib/audit';
import { DIAS_CURTO, addMeses, diaSemana, fmtDataCurta, fmtMes, fmtMesTitulo, mesAtual, parseData, turnoDe } from '../../lib/time';
import { Badge, Banner, Empty, Field, Loading, Modal, Sec, Titulo } from '../../components/ui';
import CultosFixos from './CultosFixos';
import type { Ciencia, CultoEscala, Disponibilidade, EscalaDoc } from '../../types';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const vazio = (mes: string): EscalaDoc => ({ mes, status: 'rascunho', cultos: [], slots: {}, versao: 0 });

export default function EscalaAdmin() {
  const { membro } = useAuth();
  const { config } = useConfig();
  const { publico } = usePublico();
  const { lista, mapa } = useMembros();
  const modelos = useModelos();
  const toast = useToast();
  const [run, busy] = useAcao();

  const [mes, setMes] = useState(mesAtual());
  const q = useEscala(mes);
  const [draft, setDraft] = useState<EscalaDoc | null>(null);
  const [orig, setOrig] = useState<EscalaDoc | null>(null);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [fixos, setFixos] = useState(false);
  const [editCulto, setEditCulto] = useState<CultoEscala | 'novo' | null>(null);

  const dispQ = useQuery<Record<string, Disponibilidade>>('disp:todas', listarDisp, 2 * 60_000);
  const disp = dispQ.data || {};

  useEffect(() => {
    if (q.loading || dirtyRef.current) return;
    setDraft(q.data ? clone(q.data) : null);
    setOrig(q.data ? clone(q.data) : null);
    setAvisos([]);
  }, [q.data, q.loading, mes]);

  const mexer = (d: EscalaDoc) => { setDraft(d); setDirty(true); dirtyRef.current = true; };
  const limparSujo = () => { setDirty(false); dirtyRef.current = false; };

  async function trocarMes(novo: string) {
    if (dirty && !(await toast.confirmar('Você tem alterações não salvas nesta escala. Descartar?', { ok: 'Descartar', perigo: true }))) return;
    limparSujo();
    setDraft(null);
    setMes(novo);
  }

  const publicada = draft?.status === 'publicada';
  const ativos = useMemo(() => lista.filter((m) => m.situacao === 'ativo'), [lista]);
  const escalaveis = useMemo(() => lista.filter((m) => m.situacao === 'ativo' || m.situacao === 'treinamento'), [lista]);
  const contagem = useMemo(() => contarSlots(draft?.slots || {}), [draft?.slots]);
  const vagasTotal = useMemo(() => (draft?.cultos || []).reduce((n, c) => n + vagasDoCulto(c).length, 0), [draft?.cultos]);
  const vagasAbertas = useMemo(() => (draft?.cultos || []).reduce((n, c) => n + vagasDoCulto(c).filter((v) => !draft!.slots[v.key]).length, 0), [draft]);

  /* ---------- montar / gerar ---------- */

  function montar() {
    const cultos = cultosDoMes(mes, modelos.data || []);
    if (!cultos.length) return toast.erro('Nenhum culto fixo ativo neste mês. Cadastre em “Cultos fixos”.');
    mexer({ ...vazio(mes), cultos });
  }

  async function gerar(preservar: boolean) {
    if (!draft) return;
    await run(async () => {
      const prev = await lerEscala(addMeses(mes, -1));
      const ultimo: Record<string, string> = {};
      if (prev) for (const [k, em] of Object.entries(prev.slots)) {
        const c = prev.cultos.find((x) => x.id === parseSlotKey(k).cultoId);
        if (em && c && (!ultimo[em] || ultimo[em] < c.data)) ultimo[em] = c.data;
      }
      const membros: MembroGer[] = ativos.map((m) => ({ email: m.email, nome: m.nome, nivel: m.nivel, situacao: m.situacao, restricoes: m.restricoes }));
      const manter = preservar ? Object.fromEntries(Object.entries(draft.slots).filter(([, v]) => v)) : undefined;
      const r = gerarEscala({ cultos: draft.cultos, membros, disp, regras: config.regras, ultimoServico: ultimo, seed: Math.floor(Math.random() * 2 ** 31), preservar: manter });
      mexer({ ...draft, slots: r.slots });
      setAvisos([...(r.vazias.length ? [`${r.vazias.length} vaga(s) ficaram em aberto: não havia ninguém disponível. Preencha à mão.`] : []), ...r.avisos]);
    });
  }

  /* ---------- edição manual ---------- */

  const setVaga = (key: string, email: string) => draft && mexer({ ...draft, slots: { ...draft.slots, [key]: email } });

  function problema(email: string, c: CultoEscala): string | null {
    if (!email) return null;
    const m = mapa.get(email);
    const dow = diaSemana(c.data);
    const d = disp[email];
    if (!m || m.situacao === 'desativado') return 'Pessoa desativada';
    if (m.situacao === 'afastado') return 'Afastado(a)';
    if (d?.datas?.includes(c.data) || d?.recorrente?.includes(dow)) return 'Marcou indisponível neste dia';
    if (m.restricoes?.turnos?.length && !m.restricoes.turnos.includes(turnoDe(c.horario))) return 'Fora do turno permitido';
    if (m.restricoes?.diasSemana?.length && !m.restricoes.diasSemana.includes(dow)) return 'Fora dos dias permitidos';
    const vezes = vagasDoCulto(c).filter((v) => draft!.slots[v.key] === email).length;
    if (vezes > 1) return 'Repetido(a) neste culto';
    return null;
  }

  function salvarCulto(c: CultoEscala, novo: boolean) {
    if (!draft) return;
    const cultos = novo ? [...draft.cultos, c] : draft.cultos.map((x) => (x.id === c.id ? c : x));
    mexer({ ...draft, cultos: ordenarCultos(cultos) });
    setEditCulto(null);
  }

  async function removerCulto(c: CultoEscala) {
    if (!draft) return;
    if (!(await toast.confirmar(`Remover o culto de ${fmtDataCurta(c.data)} às ${c.horario}?${publicada ? ' Quem estava escalado será avisado.' : ''}`, { perigo: true, ok: 'Remover' }))) return;
    mexer({ ...draft, cultos: draft.cultos.filter((x) => x.id !== c.id) });
  }

  /* ---------- salvar / publicar ---------- */

  const descCultoId = (id: string, a?: EscalaDoc | null) => {
    const c = (draft?.cultos.find((x) => x.id === id)) || a?.cultos.find((x) => x.id === id);
    return c ? `${fmtDataCurta(c.data)} ${c.horario}` : 'um culto';
  };

  async function gravar(publicarAgora: boolean) {
    if (!draft) return;
    if (publicarAgora && vagasAbertas > 0 && !(await toast.confirmar(`Ainda há ${vagasAbertas} vaga(s) em aberto. Publicar mesmo assim?`, { ok: 'Publicar' }))) return;
    if (publicarAgora && !draft.cultos.length) return toast.erro('A escala não tem cultos.');
    const ok = await run(async () => {
      const ref = doc(db, 'escalas', mes);
      const fresh = await getDoc(ref);
      const base = fresh.exists() ? (fresh.data() as EscalaDoc) : null;
      let slots: Record<string, string> = { ...draft.slots };
      // se um membro fez uma troca enquanto eu editava, mantém a troca e aplica só o que EU mudei
      if (base && base.status === 'publicada' && orig) {
        const merged: Record<string, string> = { ...(base.slots || {}) };
        for (const k of new Set([...Object.keys(orig.slots), ...Object.keys(draft.slots)])) {
          if ((orig.slots[k] || '') !== (draft.slots[k] || '')) merged[k] = draft.slots[k] || '';
        }
        slots = merged;
      }
      const validas = new Set(draft.cultos.flatMap((c) => vagasDoCulto(c).map((v) => v.key)));
      slots = Object.fromEntries([...validas].map((k) => [k, slots[k] || '']));
      const status = publicarAgora ? 'publicada' : draft.status;
      const primeira = publicarAgora && base?.status !== 'publicada';
      const dados = {
        mes, status, cultos: clone(draft.cultos), slots,
        versao: (base?.versao || 0) + (status === 'publicada' ? 1 : 0),
        atualizadoEm: serverTimestamp(), ...(primeira ? { publicadoEm: serverTimestamp() } : {}),
      };
      if (fresh.exists()) await updateDoc(ref, dados);
      else await setDoc(ref, dados);

      // avisos para a equipe
      const depois = { ...draft, slots };
      if (primeira) {
        const por = new Map<string, string[]>();
        for (const [k, em] of Object.entries(slots)) {
          if (!em) continue;
          const c = depois.cultos.find((x) => x.id === parseSlotKey(k).cultoId);
          if (c) por.set(em, [...(por.get(em) || []), `${fmtDataCurta(c.data)} ${c.horario}`]);
        }
        const todos = lista.filter((m) => m.situacao === 'ativo' || m.situacao === 'treinamento').map((m) => m.email);
        for (const [em, ds] of por) {
          await enviarNotificacao({ para: [em], tipo: 'escala_nova', url: '/escala', titulo: `Escala de ${fmtMes(mes)} publicada`, corpo: `Você serve em: ${ds.sort().join(' · ')}. Abra e confirme que está ciente.`, de: membro!.email });
        }
        const sem = todos.filter((e) => !por.has(e));
        if (sem.length) await enviarNotificacao({ para: sem, tipo: 'escala_nova', url: '/escala', titulo: `Escala de ${fmtMes(mes)} publicada`, corpo: 'Veja a escala completa no app.', de: membro!.email });
      } else if (base?.status === 'publicada' && orig) {
        const afet = afetadosPorEdicao(orig.slots, slots);
        for (const [em, mud] of afet) {
          const ent = mud.filter((x) => x.startsWith('entrou:')).map((x) => descCultoId(parseSlotKey(x.slice(7)).cultoId, orig));
          const sai = mud.filter((x) => x.startsWith('saiu:')).map((x) => descCultoId(parseSlotKey(x.slice(5)).cultoId, orig));
          const partes = [ent.length ? `Você entrou em: ${ent.join(', ')}` : '', sai.length ? `Você saiu de: ${sai.join(', ')}` : ''].filter(Boolean);
          await enviarNotificacao({ para: [em], tipo: 'escala_editada', url: '/escala', titulo: 'Sua escala foi alterada', corpo: partes.join('. '), prioridade: 'importante', de: membro!.email });
        }
        // culto que mudou de data/horário
        for (const c of draft.cultos) {
          const antes = orig.cultos.find((x) => x.id === c.id);
          if (!antes || (antes.data === c.data && antes.horario === c.horario)) continue;
          const quem = vagasDoCulto(c).map((v) => slots[v.key]).filter(Boolean);
          if (quem.length) await enviarNotificacao({ para: quem, tipo: 'escala_editada', url: '/escala', titulo: 'Culto remarcado', corpo: `${antes.nome}: de ${fmtDataCurta(antes.data)} ${antes.horario} para ${fmtDataCurta(c.data)} ${c.horario}.`, prioridade: 'importante', de: membro!.email });
        }
      }
      await auditar(membro!.nome, publicarAgora ? 'Publicou escala' : 'Salvou escala', mes);
      invalidar('escala:'); invalidar('ciencia:');
      limparSujo();
    }, publicarAgora ? 'Escala publicada e equipe avisada!' : 'Salvo.');
    if (ok) q.reload();
  }

  async function despublicar() {
    if (!(await toast.confirmar('Voltar a escala para rascunho? Os membros deixam de enxergá-la até você publicar de novo.', { ok: 'Voltar para rascunho' }))) return;
    await run(async () => {
      await updateDoc(doc(db, 'escalas', mes), { status: 'rascunho', atualizadoEm: serverTimestamp() });
      await auditar(membro!.nome, 'Despublicou escala', mes);
      invalidar('escala:');
    }, 'Escala voltou para rascunho.');
    q.reload();
  }

  async function apagar() {
    if (!(await toast.confirmar(`Apagar a escala de ${fmtMes(mes)} por completo?`, { perigo: true, ok: 'Apagar' }))) return;
    await run(async () => {
      await deleteDoc(doc(db, 'escalas', mes));
      await auditar(membro!.nome, 'Apagou escala', mes);
      invalidar('escala:');
      limparSujo();
      setDraft(null); setOrig(null);
    }, 'Escala apagada.');
  }

  function copiarWhats() {
    if (!draft) return;
    const L: string[] = [`*Escala de ${fmtMes(mes)}*`, `_${publico.nomeIgreja} · Sonoplastia_`, ''];
    for (const c of draft.cultos) {
      L.push(`*${DIAS_CURTO[diaSemana(c.data)]} ${fmtDataCurta(c.data)} · ${c.horario} · ${c.nome}*`);
      for (const v of vagasDoCulto(c)) {
        const f = config.funcoes.find((x) => x.id === v.funcaoId)?.nome || v.funcaoId;
        L.push(`${f}: ${mapa.get(draft.slots[v.key])?.nome || '— em aberto —'}`);
      }
      L.push('');
    }
    void navigator.clipboard.writeText(L.join('\n')).then(() => toast.ok('Texto copiado. É só colar no WhatsApp.'), () => toast.erro('Não consegui copiar neste navegador.'));
  }

  const fn = (id: string) => config.funcoes.find((f) => f.id === id)?.nome || id;

  return (
    <div className="col">
      <Titulo
        sub={config.prazoIndisponibilidade ? `Os membros informam indisponibilidades até o dia ${config.prazoIndisponibilidade}.` : undefined}
        acao={<><button className="btn" onClick={() => setFixos(true)}><Settings2 size={17} /> Cultos fixos</button>{draft && <button className="btn" onClick={copiarWhats}><ClipboardCopy size={17} /> Copiar p/ WhatsApp</button>}</>}
      >
        Gerar escala
      </Titulo>

      <div className="row between">
        <button className="btn icon" onClick={() => void trocarMes(addMeses(mes, -1))} aria-label="Mês anterior"><ChevronLeft /></button>
        <div className="center"><b>{fmtMesTitulo(mes)}</b>
          <div>{!draft ? <Badge>não criada</Badge> : publicada ? <Badge tom="ok">publicada</Badge> : <Badge tom="warn">rascunho</Badge>} {dirty && <Badge tom="err">alterações não salvas</Badge>}</div></div>
        <button className="btn icon" onClick={() => void trocarMes(addMeses(mes, 1))} aria-label="Próximo mês"><ChevronRight /></button>
      </div>

      {q.loading && !draft ? <Loading linhas={3} /> : !draft ? (
        <Empty icone={<CalendarPlus />} titulo={`Ainda não há escala de ${fmtMes(mes)}`}>
          <button className="btn primary" style={{ marginTop: 10 }} onClick={montar}>Montar os cultos do mês</button>
          {!(modelos.data || []).length && <div className="mut sm" style={{ marginTop: 8 }}>Primeiro cadastre os cultos que se repetem toda semana em “Cultos fixos”.</div>}
        </Empty>
      ) : (
        <>
          <div className="row wrap">
            <button className="btn primary" disabled={busy || !draft.cultos.length} onClick={() => void gerar(vagasAbertas !== vagasTotal)}>
              <Wand2 size={17} /> {vagasAbertas === vagasTotal ? 'Gerar automaticamente' : 'Preencher vagas em aberto'}
            </button>
            {vagasAbertas !== vagasTotal && (
              <button className="btn" disabled={busy} onClick={async () => { if (await toast.confirmar('Refazer tudo apaga as escolhas atuais (inclusive as manuais). Continuar?', { ok: 'Refazer tudo', perigo: true })) await gerar(false); }}><Dices size={17} /> Refazer tudo</button>
            )}
            <button className="btn" onClick={() => setEditCulto('novo')}><CalendarPlus size={17} /> Culto extra</button>
            <div className="grow" />
            <button className="btn" disabled={busy || !dirty} onClick={() => void gravar(false)}><Save size={17} /> {publicada ? 'Salvar alterações' : 'Salvar rascunho'}</button>
            {!publicada && <button className="btn ok" disabled={busy} onClick={() => void gravar(true)}><Send size={17} /> Publicar</button>}
          </div>

          {publicada && dirty && <Banner tom="info">Ao salvar, só as pessoas que mudaram de vaga recebem aviso.</Banner>}
          {vagasAbertas > 0 && <Banner tom="warn" icone={<AlertTriangle size={18} />}>{vagasAbertas} de {vagasTotal} vagas em aberto.</Banner>}
          {avisos.length > 0 && <Banner tom="info"><ul style={{ margin: 0, paddingLeft: 18 }}>{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul></Banner>}

          <div className="card col gap-sm">
            <b>Quantas vezes cada um serve</b>
            <div className="chips">
              {escalaveis.map((m) => (
                <span key={m.email} className={`chip ${contagem[m.email] ? 'on' : ''}`} style={!contagem[m.email] && m.situacao === 'ativo' ? { borderColor: 'var(--warn)' } : undefined}>
                  {m.nome.split(' ')[0]} · {contagem[m.email] || 0}
                </span>
              ))}
            </div>
          </div>

          {draft.cultos.map((c) => (
            <div key={c.id} className="culto">
              <div className="head">
                <div className="date-box"><b>{parseData(c.data).d}</b><span>{DIAS_CURTO[diaSemana(c.data)]}</span></div>
                <div className="grow"><div style={{ fontWeight: 700 }}>{c.nome}</div><div className="mut sm">{fmtDataCurta(c.data)} · {c.horario}{c.extra ? ' · extra' : ''}{c.obs ? ` · ${c.obs}` : ''}</div></div>
                <button className="btn sm" onClick={() => setEditCulto(c)} aria-label="Editar culto"><Pencil size={15} /></button>
                <button className="btn sm danger" onClick={() => void removerCulto(c)} aria-label="Remover culto"><Trash2 size={15} /></button>
              </div>
              {vagasDoCulto(c).map((v) => {
                const atual = draft.slots[v.key] || '';
                const p = problema(atual, c);
                const ops = escalaveis.some((m) => m.email === atual) || !atual ? escalaveis : [...escalaveis, mapa.get(atual)!].filter(Boolean);
                return (
                  <div key={v.key} className={`slot ${!atual ? 'vazia' : ''}`}>
                    <div className="fn">{fn(v.funcaoId)}</div>
                    <select className="grow" value={atual} onChange={(e) => setVaga(v.key, e.target.value)} style={p ? { borderColor: 'var(--warn)' } : undefined}>
                      <option value="">— em aberto —</option>
                      {ops.map((m) => (
                        <option key={m.email} value={m.email}>{m.nome}{m.situacao === 'treinamento' ? ' (treinamento)' : m.situacao === 'afastado' ? ' (afastado)' : ''}</option>
                      ))}
                    </select>
                    {p && <span title={p} className="mut xs" style={{ color: 'var(--warn)' }}><AlertTriangle size={14} style={{ verticalAlign: 'middle' }} /> {p}</span>}
                  </div>
                );
              })}
            </div>
          ))}
          {!draft.cultos.length && <Empty titulo="Sem cultos neste mês" />}

          {publicada && !dirty && <PainelCiencia mes={mes} draft={draft} />}

          <div className="row wrap" style={{ marginTop: 8 }}>
            {publicada && <button className="btn sm" onClick={() => void despublicar()}><Undo2 size={15} /> Voltar para rascunho</button>}
            <button className="btn sm danger" onClick={() => void apagar()}><Trash2 size={15} /> Apagar esta escala</button>
          </div>
        </>
      )}

      {fixos && <CultosFixos onClose={() => setFixos(false)} />}
      {editCulto && draft && <CultoModal mes={mes} inicial={editCulto === 'novo' ? null : editCulto} existentes={draft.cultos} onClose={() => setEditCulto(null)} onSalvar={salvarCulto} />}
    </div>
  );
}

/* ---------------- ciência ---------------- */

function PainelCiencia({ mes, draft }: { mes: string; draft: EscalaDoc }) {
  const { mapa } = useMembros();
  const [run, busy] = useAcao();
  const q = useQuery<Record<string, string>>(`ciencia:todos:${mes}`, async () => {
    const s = await getDocs(query(collection(db, 'ciencias'), where('mes', '==', mes)));
    return Object.fromEntries(s.docs.map((d) => [(d.data() as Ciencia).email, (d.data() as Ciencia).hash]));
  }, 60_000);
  const escalados = [...new Set(Object.values(draft.slots).filter(Boolean))];
  const pend = escalados.filter((e) => q.data?.[e] !== hashVagasDe(e, draft.slots));
  return (
    <div className="card col gap-sm">
      <Sec acao={<button className="btn sm" disabled={busy || !pend.length} onClick={() => run(async () => {
        await enviarNotificacao({ para: pend, tipo: 'escala_nova', url: '/escala', titulo: 'Confirme que está ciente da escala', corpo: 'Abra a escala e toque em “Estou ciente”.' });
      }, 'Lembrete enviado.')}>Lembrar quem falta</button>}>Confirmações de ciência</Sec>
      {q.loading ? <Loading /> : (
        <div className="chips">
          {escalados.map((e) => {
            const ok = q.data?.[e] === hashVagasDe(e, draft.slots);
            return <span key={e} className={`chip ${ok ? 'on' : ''}`}>{ok ? <Check size={13} /> : '⏳'} {mapa.get(e)?.nome.split(' ')[0] || e}</span>;
          })}
        </div>
      )}
      <div className="mut xs">{escalados.length - pend.length} de {escalados.length} confirmaram.</div>
    </div>
  );
}

/* ---------------- culto (novo / editar) ---------------- */

function CultoModal({ mes, inicial, existentes, onClose, onSalvar }: {
  mes: string; inicial: CultoEscala | null; existentes: CultoEscala[]; onClose: () => void; onSalvar: (c: CultoEscala, novo: boolean) => void;
}) {
  const { config } = useConfig();
  const toast = useToast();
  const [data, setData] = useState(inicial?.data || `${mes}-01`);
  const [horario, setHorario] = useState(inicial?.horario || '19:00');
  const [nome, setNome] = useState(inicial?.nome || 'Evento especial');
  const [obs, setObs] = useState(inicial?.obs || '');
  const [qtd, setQtd] = useState<Record<string, number>>(() => Object.fromEntries(config.funcoes.map((f) => [f.id, inicial?.vagas.find((v) => v.funcaoId === f.id)?.qtd ?? (f.id === config.funcoes[0]?.id ? 1 : 0)])));
  const fimMes = `${mes}-${String(new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate()).padStart(2, '0')}`;

  function ok() {
    if (!data.startsWith(mes)) return toast.erro(`A data precisa estar em ${fmtMes(mes)}.`);
    if (!nome.trim()) return toast.erro('Dê um nome ao culto.');
    const vagas = config.funcoes.map((f) => ({ funcaoId: f.id, qtd: qtd[f.id] || 0 })).filter((v) => v.qtd > 0);
    if (!vagas.length) return toast.erro('Defina pelo menos uma vaga.');
    let id = inicial?.id || '';
    if (!id) {
      do id = idCulto(data, horario, `x${Math.random().toString(36).slice(2, 5)}`); while (existentes.some((c) => c.id === id));
    }
    onSalvar({ ...(inicial || {}), id, data, horario, nome: nome.trim(), obs: obs.trim() || undefined, extra: inicial ? inicial.extra : true, vagas } as CultoEscala, !inicial);
  }

  return (
    <Modal titulo={inicial ? 'Editar culto' : 'Culto ou evento extra'} onClose={onClose} rodape={<><button className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={ok}>{inicial ? 'Aplicar' : 'Adicionar'}</button></>}>
      <div className="col">
        <Field label="Nome"><input value={nome} onChange={(e) => setNome(e.target.value)} /></Field>
        <div className="grid c2">
          <Field label="Data"><input type="date" min={`${mes}-01`} max={fimMes} value={data} onChange={(e) => setData(e.target.value)} /></Field>
          <Field label="Horário"><input type="time" value={horario} onChange={(e) => setHorario(e.target.value)} /></Field>
        </div>
        <Field label="Vagas por função">
          <div className="col gap-sm">{config.funcoes.map((f) => (
            <div key={f.id} className="row between"><span>{f.nome}</span><input type="number" min={0} max={8} style={{ width: 80 }} value={qtd[f.id] || 0} onChange={(e) => setQtd({ ...qtd, [f.id]: Math.max(0, Math.min(8, Number(e.target.value) || 0)) })} /></div>
          ))}</div>
        </Field>
        <Field label="Observação"><input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: ensaio às 17h" /></Field>
      </div>
    </Modal>
  );
}
