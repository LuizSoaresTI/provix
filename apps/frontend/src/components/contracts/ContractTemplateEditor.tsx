'use client';

import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

export type ContractTemplateEditorHandle = {
  insertVariable: (variable: string) => void;
};

const CKEDITOR_BASE = '/ckeditor4/';

type CkEditorInstance = {
  status: string;
  mode: string;
  focus: () => void;
  insertText: (text: string) => void;
  getData: () => string;
  setData: (data: string, options?: { callback?: () => void }) => void;
  destroy: (noUpdate?: boolean) => void;
  on: (event: string, listener: () => void) => void;
  fire: (event: string) => void;
  editable: () => { $: HTMLTextAreaElement } | null;
};

declare global {
  interface Window {
    CKEDITOR_BASEPATH?: string;
    CKEDITOR?: {
      ENTER_P: number;
      ENTER_BR: number;
      replace: (element: HTMLElement, config: Record<string, unknown>) => CkEditorInstance;
      config: { versionCheck?: boolean };
    };
    __provixCkeditor4?: Promise<void>;
  }
}

function loadCkeditor4(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  window.CKEDITOR_BASEPATH = CKEDITOR_BASE;
  if (window.CKEDITOR) return Promise.resolve();
  if (!window.__provixCkeditor4) {
    window.__provixCkeditor4 = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `${CKEDITOR_BASE}ckeditor.js`;
      script.async = false;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Falha ao carregar CKEditor 4'));
      document.head.appendChild(script);
    });
  }
  return window.__provixCkeditor4;
}

const EDITOR_CONFIG: Record<string, unknown> = {
  customConfig: '',
  language: 'pt-br',
  defaultLanguage: 'pt-br',
  versionCheck: false,
  height: 480,
  resize_dir: 'vertical',
  resize_minHeight: 320,
  allowedContent: true,
  disallowedContent: 'script; *[on*]',
  entities: false,
  extraPlugins:
    'font,colorbutton,colordialog,justify,indentblock,tableresize,copyformatting,pagebreak,print,preview,find,selectall,showblocks',
  removePlugins: 'scayt,exportpdf,easyimage,cloudservices',
  pasteFromWordRemoveFontStyles: false,
  pasteFromWordRemoveStyles: false,
  format_tags: 'p;h1;h2;h3;h4;pre',
  font_names:
    'Arial/Arial, Helvetica, sans-serif;Calibri/Calibri, sans-serif;Cambria/Cambria, serif;Courier New/Courier New, Courier, monospace;Georgia/Georgia, serif;Tahoma/Tahoma, Geneva, sans-serif;Times New Roman/Times New Roman, Times, serif;Trebuchet MS/Trebuchet MS, Helvetica, sans-serif;Verdana/Verdana, Geneva, sans-serif',
  toolbar: [
    { name: 'document', items: ['Source', '-', 'Preview', 'Print'] },
    { name: 'clipboard', items: ['Paste', 'PasteText', 'PasteFromWord', '-', 'Undo', 'Redo'] },
    { name: 'editing', items: ['Find', 'Replace', '-', 'SelectAll'] },
    {
      name: 'basicstyles',
      items: [
        'Bold', 'Italic', 'Underline', 'Strike', 'Subscript', 'Superscript',
        '-', 'CopyFormatting', 'RemoveFormat',
      ],
    },
    '/',
    {
      name: 'paragraph',
      items: [
        'NumberedList', 'BulletedList', '-', 'Outdent', 'Indent', '-',
        'JustifyLeft', 'JustifyCenter', 'JustifyRight', 'JustifyBlock',
      ],
    },
    { name: 'links', items: ['Link', 'Unlink'] },
    { name: 'insert', items: ['Table', 'HorizontalRule', 'SpecialChar', 'PageBreak'] },
    { name: 'styles', items: ['Styles', 'Format', 'Font', 'FontSize'] },
    { name: 'colors', items: ['TextColor', 'BGColor'] },
    { name: 'tools', items: ['Maximize', 'ShowBlocks'] },
  ],
};

