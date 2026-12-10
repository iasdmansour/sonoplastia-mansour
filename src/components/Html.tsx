import DOMPurify from 'dompurify';
import { useMemo } from 'react';

let pronto = false;
function preparar() {
  if (pronto) return;
  pronto = true;
  DOMPurify.addHook('afterSanitizeAttributes', (n) => {
    if (n.tagName === 'A') {
      n.setAttribute('target', '_blank');
      n.setAttribute('rel', 'noopener noreferrer');
    }
  });
}

/** Mostra HTML de aula com sanitização (nunca confie em HTML cru). */
export default function Html({ html }: { html: string }) {
  const limpo = useMemo(() => {
    preparar();
    return DOMPurify.sanitize(html || '', { USE_PROFILES: { html: true } });
  }, [html]);
  return <div className="prose" dangerouslySetInnerHTML={{ __html: limpo }} />;
}
