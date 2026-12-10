import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { ArrowDown, ArrowUp, BookOpen, ChevronLeft, FileText, Headphones, Image as Img, Monitor, Plus, Save, ScrollText, Trash2, PlayCircle } from 'lucide-react';
import { db } from '../../lib/firebase';
import { invalidar, useQuery } from '../../lib/cache';
import { useAuth } from '../../state/Auth';
import { useConfig, useImagens, usePublico } from '../../state/Config';
import { useAcao } from '../../state/acao';
import { useToast } from '../../state/Toast';
import { useMembros } from '../../lib/hooks';
import { lerAula, lerCurso, quemTemAcesso, sincronizarMatriculas, todasAulas } from '../../lib/cursos';
import { listarTurmas } from '../../lib/membros';
import { enviarNotificacao } from '../../lib/notify';
import { auditar } from '../../lib/audit';
import { ehHttp } from '../../lib/media';
import { desenharCertificado } from '../../lib/draw';
import { ehTelaGrande } from '../../lib/pwa';
import { Badge, Check, Chips, Field, Loading, Tabs, Titulo } from '../../components/ui';
import RichEditor from '../../components/RichEditor';
import Midia from '../../components/Midia';
import ProvaEditor, { provaNova, validarProva } from '../../components/ProvaEditor';
import type { Aula, AulaMeta, AulaTipo, Curso, Situacao, Turma } from '../../types';

const uid = () => Math.random().toString(36).slice(2, 8);
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o));
const TIPOS: { id: AulaTipo; nome: string }[] = [
  { id: 'texto', nome: 'Texto' }, { id: 'video', nome: 'Vídeo (link)' }, { id: 'imagem', nome: 'Imagem (link)' },
  { id: 'audio', nome: 'Áudio (link)' }, { id: 'pdf', nome: 'PDF (link)' }, { id: 'prova', nome: 'Prova' },
];
const icone = (t: AulaTipo) => t === 'video' ? <PlayCircle size={15} /> : t === 'audio' ? <Headphones size={15} /> : t === 'imagem' ? <Img size={15} /> : t === 'prova' ? <ScrollText size={15} /> : <FileText size={15} />;

