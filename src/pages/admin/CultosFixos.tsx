import { useState } from 'react';
import { collection, deleteDoc, doc, setDoc } from 'firebase/firestore';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { db } from '../../lib/firebase';
import { invalidar } from '../../lib/cache';
import { useConfig } from '../../state/Config';
import { useAcao } from '../../state/acao';
import { useToast } from '../../state/Toast';
import { useModelos } from '../../lib/hooks';
import { DIAS } from '../../lib/time';
import { Badge, Empty, Field, Loading, Modal } from '../../components/ui';
import type { ModeloCulto } from '../../types';

/** Cultos que se repetem toda semana. A escala do mês é montada a partir deles. */
export default function CultosFixos({ onClose }: { onClose: () => void }) {
  const q = useModelos();
  const { config } = useConfig();
  const [run, busy] = useAcao();
  const toast = useToast();
  const [edit, setEdit] = useState<ModeloCulto | null>(null);

  const novo = (): ModeloCulto => ({
    id: doc(collection(db, 'modelosCulto')).id, nome: '', diaSemana: 0, horario: '19:00', ativo: true,
    vagas: config.funcoes.map((f, i) => ({ funcaoId: f.id, qtd: i === 0 ? 1 : 0 })),
  });

  async function salvar(m: ModeloCulto) {
    if (!m.nome.trim()) return toast.erro('Dê um nome ao culto (ex.: Culto de domingo à noite).');
    if (!/^\d{2}:\d{2}$/.test(m.horario)) return toast.erro('Informe o horário.');
    const vagas = m.vagas.filter((v) => v.qtd > 0);
    if (!vagas.length) return toast.erro('Defina pelo menos uma vaga.');
    const ok = await run(async () => {
      await setDoc(doc(db, 'modelosCulto', m.id), JSON.parse(JSON.stringify({ nome: m.nome.trim(), diaSemana: m.diaSemana, horario: m.horario, ativo: m.ativo, obs: m.obs || '', vagas })));
      invalidar('modelos');
    }, 'Culto salvo.');
    if (ok) setEdit(null);
  }

  return (
    <Modal wide titulo="Cultos fixos da semana" onClose={onClose} rodape={<button className="btn" onClick={onClose}>Fechar</button>}>
      <p className="mut sm">Cadastre uma vez os cultos que acontecem toda semana. Cultos especiais e eventos extras você adiciona direto na escala do mês.</p>
      <button className="btn primary" style={{ alignSelf: 'flex-start', marginBottom: 12 }} onClick={() => setEdit(novo())}><Plus size={17} /> Novo culto fixo</button>
      {q.loading ? <Loading /> : !(q.data || []).length ? <Empty titulo="Nenhum culto fixo ainda" /> : (
        <div className="col">
          {(q.data || []).map((m) => (
            <div key={m.id} className="card row between wrap" style={{ opacity: m.ativo ? 1 : 0.55 }}>
              <div>
                <b>{m.nome}</b>
                <div className="mut sm">{DIAS[m.diaSemana]} às {m.horario} · {m.vagas.map((v) => `${v.qtd}× ${config.funcoes.find((f) => f.id === v.funcaoId)?.nome || v.funcaoId}`).join(', ')}</div>
              </div>
              <div className="row">
                {!m.ativo && <Badge>pausado</Badge>}
                <button className="btn sm" onClick={() => setEdit(m)}><Pencil size={15} /> Editar</button>
                <button className="btn sm danger" onClick={async () => {
                  if (await toast.confirmar(`Apagar “${m.nome}”? Escalas já criadas não mudam.`, { perigo: true, ok: 'Apagar' })) await run(async () => { await deleteDoc(doc(db, 'modelosCulto', m.id)); invalidar('modelos'); });
                }}><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {edit && <Editar m={edit} onClose={() => setEdit(null)} onSalvar={salvar} busy={busy} />}
    </Modal>
  );
}

function Editar({ m: inicial, onClose, onSalvar, busy }: { m: ModeloCulto; onClose: () => void; onSalvar: (m: ModeloCulto) => void; busy: boolean }) {
  const { config } = useConfig();
  const [m, setM] = useState(inicial);
  const qtd = (fid: string) => m.vagas.find((v) => v.funcaoId === fid)?.qtd ?? 0;
  const setQtd = (fid: string, n: number) => setM({ ...m, vagas: config.funcoes.map((f) => ({ funcaoId: f.id, qtd: f.id === fid ? n : qtd(f.id) })) });
  return (
    <Modal titulo={inicial.nome ? 'Editar culto fixo' : 'Novo culto fixo'} onClose={onClose} rodape={<><button className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy} onClick={() => onSalvar(m)}>Salvar</button></>}>
      <div className="col">
        <Field label="Nome"><input value={m.nome} onChange={(e) => setM({ ...m, nome: e.target.value })} placeholder="Culto de domingo à noite" /></Field>
        <div className="grid c2">
          <Field label="Dia da semana"><select value={m.diaSemana} onChange={(e) => setM({ ...m, diaSemana: Number(e.target.value) })}>{DIAS.map((d, i) => <option key={i} value={i}>{d}</option>)}</select></Field>
          <Field label="Horário"><input type="time" value={m.horario} onChange={(e) => setM({ ...m, horario: e.target.value })} /></Field>
        </div>
        <Field label="Quantas pessoas em cada função">
          <div className="col gap-sm">
            {config.funcoes.map((f) => (
              <div key={f.id} className="row between"><span>{f.nome}</span><input type="number" min={0} max={8} style={{ width: 80 }} value={qtd(f.id)} onChange={(e) => setQtd(f.id, Math.max(0, Math.min(8, Number(e.target.value) || 0)))} /></div>
            ))}
          </div>
        </Field>
        <Field label="Observação (aparece na escala)"><input value={m.obs || ''} onChange={(e) => setM({ ...m, obs: e.target.value })} /></Field>
        <label className="check"><input type="checkbox" checked={m.ativo} onChange={(e) => setM({ ...m, ativo: e.target.checked })} /> Ativo (entra na geração da escala)</label>
      </div>
    </Modal>
  );
}
