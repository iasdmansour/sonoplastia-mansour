import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Check, Field } from './ui';
import type { ProvaConfig, Questao } from '../types';

const uid = () => Math.random().toString(36).slice(2, 8);
export const provaNova = (notaMinima = 70): ProvaConfig => ({ sortear: 0, notaMinima, tentativas: 2, tempoMin: 0, mostrarErros: true, questoes: [] });

const VF = [{ id: 'v', texto: 'Verdadeiro' }, { id: 'f', texto: 'Falso' }];

export function questaoNova(tipo: Questao['tipo']): Questao {
  if (tipo === 'vf') return { id: uid(), tipo, enunciado: '', opcoes: VF.map((o) => ({ ...o })), correta: 'v', pontos: 1 };
  if (tipo === 'dissertativa') return { id: uid(), tipo, enunciado: '', opcoes: [], pontos: 1 };
  const opcoes = [0, 1, 2, 3].map(() => ({ id: uid(), texto: '' }));
  return { id: uid(), tipo, enunciado: '', opcoes, correta: opcoes[0].id, pontos: 1 };
}

/** Valida a prova e devolve a primeira pendência (ou null). */
export function validarProva(p: ProvaConfig): string | null {
  if (!p.questoes.length) return 'A prova não tem questões.';
  for (const [i, q] of p.questoes.entries()) {
    if (!q.enunciado.trim()) return `Questão ${i + 1}: falta o enunciado.`;
    if (q.tipo === 'multipla') {
      const preench = q.opcoes.filter((o) => o.texto.trim());
      if (preench.length < 2) return `Questão ${i + 1}: preencha pelo menos 2 alternativas.`;
      if (!q.correta || !preench.some((o) => o.id === q.correta)) return `Questão ${i + 1}: marque a alternativa correta.`;
    }
  }
  if (p.sortear > p.questoes.length) return 'Você pediu para sortear mais questões do que existem no banco.';
  return null;
}

export default function ProvaEditor({ prova, onChange }: { prova: ProvaConfig; onChange: (p: ProvaConfig) => void }) {
  const set = (patch: Partial<ProvaConfig>) => onChange({ ...prova, ...patch });
  const setQ = (id: string, patch: Partial<Questao>) => set({ questoes: prova.questoes.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  const mover = (i: number, d: number) => {
    const a = [...prova.questoes];
    const j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    set({ questoes: a });
  };
  const dissertativas = prova.questoes.filter((q) => q.tipo === 'dissertativa').length;

  return (
    <div className="col">
      <div className="grid c2">
        <Field label="Nota mínima para passar (0 a 100)"><input type="number" min={0} max={100} value={prova.notaMinima} onChange={(e) => set({ notaMinima: Number(e.target.value) })} /></Field>
        <Field label="Tentativas (0 = ilimitadas)"><input type="number" min={0} max={20} value={prova.tentativas} onChange={(e) => set({ tentativas: Number(e.target.value) })} /></Field>
        <Field label="Sortear quantas questões do banco (0 = todas)"><input type="number" min={0} max={prova.questoes.length || 0} value={prova.sortear} onChange={(e) => set({ sortear: Number(e.target.value) })} /></Field>
        <Field label="Tempo limite em minutos (0 = sem limite)"><input type="number" min={0} max={300} value={prova.tempoMin} onChange={(e) => set({ tempoMin: Number(e.target.value) })} /></Field>
        <Field label="Abre em (opcional)"><input type="datetime-local" value={prova.abreEm || ''} onChange={(e) => set({ abreEm: e.target.value || undefined })} /></Field>
        <Field label="Fecha em (opcional)"><input type="datetime-local" value={prova.fechaEm || ''} onChange={(e) => set({ fechaEm: e.target.value || undefined })} /></Field>
      </div>
      <Check checked={prova.mostrarErros} onChange={(v) => set({ mostrarErros: v })}>Mostrar o gabarito (acertos e erros) ao terminar</Check>
      {dissertativas > 0 && <div className="banner info">Questões dissertativas ficam “em correção” até você avaliar em <b>Provas e certificados</b>.</div>}
      <div className="banner warn">Atenção: a correção das questões objetivas acontece no aparelho do aluno. Para cursos que valem certificado importante, use certificado <b>manual</b> (você libera depois de conferir).</div>

      {prova.questoes.map((q, i) => (
        <div key={q.id} className="questao">
          <div className="row between">
            <b>Questão {i + 1} · {q.tipo === 'multipla' ? 'Múltipla escolha' : q.tipo === 'vf' ? 'Verdadeiro ou falso' : 'Dissertativa'}</b>
            <div className="row">
              <button className="btn sm" onClick={() => mover(i, -1)} aria-label="Subir"><ArrowUp size={14} /></button>
              <button className="btn sm" onClick={() => mover(i, 1)} aria-label="Descer"><ArrowDown size={14} /></button>
              <button className="btn sm danger" onClick={() => set({ questoes: prova.questoes.filter((x) => x.id !== q.id) })} aria-label="Apagar"><Trash2 size={14} /></button>
            </div>
          </div>
          <textarea rows={2} placeholder="Enunciado" value={q.enunciado} onChange={(e) => setQ(q.id, { enunciado: e.target.value })} />
          {q.tipo === 'multipla' && (
            <div className="col gap-sm">
              {q.opcoes.map((o, j) => (
                <div key={o.id} className="row">
                  <input type="radio" name={`c-${q.id}`} checked={q.correta === o.id} onChange={() => setQ(q.id, { correta: o.id })} title="Marcar como correta" />
                  <input style={{ flex: 1 }} placeholder={`Alternativa ${j + 1}`} value={o.texto} onChange={(e) => setQ(q.id, { opcoes: q.opcoes.map((x) => (x.id === o.id ? { ...x, texto: e.target.value } : x)) })} />
                  {q.opcoes.length > 2 && <button className="btn sm ghost" onClick={() => setQ(q.id, { opcoes: q.opcoes.filter((x) => x.id !== o.id), correta: q.correta === o.id ? q.opcoes.find((x) => x.id !== o.id)?.id : q.correta })}><Trash2 size={14} /></button>}
                </div>
              ))}
              {q.opcoes.length < 6 && <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setQ(q.id, { opcoes: [...q.opcoes, { id: uid(), texto: '' }] })}><Plus size={14} /> Alternativa</button>}
            </div>
          )}
          {q.tipo === 'vf' && (
            <div className="row">
              {VF.map((o) => (
                <label key={o.id} className={`opcao ${q.correta === o.id ? 'on' : ''}`}><input type="radio" name={`c-${q.id}`} checked={q.correta === o.id} onChange={() => setQ(q.id, { correta: o.id })} /> {o.texto} (correta)</label>
              ))}
            </div>
          )}
          <div className="row"><span className="mut sm">Pontos:</span><input type="number" min={1} max={100} style={{ width: 80 }} value={q.pontos} onChange={(e) => setQ(q.id, { pontos: Math.max(1, Number(e.target.value) || 1) })} /></div>
        </div>
      ))}

      <div className="row wrap">
        <button className="btn" onClick={() => set({ questoes: [...prova.questoes, questaoNova('multipla')] })}><Plus size={16} /> Múltipla escolha</button>
        <button className="btn" onClick={() => set({ questoes: [...prova.questoes, questaoNova('vf')] })}><Plus size={16} /> Verdadeiro/falso</button>
        <button className="btn" onClick={() => set({ questoes: [...prova.questoes, questaoNova('dissertativa')] })}><Plus size={16} /> Dissertativa</button>
      </div>
    </div>
  );
}
