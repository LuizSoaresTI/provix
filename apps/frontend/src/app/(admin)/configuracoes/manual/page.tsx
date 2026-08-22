'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { BookOpen, List, Printer } from 'lucide-react';
import {
  OPERATION_MANUAL,
  OPERATION_MANUAL_TOC,
} from '@/data/operation-manual';

function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function headingText(children: ReactNode): string {
  if (typeof children === 'string') return children;
  if (Array.isArray(children)) return children.map(headingText).join('');
  if (children && typeof children === 'object' && 'props' in (children as object)) {
    return headingText((children as { props: { children?: ReactNode } }).props.children);
  }
  return String(children ?? '');
}

export default function OperationManualPage() {
  const toc = useMemo(() => OPERATION_MANUAL_TOC, []);
  const [activeId, setActiveId] = useState(toc[0]?.id ?? '');

  useEffect(() => {
    const ids = toc.flatMap((item) => [
      item.id,
      ...(item.children?.map((c) => c.id) ?? []),
    ]);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => !!el);

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) {
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: '-20% 0px -65% 0px', threshold: [0, 1] },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [toc]);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActiveId(id);
  };

  const markdownComponents = {
    h2: ({ children }: { children?: ReactNode }) => {
      const text = headingText(children);
      const id = slugify(text);
      return (
        <h2 id={id} className="scroll-mt-24">
          {children}
        </h2>
      );
    },
    h3: ({ children }: { children?: ReactNode }) => {
      const text = headingText(children);
      const id = slugify(text);
      return (
        <h3 id={id} className="scroll-mt-24">
          {children}
        </h3>
      );
    },
  };

  return (
    <div className="mx-auto max-w-[1200px] px-1 py-2 sm:px-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <BookOpen size={22} className="text-[#F97316] flex-shrink-0" aria-hidden="true" />
          <div>
            <h1 className="m-0 text-lg font-medium text-gray-900 dark:text-gray-100">
              Manual de Operacao
            </h1>
            <p className="m-0 text-xs text-gray-400">
              Guia completo de uso do Provix v1.2.0
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-[#111111] dark:text-gray-200 dark:hover:bg-[#1a1a1a] print:hidden"
        >
          <Printer size={14} aria-hidden="true" />
          Imprimir
        </button>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
        <nav
          aria-label="Topicos do manual"
          className="print:hidden w-full shrink-0 provix-card lg:sticky lg:top-4 lg:max-h-[calc(100vh-6rem)] lg:w-[260px] lg:overflow-y-auto"
        >
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-gray-100">
            <List size={16} className="text-[#F97316]" aria-hidden="true" />
            Topicos
          </div>
          <ul className="m-0 list-none space-y-1 p-0">
            {toc.map((item) => {
              const isActive =
                activeId === item.id ||
                item.children?.some((c) => c.id === activeId);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => scrollTo(item.id)}
                    className={`w-full rounded-md px-2.5 py-1.5 text-left text-xs leading-snug transition-colors ${
                      activeId === item.id
                        ? 'bg-[#DC2626]/10 font-medium text-[#DC2626] dark:bg-[#DC2626]/20'
                        : isActive
                          ? 'text-gray-800 dark:text-gray-100'
                          : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-100'
                    }`}
                  >
                    {item.label}
                  </button>
                  {item.children && item.children.length > 0 && (
                    <ul className="m-0 mt-0.5 list-none space-y-0.5 border-l border-gray-200 pl-2 dark:border-gray-700">
                      {item.children.map((child) => (
                        <li key={child.id}>
                          <button
                            type="button"
                            onClick={() => scrollTo(child.id)}
                            className={`w-full rounded-md px-2 py-1 text-left text-[11px] leading-snug transition-colors ${
                              activeId === child.id
                                ? 'bg-[#F97316]/10 font-medium text-[#F97316]'
                                : 'text-gray-500 hover:bg-gray-50 hover:text-gray-800 dark:text-gray-500 dark:hover:bg-white/5 dark:hover:text-gray-200'
                            }`}
                          >
                            {child.label}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="markdown-content min-w-0 flex-1 provix-card sm:p-8">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
            {OPERATION_MANUAL}
          </ReactMarkdown>
        </div>
      </div>
    </div>
  );
}
