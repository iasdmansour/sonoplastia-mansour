import type { Timestamp } from 'firebase/firestore';

export type Perfil = 'membro' | 'diretor';
export type Situacao = 'ativo' | 'treinamento' | 'afastado' | 'desativado';
export type Nivel = 'iniciante' | 'intermediario' | 'pleno';
export type Turno = 'manha' | 'tarde' | 'noite';

export interface Membro {
  email: string; // também é o id do documento (minúsculo)
  nome: string;
  telefone?: string;
  entrada?: string; // YYYY-MM-DD
  nivel: Nivel;
  perfil: Perfil;
  situacao: Situacao;
  retornoEm?: string; // YYYY-MM-DD (afastamento temporário)
  restricoes?: { turnos?: Turno[]; diasSemana?: number[] };
  carteirinhaNumero?: string;
  carteirinhaCodigo?: string;
  prefs?: Record<string, boolean>;
  uid?: string;
  ultimoAcesso?: Timestamp;
  notifLidoAte?: Timestamp;
  fotoPendente?: boolean; // há foto nova aguardando aprovação
  liberarGate?: boolean; // dispensa a exigência de notificações (exceção)
  criadoEm?: Timestamp;
}

export interface Funcao {
  id: string;
  nome: string;
}

export interface RegrasEscala {
  rodizio: boolean;
  indisponibilidade: boolean;
  semConsecutivos: boolean;
  maxPorMes: number;
  parearNivel: boolean;
  preferirMaisTempo: boolean;
  restricoes: boolean;
}

export interface ConfigIgreja {
  funcoes: Funcao[];
  horarioVespera: string; // HH:mm
  horasAntes: number; // lembrete "X horas antes"
  silencioInicio: string;
  silencioFim: string;
  trocas: { ativa: boolean; aprovacaoDiretor: boolean; minHoras: number; maxMes: number };
  regras: RegrasEscala;
  prazoIndisponibilidade: number | null; // dia do mês (opcional)
  proximoNumero: number;
  diretorNome: string;
  diretorCargo: string;
}

/** Lido por qualquer pessoa, até antes do login (tela de entrada e regras de acesso). */
export interface ConfigPublico {
  nomeIgreja: string;
  nomeApp: string;
  corPrincipal: string;
  logo?: string; // dataURL pequeno
  exigirInstalacao: boolean;
  exigirNotificacoes: boolean;
}

export interface ConfigImagens {
  assinatura?: string; // dataURL
}

export interface ModeloCulto {
  id: string;
  nome: string;
  diaSemana: number; // 0 = domingo
  horario: string; // HH:mm
  vagas: { funcaoId: string; qtd: number }[];
  ativo: boolean;
  obs?: string;
}

export interface CultoEscala {
  id: string;
  data: string; // YYYY-MM-DD
  horario: string; // HH:mm
  nome: string;
  obs?: string;
  modeloId?: string;
  extra?: boolean;
  vagas: { funcaoId: string; qtd: number }[];
}

export interface EscalaDoc {
  mes: string; // YYYY-MM
  status: 'rascunho' | 'publicada';
  cultos: CultoEscala[];
  /** chave "cultoId_funcaoId_n" -> email ('' = vaga em aberto) */
  slots: Record<string, string>;
  versao: number;
  publicadoEm?: Timestamp;
  atualizadoEm?: Timestamp;
  lembretes?: Record<string, Timestamp>;
  ultimaTroca?: string;
}

export interface Disponibilidade {
  datas: string[]; // datas indisponíveis YYYY-MM-DD
  recorrente: number[]; // dias da semana indisponíveis
  atualizadoEm?: Timestamp;
}

export type TrocaTipo = 'troca' | 'assumir' | 'aberta';
export type TrocaStatus =
  | 'aguardando_colega'
  | 'aguardando_diretor'
  | 'aberta'
  | 'aplicada'
  | 'recusada'
  | 'cancelada';

export interface Troca {
  id: string;
  tipo: TrocaTipo;
  mes: string;
  /** vaga de quem pede/oferece (de) */
  slotDe: string;
  /** vaga do colega (troca/assumir) */
  slotPara?: string;
  de: string;
  para?: string;
  motivo?: string;
  status: TrocaStatus;
  mesPara?: string;
  criadoEm?: Timestamp;
  atualizadoEm?: Timestamp;
}

export type PedidoTipo = 'indisponivel' | 'servir_mais' | 'ausencia' | 'curso' | 'duvida' | 'outro';
export interface Pedido {
  id: string;
  email: string;
  nome: string;
  tipo: PedidoTipo;
  texto: string;
  dados?: Record<string, string>;
  status: 'aberto' | 'aprovado' | 'recusado';
  resposta?: string;
  criadoEm?: Timestamp;
  lembrete24?: boolean;
  lembreteVespera?: boolean;
}

