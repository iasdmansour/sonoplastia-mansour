const ALFA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem I, O, 0, 1 (evita confusão)

function aleatorio(n: number): string {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return [...b].map((x) => ALFA[x % ALFA.length]).join('');
}

/** Código de certificado, ex.: SOM-2026-K7F3-92DQ */
export function codigoCertificado(ano = new Date().getFullYear()): string {
  return `SOM-${ano}-${aleatorio(4)}-${aleatorio(4)}`;
}

/** Código público da carteirinha (vai no QR), ex.: SMC-K7F392DQ4XPA */
export function codigoCarteirinha(): string {
  return `SMC-${aleatorio(12)}`;
}

export const normalizarCodigo = (c: string) => c.trim().toUpperCase().replace(/\s+/g, '');
