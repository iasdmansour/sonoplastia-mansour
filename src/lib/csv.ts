export function paraCSV(linhas: (string | number | null | undefined)[][]): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // ponto e vírgula + BOM: abre direto no Excel em português
  return '﻿' + linhas.map((l) => l.map(esc).join(';')).join('\r\n');
}
