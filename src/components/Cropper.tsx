import { useEffect, useRef, useState } from 'react';
import { Modal } from './ui';
import { carregarImagem, fotoCompacta } from '../lib/image';

const CW = 300;
const CH = 400;

/** Recorte 3x4 com arrastar e zoom. Entrega a foto já compactada (data URL). */
export default function Cropper({ arquivo, onOk, onCancel }: { arquivo: File; onOk: (dataUrl: string) => void; onCancel: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    carregarImagem(arquivo).then(setImg).catch(() => onCancel());
  }, [arquivo, onCancel]);

  const base = img ? Math.max(CW / img.width, CH / img.height) : 1;
  const clamp = (o: { x: number; y: number }, z: number) => {
    if (!img) return o;
    const w = img.width * base * z;
    const h = img.height * base * z;
    return { x: Math.min(0, Math.max(CW - w, o.x)), y: Math.min(0, Math.max(CH - h, o.y)) };
  };

  useEffect(() => {
    if (!img) return;
    const w = img.width * base;
    const h = img.height * base;
    setOff({ x: (CW - w) / 2, y: (CH - h) / 2 });
  }, [img, base]);

  useEffect(() => {
    const c = cv.current;
    if (!c || !img) return;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, CW, CH);
    const o = clamp(off, zoom);
    ctx.drawImage(img, o.x, o.y, img.width * base * zoom, img.height * base * zoom);
  }, [img, off, zoom, base]);

  function mudarZoom(z: number) {
    // zoom em torno do centro
    const cx = CW / 2 - off.x;
    const cy = CH / 2 - off.y;
    const r = z / zoom;
    setZoom(z);
    setOff(clamp({ x: CW / 2 - cx * r, y: CH / 2 - cy * r }, z));
  }

  function confirmar() {
    if (!img) return;
    const out = document.createElement('canvas');
    out.width = CW * 2;
    out.height = CH * 2;
    const ctx = out.getContext('2d')!;
    const o = clamp(off, zoom);
    ctx.drawImage(img, o.x * 2, o.y * 2, img.width * base * zoom * 2, img.height * base * zoom * 2);
    onOk(fotoCompacta(out));
  }

  return (
    <Modal
      titulo="Ajuste a foto (3x4)"
      onClose={onCancel}
      rodape={
        <>
          <button className="btn ghost" onClick={onCancel}>Cancelar</button>
          <button className="btn primary" onClick={confirmar} disabled={!img}>Usar esta foto</button>
        </>
      }
    >
      <div className="col" style={{ alignItems: 'center' }}>
        <canvas
          ref={cv}
          width={CW}
          height={CH}
          style={{ width: CW, maxWidth: '100%', borderRadius: 14, touchAction: 'none', cursor: 'grab', background: '#000' }}
          onPointerDown={(e) => {
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d) setOff(clamp({ x: d.ox + (e.clientX - d.x), y: d.oy + (e.clientY - d.y) }, zoom));
          }}
          onPointerUp={() => (drag.current = null)}
        />
        <input type="range" min={1} max={4} step={0.02} value={zoom} onChange={(e) => mudarZoom(Number(e.target.value))} style={{ width: CW, maxWidth: '100%' }} />
        <div className="mut xs">Arraste para posicionar o rosto e use o controle para aproximar.</div>
      </div>
    </Modal>
  );
}
