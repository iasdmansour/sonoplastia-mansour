import { describe, expect, it } from 'vitest';
import { cultosDoMes, gerarEscala, vagasDoCulto, slugFuncao, type MembroGer } from './escalaGen';
import type { ModeloCulto, RegrasEscala } from '../types';

const modelos: ModeloCulto[] = [
  { id: 'dom', nome: 'Culto de domingo', diaSemana: 0, horario: '09:00', ativo: true, vagas: [{ funcaoId: 'mesa', qtd: 1 }, { funcaoId: 'projecao', qtd: 1 }] },
  { id: 'qua', nome: 'Culto de quarta', diaSemana: 3, horario: '19:30', ativo: true, vagas: [{ funcaoId: 'mesa', qtd: 1 }, { funcaoId: 'projecao', qtd: 1 }] },
];

const regras: RegrasEscala = {
  rodizio: true, indisponibilidade: true, semConsecutivos: true, maxPorMes: 0,
  parearNivel: true, preferirMaisTempo: true, restricoes: true,
};

const membros: MembroGer[] = [
  { email: 'a@x.com', nome: 'Ana', nivel: 'pleno', situacao: 'ativo' },
  { email: 'b@x.com', nome: 'Bruno', nivel: 'intermediario', situacao: 'ativo' },
  { email: 'c@x.com', nome: 'Caio', nivel: 'iniciante', situacao: 'ativo' },
  { email: 'd@x.com', nome: 'Duda', nivel: 'iniciante', situacao: 'ativo' },
  { email: 'e@x.com', nome: 'Edu', nivel: 'pleno', situacao: 'ativo' },
  { email: 'f@x.com', nome: 'Fabi', nivel: 'intermediario', situacao: 'ativo' },
  { email: 'g@x.com', nome: 'Gui', nivel: 'pleno', situacao: 'treinamento' },
];

describe('cultosDoMes', () => {
  it('gera um culto por ocorrência do dia da semana (dez/2026: 4 domingos + 5 quartas)', () => {
    const c = cultosDoMes('2026-12', modelos);
    expect(c.length).toBe(9);
    expect(c[0].data).toBe('2026-12-02');
    expect(new Set(c.map((x) => x.id)).size).toBe(9);
  });
  it('ignora modelos inativos', () => {
    const c = cultosDoMes('2026-12', [{ ...modelos[0], ativo: false }, modelos[1]]);
    expect(c.length).toBe(5);
  });
});

describe('gerarEscala', () => {
  const cultos = cultosDoMes('2026-12', modelos);

  it('preenche todas as vagas, sem repetir pessoa no mesmo culto e sem escalar quem está em treinamento', () => {
    const r = gerarEscala({ cultos, membros, disp: {}, regras, seed: 1 });
    expect(r.vazias.length).toBe(0);
    for (const c of cultos) {
      const emails = vagasDoCulto(c).map((v) => r.slots[v.key]);
      expect(new Set(emails).size).toBe(emails.length);
      expect(emails).not.toContain('g@x.com');
    }
  });

  it('faz rodízio justo (diferença máxima de 1 serviço)', () => {
    const r = gerarEscala({ cultos, membros, disp: {}, regras: { ...regras, semConsecutivos: false }, seed: 2 });
    const v = ['a', 'b', 'c', 'd', 'e', 'f'].map((l) => r.contagem[`${l}@x.com`]);
    expect(Math.max(...v) - Math.min(...v)).toBeLessThanOrEqual(1);
  });

  it('respeita datas e dias da semana indisponíveis', () => {
    const disp = {
      'a@x.com': { datas: ['2026-12-06', '2026-12-13'], recorrente: [3] },
    };
    const r = gerarEscala({ cultos, membros, disp, regras, seed: 3 });
    for (const c of cultos) {
      const emails = vagasDoCulto(c).map((v) => r.slots[v.key]);
      if (c.data === '2026-12-06' || c.data === '2026-12-13' || c.nome.includes('quarta')) expect(emails).not.toContain('a@x.com');
    }
  });

  it('evita colocar dois iniciantes juntos quando há alternativa', () => {
    const r = gerarEscala({ cultos, membros, disp: {}, regras, seed: 4 });
    const nivel = new Map(membros.map((m) => [m.email, m.nivel]));
    let dupla = 0;
    for (const c of cultos) {
      const n = vagasDoCulto(c).map((v) => nivel.get(r.slots[v.key]));
      if (n.every((x) => x === 'iniciante')) dupla++;
    }
    expect(dupla).toBe(0);
  });

  it('respeita restrição de turno', () => {
    const m2 = membros.map((m) => (m.email === 'b@x.com' ? { ...m, restricoes: { turnos: ['noite' as const] } } : m));
    const r = gerarEscala({ cultos, membros: m2, disp: {}, regras, seed: 5 });
    for (const c of cultos) {
      const emails = vagasDoCulto(c).map((v) => r.slots[v.key]);
      if (c.horario === '09:00') expect(emails).not.toContain('b@x.com');
    }
  });

  it('mantém vagas preservadas e deixa vaga vazia quando ninguém pode', () => {
    const c1 = cultos[0];
    const k = vagasDoCulto(c1)[0].key;
    const r = gerarEscala({ cultos, membros, disp: {}, regras, seed: 6, preservar: { [k]: 'f@x.com' } });
    expect(r.slots[k]).toBe('f@x.com');

    const so1 = membros.slice(0, 1);
    const r2 = gerarEscala({ cultos: [c1], membros: so1, disp: {}, regras, seed: 7 });
    expect(r2.vazias.length).toBe(1);
  });
});

describe('slugFuncao', () => {
  it('gera ids simples e únicos', () => {
    expect(slugFuncao('Mesa de Som')).toBe('mesadesom');
    expect(slugFuncao('Projeção', ['projecao'])).toBe('projecao2');
  });
});
