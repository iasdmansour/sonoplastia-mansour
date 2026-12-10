import type { CultoEscala, Disponibilidade, ModeloCulto, Nivel, RegrasEscala, Situacao, Membro } from '../types';
import { addDias, diaSemana, diasDoMes, turnoDe } from './time';

/* ---------- ids de culto e de vaga ---------- */

export const slotKey = (cultoId: string, funcaoId: string, n: number) => `${cultoId}_${funcaoId}_${n}`;
export function parseSlotKey(k: string) {
  const [cultoId, funcaoId, n] = k.split('_');
  return { cultoId, funcaoId, n: Number(n) };
}

export function slugFuncao(nome: string, usados: string[] = []): string {
  const base =
    nome
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 12) || 'funcao';
  let id = base;
  let i = 2;
  while (usados.includes(id)) id = `${base}${i++}`;
  return id;
}

export function idCulto(data: string, horario: string, sufixo = ''): string {
  return `c${data.replace(/-/g, '')}${horario.replace(':', '')}${sufixo.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 4)}`;
}

/* ---------- cultos do mês a partir dos modelos ---------- */

export function cultosDoMes(mes: string, modelos: ModeloCulto[]): CultoEscala[] {
  const out: CultoEscala[] = [];
  for (const data of diasDoMes(mes)) {
    const dow = diaSemana(data);
    for (const m of modelos) {
      if (!m.ativo || m.diaSemana !== dow) continue;
      out.push({
        id: idCulto(data, m.horario, m.id),
        data,
        horario: m.horario,
        nome: m.nome,
        obs: m.obs,
        modeloId: m.id,
        vagas: m.vagas.map((v) => ({ ...v })),
      });
    }
  }
  return ordenarCultos(out);
}

export function ordenarCultos<T extends { data: string; horario: string }>(c: T[]): T[] {
  return [...c].sort((a, b) => (a.data + a.horario).localeCompare(b.data + b.horario));
}

export function vagasDoCulto(c: CultoEscala): { key: string; funcaoId: string; n: number }[] {
  const out: { key: string; funcaoId: string; n: number }[] = [];
  for (const v of c.vagas) for (let n = 0; n < v.qtd; n++) out.push({ key: slotKey(c.id, v.funcaoId, n), funcaoId: v.funcaoId, n });
  return out;
}

/* ---------- gerador ---------- */

export interface MembroGer {
  email: string;
  nome: string;
  nivel: Nivel;
  situacao: Situacao;
  restricoes?: Membro['restricoes'];
}

export interface EntradaGer {
  cultos: CultoEscala[];
  membros: MembroGer[];
  disp: Record<string, Disponibilidade | undefined>;
  regras: RegrasEscala;
  /** último dia em que cada pessoa serviu antes deste mês */
  ultimoServico?: Record<string, string>;
  seed?: number;
  /** vagas já preenchidas que devem ser mantidas */
  preservar?: Record<string, string>;
}