export default function Estudio() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const { membro } = useAuth();
  const { lista } = useMembros();
  const toast = useToast();
  const [run, busy] = useAcao();
  const [curso, setCurso] = useState<Curso | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [aulas, setAulas] = useState<Record<string, Aula>>({});
  const sujas = useRef(new Set<string>());
  const [removidas, setRemovidas] = useState<string[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [aba, setAba] = useState<'geral' | 'conteudo' | 'acesso' | 'certificado'>('conteudo');
  const [dirty, setDirty] = useState(false);
  const [estruturaMudou, setEstrutura] = useState(false);
  const [refazer, setRefazer] = useState(false);
  const outros = useQuery<Curso[]>('adm:cursos-simples', async () => {
    const { collection, getDocs } = await import('firebase/firestore');
    const s = await getDocs(collection(db, 'cursos'));
    return s.docs.map((d) => ({ ...(d.data() as Curso), id: d.id }));
  }, 2 * 60_000);
  const turmasQ = useQuery<Turma[]>('turmas', listarTurmas, 5 * 60_000);

  useEffect(() => {
    void lerCurso(id).then((c) => { setCurso(c); setCarregando(false); });
  }, [id]);

  useEffect(() => {
    if (!dirty) return;
    const f = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, [dirty]);

  useEffect(() => {
    if (!curso || !sel || aulas[sel]) return;
    void lerAula(curso.id, sel).then((a) => {
      const meta = todasAulas(curso).find((x) => x.id === sel);
      setAulas((s) => ({ ...s, [sel]: a || { id: sel, tipo: meta?.tipo || 'texto', titulo: meta?.titulo || '' } }));
    });
  }, [sel, curso]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ehTelaGrande()) {
    return (
      <div className="only-desktop-msg">
        <Monitor size={48} />
        <h2>Abra no computador</h2>
        <p className="mut">O editor de cursos só funciona em tela grande (computador).</p>
        <Link className="btn" to="/admin/cursos">Voltar</Link>
      </div>
    );
  }
  if (carregando) return <Loading linhas={4} />;
  if (!curso) return <div className="card">Curso não encontrado. <Link to="/admin/cursos">Voltar</Link></div>;

  const mexer = (c: Curso, estrutura = false) => { setCurso(c); setDirty(true); if (estrutura) setEstrutura(true); };
  const set = (patch: Partial<Curso>) => mexer({ ...curso, ...patch });
  const aulaSel = sel ? aulas[sel] : undefined;

  function mudarAula(patch: Partial<Aula>) {
    if (!sel || !aulaSel) return;
    const nova = { ...aulaSel, ...patch };
    setAulas({ ...aulas, [sel]: nova });
    sujas.current.add(sel);
    const meta = { titulo: nova.titulo, tipo: nova.tipo };
    mexer({ ...curso!, modulos: curso!.modulos.map((m) => ({ ...m, aulas: m.aulas.map((a) => (a.id === sel ? { ...a, ...meta } : a)) })) }, true);
  }

  function addModulo() {
    mexer({ ...curso!, modulos: [...curso!.modulos, { id: 'm' + uid(), titulo: `Módulo ${curso!.modulos.length + 1}`, aulas: [] }] }, true);
  }
  function addAula(modId: string, tipo: AulaTipo) {
    const meta: AulaMeta = { id: 'a' + uid(), titulo: tipo === 'prova' ? 'Prova' : 'Nova aula', tipo };
    const aula: Aula = { id: meta.id, tipo, titulo: meta.titulo, ...(tipo === 'prova' ? { prova: provaNova(curso!.notaMinima) } : {}), ...(tipo === 'texto' ? { html: '' } : { url: '', descricao: '' }) };
    setAulas({ ...aulas, [meta.id]: aula });
    sujas.current.add(meta.id);
    mexer({ ...curso!, modulos: curso!.modulos.map((m) => (m.id === modId ? { ...m, aulas: [...m.aulas, meta] } : m)) }, true);
    setSel(meta.id);
    setAba('conteudo');
  }
  function moverAula(modId: string, aulaId: string, d: number) {
    mexer({ ...curso!, modulos: curso!.modulos.map((m) => {
      if (m.id !== modId) return m;
      const a = [...m.aulas]; const i = a.findIndex((x) => x.id === aulaId); const j = i + d;
      if (j < 0 || j >= a.length) return m;
      [a[i], a[j]] = [a[j], a[i]];
      return { ...m, aulas: a };
    }) }, true);
  }
  function moverModulo(i: number, d: number) {
    const a = [...curso!.modulos]; const j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    mexer({ ...curso!, modulos: a }, true);
  }
  async function removerAula(modId: string, aulaId: string) {
    if (!(await toast.confirmar('Apagar esta aula?', { perigo: true, ok: 'Apagar' }))) return;
    setRemovidas((r) => [...r, aulaId]);
    sujas.current.delete(aulaId);
    if (sel === aulaId) setSel(null);
    mexer({ ...curso!, modulos: curso!.modulos.map((m) => (m.id === modId ? { ...m, aulas: m.aulas.filter((a) => a.id !== aulaId) } : m)) }, true);
  }
  async function removerModulo(modId: string) {
    const m = curso!.modulos.find((x) => x.id === modId)!;
    if (!(await toast.confirmar(`Apagar o módulo “${m.titulo}” e suas ${m.aulas.length} aula(s)?`, { perigo: true, ok: 'Apagar' }))) return;
    setRemovidas((r) => [...r, ...m.aulas.map((a) => a.id)]);
    m.aulas.forEach((a) => sujas.current.delete(a.id));
    if (m.aulas.some((a) => a.id === sel)) setSel(null);
    mexer({ ...curso!, modulos: curso!.modulos.filter((x) => x.id !== modId) }, true);
  }

  async function salvar() {
    const c = curso!;
    if (!c.titulo.trim()) return toast.erro('Dê um título ao curso.');
    for (const aid of sujas.current) {
      const a = aulas[aid];
      if (a?.tipo === 'prova' && a.prova) {
        const e = validarProva(a.prova);
        if (e) { setSel(aid); setAba('conteudo'); return toast.erro(`Aula “${a.titulo}”: ${e}`); }
      }
    }
    if (c.status === 'publicado') {
      for (const m of todasAulas(c)) {
        const a = aulas[m.id];
        if (a && a.tipo !== 'texto' && a.tipo !== 'prova' && !ehHttp(a.url || '')) { setSel(m.id); return toast.erro(`A aula “${m.titulo}” precisa de um link (começando com https://).`); }
      }
    }
    const ok = await run(async () => {
      const versao = estruturaMudou ? (c.versao || 1) + 1 : c.versao || 1;
      const exige = refazer ? versao : (c.exigeRefazerVersao ?? null);
      const dados = clean({
        titulo: c.titulo.trim(), descricao: c.descricao || '', capaUrl: c.capaUrl || '', obrigatorio: c.obrigatorio, abreEm: c.abreEm || '',
        prazo: c.prazo || '', sequencial: c.sequencial, prerequisitos: c.prerequisitos, certificado: c.certificado,
        cargaHoraria: c.cargaHoraria ?? null, notaMinima: c.notaMinima, notaNoCertificado: c.notaNoCertificado, modelo: c.modelo,
        modulos: c.modulos, acesso: c.acesso, versao, exigeRefazerVersao: exige,
      });
      await updateDoc(doc(db, 'cursos', c.id), { ...dados, atualizadoEm: serverTimestamp() });
      for (const aid of sujas.current) if (aulas[aid]) await setDoc(doc(db, 'cursos', c.id, 'aulas', aid), clean(aulas[aid]));
      for (const aid of removidas) await deleteDoc(doc(db, 'cursos', c.id, 'aulas', aid)).catch(() => undefined);
      const atualizado: Curso = { ...c, ...dados, versao, exigeRefazerVersao: exige ?? undefined };
      if (c.status === 'publicado') {
        const novos = await sincronizarMatriculas(atualizado, lista, turmasQ.data || []);
        if (novos.length) await enviarNotificacao({ para: novos, tipo: 'curso_novo', url: `/cursos/${c.id}`, titulo: 'Curso novo disponível', corpo: c.titulo });
        if (refazer) {
          const quem = [...quemTemAcesso(atualizado, lista, turmasQ.data || []).keys()];
          await enviarNotificacao({ para: quem, tipo: 'curso_novo', url: `/cursos/${c.id}`, titulo: 'Curso atualizado', corpo: `“${c.titulo}” foi atualizado e precisa ser refeito.` });
        }
      }
      await auditar(membro!.nome, 'Editou curso', c.titulo);
      sujas.current.clear();
      setRemovidas([]);
      setCurso(atualizado);
      setDirty(false); setEstrutura(false); setRefazer(false);
      invalidar('adm:cursos'); invalidar('cursos:'); invalidar('curso:'); invalidar('aula:');
    }, 'Curso salvo.');
    return ok;
  }

  const total = todasAulas(curso).length;
  return (
    <div className="col">
      <Titulo
        sub={<span className="row"><Badge tom={curso.status === 'publicado' ? 'ok' : 'warn'}>{curso.status === 'publicado' ? 'Publicado' : 'Rascunho'}</Badge> {total} aula(s) {dirty && <Badge tom="err">não salvo</Badge>}</span>}
        acao={<><button className="btn" onClick={async () => { if (dirty && !(await toast.confirmar('Sair sem salvar?', { ok: 'Sair', perigo: true }))) return; nav('/admin/cursos'); }}><ChevronLeft size={17} /> Cursos</button><button className="btn primary" disabled={busy || !dirty} onClick={() => void salvar()}><Save size={17} /> Salvar</button></>}
      >
        {curso.titulo || 'Curso'}
      </Titulo>
      <Tabs valor={aba} onChange={setAba} opcoes={[{ id: 'conteudo', nome: 'Conteúdo' }, { id: 'geral', nome: 'Geral' }, { id: 'acesso', nome: 'Quem acessa' }, { id: 'certificado', nome: 'Certificado' }]} />

      {aba === 'geral' && <Geral curso={curso} set={set} outros={(outros.data || []).filter((c) => c.id !== curso.id)} refazer={refazer} setRefazer={(v) => { setRefazer(v); setDirty(true); }} />}
      {aba === 'acesso' && <Acesso curso={curso} set={set} turmas={turmasQ.data || []} />}
      {aba === 'certificado' && <CertConfig curso={curso} set={set} />}

      {aba === 'conteudo' && (
        <div style={{ display: 'grid', gridTemplateColumns: '330px 1fr', gap: 16, alignItems: 'start' }}>
          <div className="card col gap-sm">
            {curso.modulos.map((m, mi) => (
              <div key={m.id} className="col gap-sm" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 10 }}>
                <div className="row">
                  <input style={{ flex: 1, minWidth: 0, fontWeight: 700 }} value={m.titulo} onChange={(e) => mexer({ ...curso, modulos: curso.modulos.map((x) => (x.id === m.id ? { ...x, titulo: e.target.value } : x)) })} />
                  <button className="btn sm" onClick={() => moverModulo(mi, -1)} aria-label="Subir módulo"><ArrowUp size={14} /></button>
                  <button className="btn sm" onClick={() => moverModulo(mi, 1)} aria-label="Descer módulo"><ArrowDown size={14} /></button>
                  <button className="btn sm danger" onClick={() => void removerModulo(m.id)} aria-label="Apagar módulo"><Trash2 size={14} /></button>
                </div>
                {m.aulas.map((a) => (
                  <div key={a.id} className={`item click ${sel === a.id ? 'sel' : ''}`} style={sel === a.id ? { background: 'var(--accent-soft)', borderRadius: 10 } : undefined} onClick={() => setSel(a.id)}>
                    {icone(a.tipo)}
                    <div className="grow sm">{a.titulo || '(sem título)'}</div>
                    <button className="btn sm ghost" onClick={(e) => { e.stopPropagation(); moverAula(m.id, a.id, -1); }}><ArrowUp size={13} /></button>
                    <button className="btn sm ghost" onClick={(e) => { e.stopPropagation(); moverAula(m.id, a.id, 1); }}><ArrowDown size={13} /></button>
                    <button className="btn sm ghost" onClick={(e) => { e.stopPropagation(); void removerAula(m.id, a.id); }}><Trash2 size={13} /></button>
                  </div>
                ))}
                <div className="chips">
                  {TIPOS.map((t) => <button key={t.id} className="chip" onClick={() => addAula(m.id, t.id)}><Plus size={12} /> {t.nome}</button>)}
                </div>
              </div>
            ))}
            <button className="btn" onClick={addModulo}><Plus size={16} /> Novo módulo</button>
          </div>

          <div className="card col">
            {!sel ? (
              <div className="mut center" style={{ padding: 40 }}><BookOpen size={36} /><p>Escolha uma aula à esquerda ou adicione uma nova.</p></div>
            ) : !aulaSel ? (
              <Loading />
            ) : (
              <>
                <Field label="Título da aula"><input value={aulaSel.titulo} onChange={(e) => mudarAula({ titulo: e.target.value })} /></Field>
                <Field label="Tipo">
                  <select value={aulaSel.tipo} onChange={(e) => {
                    const t = e.target.value as AulaTipo;
                    mudarAula({ tipo: t, ...(t === 'prova' && !aulaSel.prova ? { prova: provaNova(curso.notaMinima) } : {}) });
                  }}>{TIPOS.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select>
                </Field>
                {aulaSel.tipo === 'texto' && <RichEditor key={aulaSel.id} valor={aulaSel.html || ''} onChange={(h) => mudarAula({ html: h })} />}
                {['video', 'imagem', 'audio', 'pdf'].includes(aulaSel.tipo) && (
                  <>
                    <Field label="Link" hint="YouTube, Vimeo, Google Drive (compartilhado como “qualquer pessoa com o link”) ou link direto de arquivo. Nada é guardado no Firebase.">
                      <input value={aulaSel.url || ''} placeholder="https://" onChange={(e) => mudarAula({ url: e.target.value.trim() })} />
                    </Field>
                    <Field label="Descrição / anotações (opcional)"><textarea rows={3} value={aulaSel.descricao || ''} onChange={(e) => mudarAula({ descricao: e.target.value })} /></Field>
                    {aulaSel.url && <Midia tipo={aulaSel.tipo as 'video' | 'imagem' | 'audio' | 'pdf'} url={aulaSel.url} />}
                  </>
                )}
                {aulaSel.tipo === 'prova' && aulaSel.prova && <ProvaEditor prova={aulaSel.prova} onChange={(p) => mudarAula({ prova: p })} />}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- abas ---------- */

function Geral({ curso, set, outros, refazer, setRefazer }: { curso: Curso; set: (p: Partial<Curso>) => void; outros: Curso[]; refazer: boolean; setRefazer: (v: boolean) => void }) {
  return (
    <div className="card col">
      <Field label="Título"><input value={curso.titulo} onChange={(e) => set({ titulo: e.target.value })} /></Field>
      <Field label="Descrição"><textarea rows={4} value={curso.descricao} onChange={(e) => set({ descricao: e.target.value })} /></Field>
      <Field label="Imagem de capa (link, opcional)"><input value={curso.capaUrl || ''} placeholder="https://" onChange={(e) => set({ capaUrl: e.target.value.trim() })} /></Field>
      <div className="grid c2">
        <Field label="Abre em (opcional)"><input type="datetime-local" value={curso.abreEm || ''} onChange={(e) => set({ abreEm: e.target.value })} /></Field>
        <Field label="Prazo final (opcional)" hint="Os alunos que não concluíram são lembrados perto da data."><input type="date" value={curso.prazo || ''} onChange={(e) => set({ prazo: e.target.value })} /></Field>
        <Field label="Nota mínima padrão das provas"><input type="number" min={0} max={100} value={curso.notaMinima} onChange={(e) => set({ notaMinima: Number(e.target.value) })} /></Field>
        <Field label="Exige antes de começar"><Chips valor={curso.prerequisitos} onChange={(v) => set({ prerequisitos: v })} opcoes={outros.map((c) => ({ id: c.id, nome: c.titulo }))} />{!outros.length && <span className="mut xs">Não há outros cursos.</span>}</Field>
      </div>
      <Check checked={curso.obrigatorio} onChange={(v) => set({ obrigatorio: v })}>Curso obrigatório para a equipe</Check>
      <Check checked={curso.sequencial} onChange={(v) => set({ sequencial: v })}>Aulas em sequência (só abre a próxima depois de concluir a anterior)</Check>
      <Check checked={refazer} onChange={setRefazer}>Ao salvar, exigir que todos refaçam o curso (versão nova)</Check>
    </div>
  );
}

function Acesso({ curso, set, turmas }: { curso: Curso; set: (p: Partial<Curso>) => void; turmas: Turma[] }) {
  const { lista } = useMembros();
  const a = curso.acesso;
  const upd = (p: Partial<Curso['acesso']>) => set({ acesso: { ...a, ...p } });
  const quantos = useMemo(() => quemTemAcesso(curso, lista, turmas).size, [curso, lista, turmas]);
  const SIT: { id: Situacao; nome: string }[] = [{ id: 'ativo', nome: 'Ativos' }, { id: 'treinamento', nome: 'Em treinamento' }, { id: 'afastado', nome: 'Afastados' }];
  return (
    <div className="card col">
      <Check checked={a.todos} onChange={(v) => upd({ todos: v })}>Toda a equipe (todos os membros não desativados)</Check>
      <Field label="Por situação"><Chips valor={a.situacoes} onChange={(v) => upd({ situacoes: v })} opcoes={SIT} /></Field>
      <Field label="Por turma"><Chips valor={a.turmas} onChange={(v) => upd({ turmas: v })} opcoes={turmas.map((t) => ({ id: t.id, nome: t.nome }))} />{!turmas.length && <span className="mut xs">Crie turmas em Membros → Turmas.</span>}</Field>
      <Field label="Pessoas específicas"><Chips valor={a.membros} onChange={(v) => upd({ membros: v })} opcoes={lista.filter((m) => m.situacao !== 'desativado').map((m) => ({ id: m.email, nome: m.nome.split(' ').slice(0, 2).join(' ') }))} /></Field>
      <div className="banner info"><b>{quantos}</b> pessoa(s) terão acesso. Ao salvar com o curso publicado, quem for incluído é avisado e quem for retirado perde o acesso.</div>
    </div>
  );
}

function CertConfig({ curso, set }: { curso: Curso; set: (p: Partial<Curso>) => void }) {
  const { publico } = usePublico();
  const { config } = useConfig();
  const img = useImagens();
  const cv = useRef<HTMLCanvasElement>(null);
  const m = curso.modelo;
  useEffect(() => {
    if (!cv.current || curso.certificado === 'nenhum') return;
    void desenharCertificado(cv.current, {
      nome: 'Nome Completo do Aluno', curso: curso.titulo, cargaHoraria: curso.cargaHoraria, nota: curso.notaNoCertificado ? 92.5 : null,
      dataConclusao: new Date().toISOString().slice(0, 10), igreja: publico.nomeIgreja, codigo: 'SOM-2026-EXEM-PLO1', qrUrl: 'https://exemplo.com/#/v/SOM-2026-EXEM-PLO1',
      textoValidacao: 'Validação pelo QR code', cor: m.cor, titulo: m.titulo, texto: m.texto, assinatura: img.assinatura, logo: publico.logo,
      diretorNome: config.diretorNome, diretorCargo: config.diretorCargo,
    });
  }, [curso, m, publico, img, config]);
  return (
    <div className="card col">
      <Field label="Emissão do certificado">
        <select value={curso.certificado} onChange={(e) => set({ certificado: e.target.value as Curso['certificado'] })}>
          <option value="automatico">Automático ao concluir</option>
          <option value="manual">Manual (eu confiro e libero)</option>
          <option value="nenhum">Sem certificado</option>
        </select>
      </Field>
      {curso.certificado !== 'nenhum' && (
        <>
          <div className="grid c2">
            <Field label="Carga horária em horas (opcional)"><input type="number" min={0} step={0.5} value={curso.cargaHoraria ?? ''} onChange={(e) => set({ cargaHoraria: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
            <Field label="Cor do certificado"><input type="color" value={m.cor} onChange={(e) => set({ modelo: { ...m, cor: e.target.value } })} /></Field>
          </div>
          <Check checked={curso.notaNoCertificado} onChange={(v) => set({ notaNoCertificado: v })}>Mostrar a nota final no certificado</Check>
          <Field label="Título do certificado"><input value={m.titulo} onChange={(e) => set({ modelo: { ...m, titulo: e.target.value } })} /></Field>
          <Field label="Frase entre o nome e o curso" hint="Ex.: concluiu com êxito o curso">
            <input value={m.texto} onChange={(e) => set({ modelo: { ...m, texto: e.target.value } })} />
          </Field>
          <b>Pré-visualização</b>
          <canvas ref={cv} style={{ width: '100%', maxWidth: 760, borderRadius: 12, border: '1px solid var(--line)' }} />
        </>
      )}
    </div>
  );
}
