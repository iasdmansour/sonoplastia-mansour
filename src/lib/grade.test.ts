import { describe, expect, it } from 'vitest';
import { corrigirProva, notaDeItens, sortearProva } from './grade';
import type { ProvaConfig } from '../types';

const prova: ProvaConfig = {
  sortear: 2, notaMinima: 70, tentativas: 3, tempoMin: 0, mostrarErros: true,
  questoes: [
    { id: 'q1', tipo: 'multipla', enunciado: 'A?', pontos: 1, correta: 'b', opcoes: [{ id: 'a', texto: 'x' }, { id: 'b', texto: 'y' }, { id: 'c', texto: 'z' }] },
    { id: 'q2', tipo: 'vf', enunciado: 'B?', pontos: 1, correta: 'v', opcoes: [{ id: 'v', texto: 'Verdadeiro' }, { id: 'f', texto: 'Falso' }] },
    { id: 'q3', tipo: 'dissertativa', enunciado: 'C?', pontos: 2, opcoes: [] },
  ],
};

describe('prova', () => {
  it('sorteia a quantidade pedida sem repetir', () => {
    const s = sortearProva(prova);
    expect(s.length).toBe(2);
    expect(new Set(s.map((q) => q.id)).size).toBe(2);
  });
  it('corrige objetivas e deixa dissertativa pendente', () => {
    const todas = sortearProva({ ...prova, sortear: 0 });
    const r = corrigirProva(todas, { q1: 'b', q2: 'f' });
    expect(r.pendente).toBe(true);
    expect(r.itens.find((i) => i.id === 'q1')?.ganho).toBe(1);
    expect(r.itens.find((i) => i.id === 'q2')?.ganho).toBe(0);
    const itens = r.itens.map((i) => (i.tipo === 'dissertativa' ? { ...i, ganho: 2 } : i));
    const f = notaDeItens(itens);
    expect(f.pendente).toBe(false);
    expect(f.nota).toBe(75);
  });
  it('nota 100 quando acerta tudo', () => {
    const qs = sortearProva({ ...prova, sortear: 0, questoes: prova.questoes.slice(0, 2) });
    expect(corrigirProva(qs, { q1: 'b', q2: 'v' }).nota).toBe(100);
  });
});
