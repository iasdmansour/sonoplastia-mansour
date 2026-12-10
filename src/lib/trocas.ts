import { collection, doc, getDocs, increment, query, runTransaction, serverTimestamp, where, type FieldValue, type Transaction } from 'firebase/firestore';
import { db } from './firebase';
import { enviarNotificacao } from './notify';
import { parseSlotKey } from './escalaGen';
import { fmtDataLonga, toDate } from './time';
import type { ConfigIgreja, CultoEscala, EscalaDoc, Membro, Troca } from '../types';

export interface CtxTroca {
  config: ConfigIgreja;
  membros: Map<string, Membro>;
}

const nome = (c: CtxTroca, e?: string) => (e ? c.membros.get(e)?.nome.split(' ')[0] || e : 'alguém');
const mesDoSlot = (k: string) => {
  const id = parseSlotKey(k).cultoId; // c20261213...
  return `${id.slice(1, 5)}-${id.slice(5, 7)}`;
};
const funcaoNome = (c: CtxTroca, k: string) => c.config.funcoes.find((f) => f.id === parseSlotKey(k).funcaoId)?.nome || '';

export function cultoDoSlot(esc: EscalaDoc | null | undefined, k: string): CultoEscala | undefined {
  const id = parseSlotKey(k).cultoId;
  return esc?.cultos.find((c) => c.id === id);
}

export function descCulto(c?: CultoEscala) {
  return c ? `${fmtDataLonga(c.data)}, ${c.horario} (${c.nome})` : 'um culto';
}

export function podeSolicitar(c: CultoEscala | undefined, config: ConfigIgreja): string | null {
  if (!config.trocas.ativa) return 'As trocas entre membros estão desativadas. Fale com o diretor.';
  if (!c) return 'Culto não encontrado.';
  const falta = (toDate(c.data, c.horario).getTime() - Date.now()) / 3600000;
  if (falta < 0) return 'Esse culto já passou.';
  if (falta < config.trocas.minHoras) return `Faltam menos de ${config.trocas.minHoras}h para o culto. Fale direto com o diretor.`;
  return null;
}

export async function minhasTrocas(email: string): Promise<Troca[]> {
  const [a, b] = await Promise.all([
    getDocs(query(collection(db, 'trocas'), where('de', '==', email))),
    getDocs(query(collection(db, 'trocas'), where('para', '==', email))),
  ]);
  const m = new Map<string, Troca>();
  [...a.docs, ...b.docs].forEach((d) => m.set(d.id, { ...(d.data() as Troca), id: d.id }));
  return [...m.values()].sort((x, y) => (y.criadoEm?.toMillis() ?? 0) - (x.criadoEm?.toMillis() ?? 0));
}

export async function trocasAbertas(): Promise<Troca[]> {
  const s = await getDocs(query(collection(db, 'trocas'), where('status', '==', 'aberta')));
  return s.docs.map((d) => ({ ...(d.data() as Troca), id: d.id }));
}

export async function trocasParaAprovar(): Promise<Troca[]> {
  const s = await getDocs(query(collection(db, 'trocas'), where('status', '==', 'aguardando_diretor')));
  return s.docs.map((d) => ({ ...(d.data() as Troca), id: d.id }));
}

export async function criarTroca(
  t: Pick<Troca, 'tipo' | 'slotDe' | 'slotPara' | 'de' | 'para' | 'motivo'>,
  esc: EscalaDoc,
  ctx: CtxTroca,
) {
  const ref = doc(collection(db, 'trocas'));
  const mes = esc.mes;
  const status = t.tipo === 'aberta' ? 'aberta' : 'aguardando_colega';
  await runTransaction(db, async (tx) => {
    tx.set(ref, {
      tipo: t.tipo, mes, slotDe: t.slotDe || '', slotPara: t.slotPara || '', de: t.de, para: t.para || '',
      motivo: t.motivo || '', status, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp(),
    });
  });
  const cDe = cultoDoSlot(esc, t.slotDe || t.slotPara || '');
  if (t.tipo === 'aberta') {
    const naoNoCulto = [...ctx.membros.values()].filter(
      (m) => m.situacao === 'ativo' && m.email !== t.de && !Object.entries(esc.slots).some(([k, v]) => v === m.email && cultoDoSlot(esc, k)?.id === cDe?.id),
    );
    await enviarNotificacao({
      para: naoNoCulto.map((m) => m.email), tipo: 'troca', url: '/pedidos',
      titulo: `${nome(ctx, t.de)} precisa de um substituto`,
      corpo: `${descCulto(cDe)} · ${funcaoNome(ctx, t.slotDe)}. Abra Trocas e pedidos para assumir.${t.motivo ? ` Motivo: ${t.motivo}` : ''}`,
    });
  } else if (t.para) {
    const cPara = cultoDoSlot(esc, t.slotPara || '');
    await enviarNotificacao({
      para: [t.para], tipo: 'troca', url: '/pedidos',
      titulo: t.tipo === 'troca' ? `${nome(ctx, t.de)} quer trocar de data com você` : `${nome(ctx, t.de)} quer ficar no seu lugar`,
      corpo:
        t.tipo === 'troca'
          ? `Ele(a) fica em ${descCulto(cPara)} e você em ${descCulto(cDe)}.${t.motivo ? ` Motivo: ${t.motivo}` : ''}`
          : `Ele(a) assume ${descCulto(cPara)}, que hoje é seu.${t.motivo ? ` Motivo: ${t.motivo}` : ''}`,
    });
  }
}

