import { collection, doc, getCountFromServer, getDocs, query, serverTimestamp, setDoc, where, updateDoc, getDoc } from 'firebase/firestore';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Copy, Eye, EyeOff, Monitor, Pencil, Plus, Trash2 } from 'lucide-react';
import { db } from '../../lib/firebase';
import { invalidar, useQuery } from '../../lib/cache';
import { useAuth } from '../../state/Auth';
import { useAcao } from '../../state/acao';
import { useToast } from '../../state/Toast';
import { useMembros } from '../../lib/hooks';
import { apagarCursoCompleto, sincronizarMatriculas, todasAulas } from '../../lib/cursos';
import { listarTurmas } from '../../lib/membros';
import { enviarNotificacao } from '../../lib/notify';
import { auditar } from '../../lib/audit';
import { ehTelaGrande } from '../../lib/pwa';
import { Badge, Empty, Loading, Titulo } from '../../components/ui';
import type { Aula, Curso } from '../../types';

export const cursoNovo = (id: string): Omit<Curso, 'id'> => ({
  titulo: 'Curso sem título', descricao: '', status: 'rascunho', obrigatorio: false, sequencial: false, prerequisitos: [],
  certificado: 'automatico', cargaHoraria: null, notaMinima: 70, notaNoCertificado: false,
  modelo: { cor: '#6d5dfc', titulo: 'Certificado de Conclusão', texto: 'concluiu com êxito o curso' },
  modulos: [{ id: 'm' + id.slice(0, 5), titulo: 'Módulo 1', aulas: [] }],
  acesso: { todos: true, turmas: [], situacoes: [], membros: [] }, versao: 1,
});

export default function CursosAdmin() {
  const nav = useNavigate();
  const { membro } = useAuth();
  const { lista } = useMembros();
  const toast = useToast();
  const [run, busy] = useAcao();
  const q = useQuery<{ curso: Curso; alunos: number }[]>('adm:cursos', async () => {
    const s = await getDocs(collection(db, 'cursos'));
    const cursos = s.docs.map((d) => ({ ...(d.data() as Curso), id: d.id }));
    const contagens = await Promise.all(cursos.map((c) => getCountFromServer(query(collection(db, 'matriculas'), where('cursoId', '==', c.id))).then((r) => r.data().count)));
    return cursos.map((curso, i) => ({ curso, alunos: contagens[i] })).sort((a, b) => a.curso.titulo.localeCompare(b.curso.titulo, 'pt-BR'));
  }, 2 * 60_000);

  function abrirEstudio(id: string) {
    if (!ehTelaGrande()) return toast.info('A criação e edição de cursos só funciona no computador. Abra o app em um PC.');
    nav(`/admin/cursos/${id}`);
  }

  async function criar() {
    if (!ehTelaGrande()) return toast.info('Criar cursos só é possível no computador.');
    const id = doc(collection(db, 'cursos')).id;
    const ok = await run(async () => {
      await setDoc(doc(db, 'cursos', id), { ...cursoNovo(id), criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() });
      invalidar('adm:cursos');
    });
    if (ok) nav(`/admin/cursos/${id}`);
  }

  async function alternar(c: Curso) {
    const publicar = c.status !== 'publicado';
    if (publicar && !todasAulas(c).length) return toast.erro('Adicione pelo menos uma aula antes de publicar.');
    await run(async () => {
      await updateDoc(doc(db, 'cursos', c.id), { status: publicar ? 'publicado' : 'rascunho', atualizadoEm: serverTimestamp() });
      if (publicar) {
        const turmas = await listarTurmas();
        const novos = await sincronizarMatriculas({ ...c, status: 'publicado' }, lista, turmas);
        if (novos.length) await enviarNotificacao({ para: novos, tipo: 'curso_novo', url: `/cursos/${c.id}`, titulo: 'Curso novo disponível', corpo: c.titulo });
      }
      await auditar(membro!.nome, publicar ? 'Publicou curso' : 'Despublicou curso', c.titulo);
      invalidar('adm:cursos'); invalidar('cursos:'); invalidar('curso:');
    }, publicar ? 'Curso publicado e membros avisados.' : 'Curso voltou para rascunho.');
  }

  async function duplicar(c: Curso) {
    if (!ehTelaGrande()) return toast.info('Só no computador.');
    await run(async () => {
      const novoId = doc(collection(db, 'cursos')).id;
      const { id: _id, ...resto } = c;
      void _id;
      await setDoc(doc(db, 'cursos', novoId), { ...resto, titulo: `${c.titulo} (cópia)`, status: 'rascunho', versao: 1, exigeRefazerVersao: null, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() });
      for (const a of todasAulas(c)) {
        const s = await getDoc(doc(db, 'cursos', c.id, 'aulas', a.id));
        if (s.exists()) await setDoc(doc(db, 'cursos', novoId, 'aulas', a.id), s.data() as Aula);
      }
      invalidar('adm:cursos');
    }, 'Curso duplicado como rascunho.');
  }

  async function excluir(c: Curso) {
    if (!(await toast.confirmar(`Excluir o curso “${c.titulo}”, as aulas e as matrículas? Certificados já emitidos continuam válidos.`, { perigo: true, ok: 'Continuar' }))) return;
    if (!(await toast.confirmar('Tem certeza? Não dá para desfazer.', { perigo: true, ok: 'Excluir de vez' }))) return;
    await run(async () => { await apagarCursoCompleto(c); await auditar(membro!.nome, 'Excluiu curso', c.titulo); invalidar('adm:cursos'); }, 'Curso excluído.');
  }

  return (
    <div className="col">
      <Titulo acao={<button className="btn primary" disabled={busy} onClick={() => void criar()}><Plus size={17} /> Novo curso</button>}>Cursos</Titulo>
      {!ehTelaGrande() && <div className="banner info"><Monitor size={18} /> A criação e edição de cursos só é possível no computador. Aqui você pode publicar, despublicar e acompanhar.</div>}
      {q.loading ? <Loading linhas={3} /> : !(q.data || []).length ? <Empty icone={<BookOpen />} titulo="Nenhum curso ainda">Crie o primeiro curso no computador.</Empty> : (
        (q.data || []).map(({ curso: c, alunos }) => (
          <div key={c.id} className="card col gap-sm">
            <div className="row between wrap">
              <h3>{c.titulo}</h3>
              <div className="row wrap">
                <Badge tom={c.status === 'publicado' ? 'ok' : 'warn'}>{c.status === 'publicado' ? 'Publicado' : 'Rascunho'}</Badge>
                {c.obrigatorio && <Badge tom="warn">Obrigatório</Badge>}
                <Badge>{todasAulas(c).length} aulas</Badge>
                <Badge>{alunos} com acesso</Badge>
              </div>
            </div>
            <div className="row wrap">
              <button className="btn sm" onClick={() => abrirEstudio(c.id)}><Pencil size={15} /> Editar</button>
              <button className="btn sm" disabled={busy} onClick={() => void alternar(c)}>{c.status === 'publicado' ? <><EyeOff size={15} /> Despublicar</> : <><Eye size={15} /> Publicar</>}</button>
              <button className="btn sm" onClick={() => void duplicar(c)}><Copy size={15} /> Duplicar</button>
              <button className="btn sm danger" onClick={() => void excluir(c)}><Trash2 size={15} /></button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
