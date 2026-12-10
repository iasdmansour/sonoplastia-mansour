import { useMemo, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { Download, Printer } from 'lucide-react';
import { zipSync, strToU8 } from 'fflate';
import { db } from '../../lib/firebase';
import { useQuery } from '../../lib/cache';
import { usePublico } from '../../state/Config';
import { useAcao } from '../../state/acao';
import { useMembros } from '../../lib/hooks';
import { lerEscala } from '../../lib/data';
import { parseSlotKey } from '../../lib/escalaGen';
import { paraCSV } from '../../lib/csv';
import { concluido, todasAulas } from '../../lib/cursos';
import { addMeses, fmtDataBR, fmtMes, fmtTs, hojeBRT, mesAtual } from '../../lib/time';
import { Badge, baixarArquivo, Banner, Check, Empty, Field, Loading, Tabs, Titulo } from '../../components/ui';
import type { Auditoria, Curso, EscalaDoc, Matricula, Progresso } from '../../types';

export default function Relatorios() {
  const [aba, setAba] = useState<'servicos' | 'cursos' | 'auditoria' | 'exportar'>('servicos');
  return (
    <div className="col">
      <Titulo acao={<button className="btn no-print" onClick={() => window.print()}><Printer size={17} /> Imprimir / salvar PDF</button>}>Relatórios</Titulo>
      <div className="no-print"><Tabs valor={aba} onChange={setAba} opcoes={[{ id: 'servicos', nome: 'Serviços' }, { id: 'cursos', nome: 'Cursos' }, { id: 'auditoria', nome: 'Histórico de ações' }, { id: 'exportar', nome: 'Exportar tudo' }]} /></div>
      {aba === 'servicos' && <Servicos />}
      {aba === 'cursos' && <CursosRel />}
      {aba === 'auditoria' && <Audit />}
      {aba === 'exportar' && <Exportar />}
    </div>
  );
}

/* ---------- serviços por membro ---------- */

function Servicos() {
  const { lista } = useMembros();
  const { publico } = usePublico();
  const [de, setDe] = useState(addMeses(mesAtual(), -2));
  const [ate, setAte] = useState(mesAtual());
  const meses = useMemo(() => {
    const out: string[] = [];
    for (let m = de; m <= ate && out.length < 12; m = addMeses(m, 1)) out.push(m);
    return out;
  }, [de, ate]);
  const q = useQuery<(EscalaDoc | null)[]>(`rel:serv:${de}:${ate}`, () => Promise.all(meses.map((m) => lerEscala(m))), 2 * 60_000);
  const hoje = hojeBRT();

  const linhas = useMemo(() => {
    const conta: Record<string, { total: number; feitos: number; ultimo: string }> = {};
    for (const e of q.data || []) {
      if (!e || e.status !== 'publicada') continue;
      for (const [k, em] of Object.entries(e.slots)) {
        if (!em) continue;
        const c = e.cultos.find((x) => x.id === parseSlotKey(k).cultoId);
        if (!c) continue;
        const r = (conta[em] ||= { total: 0, feitos: 0, ultimo: '' });
        r.total++;
        if (c.data <= hoje) { r.feitos++; if (c.data > r.ultimo) r.ultimo = c.data; }
      }
    }
    return lista.filter((m) => m.situacao !== 'desativado' || conta[m.email]).map((m) => ({ m, ...(conta[m.email] || { total: 0, feitos: 0, ultimo: '' }) })).sort((a, b) => b.feitos - a.feitos || a.m.nome.localeCompare(b.m.nome));
  }, [q.data, lista, hoje]);

  return (
    <>
      <div className="row wrap no-print">
        <Field label="De"><input type="month" value={de} onChange={(e) => setDe(e.target.value)} /></Field>
        <Field label="Até"><input type="month" value={ate} onChange={(e) => setAte(e.target.value)} /></Field>
        <button className="btn" style={{ alignSelf: 'end' }} onClick={() => baixarArquivo(`servicos-${de}-a-${ate}.csv`, paraCSV([['Nome', 'Situação', 'Escalado(a)', 'Realizados', 'Último serviço'], ...linhas.map((l) => [l.m.nome, l.m.situacao, l.total, l.feitos, fmtDataBR(l.ultimo)])]), 'text/csv;charset=utf-8')}><Download size={17} /> CSV</button>
      </div>
      <div className="mut sm">{publico.nomeIgreja} · Serviços de {fmtMes(de)} a {fmtMes(ate)} (só escalas publicadas)</div>
      {q.loading ? <Loading linhas={4} /> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Nome</th><th>Situação</th><th>Escalado(a)</th><th>Realizados</th><th>Último serviço</th></tr></thead>
          <tbody>{linhas.map((l) => <tr key={l.m.email}><td>{l.m.nome}</td><td>{l.m.situacao}</td><td>{l.total}</td><td>{l.feitos}</td><td>{fmtDataBR(l.ultimo) || '—'}</td></tr>)}</tbody>
        </table></div>
      )}
    </>
  );
}

