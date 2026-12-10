import { useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Camera, LogOut } from 'lucide-react';
import { db } from '../lib/firebase';
import { invalidar } from '../lib/cache';
import { useAuth } from '../state/Auth';
import { useAcao } from '../state/acao';
import { useFoto, useMembros } from '../lib/hooks';
import { TIPOS_NOTIF, enviarNotificacao, permissaoAtual } from '../lib/notify';
import { estaInstalado } from '../lib/pwa';
import { fmtDataBR } from '../lib/time';
import { Avatar, Badge, Field, Titulo } from '../components/ui';
import Cropper from '../components/Cropper';

const NIVEL = { iniciante: 'Iniciante', intermediario: 'Intermediário', pleno: 'Pleno' } as const;
const SIT = { ativo: 'Ativo', treinamento: 'Em treinamento', afastado: 'Afastado', desativado: 'Desativado' } as const;

export default function Perfil() {
  const { efetivo, sair, patchMembro, isDiretor, viewAs } = useAuth();
  const m = efetivo!;
  const foto = useFoto(m.email);
  const { lista } = useMembros();
  const [run, busy] = useAcao();
  const [tel, setTel] = useState(m.telefone || '');
  const [arq, setArq] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [tema, setTema] = useState(localStorage.getItem('tema') || 'auto');
  const souDiretor = isDiretor && !viewAs;

  function aplicarTema(t: string) {
    setTema(t);
    if (t === 'auto') {
      localStorage.removeItem('tema');
      delete document.documentElement.dataset.theme;
    } else {
      localStorage.setItem('tema', t);
      document.documentElement.dataset.theme = t === 'claro' ? 'light' : 'dark';
    }
  }

  async function salvarFoto(dataUrl: string) {
    setArq(null);
    await run(async () => {
      if (souDiretor) {
        await setDoc(doc(db, 'fotos', m.email), { dataUrl, pendente: null }, { merge: true });
      } else {
        await setDoc(doc(db, 'fotos', m.email), { pendente: dataUrl, pendenteEm: serverTimestamp() }, { merge: true });
        await updateDoc(doc(db, 'membros', m.email), { fotoPendente: true });
        patchMembro({ fotoPendente: true });
        await enviarNotificacao({
          para: lista.filter((x) => x.perfil === 'diretor' && x.situacao !== 'desativado').map((x) => x.email),
          tipo: 'admin', url: '/admin/pedidos', titulo: 'Foto nova para aprovar', corpo: `${m.nome} enviou uma foto para a carteirinha.`,
        });
      }
      invalidar(`foto:${m.email}`);
    }, souDiretor ? 'Foto atualizada.' : 'Foto enviada. O diretor vai aprovar.');
  }

  async function salvarTel() {
    await run(async () => {
      await updateDoc(doc(db, 'membros', m.email), { telefone: tel.trim() });
      patchMembro({ telefone: tel.trim() });
      invalidar('membros');
    }, 'Telefone salvo.');
  }

  async function alternar(id: string, valor: boolean) {
    const prefs = { ...(m.prefs || {}), [id]: valor };
    await run(async () => {
      await updateDoc(doc(db, 'membros', m.email), { prefs });
      patchMembro({ prefs });
    });
  }

  return (
    <div className="col gap-lg">
      <Titulo>Meu perfil</Titulo>
      <div className="card row" style={{ alignItems: 'center' }}>
        <div style={{ position: 'relative' }}>
          <Avatar grande nome={m.nome} src={foto.data?.dataUrl} />
          <button className="btn icon sm" style={{ position: 'absolute', right: -8, bottom: -8, borderRadius: '50%' }} onClick={() => input.current?.click()} aria-label="Trocar foto">
            <Camera size={16} />
          </button>
          <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setArq(f); e.target.value = ''; }} />
        </div>
        <div className="grow">
          <h2>{m.nome}</h2>
          <div className="mut sm">{m.email}</div>
          <div className="row wrap" style={{ marginTop: 6 }}>
            <Badge tom={m.situacao === 'ativo' ? 'ok' : 'warn'}>{SIT[m.situacao]}</Badge>
            <Badge>{NIVEL[m.nivel]}</Badge>
            {m.perfil === 'diretor' && <Badge tom="info">Diretor</Badge>}
          </div>
          {foto.data?.pendente && !souDiretor && <div className="mut xs" style={{ marginTop: 6 }}>Nova foto aguardando aprovação do diretor.</div>}
        </div>
      </div>

      <div className="card col">
        <h3>Dados</h3>
        <div className="grid c2">
          <Field label="Telefone / WhatsApp"><input type="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="(00) 00000-0000" /></Field>
          <Field label="Na equipe desde"><input type="text" value={fmtDataBR(m.entrada) || '—'} disabled /></Field>
        </div>
        <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={busy || tel.trim() === (m.telefone || '')} onClick={salvarTel}>Salvar telefone</button>
        <div className="mut xs">Nome, e-mail e foto da carteirinha são controlados pelo diretor (a foto nova passa por aprovação).</div>
      </div>

      <div className="card col">
        <h3>Notificações</h3>
        <div className="row wrap">
          <Badge tom={permissaoAtual() === 'granted' ? 'ok' : 'err'}>{permissaoAtual() === 'granted' ? 'Ativadas neste aparelho' : 'Desativadas'}</Badge>
          <Badge tom={estaInstalado() ? 'ok' : 'warn'}>{estaInstalado() ? 'App instalado' : 'Rodando no navegador'}</Badge>
        </div>
        {TIPOS_NOTIF.filter((t) => t.id !== 'admin' || m.perfil === 'diretor').map((t) => (
          <div key={t.id} className="row between">
            <span className="sm">{t.nome}</span>
            {t.obrigatoria ? <Badge>sempre ativa</Badge> : <input type="checkbox" checked={m.prefs?.[t.id] !== false} onChange={(e) => void alternar(t.id, e.target.checked)} />}
          </div>
        ))}
        <div className="mut xs">Das 22h às 7h só chegam os lembretes de escala e avisos importantes.</div>
      </div>

      <div className="card col">
        <h3>Aparência</h3>
        <div className="row wrap">
          {[['auto', 'Automático'], ['claro', 'Claro'], ['escuro', 'Escuro']].map(([v, n]) => (
            <button key={v} className={`chip ${tema === v ? 'on' : ''}`} onClick={() => aplicarTema(v)}>{n}</button>
          ))}
        </div>
      </div>

      <button className="btn danger" style={{ alignSelf: 'flex-start' }} onClick={() => void sair()}><LogOut size={18} /> Sair da conta</button>
      {arq && <Cropper arquivo={arq} onOk={(d) => void salvarFoto(d)} onCancel={() => setArq(null)} />}
    </div>
  );
}
