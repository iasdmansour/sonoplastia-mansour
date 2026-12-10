/** Carrega um File de imagem em um <img>. */
export function carregarImagem(file: Blob | string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Não consegui abrir essa imagem.'));
    img.src = typeof file === 'string' ? file : URL.createObjectURL(file);
  });
}

/**
 * Foto 3x4 bem pequena para caber no plano Spark:
 * 192x256 px em JPEG, reduzindo a qualidade até ficar em torno de 12 KB
 * (ainda dá para reconhecer a pessoa).
 */
export function fotoCompacta(canvas: HTMLCanvasElement, alvoKB = 12): string {
  const out = document.createElement('canvas');
  out.width = 192;
  out.height = 256;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 192, 256);
  ctx.drawImage(canvas, 0, 0, 192, 256);
  let q = 0.78;
  let url = out.toDataURL('image/jpeg', q);
  while (url.length * 0.75 > alvoKB * 1024 && q > 0.3) {
    q -= 0.06;
    url = out.toDataURL('image/jpeg', q);
  }
  return url;
}

/** Logo/assinatura: reduz para caber no banco (até ~maxLado px) mantendo transparência. */
export async function imagemCompacta(file: File, maxLado: number, alvoKB = 40): Promise<string> {
  const img = await carregarImagem(file);
  const esc = Math.min(1, maxLado / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * esc));
  c.height = Math.max(1, Math.round(img.height * esc));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  let url = c.toDataURL('image/webp', 0.85);
  if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/png');
  let lado = maxLado;
  while (url.length * 0.75 > alvoKB * 1024 && lado > 96) {
    lado = Math.round(lado * 0.8);
    const e2 = Math.min(1, lado / Math.max(img.width, img.height));
    c.width = Math.max(1, Math.round(img.width * e2));
    c.height = Math.max(1, Math.round(img.height * e2));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    url = c.toDataURL('image/webp', 0.8);
    if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/png');
  }
  return url;
}
