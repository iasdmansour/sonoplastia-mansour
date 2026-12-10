import { ExternalLink } from 'lucide-react';
import { ehHttp, resolverEmbed } from '../lib/media';
import type { AulaTipo } from '../types';

/** Mostra imagem/vídeo/áudio/PDF a partir de um link. Nada fica guardado no Firebase. */
export default function Midia({ tipo, url }: { tipo: Exclude<AulaTipo, 'texto' | 'prova'>; url: string }) {
  if (!url || !ehHttp(url)) return <div className="banner warn">Esta aula ainda não tem um link válido.</div>;
  const e = resolverEmbed(url, tipo);
  return (
    <div className="col">
      {e.tipo === 'iframe' && (
        <div className={`embed ${e.doc ? 'doc' : ''}`}>
          <iframe
            src={e.src}
            title="Conteúdo da aula"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        </div>
      )}
      {e.tipo === 'video' && <div className="embed"><video src={e.src} controls playsInline preload="metadata" /></div>}
      {e.tipo === 'audio' && <div className="embed audio"><audio src={e.src} controls style={{ width: '100%', margin: 'auto', position: 'absolute', inset: 0 }} /></div>}
      {e.tipo === 'img' && <img src={e.src} alt="" loading="lazy" referrerPolicy="no-referrer" style={{ maxWidth: '100%', borderRadius: 14 }} />}
      <a className="btn sm ghost" style={{ alignSelf: 'flex-start' }} href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Abrir em outra aba</a>
    </div>
  );
}