export async function cancelarTroca(t: Troca) {
  await runTransaction(db, async (tx) => {
    tx.update(doc(db, 'trocas', t.id), { status: 'cancelada', atualizadoEm: serverTimestamp() });
  });
}

/**
 * Aplica a troca na escala (dentro de uma transação). Devolve texto de erro se algo mudou.
 */
async function aplicarNaEscala(tx: Transaction, t: Troca, taker?: string): Promise<{ erro?: string; esc?: EscalaDoc }> {
  const eRef = doc(db, 'escalas', t.mes);
  const snap = await tx.get(eRef);
  if (!snap.exists()) return { erro: 'A escala desse mês não foi encontrada.' };
  const esc = { ...(snap.data() as EscalaDoc), mes: t.mes };
  const slots = esc.slots || {};
  const upd: Record<string, FieldValue | string> = { atualizadoEm: serverTimestamp(), ultimaTroca: t.id, versao: increment(1) };
  const noCulto = (k: string, email: string) => {
    const cid = parseSlotKey(k).cultoId;
    return Object.entries(slots).some(([kk, v]) => v === email && parseSlotKey(kk).cultoId === cid && kk !== k);
  };
  if (t.tipo === 'troca') {
    if (slots[t.slotDe] !== t.de || slots[t.slotPara!] !== t.para) return { erro: 'A escala mudou desde o pedido. Faça um novo pedido.' };
    if (noCulto(t.slotDe, t.para!) || noCulto(t.slotPara!, t.de)) return { erro: 'Alguém já estaria duas vezes no mesmo culto.' };
    upd[`slots.${t.slotDe}`] = t.para;
    upd[`slots.${t.slotPara}`] = t.de;
  } else if (t.tipo === 'assumir') {
    if (slots[t.slotPara!] !== t.para) return { erro: 'A escala mudou desde o pedido. Faça um novo pedido.' };
    if (noCulto(t.slotPara!, t.de)) return { erro: 'Você já está nesse culto.' };
    upd[`slots.${t.slotPara}`] = t.de;
  } else {
    if (!taker || slots[t.slotDe] !== t.de) return { erro: 'A escala mudou desde o pedido.' };
    if (noCulto(t.slotDe, taker)) return { erro: 'Você já está nesse culto.' };
    upd[`slots.${t.slotDe}`] = taker;
  }
  tx.update(eRef, upd);
  return { esc };
}

async function avisarResultado(t: Troca, aplicada: boolean, esc: EscalaDoc | undefined, ctx: CtxTroca, diretores: string[]) {
  const envolvidos = [t.de, t.para].filter(Boolean) as string[];
  const k = t.slotPara || t.slotDe;
  const c = cultoDoSlot(esc, k);
  if (aplicada) {
    await enviarNotificacao({
      para: envolvidos, tipo: 'escala_editada', prioridade: 'importante', url: '/escala',
      titulo: 'Troca de escala confirmada',
      corpo: `${nome(ctx, t.de)} e ${nome(ctx, t.para)} · ${descCulto(c)}. Confira sua escala atualizada.`,
    });
    await enviarNotificacao({
      para: diretores, tipo: 'admin', url: '/admin/pedidos',
      titulo: 'Troca aplicada na escala', corpo: `${nome(ctx, t.de)} ↔ ${nome(ctx, t.para)} · ${descCulto(c)}.`,
    });
  } else {
    await enviarNotificacao({
      para: diretores, tipo: 'admin', url: '/admin/pedidos',
      titulo: 'Troca aguardando sua aprovação', corpo: `${nome(ctx, t.de)} e ${nome(ctx, t.para)} · ${descCulto(c)}.`,
    });
  }
}

