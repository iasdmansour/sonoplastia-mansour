import type { Timestamp } from 'firebase/firestore';
import type { Turno } from '../types';

/**
 * Todo o sistema usa o horário de Brasília (UTC-3, sem horário de verão desde 2019).
 * Datas são strings 'YYYY-MM-DD' e horas 'HH:mm', sempre no horário de Brasília.
 */
export const TZ_OFFSET = '-03:00';
export const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
export const DIAS_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

export const pad = (n: number) => String(n).padStart(2, '0');

export function parseData(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

export function diaSemana(s: string): number {
  const { y, m, d } = parseData(s);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDias(s: string, n: number): string {
  const { y, m, d } = parseData(s);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function diffDias(a: string, b: string): number {
  const pa = parseData(a);
  const pb = parseData(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}

/** Converte data + hora de Brasília em um Date absoluto. */
export function toDate(data: string, hora = '00:00'): Date {
  return new Date(`${data}T${hora}:00${TZ_OFFSET}`);
}

/** "Agora" no relógio de Brasília, como { data, hora }. */
export function agoraBRT(now: Date = new Date()) {
  const iso = new Date(now.getTime() - 3 * 3600 * 1000).toISOString();
  return { data: iso.slice(0, 10), hora: iso.slice(11, 16) };
}
export const hojeBRT = () => agoraBRT().data;
export const mesAtual = () => hojeBRT().slice(0, 7);

export const mesDe = (data: string) => data.slice(0, 7);

export function addMeses(mes: string, n: number): string {
  const [y, m] = mes.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}`;
}

export function diasDoMes(mes: string): string[] {
  const [y, m] = mes.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${mes}-${pad(i + 1)}`);
}

export function fmtDataCurta(s: string): string {
  const { m, d } = parseData(s);
  return `${DIAS_CURTO[diaSemana(s)]}, ${pad(d)}/${pad(m)}`;
}

export function fmtDataLonga(s: string): string {
  const { m, d } = parseData(s);
  return `${DIAS[diaSemana(s)]}, ${d} de ${MESES[m - 1]}`;
}

export function fmtDataBR(s?: string): string {
  if (!s) return '';
  const { y, m, d } = parseData(s.slice(0, 10));
  return `${pad(d)}/${pad(m)}/${y}`;
}

export function fmtMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  return `${MESES[m - 1]} de ${y}`;
}

/** Igual ao fmtMes, mas com a inicial maiúscula (para títulos): "Dezembro de 2026". */
export function fmtMesTitulo(mes: string): string {
  const t = fmtMes(mes);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function turnoDe(hora: string): Turno {
  const h = Number(hora.split(':')[0]);
  if (h < 12) return 'manha';
  if (h < 18) return 'tarde';
  return 'noite';
}

export function tsParaDate(ts?: Timestamp | Date | null): Date | undefined {
  if (!ts) return undefined;
  return ts instanceof Date ? ts : ts.toDate();
}

export function fmtTs(ts?: Timestamp | Date | null): string {
  const d = tsParaDate(ts);
  if (!d) return '';
  const { data, hora } = agoraBRT(d);
  return `${fmtDataBR(data)} ${hora}`;
}

/** "Há 5 min", "ontem", etc. */
export function fmtRelativo(ts?: Timestamp | Date | null): string {
  const d = tsParaDate(ts);
  if (!d) return '';
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const dias = Math.round(h / 24);
  if (dias === 1) return 'ontem';
  if (dias < 30) return `há ${dias} dias`;
  return fmtDataBR(agoraBRT(d).data);
}

export const nomeTurno: Record<Turno, string> = { manha: 'manhã', tarde: 'tarde', noite: 'noite' };
