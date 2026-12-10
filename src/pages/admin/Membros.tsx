import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Eye, Plus, Search, Trash2, UserPlus, Users } from 'lucide-react';
import { db } from '../../lib/firebase';
import { invalidar, useQuery } from '../../lib/cache';
import { useAuth } from '../../state/Auth';
import { usePublico } from '../../state/Config';
import { useAcao } from '../../state/acao';
import { useToast } from '../../state/Toast';
import { useFoto, useMembros } from '../../lib/hooks';
import { atualizarMembro, criarMembro, decidirFoto, excluirMembro, gerarCarteirinha, lerAnotacao, listarTurmas, regenerarCodigoCarteirinha, salvarAnotacao, salvarTurmasDoMembro, type DadosMembro } from '../../lib/membros';
import { emailKey } from '../../lib/data';
import { DIAS_CURTO, fmtDataBR, hojeBRT } from '../../lib/time';
import { paraCSV } from '../../lib/csv';
import { Avatar, Badge, baixarArquivo, Banner, Check, Chips, Empty, Field, Loading, Modal, Tabs, Titulo } from '../../components/ui';
import type { Membro, Nivel, Situacao, Turma, Turno } from '../../types';

const SIT: Record<Situacao, string> = { ativo: 'Ativo', treinamento: 'Em treinamento', afastado: 'Afastado', desativado: 'Desativado' };
const NIV: Record<Nivel, string> = { iniciante: 'Iniciante', intermediario: 'Intermediário', pleno: 'Pleno' };
const TOM: Record<Situacao, 'ok' | 'info' | 'warn' | 'err'> = { ativo: 'ok', treinamento: 'info', afastado: 'warn', desativado: 'err' };
const TURNOS: { id: Turno; nome: string }[] = [{ id: 'manha', nome: 'Manhã' }, { id: 'tarde', nome: 'Tarde' }, { id: 'noite', nome: 'Noite' }];

export default function Membros() {
  const { lista, loading, reload } = useMembros();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<'todos' | Situacao>('todos');
  const [edit, setEdit] = useState<Membro | 'novo' | null>(null);
  const [turmas, setTurmas] = useState(false);
  const [fotoMembro, setFotoMembro] = useState<Membro | null>(null);

  const vis = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return lista.filter((m) => (filtro === 'todos' ? m.situacao !== 'desativado' : m.situacao === filtro) && (!b || m.nome.toLowerCase().includes(b) || m.email.includes(b)));
  }, [lista, busca, filtro]);
  const contagem = (s: Situacao) => lista.filter((m) => m.situacao === s).length;
  const pendentes = lista.filter((m) => m.fotoPendente);

  function exportar() {
    baixarArquivo('membros.csv', paraCSV([['Nome', 'E-mail', 'Telefone', 'Perfil', 'Nível', 'Situação', 'Entrada', 'Carteirinha'], ...lista.map((m) => [m.nome, m.email, m.telefone || '', m.perfil, NIV[m.nivel], SIT[m.situacao], m.entrada || '', m.carteirinhaNumero || ''])]), 'text/csv;charset=utf-8');
  }

  return (
    <div className="col">
      <Titulo
        sub={`${contagem('ativo')} ativos · ${contagem('treinamento')} em treinamento · ${contagem('afastado')} afastados`}
        acao={
          <>
            <button className="btn" onClick={() => setTurmas(true)}><Users size={17} /> Turmas</button>
            <button className="btn" onClick={exportar}>Exportar CSV</button>
            <button className="btn primary" onClick={() => setEdit('novo')}><UserPlus size={17} /> Novo membro</button>
          </>
        }
      >
        Membros
      </Titulo>

      {pendentes.length > 0 && (
        <Banner tom="info">
          <b>{pendentes.length}</b> foto(s) aguardando aprovação:{' '}
          {pendentes.map((m) => <button key={m.email} className="btn sm" style={{ marginRight: 6 }} onClick={() => setFotoMembro(m)}>{m.nome.split(' ')[0]}</button>)}
        </Banner>
      )}

      <div className="row wrap">
        <div className="field grow" style={{ position: 'relative', minWidth: 200, margin: 0 }}>
          <Search size={16} style={{ position: 'absolute', left: 12, top: 13, opacity: 0.6 }} />
          <input style={{ paddingLeft: 36 }} placeholder="Buscar por nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <Chips unico valor={[filtro]} onChange={(v) => setFiltro((v[0] || 'todos') as typeof filtro)} opcoes={[{ id: 'todos', nome: 'Em atividade' }, { id: 'ativo', nome: 'Ativos' }, { id: 'treinamento', nome: 'Treinamento' }, { id: 'afastado', nome: 'Afastados' }, { id: 'desativado', nome: 'Desativados' }]} />
      </div>

      {loading ? (
        <Loading linhas={4} />
      ) : !vis.length ? (
        <Empty titulo="Nenhum membro encontrado" />
      ) : (
        <div className="card pad0">
          <div className="list">
            {vis.map((m) => <LinhaMembro key={m.email} m={m} onClick={() => setEdit(m)} />)}
          </div>
        </div>
      )}
      <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={reload}>Atualizar lista</button>

      {edit && <MembroModal membro={edit === 'novo' ? null : edit} onClose={() => setEdit(null)} />}
      {turmas && <TurmasModal onClose={() => setTurmas(false)} />}
      {fotoMembro && <FotoModal m={fotoMembro} onClose={() => setFotoMembro(null)} />}
    </div>
  );
}

