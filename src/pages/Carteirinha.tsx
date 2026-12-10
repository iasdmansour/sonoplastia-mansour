import { useEffect, useRef, useState } from 'react';
import { Download, Share2 } from 'lucide-react';
import { useAuth } from '../state/Auth';
import { usePublico } from '../state/Config';
import { useFoto } from '../lib/hooks';
import { appConfig } from '../config/app.config';
import { canvasParaBlob, desenharCarteirinha } from '../lib/draw';
import { baixarArquivo, Banner, Titulo } from '../components/ui';
import { useToast } from '../state/Toast';

export default function Carteirinha() {
  const { efetivo } = useAuth();
  const { publico } = usePublico();
  const foto = useFoto(efetivo?.email);
  const ref = useRef<HTMLCanvasElement>(null);
  const [pronto, setPronto] = useState(false);
  const toast = useToast();
  const m = efetivo!;

  useEffect(() => {
    if (!ref.current || !m.carteirinhaCodigo || foto.loading) return;
    const tr = m.situacao === 'treinamento';
    const af = m.situacao === 'afastado';
    desenharCarteirinha(ref.current, {
      nome: m.nome,
      igreja: publico.nomeIgreja,
      numero: m.carteirinhaNumero,
      entrada: m.entrada,
      rotulo: tr ? 'EM TREINAMENTO' : 'SONOPLASTA',
      status: tr ? 'TREINAMENTO' : af ? 'AFASTADO' : 'ATIVO',
      statusTom: tr || af ? 'warn' : 'ok',
      foto: foto.data?.dataUrl,
      logo: publico.logo,
      cor: publico.corPrincipal,
      qrUrl: `${appConfig.urlValidacao.replace(/\/?$/, '/')}#/v/${m.carteirinhaCodigo}`,
    }).then(() => setPronto(true));
  }, [m, publico, foto.data, foto.loading]);

  async function compartilhar() {
    if (!ref.current) return;
    const blob = await canvasParaBlob(ref.current);
    const file = new File([blob], `carteirinha-${m.nome.split(' ')[0].toLowerCase()}.png`, { type: 'image/png' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Carteirinha de sonoplasta' });
        return;
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
    baixarArquivo(file.name, file);
    toast.info('Imagem salva no seu aparelho.');
  }

  return (
    <div className="col">
      <Titulo>Carteirinha</Titulo>
      {!m.carteirinhaCodigo ? (
        <Banner tom="warn">Sua carteirinha ainda não foi gerada. Peça ao diretor para abrir o seu cadastro e salvar.</Banner>
      ) : (
        <div className="cart-wrap">
          <canvas ref={ref} className="cart-canvas" />
          <div className="row wrap">
            <button className="btn primary" disabled={!pronto} onClick={() => void compartilhar()}><Share2 size={18} /> Compartilhar imagem</button>
            <button
              className="btn"
              disabled={!pronto}
              onClick={async () => baixarArquivo('carteirinha.png', await canvasParaBlob(ref.current!))}
            >
              <Download size={18} /> Baixar
            </button>
          </div>
          <div className="mut sm center">Funciona sem internet. O QR code leva ao site de validação.</div>
        </div>
      )}
      {!foto.loading && !foto.data?.dataUrl && m.carteirinhaCodigo && (
        <Banner tom="info">Você ainda não tem foto. Envie uma em <a href="#/perfil">Meu perfil</a> (o diretor aprova).</Banner>
      )}
    </div>
  );
}