/* ---------- cursos ---------- */

function CursosRel() {
  const { lista, mapa } = useMembros();
  const [carregar, setCarregar] = useState(false);
  const q = useQuery<{ cursos: Curso[]; mats: Matricula[]; progs: Progresso[] }>(carregar ? 'rel:cursos' : null, async () => {
    const [c, m, p] = await Promise.all([getDocs(collection(db, 'cursos')), getDocs(collection(db, 'matriculas')), getDocs(collection(db, 'progresso'))]);
    return {
      cursos: c.docs.map((d) => ({ ...(d.data() as Curso), id: d.id })).filter((x) => x.status === 'publicado'),
      mats: m.docs.map((d) => d.data() as Matricula), progs: p.docs.map((d) => d.data() as Progresso),
    };
  }, 2 * 60_000);
  if (!carregar) return <div className="card col"><p>Este relatório lê todas as matrículas e progressos (algumas centenas de leituras do Firebase). Carregue só quando precisar.</p><button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={() => setCarregar(true)}>Carregar relatório</button></div>;
  if (q.loading || !q.data) return <Loading linhas={3} />;
  const { cursos, mats, progs } = q.data;
  const pendencias = lista.filter((m) => m.situacao !== 'desativado').flatMap((m) =>
    cursos.filter((c) => c.obrigatorio && mats.some((x) => x.email === m.email && x.cursoId === c.id) && !concluido(progs.find((p) => p.email === m.email && p.cursoId === c.id))).map((c) => ({ m, c })));
  const resumo = cursos.map((c) => {
    const matric = mats.filter((x) => x.cursoId === c.id).length;
    const ps = progs.filter((p) => p.cursoId === c.id);
    return [c.titulo, matric, ps.filter(concluido).length, ps.filter((p) => !concluido(p) && p.status !== 'reprovado').length, ps.filter((p) => p.status === 'reprovado').length, todasAulas(c).length] as (string | number)[];
  });
  return (
    <>
      <div className="table-wrap"><table>
        <thead><tr><th>Curso</th><th>Com acesso</th><th>Concluíram</th><th>Em andamento</th><th>Reprovados</th><th>Aulas</th></tr></thead>
        <tbody>{resumo.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody>
      </table></div>
      <button className="btn no-print" style={{ alignSelf: 'flex-start' }} onClick={() => baixarArquivo('cursos.csv', paraCSV([['Curso', 'Com acesso', 'Concluíram', 'Em andamento', 'Reprovados', 'Aulas'], ...resumo]), 'text/csv;charset=utf-8')}><Download size={17} /> CSV</button>
      <h3>Pendências de cursos obrigatórios</h3>
      {!pendencias.length ? <Empty titulo="Todos estão em dia 🎉" /> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Membro</th><th>Curso</th></tr></thead>
          <tbody>{pendencias.map(({ m, c }, i) => <tr key={i}><td>{mapa.get(m.email)?.nome}</td><td>{c.titulo}</td></tr>)}</tbody>
        </table></div>
      )}
    </>
  );
}

