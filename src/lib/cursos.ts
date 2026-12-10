import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { avaliarCurso } from './certificados';
import { toDate } from './time';
import type { Aula, AulaMeta, Curso, Matricula, Membro, Progresso, Turma } from '../types';

export const idMatricula = (cursoId: string, email: string) => `${cursoId}__${email}`;

export const todasAulas = (c: Curso): AulaMeta[] => c.modulos.flatMap((m) => m.aulas);

export function progressoVazio(c: Curso, email: string): Progresso {
  return { id: idMatricula(c.id, email), email, cursoId: c.id, aulas: [], notas: {}, status: 'andamento', versao: c.versao };
}

export async function lerCurso(id: string): Promise<Curso | null> {
  const s = await getDoc(doc(db, 'cursos', id));
  return s.exists() ? ({ ...(s.data() as Curso), id: s.id }) : null;
}

export async function lerAula(cursoId: string, aulaId: string): Promise<Aula | null> {
  const s = await getDoc(doc(db, 'cursos', cursoId, 'aulas', aulaId));
  return s.exists() ? ({ ...(s.data() as Aula), id: s.id }) : null;
}

/** Lê o progresso e, se o diretor exigiu refazer uma versão nova, devolve um progresso "zerado". */
export async function lerProgresso(c: Curso, email: string): Promise<Progresso> {
  const s = await getDoc(doc(db, 'progresso', idMatricula(c.id, email)));
  if (!s.exists()) return progressoVazio(c, email);
  const p = { ...(s.data() as Progresso), id: s.id };
  if (c.exigeRefazerVersao && (p.versao ?? 0) < c.exigeRefazerVersao) {
    return { ...progressoVazio(c, email), certificadoCodigo: p.certificadoCodigo };
  }
  return p;
}

export async function carregarCurso(id: string, email: string): Promise<{ curso: Curso | null; prog?: Progresso }> {
  const curso = await lerCurso(id);
  return { curso, prog: curso ? await lerProgresso(curso, email) : undefined };
}

export interface CursoDoMembro {
  curso: Curso;
  prog?: Progresso;
}

/** Cursos a que o membro tem acesso (via matrículas) + progresso. Poucas leituras: 2 consultas + 1 por curso. */
export async function listarMeusCursos(email: string): Promise<CursoDoMembro[]> {
  const [ms, ps] = await Promise.all([
    getDocs(query(collection(db, 'matriculas'), where('email', '==', email))),
    getDocs(query(collection(db, 'progresso'), where('email', '==', email))),
  ]);
  const ids = [...new Set(ms.docs.map((d) => (d.data() as Matricula).cursoId))];
  const prog = new Map(ps.docs.map((d) => [(d.data() as Progresso).cursoId, { ...(d.data() as Progresso), id: d.id }]));
  const cursos = (await Promise.all(ids.map((id) => lerCurso(id)))).filter((c): c is Curso => !!c && c.status === 'publicado');
  return cursos
    .map((curso) => {
      let p = prog.get(curso.id);
      if (p && curso.exigeRefazerVersao && (p.versao ?? 0) < curso.exigeRefazerVersao) p = { ...progressoVazio(curso, email), certificadoCodigo: p.certificadoCodigo };
      return { curso, prog: p };
    })
    .sort((a, b) => Number(b.curso.obrigatorio) - Number(a.curso.obrigatorio) || a.curso.titulo.localeCompare(b.curso.titulo));
}

export const concluido = (p?: Pick<Progresso, 'status'>) => !!p && (p.status === 'aprovado' || p.status === 'concluido');

export function percentual(c: Curso, p?: Progresso): number {
  const n = todasAulas(c).length;
  if (!n) return 0;
  return Math.round(((p?.aulas.filter((a) => todasAulas(c).some((x) => x.id === a)).length ?? 0) / n) * 100);
}

export function cursoAberto(c: Curso): boolean {
  if (!c.abreEm) return true;
  const d = new Date(c.abreEm.length === 16 ? `${c.abreEm}:00-03:00` : c.abreEm);
  return !Number.isNaN(d.getTime()) ? d.getTime() <= Date.now() : true;
}

export function prazoVencido(c: Curso): boolean {
  return !!c.prazo && toDate(c.prazo, '23:59').getTime() < Date.now();
}

/** Pré-requisitos ainda não cumpridos (devolve os títulos). */
export function faltaPrerequisito(c: Curso, todos: CursoDoMembro[]): string[] {
  return c.prerequisitos
    .map((id) => todos.find((x) => x.curso.id === id))
    .filter((x) => !x || !concluido(x.prog))
    .map((x, i) => x?.curso.titulo ?? `curso ${c.prerequisitos[i]}`);
}