function LinhaMembro({ m, onClick }: { m: Membro; onClick: () => void }) {
  const f = useFoto(m.email);
  return (
    <div className="item click" onClick={onClick}>
      <Avatar nome={m.nome} src={f.data?.dataUrl} />
      <div className="grow">
        <div className="t">{m.nome}{m.perfil === 'diretor' && <Badge tom="info">Diretor</Badge>}</div>
        <div className="mut sm">{m.email} · {NIV[m.nivel]}{m.situacao === 'afastado' && m.retornoEm ? ` · volta ${fmtDataBR(m.retornoEm)}` : ''}</div>
      </div>
      {m.fotoPendente && <Badge tom="warn">foto</Badge>}
      <Badge tom={TOM[m.situacao]}>{SIT[m.situacao]}</Badge>
    </div>
  );
}

/* ---------------- foto pendente ---------------- */

function FotoModal({ m, onClose }: { m: Membro; onClose: () => void }) {
  const f = useFoto(m.email);
  const { membro } = useAuth();
  const [run, busy] = useAcao();
  const decidir = async (ok: boolean) => {
    const done = await run(async () => {
      await decidirFoto(m, f.data!.pendente!, ok, membro!.nome);
      invalidar(`foto:${m.email}`);
      invalidar('membros');
    }, ok ? 'Foto aprovada.' : 'Foto recusada.');
    if (done) onClose();
  };
  return (
    <Modal titulo={`Foto de ${m.nome}`} onClose={onClose} rodape={<><button className="btn danger" disabled={busy || !f.data?.pendente} onClick={() => void decidir(false)}>Recusar</button><button className="btn primary" disabled={busy || !f.data?.pendente} onClick={() => void decidir(true)}>Aprovar</button></>}>
      {f.loading ? <Loading /> : (
        <div className="row" style={{ justifyContent: 'center', gap: 20 }}>
          {f.data?.dataUrl && <div className="center"><img src={f.data.dataUrl} alt="atual" style={{ width: 120, borderRadius: 12 }} /><div className="mut xs">Atual</div></div>}
          {f.data?.pendente ? <div className="center"><img src={f.data.pendente} alt="nova" style={{ width: 150, borderRadius: 12 }} /><div className="mut xs">Nova</div></div> : <div>Nenhuma foto pendente.</div>}
        </div>
      )}
    </Modal>
  );
}

/* ---------------- cadastro / edição ---------------- */