export interface Aviso {
  id: string;
  titulo: string;
  texto: string;
  importante: boolean;
  fixado: boolean;
  exigeLeitura: boolean;
  destinatarios: string[];
  alvo: string; // descrição do público
  enviarApos?: Timestamp;
  criadoEm?: Timestamp;
  autor: string;
}

export interface Notificacao {
  id: string;
  para: string[];
  tipo: string;
  titulo: string;
  corpo: string;
  url?: string;
  prioridade?: 'normal' | 'importante';
  criadoEm?: Timestamp;
  enviada: boolean;
  enviarApos?: Timestamp;
}

export type AulaTipo = 'texto' | 'video' | 'imagem' | 'audio' | 'pdf' | 'prova';

export interface QuestaoOpcao {
  id: string;
  texto: string;
}
export interface Questao {
  id: string;
  tipo: 'multipla' | 'vf' | 'dissertativa';
  enunciado: string;
  opcoes: QuestaoOpcao[]; // vf: 'v' e 'f'
  correta?: string; // id da opção correta
  pontos: number;
}
export interface ProvaConfig {
  sortear: number; // 0 = todas
  notaMinima: number;
  tentativas: number;
  tempoMin: number; // 0 = sem limite
  mostrarErros: boolean;
  abreEm?: string; // datetime-local
  fechaEm?: string;
  questoes: Questao[];
}

export interface AulaMeta {
  id: string;
  titulo: string;
  tipo: AulaTipo;
}
export interface Modulo {
  id: string;
  titulo: string;
  aulas: AulaMeta[];
}

export interface Curso {
  id: string;
  titulo: string;
  descricao: string;
  capaUrl?: string;
  status: 'rascunho' | 'publicado';
  obrigatorio: boolean;
  abreEm?: string;
  prazo?: string;
  sequencial: boolean;
  prerequisitos: string[];
  certificado: 'nenhum' | 'automatico' | 'manual';
  cargaHoraria?: number | null;
  notaMinima: number;
  notaNoCertificado: boolean;
  modelo: { cor: string; titulo: string; texto: string };
  modulos: Modulo[];
  acesso: { todos: boolean; turmas: string[]; situacoes: Situacao[]; membros: string[] };
  versao: number;
  exigeRefazerVersao?: number;
  atualizadoEm?: Timestamp;
}

export interface Aula {
  id: string;
  tipo: AulaTipo;
  titulo: string;
  html?: string;
  url?: string;
  descricao?: string;
  prova?: ProvaConfig;
}

export interface Matricula {
  id: string;
  email: string;
  cursoId: string;
  origem: string;
  liberadoEm?: Timestamp;
}

export interface NotaAula {
  nota: number;
  tentativas: number;
  aprovado: boolean;
  pendente?: boolean;
}
export interface Progresso {
  id: string;
  email: string;
  cursoId: string;
  aulas: string[];
  notas: Record<string, NotaAula>;
  status: 'andamento' | 'aprovado' | 'reprovado' | 'concluido';
  notaFinal?: number;
  concluidoEm?: Timestamp;
  versao: number;
  certificadoCodigo?: string;
  certificadoPendente?: boolean;
}

export interface Tentativa {
  id: string;
  email: string;
  nome: string;
  cursoId: string;
  aulaId: string;
  questoes: { id: string; tipo: Questao['tipo']; enunciado: string; resposta: string; correta?: string; pontos: number; ganho?: number; opcoes: QuestaoOpcao[] }[];
  nota: number;
  status: 'corrigida' | 'pendente';
  criadoEm?: Timestamp;
}

export interface Certificado {
  codigo: string;
  email: string;
  nome: string;
  cursoId: string;
  cursoTitulo: string;
  cargaHoraria?: number | null;
  nota?: number | null;
  dataConclusao: string;
  emitidoEm?: Timestamp;
  emitidoPor: string;
  status: 'valido' | 'revogado';
}

export interface Turma {
  id: string;
  nome: string;
  membros: string[];
}

export interface Problema {
  id: string;
  email: string;
  nome: string;
  titulo: string;
  descricao: string;
  status: 'aberto' | 'resolvido';
  criadoEm?: Timestamp;
}

export interface Auditoria {
  id: string;
  quando?: Timestamp;
  quem: string;
  acao: string;
  detalhe: string;
}

export interface Ciencia {
  mes: string;
  email: string;
  hash: string;
  em?: Timestamp;
}
