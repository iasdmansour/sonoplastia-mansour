/**
 * Agendador de notificações (roda no GitHub Actions, de graça).
 *
 * A cada ~5 minutos ele:
 *  1. devolve para "ativo" quem terminou o afastamento;
 *  2. cria os lembretes de escala (véspera e X horas antes);
 *  3. cria lembretes para o diretor (pedidos parados) e prazos de cursos;
 *  4. envia as notificações push que estão na fila (respeitando o horário de silêncio);
 *  5. uma vez por dia, apaga dados antigos para não gastar a cota do Firebase Spark.
 *
 * Variável de ambiente necessária: FIREBASE_SERVICE_ACCOUNT (JSON da conta de serviço).
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

const bruto = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!bruto) {
  console.error('Falta o segredo FIREBASE_SERVICE_ACCOUNT. Veja a seção da conta de serviço no LEIAME.md.');
  process.exit(1);
}
let credencial;
try {
  credencial = JSON.parse(bruto);
} catch {
  console.error('FIREBASE_SERVICE_ACCOUNT não é um JSON válido (cole o arquivo inteiro).');
  process.exit(1);
}
initializeApp({ credential: cert(credencial) });
const db = getFirestore();
const fcm = getMessaging();

/* ------------------------- utilidades de data (Brasília = UTC-3) ------------------------- */
const MS_H = 3600_000;
const brt = (d = new Date()) => {
  const b = new Date(d.getTime() - 3 * MS_H).toISOString();
  return { data: b.slice(0, 10), hora: b.slice(11, 16) };
};
const toDate = (data, hora = '00:00') => new Date(`${data}T${hora}:00-03:00`);
const addDias = (data, n) => new Date(Date.UTC(+data.slice(0, 4), +data.slice(5, 7) - 1, +data.slice(8, 10) + n)).toISOString().slice(0, 10);
const diffDias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const addMes = (mes, n) => {
  const d = new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const fmtCurta = (data) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;
const emSilencio = (agora, ini, fim) => {
  const h = brt(agora).hora;
  return ini <= fim ? h >= ini && h < fim : h >= ini || h < fim;
};

/* ------------------------- configuração ------------------------- */
const PADRAO = { horarioVespera: '18:00', horasAntes: 3, silencioInicio: '22:00', silencioFim: '07:00', funcoes: [] };
const cfgSnap = await db.doc('config/igreja').get();
const cfg = { ...PADRAO, ...(cfgSnap.exists ? cfgSnap.data() : {}) };
const nomeFuncao = (id) => cfg.funcoes?.find((f) => f.id === id)?.nome || id;

/** Tipos que o membro não consegue desligar (espelha TIPOS_NOTIF do app). */
const OBRIGATORIAS = new Set(['lembrete', 'escala_nova', 'escala_editada', 'aviso_importante', 'conta']);
/** Saem mesmo no horário de silêncio. */
const FURAM_SILENCIO = new Set(['lembrete', 'aviso_importante']);

const agora = new Date();
const hoje = brt(agora);
const resumo = { enviadas: 0, pushes: 0, lembretes: 0, afastados: 0 };

const membrosCache = new Map();
async function membro(email) {
  if (!membrosCache.has(email)) {
    const s = await db.doc(`membros/${email}`).get();
    membrosCache.set(email, s.exists ? s.data() : null);
  }
  return membrosCache.get(email);
}
async function diretores() {
  if (!membrosCache.has('#diretores')) {
    const s = await db.collection('membros').where('perfil', '==', 'diretor').get();
    membrosCache.set('#diretores', s.docs.filter((d) => d.data().situacao !== 'desativado').map((d) => d.id));
  }
  return membrosCache.get('#diretores');
}

async function enfileirar(para, tipo, titulo, corpo, url = '/', extra = {}) {
  const lista = [...new Set(para.filter(Boolean))];
  if (!lista.length) return;
  await db.collection('notificacoes').add({
    para: lista, tipo, titulo, corpo, url, prioridade: 'normal', enviada: false, de: 'sistema', criadoEm: FieldValue.serverTimestamp(), ...extra,
  });
  resumo.lembretes++;
}

/* ------------------------- 1. fim de afastamento ------------------------- */
async function retornarAfastados() {
  const s = await db.collection('membros').where('situacao', '==', 'afastado').get();
  for (const d of s.docs) {
    const m = d.data();
    if (!m.retornoEm || m.retornoEm > hoje.data) continue;
    await d.ref.update({ situacao: 'ativo', retornoEm: FieldValue.delete() });
    if (m.carteirinhaCodigo) await db.doc(`validacao/${m.carteirinhaCodigo}`).set({ situacao: 'ativo' }, { merge: true });
    await enfileirar([d.id], 'conta', 'Bem-vindo de volta!', 'Seu afastamento terminou e você voltou a ficar ativo na equipe.', '/perfil');
    await enfileirar(await diretores(), 'admin', 'Retorno de afastamento', `${m.nome} voltou a ficar ativo.`, '/admin/membros');
    resumo.afastados++;
  }
}

/* ------------------------- 2. lembretes de escala ------------------------- */
async function lembretesEscala() {
  const meses = [hoje.data.slice(0, 7), addMes(hoje.data.slice(0, 7), 1)];
  for (const mes of meses) {
    const ref = db.doc(`escalas/${mes}`);
    const s = await ref.get();
    if (!s.exists || s.data().status !== 'publicada') continue;
    const e = s.data();
    const feitos = e.lembretes || {};
    const novos = {};
    for (const c of e.cultos || []) {
      const inicio = toDate(c.data, c.horario);
      if (inicio <= agora) continue;
      const pessoas = [];
      for (const v of c.vagas || []) for (let n = 0; n < v.qtd; n++) {
        const em = e.slots?.[`${c.id}_${v.funcaoId}_${n}`];
        if (em) pessoas.push({ email: em, funcao: nomeFuncao(v.funcaoId) });
      }
      if (!pessoas.length) continue;
      const antes = new Date(inicio.getTime() - (cfg.horasAntes || 0) * MS_H);
      const vespera = toDate(addDias(c.data, -1), cfg.horarioVespera);
      const quando = c.data === hoje.data ? 'hoje' : 'amanhã';
      const detalhe = (p) => {
        return `${c.nome} às ${c.horario}. Sua função: ${p.funcao}.`;
      };
      if (agora >= vespera && agora < antes && !feitos[`v_${c.id}`]) {
        for (const p of pessoas) await enfileirar([p.email], 'lembrete', `Você serve ${quando}`, detalhe(p), '/escala');
        novos[`lembretes.v_${c.id}`] = Timestamp.now();
      }
      if (cfg.horasAntes > 0 && agora >= antes && !feitos[`a_${c.id}`]) {
        for (const p of pessoas) await enfileirar([p.email], 'lembrete', `Daqui a pouco você serve (${c.horario})`, detalhe(p), '/escala');
        novos[`lembretes.a_${c.id}`] = Timestamp.now();
        novos[`lembretes.v_${c.id}`] = feitos[`v_${c.id}`] || Timestamp.now(); // não manda "amanhã" depois
      }
    }
    if (Object.keys(novos).length) await ref.update(novos);
  }
}

/* ------------------------- 3. lembretes para o diretor ------------------------- */
async function lembretesPedidos() {
  const s = await db.collection('pedidos').where('status', '==', 'aberto').get();
  for (const d of s.docs) {
    const p = d.data();
    const criado = p.criadoEm?.toDate?.();
    const upd = {};
    if (!p.lembrete24 && criado && agora - criado > 24 * MS_H) {
      await enfileirar(await diretores(), 'admin', 'Pedido esperando há 24 horas', `${p.nome} ainda aguarda resposta.`, '/admin/pedidos');
      upd.lembrete24 = true;
    }
    const dataPedido = p.dados?.data;
    if (!p.lembreteVespera && dataPedido && addDias(dataPedido, -1) === hoje.data && hoje.hora >= '08:00') {
      await enfileirar(await diretores(), 'admin', 'Pedido para amanhã sem resposta', `${p.nome}: pedido para ${fmtCurta(dataPedido)} ainda está aberto.`, '/admin/pedidos', { prioridade: 'importante' });
      upd.lembreteVespera = true;
    }
    if (Object.keys(upd).length) await d.ref.update(upd);
  }
  // trocas que dependem do diretor há mais de 24h
  const t = await db.collection('trocas').where('status', '==', 'aguardando_diretor').get();
  for (const d of t.docs) {
    const x = d.data();
    const criado = (x.atualizadoEm || x.criadoEm)?.toDate?.();
    if (!x.lembrete24 && criado && agora - criado > 24 * MS_H) {
      await enfileirar(await diretores(), 'admin', 'Troca esperando sua aprovação', 'Há uma troca de escala aguardando você há mais de 24 horas.', '/admin/pedidos');
      await d.ref.update({ lembrete24: true });
    }
  }
}

/* ------------------------- 4. prazos de cursos ------------------------- */
async function lembretesPrazos() {
  const s = await db.collection('cursos').where('status', '==', 'publicado').get();
  for (const c of s.docs) {
    const curso = c.data();
    if (!curso.prazo || hoje.hora < '08:00') continue;
    const falta = diffDias(hoje.data, curso.prazo);
    if (![3, 1, 0].includes(falta) || curso.lembretesPrazo?.[`d${falta}`]) continue;
    const [mats, progs] = await Promise.all([
      db.collection('matriculas').where('cursoId', '==', c.id).get(),
      db.collection('progresso').where('cursoId', '==', c.id).get(),
    ]);
    const feitos = new Set(progs.docs.filter((p) => ['aprovado', 'concluido'].includes(p.data().status)).map((p) => p.data().email));
    const pendentes = mats.docs.map((m) => m.data().email).filter((e) => !feitos.has(e));
    const quando = falta === 0 ? 'hoje' : falta === 1 ? 'amanhã' : `em ${falta} dias`;
    await enfileirar(pendentes, 'prazo', `Prazo do curso ${quando}`, `“${curso.titulo}” termina ${quando}.`, `/cursos/${c.id}`);
    await c.ref.update({ [`lembretesPrazo.d${falta}`]: Timestamp.now() });
  }
}

/* ------------------------- 5. envio da fila ------------------------- */
const tokensCache = new Map();
async function tokensDe(email) {
  if (!tokensCache.has(email)) {
    const s = await db.doc(`dispositivos/${email}`).get();
    const t = s.exists ? s.data().tokens || {} : {};
    tokensCache.set(email, Object.entries(t).map(([chave, v]) => ({ chave, token: v.t })).filter((x) => x.token));
  }
  return tokensCache.get(email);
}

async function processarFila() {
  const s = await db.collection('notificacoes').where('enviada', '==', false).limit(300).get();
  const silencio = emSilencio(agora, cfg.silencioInicio, cfg.silencioFim);
  for (const d of s.docs) {
    const n = d.data();
    if (n.enviarApos && n.enviarApos.toDate() > agora) continue;
    const urgente = n.prioridade === 'importante' || FURAM_SILENCIO.has(n.tipo);
    if (silencio && !urgente) continue; // fica na fila até o silêncio acabar

    const msgs = [];
    for (const email of n.para || []) {
      const m = await membro(email);
      if (!m || m.situacao === 'desativado') continue;
      if (!OBRIGATORIAS.has(n.tipo) && m.prefs?.[n.tipo] === false) continue;
      for (const t of await tokensDe(email)) {
        msgs.push({
          email, chave: t.chave,
          m: {
            token: t.token,
            data: { titulo: String(n.titulo || ''), corpo: String(n.corpo || ''), url: String(n.url || ''), tipo: String(n.tipo || ''), tag: d.id },
            webpush: { headers: { TTL: '172800', Urgency: urgente ? 'high' : 'normal' } },
          },
        });
      }
    }
    let ok = 0;
    for (let i = 0; i < msgs.length; i += 500) {
      const lote = msgs.slice(i, i + 500);
      const r = await fcm.sendEach(lote.map((x) => x.m));
      r.responses.forEach((resp, j) => {
        if (resp.success) ok++;
        else if (/registration-token-not-registered|invalid-argument|invalid-registration-token/.test(resp.error?.code || '')) {
          void db.doc(`dispositivos/${lote[j].email}`).update({ [`tokens.${lote[j].chave}`]: FieldValue.delete() }).catch(() => {});
        } else console.warn('Falha ao enviar push:', resp.error?.code);
      });
    }
    await d.ref.update({ enviada: true, enviadaEm: FieldValue.serverTimestamp(), pushes: ok });
    resumo.enviadas++;
    resumo.pushes += ok;
  }
}

/* ------------------------- 6. limpeza diária ------------------------- */
async function apagarAntigos(colecao, campo, dias, filtro = () => true) {
  const corte = Timestamp.fromDate(new Date(agora.getTime() - dias * 86400_000));
  for (let volta = 0; volta < 10; volta++) {
    const s = await db.collection(colecao).where(campo, '<', corte).limit(300).get();
    if (s.empty) return;
    const alvo = s.docs.filter((d) => filtro(d.data()));
    const b = db.batch();
    alvo.forEach((d) => b.delete(d.ref));
    if (alvo.length) await b.commit();
    if (alvo.length < s.size) return; // sobraram documentos que não devem ser apagados
  }
}

async function limpeza() {
  await apagarAntigos('notificacoes', 'criadoEm', 30);
  await apagarAntigos('auditoria', 'quando', 60);
  await apagarAntigos('pedidos', 'criadoEm', 60, (p) => p.status !== 'aberto');
  await apagarAntigos('problemas', 'criadoEm', 60, (p) => p.status === 'resolvido');
  await apagarAntigos('trocas', 'criadoEm', 60);
  await apagarAntigos('ciencias', 'em', 120);
  // avisos (com as confirmações de leitura dentro)
  const corteAv = Timestamp.fromDate(new Date(agora.getTime() - 120 * 86400_000));
  const av = await db.collection('avisos').where('criadoEm', '<', corteAv).limit(100).get();
  for (const d of av.docs) await db.recursiveDelete(d.ref);
  // escalas com mais de 14 meses
  const limite = addMes(hoje.data.slice(0, 7), -14);
  const es = await db.collection('escalas').get();
  for (const d of es.docs) if (d.id < limite) await d.ref.delete();
  // aparelhos sem renovar há mais de 120 dias
  const dispo = await db.collection('dispositivos').get();
  for (const d of dispo.docs) {
    const upd = {};
    for (const [k, v] of Object.entries(d.data().tokens || {})) {
      const em = v.em?.toDate?.();
      if (em && agora - em > 120 * 86400_000) upd[`tokens.${k}`] = FieldValue.delete();
    }
    if (Object.keys(upd).length) await d.ref.update(upd);
  }
}

/* ------------------------- execução ------------------------- */
async function etapa(nome, f) {
  try {
    await f();
  } catch (e) {
    console.error(`Erro em "${nome}":`, e?.message || e);
    process.exitCode = 1; // o job fica vermelho no GitHub, mas as outras etapas continuam
  }
}

await etapa('afastamentos', retornarAfastados);
await etapa('lembretes de escala', lembretesEscala);
await etapa('lembretes do diretor', lembretesPedidos);
await etapa('prazos de cursos', lembretesPrazos);
await etapa('fila de envio', processarFila);

const w = await db.doc('config/worker').get();
const ultimaLimpeza = w.exists ? w.data().ultimaLimpeza : '';
if (hoje.hora >= '03:00' && ultimaLimpeza !== hoje.data) {
  await etapa('limpeza', limpeza);
  await db.doc('config/worker').set({ ultimaLimpeza: hoje.data }, { merge: true });
}
await db.doc('config/worker').set({ ultimaExecucao: Timestamp.now(), resumo }, { merge: true });
console.log(`Ok: ${resumo.enviadas} notificação(ões) enviada(s) a ${resumo.pushes} aparelho(s); ${resumo.lembretes} criada(s) agora; ${resumo.afastados} retorno(s) de afastamento.`);
