"use client";

import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";

type Props = { id: string; value: string; onChange: (html: string) => void; labelledBy: string };

/**
 * Word-processor style editor for non-technical users. Produces a small HTML
 * subset that the server sanitises again (p, h2, h3, strong, em, a, lists,
 * blockquote, hr). HTML source editing is tucked away as an advanced option.
 */
export function RichTextEditor({ id, value, onChange, labelledBy }: Props) {
  const [sourceMode, setSourceMode] = useState(false);
  const [source, setSource] = useState("");
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        strike: false,
        underline: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
    ],
    content: value,
    editorProps: {
      attributes: {
        id,
        "aria-labelledby": labelledBy,
        "aria-multiline": "true",
        role: "textbox",
        class: "rich-text min-h-36 px-4 py-3 focus:outline-none",
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive("bold") ?? false,
      italic: e?.isActive("italic") ?? false,
      h2: e?.isActive("heading", { level: 2 }) ?? false,
      h3: e?.isActive("heading", { level: 3 }) ?? false,
      bullet: e?.isActive("bulletList") ?? false,
      ordered: e?.isActive("orderedList") ?? false,
      quote: e?.isActive("blockquote") ?? false,
      link: e?.isActive("link") ?? false,
    }),
  });

  if (!editor) return <div className="min-h-36 rounded-xl border border-ink/20 bg-white" />;
  const chain = () => editor.chain().focus();

  function editLink() {
    const current = editor!.getAttributes("link").href as string | undefined;
    const url = window.prompt("Linkin osoite (esim. https://… tai /ajanvaraus). Tyhjä poistaa linkin.", current ?? "https://");
    if (url === null) return;
    if (url.trim() === "" || url.trim() === "https://") chain().extendMarkRange("link").unsetLink().run();
    else chain().extendMarkRange("link").setLink({ href: url.trim() }).run();
  }

  const btn = (active: boolean) =>
    `inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg px-2.5 text-sm ${active ? "bg-pine text-paper" : "hover:bg-paper-deep"}`;

  return (
    <div className="min-w-0 rounded-xl border border-ink/20 bg-white focus-within:border-pine">
      <div role="toolbar" aria-label="Tekstin muotoilu" className="flex flex-wrap gap-1 border-b border-line p-1.5">
        <button type="button" className={btn(!state?.h2 && !state?.h3)} onClick={() => chain().setParagraph().run()}>
          Teksti
        </button>
        <button type="button" className={btn(!!state?.h2)} aria-pressed={state?.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
          Otsikko
        </button>
        <button type="button" className={btn(!!state?.h3)} aria-pressed={state?.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
          Väliotsikko
        </button>
        <span aria-hidden="true" className="mx-1 w-px self-stretch bg-line" />
        <button type="button" className={btn(!!state?.bold)} aria-pressed={state?.bold} onClick={() => chain().toggleBold().run()} aria-label="Lihavointi">
          <strong>B</strong>
        </button>
        <button type="button" className={btn(!!state?.italic)} aria-pressed={state?.italic} onClick={() => chain().toggleItalic().run()} aria-label="Kursiivi">
          <em>K</em>
        </button>
        <button type="button" className={btn(!!state?.link)} aria-pressed={state?.link} onClick={editLink}>
          Linkki
        </button>
        <span aria-hidden="true" className="mx-1 w-px self-stretch bg-line" />
        <button type="button" className={btn(!!state?.bullet)} aria-pressed={state?.bullet} onClick={() => chain().toggleBulletList().run()}>
          • Lista
        </button>
        <button type="button" className={btn(!!state?.ordered)} aria-pressed={state?.ordered} onClick={() => chain().toggleOrderedList().run()}>
          1. Lista
        </button>
        <button type="button" className={btn(!!state?.quote)} aria-pressed={state?.quote} onClick={() => chain().toggleBlockquote().run()}>
          Lainaus
        </button>
        <button type="button" className={btn(false)} onClick={() => chain().setHorizontalRule().run()}>
          Erotin
        </button>
        <span aria-hidden="true" className="mx-1 w-px self-stretch bg-line" />
        <button type="button" className={btn(false)} onClick={() => chain().undo().run()} aria-label="Kumoa">
          ↶
        </button>
        <button type="button" className={btn(false)} onClick={() => chain().redo().run()} aria-label="Tee uudelleen">
          ↷
        </button>
      </div>
      {sourceMode ? (
        <div className="p-3">
          <label htmlFor={`${id}-source`} className="mb-1 block text-sm text-ink-soft">
            HTML-lähdekoodi (edistynyt). Sallitut: p, h2, h3, strong, em, a, ul, ol, li, blockquote, hr.
          </label>
          <textarea
            id={`${id}-source`}
            value={source}
            onChange={(e) => setSource(e.target.value)}
            rows={8}
            className="w-full min-w-0 max-w-full rounded-lg border border-ink/20 p-2 font-mono text-sm"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="min-h-10 rounded-full bg-pine px-4 text-sm text-paper"
              onClick={() => {
                editor.commands.setContent(source);
                onChange(editor.isEmpty ? "" : editor.getHTML());
                setSourceMode(false);
              }}
            >
              Käytä
            </button>
            <button type="button" className="min-h-10 rounded-full border border-ink/20 px-4 text-sm" onClick={() => setSourceMode(false)}>
              Peruuta
            </button>
          </div>
        </div>
      ) : (
        <EditorContent editor={editor} />
      )}
      {!sourceMode && (
        <div className="border-t border-line px-3 py-1 text-right">
          <button
            type="button"
            className="min-h-9 text-xs text-ink-soft underline"
            onClick={() => {
              setSource(editor.getHTML());
              setSourceMode(true);
            }}
          >
            Lisäasetukset: HTML
          </button>
        </div>
      )}
    </div>
  );
}
