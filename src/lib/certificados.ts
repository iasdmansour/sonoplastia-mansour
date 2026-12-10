import { doc, serverTimestamp, writeBatch, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { appConfig } from '../config/app.config';
import { codigoCertificado } from './codes';
import { hojeBRT } from './time';
import { enviarNotificacao } from './notify';
import { auditar } from './audit';
import type { Certificado, Curso, Membro, Progresso } from '../types';
import type { DadosCertificado } from './draw';

export const urlValidacao = (codigo: string) => `${appConfig.urlValidacao.replace(/\/?$/, '/')}#/v/${codigo}`;

/** Decide se o curso está concluído com base nas aulas e provas. */
export function avaliarCurso(curso: Curso, p: Pick<Progresso, 'aulas' | 'notas' | 'status'>): { status: Progresso['status']; notaFinal?: number } {
  const aulas = curso.modulos.flatMap((m) => m.aulas);
  if (!aulas.length) return { status: 'andamento' };
  const provas = aulas.filter((a) => a.tipo === 'prova');
  const tudo = aulas.every((a) => p.aulas.includes(a.id));
  const notas = provas.map((a) => p.notas[a.id]?.nota).filter((n): n is number => typeof n === 'number');
  const notaFinal = notas.length ? Math.round((notas.reduce((x, y) => x + y, 0) / notas.length) * 10) / 10 : undefined;
  if (tudo) return { status: provas.length ? 'aprovado' : 'concluido', notaFinal };
  if (p.status === 'reprovado') return { status: 'reprovado', notaFinal };
  return { status: 'andamento', notaFinal };
}

export function dadosDoCertificado(c: Certificado, curso: Curso | undefined, extra: {
  igreja: string; cor: string; logo?: string; assinatura?: string; diretorNome?: string; diretorCargo?: string;
}): DadosCertificado {
  return {
    nome: c.nome,
    curso: c.cursoTitulo,
    cargaHoraria: c.cargaHoraria,
    nota: curso?.notaNoCertificado ? c.nota : null,
    dataConclusao: c.dataConclusao,
    igreja: extra.igreja,
    codigo: c.codigo,
    qrUrl: urlValidacao(c.codigo),
    textoValidacao: 'Validação pelo QR code',
    cor: curso?.modelo?.cor || extra.cor,
    titulo: curso?.modelo?.titulo,
    texto: curso?.modelo?.texto,
    assinatura: extra.assinatura,
    logo: extra.logo,
    diretorNome: extra.diretorNome,
    diretorCargo: extra.diretorCargo,
  };
}

/** Emite o certificado e o espelho público usado pelo site de validação. */
export async function emitirCertificado(p: {
  curso: Curso; membro: Membro; progresso: Progresso; igreja: string; por: string;
}): Promise<string> {
  const codigo = codigoCertificado();
  const dataConclusao = hojeBRT();
  const cert: Omit<Certificado, 'emitidoEm'> = {
    codigo,
    email: p.membro.email,
    nome: p.membro.nome,
    cursoId: p.curso.id,
    cursoTitulo: p.curso.titulo,
    cargaHoraria: p.curso.cargaHoraria ?? null,
    nota: p.progresso.notaFinal ?? null,
    dataConclusao,
    emitidoPor: p.por,
    status: 'valido',
  };
  const b = writeBatch(db);
  b.set(doc(db, 'certificados', codigo), { ...cert, emitidoEm: serverTimestamp() });
  b.set(doc(db, 'validacao', codigo), {
    tipo: 'certificado',
    nome: p.membro.nome,
    curso: p.curso.titulo,
    cargaHoraria: p.curso.cargaHoraria ?? null,
    dataConclusao,
    igreja: p.igreja,
    status: 'valido',
  });
  b.update(doc(db, 'progresso', p.progresso.id), { certificadoCodigo: codigo, certificadoPendente: false });
  await b.commit();
  await enviarNotificacao({
    para: [p.membro.email], tipo: 'certificado', url: '/cursos',
    titulo: 'Seu certificado está pronto', corpo: `Curso: ${p.curso.titulo}. Baixe em Cursos.`,
  });
  return codigo;
}

export async function revogarCertificado(codigo: string, por: string, revogar = true) {
  const b = writeBatch(db);
  b.update(doc(db, 'certificados', codigo), { status: revogar ? 'revogado' : 'valido' });
  b.update(doc(db, 'validacao', codigo), { status: revogar ? 'revogado' : 'valido' });
  await b.commit();
  await auditar(por, revogar ? 'Revogou certificado' : 'Restaurou certificado', codigo);
}

/** Espelho público mínimo da carteirinha (nome, igreja e situação). */
export async function sincronizarValidacaoCarteirinha(m: Pick<Membro, 'carteirinhaCodigo' | 'nome' | 'situacao' | 'carteirinhaNumero'>, igreja: string) {
  if (!m.carteirinhaCodigo) return;
  await setDoc(doc(db, 'validacao', m.carteirinhaCodigo), {
    tipo: 'carteirinha',
    nome: m.nome,
    igreja,
    situacao: m.situacao,
    numero: m.carteirinhaNumero || '',
  });
}