/** Em cursos sequenciais, uma aula só abre quando a anterior foi concluída. */
export function aulaLiberada(c: Curso, p: Progresso | undefined, aulaId: string): boolean {
  if (!c.sequencial) return true;
  const lista = todasAulas(c);
  const i = lista.findIndex((a) => a.id === aulaId);
  if (i <= 0) return true;
  return !!p?.aulas.includes(lista[i - 1].id);
}

/** Grava o progresso e recalcula status/nota final. Devolve o progresso novo. */
export async function salvarProgresso(c: Curso, atual: Progresso, patch: Partial<Pick<Progresso, 'aulas' | 'notas'>> & { reprovado?: boolean }): Promise<Progresso> {
  const aulas = patch.aulas ?? atual.aulas;
  const notas = patch.notas ?? atual.notas;
  const parcial = { aulas, notas, status: patch.reprovado || atual.status === 'reprovado' ? ('reprovado' as const) : ('andamento' as const) };
  const av = avaliarCurso(c, parcial);
  const pendente = Object.values(notas).some((n) => n.pendente);
  let status = av.status;
  if ((status === 'aprovado' || status === 'concluido') && pendente) status = 'andamento';
  const novo: Progresso = {
    ...atual,
    aulas,
    notas,
    status,
    versao: c.versao,
    ...(av.notaFinal !== undefined ? { notaFinal: av.notaFinal } : {}),
  };
  const dados: Record<string, unknown> = {
    email: novo.email,
    cursoId: novo.cursoId,
    aulas: novo.aulas,
    notas: novo.notas,
    status: novo.status,
    versao: novo.versao,
    atualizadoEm: serverTimestamp(),
  };
  if (novo.notaFinal !== undefined) dados.notaFinal = novo.notaFinal;
  if ((status === 'aprovado' || status === 'concluido') && !atual.concluidoEm) dados.concluidoEm = serverTimestamp();
  if ((status === 'aprovado' || status === 'concluido') && c.certificado === 'manual' && !atual.certificadoCodigo) dados.certificadoPendente = true;
  await setDoc(doc(db, 'progresso', novo.id), dados, { merge: true });
  return novo;
}

/* ---------- acesso / matrículas (lado do diretor) ---------- */

/** Quem deve ter acesso ao curso, com a origem. */
export function quemTemAcesso(c: Curso, membros: Membro[], turmas: Turma[]): Map<string, string> {
  const r = new Map<string, string>();
  const elegivel = (m: Membro) => m.situacao !== 'desativado';
  for (const m of membros.filter(elegivel)) {
    if (c.acesso.todos) r.set(m.email, 'todos');
    else if (c.acesso.situacoes.includes(m.situacao)) r.set(m.email, 'situacao');
  }
  for (const t of turmas) if (c.acesso.turmas.includes(t.id)) for (const e of t.membros) if (membros.some((m) => m.email === e && elegivel(m))) r.set(e, 'turma');
  for (const e of c.acesso.membros) if (membros.some((m) => m.email === e && elegivel(m))) r.set(e, 'individual');
  return r;
}

/** Sincroniza as matrículas do curso com as regras de acesso. Devolve os e-mails recém-liberados. */
export async function sincronizarMatriculas(c: Curso, membros: Membro[], turmas: Turma[]): Promise<string[]> {
  const deve = quemTemAcesso(c, membros, turmas);
  const s = await getDocs(query(collection(db, 'matriculas'), where('cursoId', '==', c.id)));
  const tem = new Set(s.docs.map((d) => (d.data() as Matricula).email));
  const novos = [...deve.keys()].filter((e) => !tem.has(e));
  const remover = [...tem].filter((e) => !deve.has(e));
  let b = writeBatch(db);
  let n = 0;
  const flush = async () => {
    if (n) await b.commit();
    b = writeBatch(db);
    n = 0;
  };
  for (const e of novos) {
    b.set(doc(db, 'matriculas', idMatricula(c.id, e)), { email: e, cursoId: c.id, origem: deve.get(e), liberadoEm: serverTimestamp() });
    if (++n >= 400) await flush();
  }
  for (const e of remover) {
    b.delete(doc(db, 'matriculas', idMatricula(c.id, e)));
    if (++n >= 400) await flush();
  }
  await flush();
  return novos;
}

export async function apagarCursoCompleto(c: Curso) {
  const aulas = await getDocs(collection(db, 'cursos', c.id, 'aulas'));
  const ms = await getDocs(query(collection(db, 'matriculas'), where('cursoId', '==', c.id)));
  for (const d of [...aulas.docs, ...ms.docs]) await deleteDoc(d.ref);
  await deleteDoc(doc(db, 'cursos', c.id));
}
