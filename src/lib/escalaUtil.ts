import type { CultoEscala, EscalaDoc } from '../types';
import { parseSlotKey, vagasDoCulto } from './escalaGen';
import { toDate } from './time';

export interface Servico {
  culto: CultoEscala;
  key: string;
  funcaoId: string;
  mes: string;
  colegas: { funcaoId: string; email: string }[];
}

export function vagasPreenchidas(esc: EscalaDoc, c: CultoEscala) {
  return vagasDoCulto(c).map((v) => ({ ...v, email: esc.slots[v.key] || '' }));
}

export function servicosDe(email: string, escalas: (EscalaDoc | null | undefined)[], apenasFuturos = true): Servico[] {
  const out: Servico[] = [];
  const limite = Date.now() - 2 * 3600 * 1000;
  for (const esc of escalas) {
    if (!esc) continue;
    for (const [key, em] of Object.entries(esc.slots || {})) {
      if (em !== email) continue;
      const { cultoId, funcaoId } = parseSlotKey(key);
      const culto = esc.cultos.find((c) => c.id === cultoId);
      if (!culto) continue;
      if (apenasFuturos && toDate(culto.data, culto.horario).getTime() < limite) continue;
      const colegas = vagasPreenchidas(esc, culto)
        .filter((v) => v.email && v.email !== email)
        .map((v) => ({ funcaoId: v.funcaoId, email: v.email }));
      out.push({ culto, key, funcaoId, mes: esc.mes, colegas });
    }
  }
  return out.sort((a, b) => (a.culto.data + a.culto.horario).localeCompare(b.culto.data + b.culto.horario));
}

export function culturaFutura(c: CultoEscala) {
  return toDate(c.data, c.horario).getTime() > Date.now();
}

/** Compara escalas e devolve quem foi afetado (entrou, saiu ou mudou). */
export function afetadosPorEdicao(antes: Record<string, string>, depois: Record<string, string>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (e: string, msg: string) => {
    if (!e) return;
    out.set(e, [...(out.get(e) || []), msg]);
  };
  const chaves = new Set([...Object.keys(antes), ...Object.keys(depois)]);
  for (const k of chaves) {
    const a = antes[k] || '';
    const d = depois[k] || '';
    if (a === d) continue;
    add(a, `saiu:${k}`);
    add(d, `entrou:${k}`);
  }
  return out;
}
