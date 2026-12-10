import QRCode from 'qrcode';
import { fmtDataLonga, fmtDataBR } from './time';

function carregar(src?: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    if (!src) return res(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function ajustar(ctx: CanvasRenderingContext2D, texto: string, maxW: number, tam: number, peso: string, fam: string, minTam = 14) {
  let t = tam;
  do {
    ctx.font = `${peso} ${t}px ${fam}`;
    if (ctx.measureText(texto).width <= maxW) break;
    t -= 2;
  } while (t > minTam);
  return t;
}

function quebrar(ctx: CanvasRenderingContext2D, texto: string, maxW: number): string[] {
  const palavras = texto.split(/\s+/);
  const linhas: string[] = [];
  let atual = '';
  for (const p of palavras) {
    const t = atual ? `${atual} ${p}` : p;
    if (ctx.measureText(t).width > maxW && atual) {
      linhas.push(atual);
      atual = p;
    } else atual = t;
  }
  if (atual) linhas.push(atual);
  return linhas;
}

function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const r = Math.max(w / img.width, h / img.height);
  const sw = w / r;
  const sh = h / r;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

function contain(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const r = Math.min(w / img.width, h / img.height);
  const dw = img.width * r;
  const dh = img.height * r;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

/* ============================ CARTEIRINHA ============================ */

export interface DadosCarteirinha {
  nome: string;
  igreja: string;
  numero?: string;
  entrada?: string;
  rotulo: string; // "SONOPLASTA" | "EM TREINAMENTO"
  status: string; // "ATIVO" ...
  statusTom: 'ok' | 'warn' | 'err';
  foto?: string;
  logo?: string;
  cor: string;
  qrUrl: string;
}

export async function desenharCarteirinha(canvas: HTMLCanvasElement, d: DadosCarteirinha) {
  const W = 1012;
  const H = 638;
  const k = 2;
  canvas.width = W * k;
  canvas.height = H * k;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(k, k);
  const [foto, logo, qrImg] = await Promise.all([
    carregar(d.foto),
    carregar(d.logo),
    carregar(await QRCode.toDataURL(d.qrUrl, { margin: 1, width: 360, errorCorrectionLevel: 'M' })),
  ]);

  // fundo
  rr(ctx, 0, 0, W, H, 36);
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#0b1020');
  g.addColorStop(1, '#1a2450');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.85, -40, 10, W * 0.85, -40, 520);
  glow.addColorStop(0, d.cor + '88');
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  // barras de equalizador decorativas
  const alturas = [40, 90, 60, 120, 75, 100, 50];
  alturas.forEach((a, i) => {
    ctx.fillStyle = d.cor + '33';
    rr(ctx, 40 + i * 20, H - 30 - a, 11, a, 5);
    ctx.fill();
  });
  ctx.fillStyle = d.cor;
  ctx.fillRect(0, 0, W, 10);

  // cabeçalho
  let hx = 48;
  if (logo) {
    contain(ctx, logo, 48, 36, 70, 70);
    hx = 134;
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 30px ${SANS}`;
  ctx.fillText('SONOPLASTIA', hx, 68);
  ctx.fillStyle = '#b9c3e6';
  ajustar(ctx, d.igreja, W - hx - 60, 24, '500', SANS);
  ctx.fillText(d.igreja, hx, 102);

  // foto 3x4
  const fx = 48;
  const fy = 150;
  const fw = 212;
  const fh = 283;
  ctx.save();
  rr(ctx, fx, fy, fw, fh, 20);
  ctx.clip();
  ctx.fillStyle = '#24305e';
  ctx.fillRect(fx, fy, fw, fh);
  if (foto) cover(ctx, foto, fx, fy, fw, fh);
  else {
    ctx.fillStyle = '#8ea0d8';
    ctx.font = `700 90px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(d.nome.trim().slice(0, 1).toUpperCase(), fx + fw / 2, fy + fh / 2 + 32);
    ctx.textAlign = 'left';
  }
  ctx.restore();
  ctx.lineWidth = 4;
  ctx.strokeStyle = d.cor;
  rr(ctx, fx, fy, fw, fh, 20);
  ctx.stroke();

  // nome e dados
  const tx = 300;
  ctx.fillStyle = '#ffffff';
  const nomeLinhas = (() => {
    ctx.font = `800 46px ${SANS}`;
    return quebrar(ctx, d.nome, 450).slice(0, 2);
  })();
  nomeLinhas.forEach((l, i) => {
    ajustar(ctx, l, 450, 46, '800', SANS, 28);
    ctx.fillText(l, tx, 190 + i * 54);
  });
  const y0 = 190 + nomeLinhas.length * 54 + 6;
  ctx.fillStyle = d.cor;
  ctx.font = `700 24px ${SANS}`;
  ctx.fillText(d.rotulo, tx, y0 + 8);

  ctx.fillStyle = '#8a97c4';
  ctx.font = `600 18px ${SANS}`;
  ctx.fillText('CARTEIRINHA Nº', tx, y0 + 62);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 28px ${SANS}`;
  ctx.fillText(d.numero || '—', tx, y0 + 94);
  if (d.entrada) {
    ctx.fillStyle = '#8a97c4';
    ctx.font = `600 18px ${SANS}`;
    ctx.fillText('NA EQUIPE DESDE', tx + 250, y0 + 62);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 28px ${SANS}`;
    ctx.fillText(fmtDataBR(d.entrada), tx + 250, y0 + 94);
  }

  // QR
  const qs = 190;
  const qx = W - qs - 52;
  const qy = H - qs - 52;
  ctx.fillStyle = '#ffffff';
  rr(ctx, qx - 12, qy - 12, qs + 24, qs + 24, 18);
  ctx.fill();
  if (qrImg) ctx.drawImage(qrImg, qx, qy, qs, qs);
  ctx.fillStyle = '#b9c3e6';
  ctx.font = `600 16px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText('Valide pelo QR code', qx + qs / 2, qy + qs + 38);
  ctx.textAlign = 'left';

  // selo de situação
  const cores = { ok: '#34d399', warn: '#fbbf24', err: '#f87171' };
  ctx.font = `800 22px ${SANS}`;
  const sw = ctx.measureText(d.status).width + 44;
  ctx.fillStyle = cores[d.statusTom] + '22';
  rr(ctx, tx, H - 96, sw, 46, 23);
  ctx.fill();
  ctx.strokeStyle = cores[d.statusTom];
  ctx.lineWidth = 2;
  rr(ctx, tx, H - 96, sw, 46, 23);
  ctx.stroke();
  ctx.fillStyle = cores[d.statusTom];
  ctx.fillText(d.status, tx + 22, H - 64);
}

/* ============================ CERTIFICADO ============================ */

export interface DadosCertificado {
  nome: string;
  curso: string;
  cargaHoraria?: number | null;
  nota?: number | null;
  dataConclusao: string;
  igreja: string;
  codigo: string;
  qrUrl: string;
  textoValidacao: string;
  cor: string;
  titulo?: string;
  texto?: string;
  assinatura?: string;
  logo?: string;
  diretorNome?: string;
  diretorCargo?: string;
}

export async function desenharCertificado(canvas: HTMLCanvasElement, d: DadosCertificado) {
  const W = 1400;
  const H = 990;
  const k = 2339 / W;
  canvas.width = Math.round(W * k);
  canvas.height = Math.round(H * k);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(k, k);
  const [logo, assin, qrImg] = await Promise.all([
    carregar(d.logo),
    carregar(d.assinatura),
    carregar(await QRCode.toDataURL(d.qrUrl, { margin: 1, width: 300, errorCorrectionLevel: 'M' })),
  ]);

  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, W, H);
  // molduras
  ctx.strokeStyle = d.cor;
  ctx.lineWidth = 10;
  ctx.strokeRect(34, 34, W - 68, H - 68);
  ctx.lineWidth = 2;
  ctx.strokeRect(54, 54, W - 108, H - 108);
  // cantos
  ctx.fillStyle = d.cor;
  for (const [cx, cy] of [[34, 34], [W - 34, 34], [34, H - 34], [W - 34, H - 34]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 20, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textAlign = 'center';
  let y = 130;
  if (logo) {
    contain(ctx, logo, W / 2 - 45, 82, 90, 90);
    y = 215;
  }
  ctx.fillStyle = d.cor;
  ctx.font = `700 54px ${SERIF}`;
  const titulo = (d.titulo || 'CERTIFICADO').toUpperCase();
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '10px';
  ctx.fillText(titulo, W / 2, y + 40);
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
  ctx.fillStyle = '#6b7280';
  ctx.font = `500 22px ${SANS}`;
  ctx.fillText(d.igreja, W / 2, y + 80);

  ctx.fillStyle = '#374151';
  ctx.font = `italic 400 28px ${SERIF}`;
  ctx.fillText('Certificamos que', W / 2, y + 150);

  ctx.fillStyle = '#111827';
  const tn = ajustar(ctx, d.nome, W - 280, 70, 'italic 700', SERIF, 30);
  ctx.font = `italic 700 ${tn}px ${SERIF}`;
  ctx.fillText(d.nome, W / 2, y + 235);
  ctx.strokeStyle = d.cor + '88';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 330, y + 256);
  ctx.lineTo(W / 2 + 330, y + 256);
  ctx.stroke();

  ctx.fillStyle = '#374151';
  ctx.font = `italic 400 28px ${SERIF}`;
  ctx.fillText(d.texto || 'concluiu com êxito o curso', W / 2, y + 315);

  ctx.fillStyle = '#111827';
  ctx.font = `700 40px ${SANS}`;
  const linhas = quebrar(ctx, d.curso, W - 300).slice(0, 2);
  linhas.forEach((l, i) => ctx.fillText(l, W / 2, y + 375 + i * 50));

  const det: string[] = [];
  if (d.cargaHoraria) det.push(`Carga horária: ${d.cargaHoraria} ${d.cargaHoraria === 1 ? 'hora' : 'horas'}`);
  if (d.nota !== undefined && d.nota !== null) det.push(`Nota final: ${String(d.nota).replace('.', ',')}`);
  det.push(`Concluído em ${fmtDataLonga(d.dataConclusao).split(', ')[1]} de ${d.dataConclusao.slice(0, 4)}`);
  ctx.fillStyle = '#4b5563';
  ctx.font = `500 24px ${SANS}`;
  ctx.fillText(det.join('   •   '), W / 2, y + 375 + linhas.length * 50 + 34);

  // assinatura
  const sy = H - 175;
  if (assin) contain(ctx, assin, 190, sy - 78, 300, 80);
  ctx.strokeStyle = '#9ca3af';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(170, sy + 6);
  ctx.lineTo(510, sy + 6);
  ctx.stroke();
  ctx.fillStyle = '#111827';
  ctx.font = `700 24px ${SANS}`;
  ctx.fillText(d.diretorNome || '', 340, sy + 40);
  ctx.fillStyle = '#6b7280';
  ctx.font = `500 20px ${SANS}`;
  ctx.fillText(d.diretorCargo || '', 340, sy + 68);

  // QR + código
  const qs = 150;
  const qx = W - 150 - qs;
  const qy = H - 90 - qs - 20;
  if (qrImg) ctx.drawImage(qrImg, qx, qy, qs, qs);
  ctx.fillStyle = '#374151';
  ctx.font = `700 18px ${SANS}`;
  ctx.fillText(d.codigo, qx + qs / 2, qy + qs + 26);
  ctx.fillStyle = '#6b7280';
  ctx.font = `500 15px ${SANS}`;
  ctx.fillText(d.textoValidacao, qx + qs / 2, qy + qs + 48);
  ctx.textAlign = 'left';
}

export function canvasParaBlob(c: HTMLCanvasElement, tipo = 'image/png', q = 0.92): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Falha ao gerar imagem'))), tipo, q));
}

export async function certificadoPdf(d: DadosCertificado): Promise<Blob> {
  const c = document.createElement('canvas');
  await desenharCertificado(c, d);
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  pdf.addImage(c.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, 841.89, 595.28);
  return pdf.output('blob');
}
