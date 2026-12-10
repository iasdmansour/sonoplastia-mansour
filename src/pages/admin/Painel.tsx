import { useNavigate } from 'react-router-dom';
import { collection, doc, getCountFromServer, getDoc, query, where } from 'firebase/firestore';
import { AlertTriangle, CalendarCog, Megaphone, UserPlus } from 'lucide-react';
import { db } from '../../lib/firebase';
import { useQuery } from '../../lib/cache';
import { useMembros, useEscala } from '../../lib/hooks';
import { vagasDoCulto } from '../../lib/escalaGen';
import { addMeses, fmtDataCurta, fmtMes, fmtRelativo, hojeBRT, mesAtual, toDate } from '../../lib/time';
import { Banner, Kpi, Loading, Sec, Titulo } from '../../components/ui';
import type { Timestamp } from 'firebase/firestore';

const cont = async (c: string, ...w: ReturnType<typeof where>[]) => (await getCountFromServer(query(collection(db, c), ...w))).data().count;

export default function Painel() {
  const nav = useNavigate();
  const { lista } = useMembros();
  const mes = mesAtual();
  const prox = addMeses(mes, 1);
  const e1 = useEscala(mes);
  const e2 = useEscala(prox);

  // contagens agregadas: custam ~1 leitura a cada 1000 itens, ótimas para o plano gratuito
  const pend = useQuery('adm:contagens', async () => {
    const [pedidos, problemas, trocas, provas, certs] = await Promise.all([
      cont('pedidos', where('status', '==', 'aberto')),
      cont('problemas', where('status', '==', 'aberto')),
      cont('trocas', where('status', '==', 'aguardando_diretor')),
      cont('tentativas', where('status', '==', 'pendente')),
      cont('progresso', where('certificadoPendente', '==', true)),
    ]);
    return { pedidos, problemas, trocas, provas, certs };
  }, 90_000);

  const worker = useQuery<Timestamp | null>('adm:worker', async () => {
    const s = await getDoc(doc(db, 'config', 'worker'));
    return s.exists() ? (s.data().ultimaExecucao as Timestamp) : null;
  }, 60_000);

  const ativos = lista.filter((m) => m.situacao === 'ativo').length;
  const treino = lista.filter((m) => m.situacao === 'treinamento').length;
  const afast = lista.filter((m) => m.situacao === 'afastado').length;
  const fotos = lista.filter((m) => m.fotoPendente).length;

  const proximosCultos = [e1.data, e2.data]
    .flatMap((e) => (e && e.status === 'publicada' ? e.cultos.map((c) => ({ c, e })) : []))
    .filter(({ c }) => toDate(c.data, c.horario).getTime() > Date.now())
    .sort((a, b) => (a.c.data + a.c.horario).localeCompare(b.c.data + b.c.horario))
    .slice(0, 4);
  const abertas = (e: typeof e1.data) => (e ? e.cultos.reduce((n, c) => n + vagasDoCulto(c).filter((v) => !e.slots[v.key]).length, 0) : 0);

  const hoje = Number(hojeBRT().slice(8, 10));
  const proxSemEscala = !e2.loading && !e2.data && hoje >= 15;
  const workerMs = worker.data?.toMillis();
  const workerAtrasado = worker.data !== undefined && (!workerMs || Date.now() - workerMs > 45 * 60_000);
  const p = pend.data;

  return (
    <div className="col gap-lg">
      <Titulo sub="Visão geral da equipe de sonoplastia">Painel do diretor</Titulo>

      {workerAtrasado && (
        <Banner tom="err" icone={<AlertTriangle />}>
          O agendador de notificações não roda há {workerMs ? fmtRelativo(worker.data) : 'muito tempo (nunca rodou)'}. Os avisos por push e lembretes só saem quando ele roda. Veja a aba “Actions” do seu repositório no GitHub (seção “Agendador de notificações” do LEIAME.md).
        </Banner>
      )}
      {proxSemEscala && <Banner tom="warn" icone={<CalendarCog />}>A escala de {fmtMes(prox)} ainda não foi criada. <a href="#/admin/escala">Gerar agora</a></Banner>}
      {!e1.loading && e1.data?.status === 'rascunho' && <Banner tom="warn">A escala de {fmtMes(mes)} está só como rascunho e os membros ainda não a veem.</Banner>}

      <div className="kpis">
        <Kpi n={ativos} l="Ativos" onClick={() => nav('/admin/membros')} />
        <Kpi n={treino} l="Em treinamento" onClick={() => nav('/admin/membros')} />
        <Kpi n={afast} l="Afastados" onClick={() => nav('/admin/membros')} />
        <Kpi n={p?.pedidos ?? '…'} l="Pedidos abertos" alerta={!!p?.pedidos} onClick={() => nav('/admin/pedidos')} />
        <Kpi n={p?.trocas ?? '…'} l="Trocas a aprovar" alerta={!!p?.trocas} onClick={() => nav('/admin/pedidos')} />
        <Kpi n={p?.problemas ?? '…'} l="Problemas" alerta={!!p?.problemas} onClick={() => nav('/admin/pedidos')} />
        <Kpi n={fotos} l="Fotos a aprovar" alerta={fotos > 0} onClick={() => nav('/admin/membros')} />
        <Kpi n={p?.provas ?? '…'} l="Provas a corrigir" alerta={!!p?.provas} onClick={() => nav('/admin/certificados')} />
        <Kpi n={p?.certs ?? '…'} l="Certificados a liberar" alerta={!!p?.certs} onClick={() => nav('/admin/certificados')} />
      </div>

      <div>
        <Sec>Atalhos</Sec>
        <div className="row wrap">
          <button className="btn" onClick={() => nav('/admin/escala')}><CalendarCog size={17} /> Gerar escala</button>
          <button className="btn" onClick={() => nav('/admin/avisos')}><Megaphone size={17} /> Novo aviso</button>
          <button className="btn" onClick={() => nav('/admin/membros')}><UserPlus size={17} /> Novo membro</button>
        </div>
      </div>

      <div>
        <Sec>Próximos cultos</Sec>
        {e1.loading || e2.loading ? <Loading /> : !proximosCultos.length ? <div className="mut">Nenhum culto futuro com escala publicada.</div> : (
          <div className="card pad0"><div className="list">
            {proximosCultos.map(({ c, e }) => {
              const ab = vagasDoCulto(c).filter((v) => !e.slots[v.key]).length;
              return (
                <div key={c.id} className="item click" onClick={() => nav('/admin/escala')}>
                  <div className="grow"><div className="t">{c.nome}</div><div className="mut sm">{fmtDataCurta(c.data)} · {c.horario}</div></div>
                  {ab > 0 && <span className="badge warn">{ab} vaga(s) em aberto</span>}
                </div>
              );
            })}
          </div></div>
        )}
        {(abertas(e1.data) > 0 || abertas(e2.data) > 0) && <div className="mut sm" style={{ marginTop: 8 }}>Vagas em aberto: {abertas(e1.data)} em {fmtMes(mes)} · {abertas(e2.data)} em {fmtMes(prox)}.</div>}
      </div>
    </div>
  );
}