function insertInSource(editor: CkEditorInstance, variable: string) {
  const textarea = editor.editable()?.$;
  if (!textarea) {
    editor.insertText(variable);
    return;
  }
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? start;
  textarea.value = `${textarea.value.slice(0, start)}${variable}${textarea.value.slice(end)}`;
  const cursor = start + variable.length;
  textarea.selectionStart = cursor;
  textarea.selectionEnd = cursor;
  editor.fire('change');
}

const ContractTemplateEditor = forwardRef<
  ContractTemplateEditorHandle,
  { value: string; onChange: (html: string) => void }
>(function ContractTemplateEditor({ value, onChange }, ref) {
  const reactId = useId().replace(/:/g, '');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<CkEditorInstance | null>(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  const lastEmittedRef = useRef<string | null>(null);
  const applyingRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  onChangeRef.current = onChange;
  valueRef.current = value;

  useImperativeHandle(ref, () => ({
    insertVariable(variable: string) {
      const editor = editorRef.current;
      if (!editor || editor.status !== 'ready') {
        onChangeRef.current(`${valueRef.current || ''}${variable}`);
        return;
      }
      editor.focus();
      if (editor.mode === 'source') {
        insertInSource(editor, variable);
        return;
      }
      editor.insertText(variable);
    },
  }));

  useEffect(() => {
    let cancelled = false;
    let instance: CkEditorInstance | null = null;

    const publish = () => {
      if (applyingRef.current || cancelled || !instance) return;
      const html = instance.getData();
      lastEmittedRef.current = html;
      onChangeRef.current(html);
    };

    loadCkeditor4()
      .then(() => {
        if (cancelled || !textareaRef.current || !window.CKEDITOR) return;
        window.CKEDITOR.config.versionCheck = false;
        instance = window.CKEDITOR.replace(textareaRef.current, {
          ...EDITOR_CONFIG,
          enterMode: window.CKEDITOR.ENTER_P,
          shiftEnterMode: window.CKEDITOR.ENTER_BR,
        });
        editorRef.current = instance;
        instance.on('change', publish);
        instance.on('blur', publish);
        instance.on('instanceReady', () => {
          if (cancelled || !instance) return;
          const initial = valueRef.current || '';
          const current = instance.getData();
          if (initial === current) {
            lastEmittedRef.current = current;
            setReady(true);
            return;
          }
          applyingRef.current = true;
          instance.setData(initial, {
            callback() {
              applyingRef.current = false;
              if (cancelled || !instance) return;
              const html = instance.getData();
              lastEmittedRef.current = html;
              if (html !== valueRef.current) onChangeRef.current(html);
              setReady(true);
            },
          });
        });
      })
      .catch(() => {
        if (!cancelled) setError('Nao foi possivel carregar o editor.');
      });

    return () => {
      cancelled = true;
      const current = instance || editorRef.current;
      editorRef.current = null;
      instance = null;
      if (!current) return;
      try {
        current.destroy(true);
      } catch {
        /* instancia ja removida */
      }
    };
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || editor.status !== 'ready') return;
    if (value === lastEmittedRef.current) return;
    const current = editor.getData();
    if (value === current) {
      lastEmittedRef.current = value;
      return;
    }
    applyingRef.current = true;
    editor.setData(value || '', {
      callback() {
        applyingRef.current = false;
        const html = editor.getData();
        lastEmittedRef.current = html;
        if (html !== value) onChangeRef.current(html);
      },
    });
  }, [value]);

  return (
    <div className="contract-template-editor border border-gray-200 dark:border-gray-700 rounded-lg bg-white min-h-[420px]">
      {!ready && !error && (
        <div className="flex items-center justify-center min-h-[120px] text-sm text-gray-500">
          Carregando editor...
        </div>
      )}
      {error && <div className="p-4 text-sm text-red-600">{error}</div>}
      <textarea
        ref={textareaRef}
        id={`contract-template-${reactId}`}
        name={`contract-template-${reactId}`}
        defaultValue={value}
        aria-label="Modelo do documento"
        className="sr-only"
      />
    </div>
  );
});

export default ContractTemplateEditor;
