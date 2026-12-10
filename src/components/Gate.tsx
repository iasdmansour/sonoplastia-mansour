import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { BellRing, Download, LogOut, MoreVertical, PlusSquare, Share, ShieldAlert, WifiOff } from 'lucide-react';
import { EqLogo } from './ui';
import { usePublico } from '../state/Config';
import { useAuth } from '../state/Auth';
import { emDesenvolvimento, useInstalacao } from '../lib/pwa';
import { permissaoAtual, registrarPush, type EstadoPush } from '../lib/notify';

export function Splash({ children }: { children: ReactNode }) {
  const { publico } = usePublico();
  return (
    <div className="splash">
      <div className="box">
        {publico.logo ? <img className="logo" src={publico.logo} alt="" /> : <EqLogo />}
        <div>
          <h1>{publico.nomeApp}</h1>
          <div className="mut">{publico.nomeIgreja}</div>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Antes do login (celular): exige que o app esteja instalado. */
export function PortaoInstalacao({ children }: { children: ReactNode }) {
  const { publico, carregado } = usePublico();
  const inst = useInstalacao();
  const [aviso, setAviso] = useState('');
  if (emDesenvolvimento || !publico.exigirInstalacao || !inst.mobile || inst.instalado) return <>{children}</>;
  if (!carregado) return <Splash><div className="spin lg" /></Splash>;

  return (
    <Splash>
      <div className="card col" style={{ width: '100%', textAlign: 'left' }}>
        <h2>Instale o app para continuar</h2>
        <p className="mut sm">
          O app precisa estar instalado na tela inicial do seu celular para você receber os avisos de escala.
        </p>
        {inst.ios ? (
          <ol className="steps" style={{ padding: 0, margin: 0 }}>
            <li><span>Abra esta página no <b>Safari</b> e toque em <Share size={16} style={{ verticalAlign: 'middle' }} /> <b>Compartilhar</b>.</span></li>
            <li><span>Role e toque em <PlusSquare size={16} style={{ verticalAlign: 'middle' }} /> <b>Adicionar à Tela de Início</b>.</span></li>
            <li><span>Toque em <b>Adicionar</b> e abra o app pelo <b>ícone novo</b> na tela inicial.</span></li>
          </ol>
        ) : inst.podePedir ? (
          <>
            <button
              className="btn primary block"
              onClick={async () => {
                const ok = await inst.instalar();
                setAviso(ok ? 'Pronto! Agora abra o app pelo ícone novo na sua tela inicial.' : '');
              }}
            >
              <Download size={18} /> Instalar o app
            </button>
            {aviso && <div className="banner info">{aviso}</div>}
          </>
        ) : (
          <ol className="steps" style={{ padding: 0, margin: 0 }}>
            <li><span>Toque no menu <MoreVertical size={16} style={{ verticalAlign: 'middle' }} /> do navegador.</span></li>
            <li><span>Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</span></li>
            <li><span>Abra o app pelo <b>ícone novo</b>.</span></li>
          </ol>
        )}
      </div>
    </Splash>
  );
}

/** Depois do login: exige notificações ativadas. */
export function PortaoNotificacoes({ children }: { children: ReactNode }) {
  const { membro, sair } = useAuth();
  const { publico } = usePublico();
  const [estado, setEstado] = useState<EstadoPush | 'verificando'>('verificando');
  const [forcar, setForcar] = useState(false);
  const dispensa = emDesenvolvimento || !publico.exigirNotificacoes || !!membro?.liberarGate || forcar;

  const checar = useCallback(
    async (pedir: boolean) => {
      if (!membro) return;
      setEstado(await registrarPush(membro.email, pedir));
    },
    [membro],
  );

  useEffect(() => {
    void checar(false);
    const f = () => document.visibilityState === 'visible' && void checar(false);
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [checar]);

  if (dispensa || estado === 'ok') return <>{children}</>;
  if (estado === 'verificando') return <Splash><div className="spin lg" /></Splash>;

  return (
    <Splash>
      <div className="card col" style={{ width: '100%', textAlign: 'left' }}>
        <div className="row"><BellRing /><h2>Ative as notificações</h2></div>
        {estado === 'indisponivel' ? (
          <>
            <p className="mut sm">
              Este aparelho ou navegador não consegue receber notificações. No iPhone é preciso o iOS 16.4 ou mais novo e
              abrir o app pelo ícone da tela inicial. No Android, use o Chrome.
            </p>
            <p className="mut sm">Se não houver jeito, peça ao diretor para liberar a sua entrada.</p>
            <button className="btn" onClick={() => void checar(false)}>Tentar de novo</button>
            {membro?.perfil === 'diretor' && (
              <button className="btn" onClick={() => setForcar(true)}>Entrar assim mesmo (só diretor)</button>
            )}
          </>
        ) : estado === 'negado' || permissaoAtual() === 'denied' ? (
          <>
            <p className="mut sm">
              As notificações estão <b>bloqueadas</b> para este app. Sem elas você não recebe os lembretes de escala, por
              isso a entrada fica bloqueada.
            </p>
            <ol className="steps" style={{ padding: 0, margin: 0 }}>
              <li><span><b>iPhone:</b> Ajustes &gt; Notificações &gt; {publico.nomeApp} &gt; Permitir notificações.</span></li>
              <li><span><b>Android:</b> segure o ícone do app &gt; Informações &gt; Notificações &gt; Permitir.</span></li>
              <li><span>Volte para cá. A tela libera sozinha.</span></li>
            </ol>
            <button className="btn" onClick={() => void checar(false)}>Já permiti, verificar</button>
          </>
        ) : (
          <>
            <p className="mut sm">
              Você vai receber o lembrete de que é sonoplasta no dia seguinte, avisos de escala nova e alterações. Funciona
              mesmo com o app fechado.
            </p>
            <button className="btn primary block" onClick={() => void checar(true)}><BellRing size={18} /> Ativar notificações</button>
          </>
        )}
        <button className="btn ghost sm" onClick={() => void sair()}><LogOut size={16} /> Sair da conta</button>
      </div>
    </Splash>
  );
}

export function TelaSemAcesso({ tipo }: { tipo: 'nao_autorizado' | 'bloqueado' | 'sem_conexao' }) {
  const { user, sair, recarregar } = useAuth();
  return (
    <Splash>
      <div className="card col" style={{ width: '100%', textAlign: 'left' }}>
        {tipo === 'sem_conexao' ? (
          <>
            <div className="row"><WifiOff /><h2>Sem conexão</h2></div>
            <p className="mut sm">Não consegui carregar seus dados. Conecte-se à internet e tente de novo.</p>
            <button className="btn primary" onClick={() => void recarregar()}>Tentar de novo</button>
          </>
        ) : (
          <>
            <div className="row"><ShieldAlert /><h2>{tipo === 'bloqueado' ? 'Acesso desativado' : 'Acesso não autorizado'}</h2></div>
            <p className="mut sm">
              {tipo === 'bloqueado'
                ? 'Sua conta foi desativada pelo diretor.'
                : <>O e-mail <b>{user?.email}</b> não está cadastrado na equipe. Peça ao diretor para cadastrar exatamente esse e-mail do Google.</>}
            </p>
          </>
        )}
        <button className="btn ghost" onClick={() => void sair()}><LogOut size={16} /> Sair e usar outra conta</button>
      </div>
    </Splash>
  );
}
