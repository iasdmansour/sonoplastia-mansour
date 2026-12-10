import { collection, deleteDoc, deleteField, type FieldValue, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { emailKey, reservarNumeroCarteirinha } from './data';
import { codigoCarteirinha } from './codes';
import { sincronizarValidacaoCarteirinha } from './certificados';
import { enviarNotificacao } from './notify';
import { auditar } from './audit';
import { hojeBRT } from './time';
import type { Membro, Turma } from '../types';

export async function listarTurmas(): Promise<Turma[]> {
  const s = await getDocs(collection(db, 'turmas'));
  return s.docs.map((d) => ({ ...(d.data() as Turma), id: d.id })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export async function lerAnotacao(email: string): Promise<string> {
  const s = await getDoc(doc(db, 'anotacoes', email));
  return s.exists() ? String(s.data().texto || '') : '';
}

export async function salvarAnotacao(email: string, texto: string) {
  if (!texto.trim()) await deleteDoc(doc(db, 'anotacoes', email)).catch(() => undefined);
  else await setDoc(doc(db, 'anotacoes', email), { texto: texto.trim(), em: serverTimestamp() });
}

export interface DadosMembro {
  nome: string;
  email: string;
  telefone?: string;
  nivel: Membro['nivel'];
  perfil: Membro['perfil'];
  situacao: Membro['situacao'];
  retornoEm?: string;
  entrada?: string;
  restricoes?: Membro['restricoes'];
  liberarGate?: boolean;
}

const limpar = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** Cria o cadastro. O primeiro login do membro com o Google completa o resto. */
export async function criarMembro(d: DadosMembro, igreja: string, por: string, destinatarios: string[]): Promise<void> {
  const email = emailKey(d.email);
  const ex = await getDoc(doc(db, 'membros', email));
  if (ex.exists()) throw new Error('Já existe um membro com este e-mail.');
  const numero = await reservarNumeroCarteirinha();
  const codigo = codigoCarteirinha();
  const m: Record<string, unknown> = limpar({
    ...d,
    email,
    nome: d.nome.trim(),
    entrada: d.entrada || hojeBRT(),
    carteirinhaNumero: numero,
    carteirinhaCodigo: codigo,
    criadoEm: serverTimestamp(),
  });
  await setDoc(doc(db, 'membros', email), m);
  await sincronizarValidacaoCarteirinha({ carteirinhaCodigo: codigo, nome: d.nome.trim(), situacao: d.situacao, carteirinhaNumero: numero }, igreja);
  await auditar(por, 'Cadastrou membro', `${d.nome} (${email})`);
  await enviarNotificacao({
    para: destinatarios.filter((e) => e !== email), tipo: 'membro_novo', url: '/',
    titulo: 'Novo membro na equipe', corpo: `${d.nome.trim()} entrou na equipe de sonoplastia.`,
  });
}

export async function atualizarMembro(antes: Membro, d: DadosMembro, igreja: string, por: string): Promise<void> {
  const patch: Record<string, FieldValue | string | boolean | object | undefined> = {
    nome: d.nome.trim(), telefone: d.telefone || '', nivel: d.nivel, perfil: d.perfil, situacao: d.situacao,
    entrada: d.entrada || antes.entrada || hojeBRT(), liberarGate: !!d.liberarGate,
    restricoes: d.restricoes && (d.restricoes.turnos?.length || d.restricoes.diasSemana?.length) ? d.restricoes : deleteField(),
    retornoEm: d.situacao === 'afastado' && d.retornoEm ? d.retornoEm : deleteField(),
  };
  await updateDoc(doc(db, 'membros', antes.email), patch);
  const novo = { ...antes, nome: d.nome.trim(), situacao: d.situacao };
  if (antes.nome !== novo.nome || antes.situacao !== novo.situacao) await sincronizarValidacaoCarteirinha(novo, igreja);
  const mud: string[] = [];
  if (antes.situacao !== d.situacao) mud.push(`situação ${antes.situacao}→${d.situacao}`);
  if (antes.perfil !== d.perfil) mud.push(`perfil ${antes.perfil}→${d.perfil}`);
  if (antes.nivel !== d.nivel) mud.push(`nível ${antes.nivel}→${d.nivel}`);
  await auditar(por, 'Editou membro', `${antes.nome}${mud.length ? ': ' + mud.join(', ') : ''}`);
  if (antes.situacao !== d.situacao && d.situacao !== 'desativado') {
    await enviarNotificacao({
      para: [antes.email], tipo: 'conta', url: '/perfil', titulo: 'Sua situação na equipe mudou',
      corpo: d.situacao === 'ativo' ? 'Você agora está ATIVO na equipe.' : d.situacao === 'treinamento' ? 'Você está em treinamento.' : 'Você foi marcado como afastado.',
    });
  }
}

export async function regenerarCodigoCarteirinha(m: Membro, igreja: string, por: string): Promise<string> {
  const novo = codigoCarteirinha();
  const b = writeBatch(db);
  if (m.carteirinhaCodigo) b.delete(doc(db, 'validacao', m.carteirinhaCodigo));
  b.update(doc(db, 'membros', m.email), { carteirinhaCodigo: novo });
  await b.commit();
  await sincronizarValidacaoCarteirinha({ carteirinhaCodigo: novo, nome: m.nome, situacao: m.situacao, carteirinhaNumero: m.carteirinhaNumero }, igreja);
  await auditar(por, 'Gerou novo código de carteirinha', m.nome);
  return novo;
}

/** Aprova ou recusa a foto nova que o membro enviou. */
export async function decidirFoto(m: Membro, pendente: string, aprovar: boolean, por: string): Promise<void> {
  const b = writeBatch(db);
  b.set(doc(db, 'fotos', m.email), aprovar ? { dataUrl: pendente, pendente: deleteField(), pendenteEm: deleteField() } : { pendente: deleteField(), pendenteEm: deleteField() }, { merge: true });
  b.update(doc(db, 'membros', m.email), { fotoPendente: false });
  await b.commit();
  await auditar(por, aprovar ? 'Aprovou foto' : 'Recusou foto', m.nome);
  await enviarNotificacao({
    para: [m.email], tipo: 'conta', url: '/carteirinha',
    titulo: aprovar ? 'Sua foto foi aprovada' : 'Sua foto não foi aprovada',
    corpo: aprovar ? 'A carteirinha já usa a foto nova.' : 'Envie outra foto, de rosto, bem iluminada, em Meu perfil.',
  });
}

export async function salvarTurmasDoMembro(email: string, turmasIds: string[], todas: Turma[]) {
  const b = writeBatch(db);
  let n = 0;
  for (const t of todas) {
    const tem = t.membros.includes(email);
    const deve = turmasIds.includes(t.id);
    if (tem === deve) continue;
    b.update(doc(db, 'turmas', t.id), { membros: deve ? [...t.membros, email] : t.membros.filter((x) => x !== email) });
    n++;
  }
  if (n) await b.commit();
}

/** Exclusão definitiva dos dados pessoais do membro. Certificados emitidos permanecem (validade pública). */
export async function excluirMembro(m: Membro, por: string): Promise<void> {
  const refs = [doc(db, 'membros', m.email), doc(db, 'fotos', m.email), doc(db, 'disponibilidade', m.email), doc(db, 'anotacoes', m.email)];
  const [mats, progs] = await Promise.all([
    getDocs(query(collection(db, 'matriculas'), where('email', '==', m.email))),
    getDocs(query(collection(db, 'progresso'), where('email', '==', m.email))),
  ]);
  const b = writeBatch(db);
  refs.forEach((r) => b.delete(r));
  mats.docs.forEach((d) => b.delete(d.ref));
  progs.docs.forEach((d) => b.delete(d.ref));
  if (m.carteirinhaCodigo) b.delete(doc(db, 'validacao', m.carteirinhaCodigo));
  await b.commit();
  await auditar(por, 'Excluiu membro', `${m.nome} (${m.email})`);
}

/** Gera número e código da carteirinha de quem ainda não tem (ex.: o primeiro diretor, criado à mão no Firebase). */
export async function gerarCarteirinha(m: Membro, igreja: string, por: string): Promise<void> {
  const numero = m.carteirinhaNumero || (await reservarNumeroCarteirinha());
  const codigo = m.carteirinhaCodigo || codigoCarteirinha();
  await updateDoc(doc(db, 'membros', m.email), { carteirinhaNumero: numero, carteirinhaCodigo: codigo });
  await sincronizarValidacaoCarteirinha({ carteirinhaCodigo: codigo, nome: m.nome, situacao: m.situacao, carteirinhaNumero: numero }, igreja);
  await auditar(por, 'Gerou carteirinha', m.nome);
}