/** Quem recebeu o pedido aceita ou recusa. */
export async function responderTroca(t: Troca, aceitar: boolean, ctx: CtxTroca, diretores: string[]): Promise<string | null> {
  if (!aceitar) {
    await runTransaction(db, async (tx) => {
      tx.update(doc(db, 'trocas', t.id), { status: 'recusada', atualizadoEm: serverTimestamp() });
    });
    await enviarNotificacao({
      para: [t.de], tipo: 'troca', url: '/pedidos',
      titulo: `${nome(ctx, t.para)} recusou o pedido de troca`, corpo: 'Você pode tentar com outra pessoa ou falar com o diretor.',
    });
    return null;
  }
  const direto = !ctx.config.trocas.aprovacaoDiretor;
  let erro: string | undefined;
  let esc: EscalaDoc | undefined;
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'trocas', t.id);
    const cur = await tx.get(ref);
    if (!cur.exists() || (cur.data() as Troca).status !== 'aguardando_colega') {
      erro = 'Esse pedido não está mais disponível.';
      return;
    }
    if (direto) {
      const r = await aplicarNaEscala(tx, t);
      if (r.erro) {
        erro = r.erro;
        return;
      }
      esc = r.esc;
    }
    tx.update(ref, { status: direto ? 'aplicada' : 'aguardando_diretor', atualizadoEm: serverTimestamp() });
  });
  if (erro) return erro;
  await avisarResultado(t, direto, esc, ctx, diretores);
  return null;
}

/** Alguém assume uma troca aberta. */
export async function assumirAberta(t: Troca, email: string, ctx: CtxTroca, diretores: string[]): Promise<string | null> {
  const direto = !ctx.config.trocas.aprovacaoDiretor;
  let erro: string | undefined;
  let esc: EscalaDoc | undefined;
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'trocas', t.id);
    const cur = await tx.get(ref);
    if (!cur.exists() || (cur.data() as Troca).status !== 'aberta') {
      erro = 'Alguém já assumiu esse pedido ou ele foi cancelado.';
      return;
    }
    if (direto) {
      const r = await aplicarNaEscala(tx, t, email);
      if (r.erro) {
        erro = r.erro;
        return;
      }
      esc = r.esc;
    }
    tx.update(ref, { status: direto ? 'aplicada' : 'aguardando_diretor', para: email, atualizadoEm: serverTimestamp() });
  });
  if (erro) return erro;
  await avisarResultado({ ...t, para: email }, direto, esc, ctx, diretores);
  return null;
}

/** Diretor aprova (aplica) ou recusa. */
export async function decidirTroca(t: Troca, aprovar: boolean, ctx: CtxTroca): Promise<string | null> {
  let erro: string | undefined;
  let esc: EscalaDoc | undefined;
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'trocas', t.id);
    const cur = await tx.get(ref);
    if (!cur.exists() || (cur.data() as Troca).status !== 'aguardando_diretor') {
      erro = 'Esse pedido já foi tratado.';
      return;
    }
    if (aprovar) {
      const r = await aplicarNaEscala(tx, t, t.tipo === 'aberta' ? t.para : undefined);
      if (r.erro) {
        erro = r.erro;
        return;
      }
      esc = r.esc;
    }
    tx.update(ref, { status: aprovar ? 'aplicada' : 'recusada', atualizadoEm: serverTimestamp() });
  });
  if (erro) return erro;
  const envolvidos = [t.de, t.para].filter(Boolean) as string[];
  const c = cultoDoSlot(esc, t.slotPara || t.slotDe);
  await enviarNotificacao({
    para: envolvidos,
    tipo: aprovar ? 'escala_editada' : 'troca',
    prioridade: aprovar ? 'importante' : 'normal',
    url: '/escala',
    titulo: aprovar ? 'Troca de escala aprovada' : 'Troca de escala não aprovada',
    corpo: aprovar ? `${descCulto(c)}. Confira sua escala atualizada.` : 'O diretor não aprovou a troca. A escala continua como estava.',
  });
  return null;
}
