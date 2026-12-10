export type Embed =
  | { tipo: 'iframe'; src: string; doc?: boolean }
  | { tipo: 'video' | 'audio' | 'img'; src: string }
  | { tipo: 'link'; src: string };

const idDrive = (u: string) => u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]+)/)?.[1];

/**
 * Converte um link colado pelo diretor em algo que o app consegue mostrar na hora,
 * sem guardar nenhum arquivo no Firebase.
 */
export function resolverEmbed(url: string, tipo: 'video' | 'imagem' | 'audio' | 'pdf'): Embed {
  const u = (url || '').trim();
  if (!u) return { tipo: 'link', src: '' };

  const yt = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
  if (yt) return { tipo: 'iframe', src: `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0` };

  const vm = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return { tipo: 'iframe', src: `https://player.vimeo.com/video/${vm[1]}` };

  const dr = idDrive(u);
  if (dr) {
    if (tipo === 'imagem') return { tipo: 'img', src: `https://lh3.googleusercontent.com/d/${dr}=w1600` };
    return { tipo: 'iframe', src: `https://drive.google.com/file/d/${dr}/preview`, doc: tipo === 'pdf' };
  }

  const semQuery = u.split('?')[0].toLowerCase();
  if (/\.(mp4|webm|ogv|mov)$/.test(semQuery)) return { tipo: 'video', src: u };
  if (/\.(mp3|wav|ogg|m4a|aac)$/.test(semQuery)) return { tipo: 'audio', src: u };
  if (/\.(png|jpe?g|gif|webp|svg|avif)$/.test(semQuery)) return { tipo: 'img', src: u };
  if (/\.pdf$/.test(semQuery)) return { tipo: 'iframe', src: u, doc: true };

  if (tipo === 'imagem') return { tipo: 'img', src: u };
  if (tipo === 'audio') return { tipo: 'audio', src: u };
  if (tipo === 'video') return { tipo: 'iframe', src: u };
  return { tipo: 'link', src: u };
}

export function ehHttp(u: string) {
  return /^https?:\/\//i.test(u.trim());
}
