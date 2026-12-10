import { useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { Download, Image as Img } from 'lucide-react';
import { db } from '../lib/firebase';
import { useConfig, useImagens, usePublico } from '../state/Config';
import { useToast, msgErro } from '../state/Toast';
import { canvasParaBlob, certificadoPdf, desenharCertificado } from '../lib/draw';
import { dadosDoCertificado } from '../lib/certificados';
import { lerCurso } from '../lib/cursos';
import { baixarArquivo } from './ui';
import type { Certificado } from '../types';

/** Baixa o certificado em PDF ou imagem. O desenho é feito no aparelho, sem guardar arquivo nenhum. */
export default function CertificadoBotao({ codigo, cert }: { codigo: string; cert?: Certificado }) {
  const { publico } = usePublico();
  const { config } = useConfig();
  const img = useImagens();
  const toast = useToast();
  const [busy, setBusy] = useState<'pdf' | 'png' | null>(null);

  async function dados() {
    const c = cert ?? ((await getDoc(doc(db, 'certificados', codigo))).data() as Certificado | undefined);
    if (!c) throw new Error('Certificado não encontrado.');
    const curso = (await lerCurso(c.cursoId)) ?? undefined;
    return dadosDoCertificado(c, curso, {
      igreja: publico.nomeIgreja, cor: publico.corPrincipal, logo: publico.logo,
      assinatura: img.assinatura, diretorNome: config.diretorNome, diretorCargo: config.diretorCargo,
    });
  }

  async function baixar(tipo: 'pdf' | 'png') {
    setBusy(tipo);
    try {
      const d = await dados();
      const base = `certificado-${d.nome.split(' ')[0].toLowerCase()}-${codigo}`;
      if (tipo === 'pdf') baixarArquivo(`${base}.pdf`, await certificadoPdf(d));
      else {
        const c = document.createElement('canvas');
        await desenharCertificado(c, d);
        baixarArquivo(`${base}.png`, await canvasParaBlob(c));
      }
    } catch (e) {
      toast.erro(msgErro(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="row wrap">
      <button className="btn primary sm" disabled={!!busy} onClick={() => void baixar('pdf')}><Download size={16} /> PDF</button>
      <button className="btn sm" disabled={!!busy} onClick={() => void baixar('png')}><Img size={16} /> Imagem</button>
    </div>
  );
}
