import { useRef, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { Plus, Save, Trash2, Upload } from 'lucide-react';
import { db } from '../../lib/firebase';
import { invalidar } from '../../lib/cache';
import { useAuth } from '../../state/Auth';
import { useConfig, useImagens, usePublico } from '../../state/Config';
import { useAcao } from '../../state/acao';
import { useToast } from '../../state/Toast';
import { slugFuncao } from '../../lib/escalaGen';
import { imagemCompacta } from '../../lib/image';
import { auditar } from '../../lib/audit';
import { appConfig } from '../../config/app.config';
import { Banner, Check, Field, Loading, Sec, Tabs, Titulo } from '../../components/ui';
import type { ConfigIgreja, ConfigPublico } from '../../types';

export default function Config() {
  const { config, loading } = useConfig();
  const { publico } = usePublico();
  if (loading) return <Loading linhas={4} />;
  return <Form key={JSON.stringify(config.funcoes) + publico.nomeIgreja} inicial={config} inicialPub={publico} />;
}

function Form({ inicial, inicialPub }: { inicial: ConfigIgreja; inicialPub: ConfigPublico }) {
  const { membro } = useAuth();
  const { recarregarPublico } = usePublico();
  const img = useImagens();
  const toast = useToast();
  const [run, busy] = useAcao();
  const [aba, setAba] = useState<'igreja' | 'escala' | 'notif' | 'acesso'>('igreja');
  const [c, setC] = useState<ConfigIgreja>(inicial);
  const [p, setP] = useState<ConfigPublico>(inicialPub);
  const [assin, setAssin] = useState<string | undefined | null>(null);
  const [novaFuncao, setNovaFuncao] = useState('');
  const [token, setToken] = useState(localStorage.getItem('gh_dispatch_token') || '');
  const logoIn = useRef<HTMLInputElement>(null);
  const assinIn = useRef<HTMLInputElement>(null);
  const setR = (k: keyof ConfigIgreja['regras'], v: boolean | number) => setC({ ...c, regras: { ...c.regras, [k]: v } });
  const setT = (k: keyof ConfigIgreja['trocas'], v: boolean | number) => setC({ ...c, trocas: { ...c.trocas, [k]: v } });

  async function salvar() {
    if (!p.nomeIgreja.trim()) return toast.erro('Informe o nome da igreja.');
    if (c.funcoes.length < 1) return toast.erro('Mantenha pelo menos uma função.');
    const hhmm = /^\d{2}:\d{2}$/;
    if (![c.horarioVespera, c.silencioInicio, c.silencioFim].every((h) => hhmm.test(h))) return toast.erro('Revise os horários.');
    const ok = await run(async () => {
      // proximoNumero fica de fora: quem controla é o cadastro de membros
      const { proximoNumero: _n, ...resto } = c;
      void _n;
      await setDoc(doc(db, 'config', 'igreja'), JSON.parse(JSON.stringify(resto)), { merge: true });
      await setDoc(doc(db, 'config', 'publico'), JSON.parse(JSON.stringify({ ...p, nomeIgreja: p.nomeIgreja.trim() })));
      if (assin !== null) await setDoc(doc(db, 'config', 'imagens'), assin ? { assinatura: assin } : {}, { merge: false });
      if (token.trim()) localStorage.setItem('gh_dispatch_token', token.trim()); else localStorage.removeItem('gh_dispatch_token');
      await auditar(membro!.nome, 'Alterou configurações', '');
      invalidar('config');
      await recarregarPublico();
    }, 'Configurações salvas.');
    if (ok) setAssin(null);
  }

  async function pegarImagem(f: File | undefined, max: number, kb: number, destino: 'logo' | 'assinatura') {
    if (!f) return;
    try {
      const url = await imagemCompacta(f, max, kb);
      if (destino === 'logo') setP((x) => ({ ...x, logo: url }));
      else setAssin(url);
    } catch (e) {
      toast.erro((e as Error).message);
    }
  }
  const assinaturaAtual = assin === null ? img.assinatura : assin || undefined;

  return (
    <div className="col">
      <Titulo acao={<button className="btn primary" disabled={busy} onClick={() => void salvar()}><Save size={17} /> Salvar tudo</button>}>Configurações</Titulo>
      <Tabs valor={aba} onChange={setAba} opcoes={[{ id: 'igreja', nome: 'Igreja e aparência' }, { id: 'escala', nome: 'Escala e trocas' }, { id: 'notif', nome: 'Notificações' }, { id: 'acesso', nome: 'Acesso ao app' }]} />

      {aba === 'igreja' && (
        <div className="card col">
          <Field label="Nome da igreja" hint="Aparece na carteirinha, no certificado e na validação."><input value={p.nomeIgreja} onChange={(e) => setP({ ...p, nomeIgreja: e.target.value })} /></Field>
          <Field label="Nome do aplicativo"><input value={p.nomeApp} onChange={(e) => setP({ ...p, nomeApp: e.target.value })} /></Field>
          <Field label="Cor principal"><input type="color" value={p.corPrincipal} onChange={(e) => setP({ ...p, corPrincipal: e.target.value })} style={{ width: 80, height: 44, padding: 2 }} /></Field>
          <Field label="Logo da igreja (carteirinha, certificado e telas)">
            <div className="row">
              {p.logo ? <img src={p.logo} alt="logo" height={56} style={{ borderRadius: 10, background: '#fff', padding: 4 }} /> : <span className="mut sm">Sem logo</span>}
              <button className="btn sm" onClick={() => logoIn.current?.click()}><Upload size={15} /> Escolher</button>
              {p.logo && <button className="btn sm ghost" onClick={() => setP({ ...p, logo: undefined })}>Remover</button>}
              <input ref={logoIn} type="file" accept="image/*" hidden onChange={(e) => { void pegarImagem(e.target.files?.[0], 320, 40, 'logo'); e.target.value = ''; }} />
            </div>
            <div className="mut xs">A imagem é reduzida automaticamente para ocupar pouco espaço no banco.</div>
          </Field>
          <Sec>Assinatura do certificado</Sec>
          <div className="grid c2">
            <Field label="Nome de quem assina"><input value={c.diretorNome} onChange={(e) => setC({ ...c, diretorNome: e.target.value })} /></Field>
            <Field label="Cargo"><input value={c.diretorCargo} onChange={(e) => setC({ ...c, diretorCargo: e.target.value })} /></Field>
          </div>
          <Field label="Imagem da assinatura (PNG com fundo transparente fica melhor)">
            <div className="row">
              {assinaturaAtual ? <img src={assinaturaAtual} alt="assinatura" height={50} style={{ background: '#fff', borderRadius: 8, padding: 4 }} /> : <span className="mut sm">Sem assinatura</span>}
              <button className="btn sm" onClick={() => assinIn.current?.click()}><Upload size={15} /> Escolher</button>
              {assinaturaAtual && <button className="btn sm ghost" onClick={() => setAssin('')}>Remover</button>}
              <input ref={assinIn} type="file" accept="image/*" hidden onChange={(e) => { void pegarImagem(e.target.files?.[0], 480, 30, 'assinatura'); e.target.value = ''; }} />
            </div>
          </Field>
        </div>
      )}

      {aba === 'escala' && (
        <>
          <div className="card col">
            <Sec>Funções da equipe</Sec>
            <div className="mut sm">Ex.: Mesa de som, Projeção, Transmissão. Cada função vira uma vaga na escala.</div>
            {c.funcoes.map((f, i) => (
              <div key={f.id} className="row">
                <input style={{ flex: 1 }} value={f.nome} onChange={(e) => setC({ ...c, funcoes: c.funcoes.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)) })} />
                <button className="btn sm danger" disabled={c.funcoes.length <= 1} onClick={async () => { if (await toast.confirmar(`Remover a função “${f.nome}”? Cultos fixos que a usam ficarão sem essa vaga.`, { perigo: true, ok: 'Remover' })) setC({ ...c, funcoes: c.funcoes.filter((_, j) => j !== i) }); }}><Trash2 size={15} /></button>
              </div>
            ))}
            <div className="row">
              <input style={{ flex: 1 }} placeholder="Nova função" value={novaFuncao} onChange={(e) => setNovaFuncao(e.target.value)} />
              <button className="btn" disabled={!novaFuncao.trim()} onClick={() => { setC({ ...c, funcoes: [...c.funcoes, { id: slugFuncao(novaFuncao, c.funcoes.map((f) => f.id)), nome: novaFuncao.trim() }] }); setNovaFuncao(''); }}><Plus size={16} /> Adicionar</button>
            </div>
          </div>

          <div className="card col">
            <Sec>Regras do gerador automático</Sec>
            <Check checked={c.regras.rodizio} onChange={(v) => setR('rodizio', v)}>Rodízio justo (quem serviu menos vai primeiro)</Check>
            <Check checked={c.regras.indisponibilidade} onChange={(v) => setR('indisponibilidade', v)}>Respeitar indisponibilidades informadas</Check>
            <Check checked={c.regras.semConsecutivos} onChange={(v) => setR('semConsecutivos', v)}>Evitar a mesma pessoa em dias seguidos</Check>
            <Check checked={c.regras.parearNivel} onChange={(v) => setR('parearNivel', v)}>Não colocar só iniciantes juntos</Check>
            <Check checked={c.regras.preferirMaisTempo} onChange={(v) => setR('preferirMaisTempo', v)}>Priorizar quem está há mais tempo sem servir</Check>
            <Check checked={c.regras.restricoes} onChange={(v) => setR('restricoes', v)}>Respeitar restrições de turno/dia do cadastro</Check>
            <div className="grid c2">
              <Field label="Máximo de serviços por mês por pessoa (0 = sem limite)"><input type="number" min={0} max={31} value={c.regras.maxPorMes} onChange={(e) => setR('maxPorMes', Number(e.target.value))} /></Field>
              <Field label="Membros informam indisponibilidade até o dia (opcional)"><input type="number" min={1} max={28} value={c.prazoIndisponibilidade ?? ''} onChange={(e) => setC({ ...c, prazoIndisponibilidade: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
            </div>
          </div>

          <div className="card col">
            <Sec>Trocas de escala entre membros</Sec>
            <Check checked={c.trocas.ativa} onChange={(v) => setT('ativa', v)}>Permitir que os membros peçam troca entre si</Check>
            <Check checked={c.trocas.aprovacaoDiretor} onChange={(v) => setT('aprovacaoDiretor', v)}>Depois que o colega aceitar, o diretor ainda precisa aprovar</Check>
            <div className="grid c2">
              <Field label="Antecedência mínima (horas antes do culto)"><input type="number" min={0} max={240} value={c.trocas.minHoras} onChange={(e) => setT('minHoras', Number(e.target.value))} /></Field>
              <Field label="Máximo de pedidos de troca por pessoa no mês"><input type="number" min={0} max={20} value={c.trocas.maxMes} onChange={(e) => setT('maxMes', Number(e.target.value))} /></Field>
            </div>
          </div>
        </>
      )}

      {aba === 'notif' && (
        <div className="card col">
          <div className="grid c2">
            <Field label="Lembrete na véspera às"><input type="time" value={c.horarioVespera} onChange={(e) => setC({ ...c, horarioVespera: e.target.value })} /></Field>
            <Field label="Lembrete quantas horas antes do culto"><input type="number" min={0} max={24} value={c.horasAntes} onChange={(e) => setC({ ...c, horasAntes: Number(e.target.value) })} /></Field>
            <Field label="Silêncio começa às"><input type="time" value={c.silencioInicio} onChange={(e) => setC({ ...c, silencioInicio: e.target.value })} /></Field>
            <Field label="Silêncio termina às"><input type="time" value={c.silencioFim} onChange={(e) => setC({ ...c, silencioFim: e.target.value })} /></Field>
          </div>
          <div className="mut sm">Durante o silêncio só saem lembretes de escala e avisos marcados como importantes; o resto espera o horário acabar.</div>
          <Sec>Envio imediato (opcional)</Sec>
          <Banner tom="info">
            As notificações são enviadas por um agendador gratuito do GitHub que roda a cada ~5 minutos. Para sair em até 1 minuto, cole abaixo um token de acesso do GitHub (fine-grained, só para o repositório <b>{appConfig.repositorioGithub}</b>, permissão <b>Actions: Read and write</b>). Fica guardado só neste navegador.
          </Banner>
          <Field label="Token do GitHub (neste aparelho)"><input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" /></Field>
        </div>
      )}

      {aba === 'acesso' && (
        <div className="card col">
          <Check checked={p.exigirInstalacao} onChange={(v) => setP({ ...p, exigirInstalacao: v })}>Exigir que o app seja instalado no celular (tela inicial) antes de entrar</Check>
          <Check checked={p.exigirNotificacoes} onChange={(v) => setP({ ...p, exigirNotificacoes: v })}>Exigir notificações ativadas para entrar (bloqueia a entrada se desativadas)</Check>
          <div className="mut sm">No iPhone, as notificações só funcionam com o app instalado na tela inicial. Para abrir uma exceção para uma pessoa específica, use “dispensar notificações” no cadastro dela.</div>
        </div>
      )}
    </div>
  );
}
