import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Underline from '@tiptap/extension-underline';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import {
  Bold, Heading1, Heading2, Heading3, Image as ImageIcon, Italic, Link2, List, ListOrdered, Minus, Quote, Redo2,
  Table as TableIcon, Underline as UnderlineIcon, Undo2,
} from 'lucide-react';
import { ehHttp } from '../lib/media';

/** Editor de texto das aulas (somente no computador). Salva HTML. */
export default function RichEditor({ valor, onChange }: { valor: string; onChange: (html: string) => void }) {
  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false, autolink: true }),
      Image,
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: valor || '',
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
  });
  if (!editor) return null;

  const B = ({ on, f, children, t }: { on?: boolean; f: () => void; children: React.ReactNode; t: string }) => (
    <button type="button" title={t} aria-label={t} className={on ? 'on' : ''} onClick={f}>{children}</button>
  );
  const c = () => editor.chain().focus();

  return (
    <div className="editor">
      <div className="bar">
        <B t="Título grande" on={editor.isActive('heading', { level: 1 })} f={() => c().toggleHeading({ level: 1 }).run()}><Heading1 size={18} /></B>
        <B t="Título" on={editor.isActive('heading', { level: 2 })} f={() => c().toggleHeading({ level: 2 }).run()}><Heading2 size={18} /></B>
        <B t="Subtítulo" on={editor.isActive('heading', { level: 3 })} f={() => c().toggleHeading({ level: 3 }).run()}><Heading3 size={18} /></B>
        <B t="Negrito" on={editor.isActive('bold')} f={() => c().toggleBold().run()}><Bold size={18} /></B>
        <B t="Itálico" on={editor.isActive('italic')} f={() => c().toggleItalic().run()}><Italic size={18} /></B>
        <B t="Sublinhado" on={editor.isActive('underline')} f={() => c().toggleUnderline().run()}><UnderlineIcon size={18} /></B>
        <B t="Lista" on={editor.isActive('bulletList')} f={() => c().toggleBulletList().run()}><List size={18} /></B>
        <B t="Lista numerada" on={editor.isActive('orderedList')} f={() => c().toggleOrderedList().run()}><ListOrdered size={18} /></B>
        <B t="Caixa de destaque" on={editor.isActive('blockquote')} f={() => c().toggleBlockquote().run()}><Quote size={18} /></B>
        <B
          t="Link"
          on={editor.isActive('link')}
          f={() => {
            const atual = editor.getAttributes('link').href || 'https://';
            const url = window.prompt('Endereço do link (deixe vazio para remover):', atual);
            if (url === null) return;
            if (!url.trim()) c().unsetLink().run();
            else if (ehHttp(url)) c().extendMarkRange('link').setLink({ href: url.trim() }).run();
          }}
        ><Link2 size={18} /></B>
        <B
          t="Imagem por link"
          f={() => {
            const url = window.prompt('Link direto da imagem (a imagem não é guardada no Firebase):', 'https://');
            if (url && ehHttp(url)) c().setImage({ src: url.trim() }).run();
          }}
        ><ImageIcon size={18} /></B>
        <B t="Tabela" f={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><TableIcon size={18} /></B>
        {editor.isActive('table') && (
          <>
            <B t="Adicionar linha" f={() => c().addRowAfter().run()}>+ linha</B>
            <B t="Adicionar coluna" f={() => c().addColumnAfter().run()}>+ coluna</B>
            <B t="Remover linha" f={() => c().deleteRow().run()}>− linha</B>
            <B t="Remover coluna" f={() => c().deleteColumn().run()}>− coluna</B>
            <B t="Remover tabela" f={() => c().deleteTable().run()}>× tabela</B>
          </>
        )}
        <B t="Linha divisória" f={() => c().setHorizontalRule().run()}><Minus size={18} /></B>
        <B t="Desfazer" f={() => c().undo().run()}><Undo2 size={18} /></B>
        <B t="Refazer" f={() => c().redo().run()}><Redo2 size={18} /></B>
      </div>
      <div className="prose">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