/* ---------- auditoria ---------- */

function Audit() {
  const q = useQuery<Auditoria[]>('rel:audit', async () => {
    const s = await getDocs(query(collection(db, 'auditoria'), orderBy('quando', 'desc'), limit(100)));
    return s.docs.map((d) => ({ ...(d.data() as Auditoria), id: d.id }));
  }, 60_000);
  return (
    <>
      <Banner tom="info">Guarda as últimas ações dos diretores. Registros com mais de 60 dias são apagados automaticamente para poupar espaço.</Banner>
      {q.loading ? <Loading linhas={4} /> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Detalhe</th></tr></thead>
          <tbody>{(q.data || []).map((a) => <tr key={a.id}><td>{fmtTs(a.quando)}</td><td>{a.quem}</td><td>{a.acao}</td><td>{a.detalhe}</td></tr>)}</tbody>
        </table></div>
      )}
    </>
  );
}

/* ---------- exportar tudo ---------- */

const COLECOES = ['membros', 'escalas', 'modelosCulto', 'disponibilidade', 'trocas', 'pedidos', 'problemas', 'avisos', 'turmas', 'cursos', 'matriculas', 'progresso', 'certificados', 'auditoria', 'ciencias'];

function Exportar() {
  const [run, busy] = useAcao();
  const [fotos, setFotos] = useState(false);
  const [prog, setProg] = useState('');

  const ser = (v: unknown): unknown => {
    if (v && typeof v === 'object') {
      const o = v as { toDate?: () => Date };
      if (typeof o.toDate === 'function') return o.toDate().toISOString();
      if (Array.isArray(v)) return v.map(ser);
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ser(x)]));
    }
    return v;
  };

  async function exportar() {
    await run(async () => {
      const arquivos: Record<string, Uint8Array> = {};
      const lista = [...COLECOES, ...(fotos ? ['fotos'] : [])];
      for (const nome of lista) {
        setProg(`Lendo ${nome}…`);
        const s = await getDocs(collection(db, nome));
        const dados: Record<string, unknown>[] = [];
        for (const d of s.docs) {
          const item: Record<string, unknown> = { _id: d.id, ...(ser(d.data()) as object) };
          if (nome === 'cursos') {
            const a = await getDocs(collection(db, 'cursos', d.id, 'aulas'));
            item._aulas = a.docs.map((x) => ({ _id: x.id, ...(ser(x.data()) as object) }));
          }
          dados.push(item);
        }
        arquivos[`${nome}.json`] = strToU8(JSON.stringify(dados, null, 1));
      }
      for (const nome of ['igreja', 'publico']) {
        const { getDoc, doc } = await import('firebase/firestore');
        const s = await getDoc(doc(db, 'config', nome));
        if (s.exists()) arquivos[`config-${nome}.json`] = strToU8(JSON.stringify(ser(s.data()), null, 1));
      }
      arquivos['LEIA-ME.txt'] = strToU8(`Backup do app de sonoplastia\nGerado em ${new Date().toLocaleString('pt-BR')}\nCada arquivo .json é uma coleção do Firestore.\n`);
      setProg('Compactando…');
      baixarArquivo(`backup-sonoplastia-${hojeBRT()}.zip`, new Blob([zipSync(arquivos, { level: 6 }) as BlobPart], { type: 'application/zip' }));
      setProg('');
    }, 'Backup baixado.');
  }

  return (
    <div className="card col">
      <p>Baixa todos os dados do sistema em um arquivo .zip (um .json por coleção). Como o plano gratuito do Firebase não tem backup automático, faça isso de vez em quando e guarde o arquivo em um lugar seguro.</p>
      <Check checked={fotos} onChange={setFotos}>Incluir as fotos (deixa o arquivo maior)</Check>
      <div className="mut sm">Custa uma leitura do Firebase por documento (algumas centenas). O limite diário gratuito é de 50 mil.</div>
      <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => void exportar()}><Download size={17} /> Baixar backup completo</button>
      {prog && <Badge tom="info">{prog}</Badge>}
    </div>
  );
}
