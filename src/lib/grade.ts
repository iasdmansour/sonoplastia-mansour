import type { ProvaConfig, Questao, Tentativa } from '../types';

export interface QuestaoSorteada extends Questao {
  /** opções já embaralhadas */
  opcoes: Questao['opcoes'];
}

function embaralhar<T>(arr: T[], rnd: () => number = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Sorteia N questões do banco e embaralha as alternativas (V/F mantém a ordem). */
export function sortearProva(p: ProvaConfig, rnd: () => number = Math.random): QuestaoSorteada[] {
  const banco = p.questoes.filter((q) => q.enunciado.trim());
  const n = p.sortear > 0 ? Math.min(p.sortear, banco.length) : banco.length;
  return embaralhar(banco, rnd)
    .slice(0, n)
    .map((q) => ({ ...q, opcoes: q.tipo === 'multipla' ? embaralhar(q.opcoes, rnd) : q.opcoes }));
}

export interface ResultadoProva {
  nota: number; // 0-100
  pendente: boolean;
  itens: Tentativa['questoes'];
}

/** Corrige as respostas. Dissertativas ficam pendentes (nota parcial só das objetivas). */
export function corrigirProva(qs: QuestaoSorteada[], respostas: Record<string, string>): ResultadoProva {
  let total = 0;
  let ganho = 0;
  let pendente = false;
  const itens: Tentativa['questoes'] = qs.map((q) => {
    const pontos = q.pontos > 0 ? q.pontos : 1;
    total += pontos;
    const resposta = respostas[q.id] || '';
    const base = { id: q.id, tipo: q.tipo, enunciado: q.enunciado, resposta, correta: q.correta, pontos, opcoes: q.opcoes };
    if (q.tipo === 'dissertativa') {
      pendente = true;
      return base;
    }
    const acertou = !!resposta && resposta === q.correta;
    if (acertou) ganho += pontos;
    return { ...base, ganho: acertou ? pontos : 0 };
  });
  const nota = total ? Math.round((ganho / total) * 1000) / 10 : 0;
  return { nota, pendente, itens };
}

/** Recalcula a nota depois que o diretor corrigiu as dissertativas (ganho por questão). */
export function notaDeItens(itens: Tentativa['questoes']): { nota: number; pendente: boolean } {
  let total = 0;
  let ganho = 0;
  let pendente = false;
  for (const i of itens) {
    total += i.pontos;
    if (i.ganho === undefined) {
      if (i.tipo === 'dissertativa') pendente = true;
    } else ganho += i.ganho;
  }
  return { nota: total ? Math.round((ganho / total) * 1000) / 10 : 0, pendente };
}