function MembroModal({ membro, onClose }: { membro: Membro | null; onClose: () => void }) {
  const { membro: eu, setViewAs } = useAuth();
  const { publico } = usePublico();
  const { lista } = useMembros();
  const toast = useToast();
  const nav = useNavigate();
  const [run, busy] = useAcao();
  const novo = !membro;
  const [aba, setAba] = useState<'dados' | 'equipe' | 'mais'>('dados');
  const [f, setF] = useState<DadosMembro>(() => ({
    nome: membro?.nome || '', email: membro?.email || '', telefone: membro?.telefone || '',
    nivel: membro?.nivel || 'iniciante', perfil: membro?.perfil || 'membro', situacao: membro?.situacao || 'treinamento',
    retornoEm: membro?.retornoEm || '', entrada: membro?.entrada || hojeBRT(), restricoes: membro?.restricoes || {}, liberarGate: !!membro?.liberarGate,
  }));
  const set = <K extends keyof DadosMembro>(k: K, v: DadosMembro[K]) => setF((x) => ({ ...x, [k]: v }));
  const turmasQ = useQuery<Turma[]>('turmas', listarTurmas, 5 * 60_000);
  const [minhasTurmas, setMinhasTurmas] = useState<string[] | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const [notaOrig, setNotaOrig] = useState('');
  useEffect(() => {
    if (membro) void lerAnotacao(membro.email).then((t) => { setNota(t); setNotaOrig(t); });
  }, [membro]);
  const selTurmas = minhasTurmas ?? (turmasQ.data || []).filter((t) => membro && t.membros.includes(membro.email)).map((t) => t.id);

  const souEu = !!membro && membro.email === eu?.email;
  const diretoresAtivos = lista.filter((m) => m.perfil === 'diretor' && m.situacao !== 'desativado').length;

  async function salvar() {
    const nome = f.nome.trim();
    const email = emailKey(f.email);
    if (nome.split(/\s+/).length < 2) return toast.erro('Coloque o nome completo (nome e sobrenome): ele vai na carteirinha e no certificado.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast.erro('Informe o e-mail da conta Google da pessoa.');
    if (f.situacao === 'afastado' && !f.retornoEm) return toast.erro('Informe a data de retorno do afastamento.');
    if (souEu && (f.perfil !== 'diretor' || f.situacao === 'desativado') && diretoresAtivos <= 1) return toast.erro('Você é o único diretor. Cadastre outro diretor antes de mudar o seu perfil.');
    const ok = await run(async () => {
      if (novo) {
        const dest = lista.filter((m) => m.situacao !== 'desativado').map((m) => m.email);
        await criarMembro({ ...f, nome, email }, publico.nomeIgreja, eu!.nome, dest);
      } else {
        await atualizarMembro(membro!, { ...f, nome, email }, publico.nomeIgreja, eu!.nome);
        if (nota !== null && nota !== notaOrig) await salvarAnotacao(membro!.email, nota);
        if (minhasTurmas) await salvarTurmasDoMembro(membro!.email, minhasTurmas, turmasQ.data || []);
      }
      invalidar('membros');
      invalidar('turmas');
    }, novo ? 'Membro cadastrado. Peça para ele entrar com o Google.' : 'Alterações salvas.');
    if (ok) onClose();
  }

  async function excluir() {
    if (!membro) return;
    if (souEu) return toast.erro('Você não pode excluir a si mesmo.');
    if (!(await toast.confirmar(`Excluir ${membro.nome} de vez? Foto, progresso em cursos e indisponibilidades serão apagados. Para só tirar o acesso, use “Desativado”.`, { titulo: 'Excluir membro', ok: 'Continuar', perigo: true }))) return;
    if (!(await toast.confirmar(`Confirme novamente: apagar definitivamente ${membro.nome}?`, { titulo: 'Última confirmação', ok: 'Apagar para sempre', perigo: true }))) return;
    const ok = await run(async () => {
      await excluirMembro(membro, eu!.nome);
      invalidar('membros');
    }, 'Membro excluído.');
    if (ok) onClose();
  }

  const rest = f.restricoes || {};
  return (
    <Modal
      wide
      titulo={novo ? 'Novo membro' : membro!.nome}
      onClose={onClose}
      rodape={<><button className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy} onClick={() => void salvar()}>{novo ? 'Cadastrar' : 'Salvar'}</button></>}
    >
      <Tabs valor={aba} onChange={setAba} opcoes={[{ id: 'dados', nome: 'Dados' }, { id: 'equipe', nome: 'Na equipe' }, { id: 'mais', nome: novo ? 'Acesso' : 'Mais' }]} />
      <div className="col" style={{ marginTop: 12 }}>
        {aba === 'dados' && (
          <>
            <Field label="Nome completo" hint="Sai exatamente assim na carteirinha e no certificado."><input value={f.nome} onChange={(e) => set('nome', e.target.value)} /></Field>
            <Field label="E-mail da conta Google" hint={novo ? 'A pessoa precisa entrar com este e-mail.' : 'Não dá para alterar o e-mail depois de cadastrado.'}>
              <input type="email" value={f.email} disabled={!novo} onChange={(e) => set('email', e.target.value)} />
            </Field>
            <Field label="Telefone / WhatsApp"><input type="tel" value={f.telefone || ''} onChange={(e) => set('telefone', e.target.value)} /></Field>
          </>
        )}
        {aba === 'equipe' && (
          <>
            <div className="grid c2">
              <Field label="Perfil">
                <select value={f.perfil} onChange={(e) => set('perfil', e.target.value as Membro['perfil'])}>
                  <option value="membro">Membro</option>
                  <option value="diretor">Diretor (controle total)</option>
                </select>
              </Field>
              <Field label="Nível">
                <select value={f.nivel} onChange={(e) => set('nivel', e.target.value as Nivel)}>
                  {(Object.keys(NIV) as Nivel[]).map((n) => <option key={n} value={n}>{NIV[n]}</option>)}
                </select>
              </Field>
              <Field label="Situação">
                <select value={f.situacao} onChange={(e) => set('situacao', e.target.value as Situacao)}>
                  {(Object.keys(SIT) as Situacao[]).map((s) => <option key={s} value={s}>{SIT[s]}</option>)}
                </select>
              </Field>
              {f.situacao === 'afastado' ? <Field label="Volta em"><input type="date" value={f.retornoEm || ''} onChange={(e) => set('retornoEm', e.target.value)} /></Field> : <Field label="Entrou na equipe em"><input type="date" value={f.entrada || ''} onChange={(e) => set('entrada', e.target.value)} /></Field>}
            </div>
            {f.situacao === 'treinamento' && <div className="banner info">Em treinamento: a pessoa vê a escala e os cursos, recebe carteirinha “treinamento” e não entra no gerador automático.</div>}
            <Field label="Só pode servir nestes turnos (vazio = qualquer)">
              <Chips valor={rest.turnos || []} onChange={(v) => set('restricoes', { ...rest, turnos: v as Turno[] })} opcoes={TURNOS} />
            </Field>
            <Field label="Só pode servir nestes dias (vazio = qualquer)">
              <Chips valor={rest.diasSemana || []} onChange={(v) => set('restricoes', { ...rest, diasSemana: v as number[] })} opcoes={DIAS_CURTO.map((n, i) => ({ id: i, nome: n }))} />
            </Field>
            {!novo && (
              <Field label="Turmas">
                <Chips valor={selTurmas} onChange={setMinhasTurmas} opcoes={(turmasQ.data || []).map((t) => ({ id: t.id, nome: t.nome }))} />
                {!(turmasQ.data || []).length && <div className="mut xs">Nenhuma turma criada. Use o botão “Turmas”.</div>}
              </Field>
            )}
          </>
        )}
        {aba === 'mais' && (
          <>
            <Check checked={!!f.liberarGate} onChange={(v) => set('liberarGate', v)}>Dispensar a exigência de notificações para esta pessoa (exceção, ex.: aparelho que não suporta)</Check>
            {!novo && (
              <>
                <Field label="Anotações privadas (só diretores veem)"><textarea rows={4} value={nota ?? ''} onChange={(e) => setNota(e.target.value)} placeholder="Ex.: prefere mesa de som; só chega depois das 19h…" /></Field>
                <div className="card col gap-sm">
                  <b>Carteirinha</b>
                  <div className="mut sm">Número: {membro!.carteirinhaNumero || '—'} · Código: {membro!.carteirinhaCodigo || '—'}</div>
                  {!membro!.carteirinhaCodigo && (
                    <button className="btn sm primary" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => run(async () => { await gerarCarteirinha(membro!, publico.nomeIgreja, eu!.nome); invalidar('membros'); }, 'Carteirinha gerada.')}>
                      Gerar carteirinha
                    </button>
                  )}
                  <button
                    className="btn sm"
                    style={{ alignSelf: 'flex-start' }}
                    disabled={busy || !membro!.carteirinhaCodigo}
                    onClick={async () => {
                      if (!(await toast.confirmar('Gerar um novo código invalida o QR code da carteirinha atual (ex.: carteirinha vazada). Continuar?', { ok: 'Gerar novo código' }))) return;
                      await run(async () => { await regenerarCodigoCarteirinha(membro!, publico.nomeIgreja, eu!.nome); invalidar('membros'); }, 'Novo código gerado.');
                    }}
                  >
                    Gerar novo código do QR
                  </button>
                </div>
                <div className="row wrap">
                  <button className="btn" onClick={() => { setViewAs(membro!); onClose(); nav('/'); }}><Eye size={17} /> Ver o app como esta pessoa</button>
                  {!souEu && <button className="btn danger" onClick={() => void excluir()}><Trash2 size={17} /> Excluir definitivamente</button>}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

/* ---------------- turmas ---------------- */

function TurmasModal({ onClose }: { onClose: () => void }) {
  const q = useQuery<Turma[]>('turmas', listarTurmas, 5 * 60_000);
  const { lista } = useMembros();
  const [run, busy] = useAcao();
  const toast = useToast();
  const [nome, setNome] = useState('');
  const [aberta, setAberta] = useState<string | null>(null);

  return (
    <Modal wide titulo="Turmas" onClose={onClose} rodape={<button className="btn" onClick={onClose}>Fechar</button>}>
      <p className="mut sm">Turmas servem para liberar cursos para um grupo (ex.: “Turma de treinamento 2026”).</p>
      <div className="row">
        <input style={{ flex: 1 }} placeholder="Nome da nova turma" value={nome} onChange={(e) => setNome(e.target.value)} />
        <button className="btn primary" disabled={busy || !nome.trim()} onClick={async () => {
          const ok = await run(async () => { await addDoc(collection(db, 'turmas'), { nome: nome.trim(), membros: [], criadoEm: serverTimestamp() }); invalidar('turmas'); }, 'Turma criada.');
          if (ok) setNome('');
        }}><Plus size={17} /> Criar</button>
      </div>
      <div className="col" style={{ marginTop: 12 }}>
        {(q.data || []).map((t) => (
          <div key={t.id} className="card col gap-sm">
            <div className="row between">
              <b>{t.nome} <span className="mut sm">({t.membros.length})</span></b>
              <div className="row">
                <button className="btn sm" onClick={() => setAberta(aberta === t.id ? null : t.id)}>{aberta === t.id ? 'Fechar' : 'Escolher membros'}</button>
                <button className="btn sm danger" onClick={async () => {
                  if (await toast.confirmar(`Apagar a turma “${t.nome}”? Os membros não são apagados.`, { perigo: true, ok: 'Apagar' })) await run(async () => { await deleteDoc(doc(db, 'turmas', t.id)); invalidar('turmas'); }, 'Turma apagada.');
                }}><Trash2 size={15} /></button>
              </div>
            </div>
            {aberta === t.id && (
              <Chips
                valor={t.membros}
                onChange={async (v) => { await run(async () => { await updateDoc(doc(db, 'turmas', t.id), { membros: v }); invalidar('turmas'); }); }}
                opcoes={lista.filter((m) => m.situacao !== 'desativado').map((m) => ({ id: m.email, nome: m.nome }))}
              />
            )}
          </div>
        ))}
        {!q.loading && !(q.data || []).length && <Empty titulo="Nenhuma turma ainda" />}
      </div>
    </Modal>
  );
}
