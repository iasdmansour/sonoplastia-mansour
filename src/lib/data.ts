import {
  collection, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { db } from './firebase';
import { appConfig } from '../config/app.config';
import type {
  ConfigIgreja, ConfigImagens, ConfigPublico, Disponibilidade, EscalaDoc, Membro, ModeloCulto,
} from '../types';

export const CONFIG_PADRAO: ConfigIgreja = {
  funcoes: [
    { id: 'mesa', nome: 'Mesa de som' },
    { id: 'projecao', nome: 'Projeção' },
  ],
  horarioVespera: '18:00',
  horasAntes: 3,
  silencioInicio: '22:00',
  silencioFim: '07:00',
  trocas: { ativa: true, aprovacaoDiretor: false, minHoras: 24, maxMes: 3 },
  regras: {
    rodizio: true, indisponibilidade: true, semConsecutivos: true, maxPorMes: 4,
    parearNivel: true, preferirMaisTempo: true, restricoes: true,
  },
  prazoIndisponibilidade: null,
  proximoNumero: 1,
  diretorNome: '',
  diretorCargo: 'Diretor de Áudio e Vídeo',
};

export const PUBLICO_PADRAO: ConfigPublico = {
  nomeIgreja: appConfig.nomeIgrejaPadrao,
  nomeApp: appConfig.nomeApp,
  corPrincipal: '#5b8cff',
  exigirInstalacao: true,
  exigirNotificacoes: true,
};

export const emailKey = (e: string) => e.trim().toLowerCase();

const comId = <T,>(id: string, d: DocumentData, campo = 'id') => ({ ...d, [campo]: id }) as T;

export async function lerConfigPublico(): Promise<ConfigPublico> {
  try {
    const s = await getDoc(doc(db, 'config', 'publico'));
    return { ...PUBLICO_PADRAO, ...(s.exists() ? (s.data() as Partial<ConfigPublico>) : {}) };
  } catch {
    return PUBLICO_PADRAO;
  }
}

export async function lerConfig(): Promise<ConfigIgreja> {
  const s = await getDoc(doc(db, 'config', 'igreja'));
  const d = (s.exists() ? s.data() : {}) as Partial<ConfigIgreja>;
  return {
    ...CONFIG_PADRAO,
    ...d,
    trocas: { ...CONFIG_PADRAO.trocas, ...(d.trocas || {}) },
    regras: { ...CONFIG_PADRAO.regras, ...(d.regras || {}) },
    funcoes: d.funcoes?.length ? d.funcoes : CONFIG_PADRAO.funcoes,
  };
}

export async function lerImagens(): Promise<ConfigImagens> {
  const s = await getDoc(doc(db, 'config', 'imagens'));
  return s.exists() ? (s.data() as ConfigImagens) : {};
}

export async function listarMembros(): Promise<Membro[]> {
  const s = await getDocs(collection(db, 'membros'));
  return s.docs
    .map((d) => comId<Membro>(d.id, d.data(), 'email'))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export async function lerMembro(email: string): Promise<Membro | null> {
  const s = await getDoc(doc(db, 'membros', emailKey(email)));
  return s.exists() ? comId<Membro>(s.id, s.data(), 'email') : null;
}

export async function listarModelos(): Promise<ModeloCulto[]> {
  const s = await getDocs(collection(db, 'modelosCulto'));
  return s.docs
    .map((d) => comId<ModeloCulto>(d.id, d.data()))
    .sort((a, b) => a.diaSemana - b.diaSemana || a.horario.localeCompare(b.horario));
}

export async function lerEscala(mes: string): Promise<EscalaDoc | null> {
  try {
    const s = await getDoc(doc(db, 'escalas', mes));
    return s.exists() ? { ...(s.data() as EscalaDoc), mes: s.id, slots: (s.data() as EscalaDoc).slots || {}, cultos: (s.data() as EscalaDoc).cultos || [] } : null;
  } catch (e) {
    // membros não conseguem ler rascunhos: para eles é como se a escala não existisse ainda
    if ((e as { code?: string }).code === 'permission-denied') return null;
    throw e;
  }
}

export interface Foto {
  dataUrl?: string;
  pendente?: string;
}
export async function lerFoto(email: string): Promise<Foto> {
  const s = await getDoc(doc(db, 'fotos', emailKey(email)));
  return s.exists() ? (s.data() as Foto) : {};
}

export async function lerDisp(email: string): Promise<Disponibilidade> {
  const s = await getDoc(doc(db, 'disponibilidade', emailKey(email)));
  return s.exists() ? (s.data() as Disponibilidade) : { datas: [], recorrente: [] };
}

export async function listarDisp(): Promise<Record<string, Disponibilidade>> {
  const s = await getDocs(collection(db, 'disponibilidade'));
  const out: Record<string, Disponibilidade> = {};
  s.docs.forEach((d) => (out[d.id] = d.data() as Disponibilidade));
  return out;
}

export async function reservarNumeroCarteirinha(): Promise<string> {
  // contador simples guardado na config (somente diretores gravam)
  const ref = doc(db, 'config', 'igreja');
  const s = await getDoc(ref);
  const n = ((s.exists() ? (s.data().proximoNumero as number) : 1) || 1) as number;
  await setDoc(ref, { proximoNumero: n + 1 }, { merge: true });
  const ano = new Date().getFullYear();
  return `${ano}-${String(n).padStart(4, '0')}`;
}

export { collection, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch };
