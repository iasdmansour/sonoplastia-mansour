import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function Modal({
  titulo, onClose, children, rodape, wide,
}: { titulo?: string; onClose: () => void; children: ReactNode; rodape?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        {titulo && (
          <div className="row between" style={{ marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>{titulo}</h2>
            <button className="btn ghost icon sm" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
          </div>
        )}
        {children}
        {rodape && <div className="foot">{rodape}</div>}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function Badge({ tom, children }: { tom?: 'ok' | 'warn' | 'err' | 'info'; children: ReactNode }) {
  return <span className={`badge ${tom || ''}`}>{children}</span>;
}

const cores = ['#5b8cff', '#a855f7', '#14b8a6', '#f59e0b', '#ef4444', '#ec4899', '#22c55e'];
export function Avatar({ nome, src, grande }: { nome: string; src?: string; grande?: boolean }) {
  const ini = nome.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';
  const cor = cores[[...nome].reduce((a, c) => a + c.charCodeAt(0), 0) % cores.length];
  return (
    <div className={`avatar ${grande ? 'lg' : ''}`} style={src ? undefined : { background: cor }}>
      {src ? <img src={src} alt={nome} /> : ini}
    </div>
  );
}

export function Empty({ icone, titulo, children }: { icone?: ReactNode; titulo: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {icone}
      <h3 style={{ color: 'var(--txt)' }}>{titulo}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Loading({ linhas }: { linhas?: number }) {
  if (linhas) {
    return (
      <div className="col">
        {Array.from({ length: linhas }, (_, i) => <div key={i} className="skel" />)}
      </div>
    );
  }
  return <div className="loading"><div className="spin lg" /></div>;
}

export function Tabs<T extends string>({ valor, opcoes, onChange }: { valor: T; opcoes: { id: T; nome: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="tabs">
      {opcoes.map((o) => (
        <button key={o.id} className={o.id === valor ? 'on' : ''} onClick={() => onChange(o.id)}>{o.nome}</button>
      ))}
    </div>
  );
}

export function Chips<T extends string | number>({
  opcoes, valor, onChange, unico,
}: { opcoes: { id: T; nome: string }[]; valor: T[]; onChange: (v: T[]) => void; unico?: boolean }) {
  return (
    <div className="chips">
      {opcoes.map((o) => {
        const on = valor.includes(o.id);
        return (
          <button
            type="button"
            key={String(o.id)}
            className={`chip ${on ? 'on' : ''}`}
            onClick={() => onChange(unico ? [o.id] : on ? valor.filter((v) => v !== o.id) : [...valor, o.id])}
          >
            {o.nome}
          </button>
        );
      })}
    </div>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export function Titulo({ children, acao, sub }: { children: ReactNode; acao?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="row between wrap" style={{ marginBottom: 14 }}>
      <div>
        <h1>{children}</h1>
        {sub && <div className="mut sm">{sub}</div>}
      </div>
      {acao && <div className="row wrap">{acao}</div>}
    </div>
  );
}

export function Sec({ children, acao }: { children: ReactNode; acao?: ReactNode }) {
  return (
    <div className="sec">
      <h2>{children}</h2>
      {acao}
    </div>
  );
}

export function Kpi({ n, l, alerta, onClick }: { n: ReactNode; l: string; alerta?: boolean; onClick?: () => void }) {
  return (
    <div className={`kpi ${alerta ? 'alert' : ''}`} onClick={onClick} style={onClick ? { cursor: 'pointer' } : undefined}>
      <div className="n">{n}</div>
      <div className="l">{l}</div>
    </div>
  );
}

export function Banner({ tom, icone, children }: { tom?: 'warn' | 'err' | 'info'; icone?: ReactNode; children: ReactNode }) {
  return (
    <div className={`banner flex ${tom || ''}`}>
      {icone}
      <div className="grow">{children}</div>
    </div>
  );
}

export function EqLogo() {
  return <span className="eq" aria-hidden><i /><i /><i /><i /><i /></span>;
}

export function baixarArquivo(nome: string, conteudo: Blob | string, tipo = 'text/plain;charset=utf-8') {
  const blob = typeof conteudo === 'string' ? new Blob([conteudo], { type: tipo }) : conteudo;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