export interface SaidaGer {
  slots: Record<string, string>;
  vazias: string[];
  avisos: string[];
  contagem: Record<string, number>;
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gerarEscala(e: EntradaGer): SaidaGer {
  const rng = mulberry32(e.seed ?? hashStr(e.cultos.map((c) => c.id).join('|')));
  const elegiveis = e.membros.filter((m) => m.situacao === 'ativo');
  const porEmail = new Map(elegiveis.map((m) => [m.email, m]));
  const contagem: Record<string, number> = {};
  elegiveis.forEach((m) => (contagem[m.email] = 0));
  const ultimo: Record<string, string> = { ...(e.ultimoServico || {}) };
  const porDia = new Map<string, Set<string>>();
  const slots: Record<string, string> = {};
  const avisos: string[] = [];
  const vazias: string[] = [];

  const registrar = (email: string, data: string) => {
    contagem[email] = (contagem[email] || 0) + 1;
    if (!porDia.has(data)) porDia.set(data, new Set());
    porDia.get(data)!.add(email);
    if (!ultimo[email] || ultimo[email] < data) ultimo[email] = data;
  };

  const cultos = ordenarCultos(e.cultos);
  const preservar = e.preservar || {};

  // primeiro contabiliza o que já estava definido
  for (const c of cultos) {
    for (const v of vagasDoCulto(c)) {
      const p = preservar[v.key];
      if (p) {
        slots[v.key] = p;
        registrar(p, c.data);
      }
    }
  }
  // zera o "último serviço" calculado pelos preservados para não distorcer o histórico anterior
  // (o histórico real continua em e.ultimoServico para quem não foi preservado)

  for (const c of cultos) {
    const vagas = vagasDoCulto(c);
    const noCulto = new Set<string>(vagas.map((v) => slots[v.key]).filter(Boolean));
    const turno = turnoDe(c.horario);
    const dow = diaSemana(c.data);

    for (const v of vagas) {
      if (slots[v.key]) continue;

      const base = elegiveis.filter((m) => {
        if (noCulto.has(m.email)) return false;
        if (e.regras.indisponibilidade) {
          const d = e.disp[m.email];
          if (d?.datas?.includes(c.data)) return false;
          if (d?.recorrente?.includes(dow)) return false;
        }
        if (e.regras.restricoes && m.restricoes) {
          if (m.restricoes.turnos?.length && !m.restricoes.turnos.includes(turno)) return false;
          if (m.restricoes.diasSemana?.length && !m.restricoes.diasSemana.includes(dow)) return false;
        }
        return true;
      });

      const prev = addDias(c.data, -1);
      const next = addDias(c.data, 1);
      const adjacente = (m: MembroGer) =>
        ultimo[m.email] === prev || !!porDia.get(prev)?.has(m.email) || !!porDia.get(next)?.has(m.email);

      let candidatos = base.filter((m) => {
        if (e.regras.semConsecutivos && adjacente(m)) return false;
        if (e.regras.maxPorMes > 0 && (contagem[m.email] || 0) >= e.regras.maxPorMes) return false;
        return true;
      });
      let relaxou = false;
      if (candidatos.length === 0 && base.length > 0) {
        candidatos = base;
        relaxou = true;
      }
      if (candidatos.length === 0) {
        slots[v.key] = '';
        vazias.push(v.key);
        continue;
      }

      const assigned = [...noCulto].map((em) => porEmail.get(em)).filter(Boolean) as MembroGer[];
      const temExperiente = assigned.some((a) => a.nivel !== 'iniciante');

      let melhor: MembroGer | null = null;
      let melhorScore = Infinity;
      for (const m of candidatos) {
        let s = 0;
        s += e.regras.rodizio ? (contagem[m.email] || 0) * 1000 + rng() * 50 : rng() * 1000;
        if (e.regras.preferirMaisTempo) {
          const u = ultimo[m.email];
          const dias = u ? Math.min(90, Math.max(0, (Date.parse(c.data) - Date.parse(u)) / 86400000)) : 90;
          s -= dias * 3;
        }
        if (e.regras.parearNivel && assigned.length > 0 && !temExperiente && m.nivel === 'iniciante') s += 1500;
        if (porDia.get(c.data)?.has(m.email)) s += 300;
        if (s < melhorScore) {
          melhorScore = s;
          melhor = m;
        }
      }
      if (!melhor) continue;
      slots[v.key] = melhor.email;
      noCulto.add(melhor.email);
      registrar(melhor.email, c.data);
      if (relaxou) avisos.push(`${c.data} ${c.horario}: ${melhor.nome} foi escalado(a) mesmo contrariando "dias seguidos"/"máximo por mês" (faltou gente disponível).`);
    }

    if (e.regras.parearNivel) {
      const lista = vagas.map((v) => porEmail.get(slots[v.key])).filter(Boolean) as MembroGer[];
      if (lista.length > 1 && lista.every((x) => x.nivel === 'iniciante')) {
        avisos.push(`${c.data} ${c.horario}: só iniciantes escalados juntos (não havia membro mais experiente disponível).`);
      }
    }
  }

  return { slots, vazias, avisos, contagem };
}

/** Quantas vezes cada pessoa aparece em um conjunto de vagas. */
export function contarSlots(slots: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of Object.values(slots)) if (e) out[e] = (out[e] || 0) + 1;
  return out;
}

/** Hash simples das vagas de uma pessoa (para saber se ela precisa confirmar de novo). */
export function hashVagasDe(email: string, slots: Record<string, string>): string {
  const ks = Object.entries(slots)
    .filter(([, v]) => v === email)
    .map(([k]) => k)
    .sort();
  return String(hashStr(ks.join(',')));
}
