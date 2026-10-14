'use client';

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';

export type ContractTemplateEditorHandle = {
  insertVariable: (variable: string) => void;
};

const ContractTemplateEditor = forwardRef<
  ContractTemplateEditorHandle,
  { value: string; onChange: (html: string) => void }
>(function ContractTemplateEditor({ value, onChange }, ref) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<any>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useImperativeHandle(ref, () => ({
    insertVariable(variable: string) {
      const editor = editorRef.current;
      if (!editor) {
        onChangeRef.current(`${value}${variable}`);
        return;
      }
      editor.model.change((writer: any) => {
        const pos = editor.model.document.selection.getFirstPosition();
        writer.insertText(variable, pos);
      });
      editor.editing.view.focus();
    },
  }));

  useEffect(() => {
    let destroyed = false;

    (async () => {
      const { default: ClassicEditor } = await import('@ckeditor/ckeditor5-build-classic');
      if (destroyed || !hostRef.current) return;

      const editor = await ClassicEditor.create(hostRef.current, {
        language: 'pt-br',
        toolbar: [
          'heading', '|',
          'bold', 'italic', '|',
          'bulletedList', 'numberedList', '|',
          'indent', 'outdent', '|',
          'link', 'blockQuote', 'insertTable', '|',
          'undo', 'redo',
        ],
      });

      if (destroyed) {
        editor.destroy();
        return;
      }

      editorRef.current = editor;
      if (value) editor.setData(value);

      editor.model.document.on('change:data', () => {
        onChangeRef.current(editor.getData());
      });
    })();

    return () => {
      destroyed = true;
      editorRef.current?.destroy?.();
      editorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const current = editor.getData();
    if (value !== current) editor.setData(value);
  }, [value]);

  return (
    <div className="contract-template-editor border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden min-h-[420px] [&_.ck-editor__editable]:min-h-[360px]">
      <div ref={hostRef} />
    </div>
  );
});

export default ContractTemplateEditor;
