'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, Search } from 'lucide-react';

export type PlanSearchOption = {
  id: number | string;
  name: string;
  price?: number | string | null;
  download_mbps?: number | string | null;
  upload_mbps?: number | string | null;
};

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function priceTokens(price: number | string | null | undefined): string[] {
  const amount = Number(price);
  if (!Number.isFinite(amount)) return [];
  const fixed = amount.toFixed(2);
  return [fixed, fixed.replace('.', ','), String(amount)];
}

export function planSearchHaystack(plan: PlanSearchOption): string {
  const download = plan.download_mbps ?? '';
  const upload = plan.upload_mbps ?? '';
  const speed = download !== '' && upload !== '' ? `${download}/${upload}` : '';
  return normalize(
    [plan.name, download, upload, speed, ...priceTokens(plan.price)].filter((part) => part !== '').join(' '),
  );
}

export function planMatchesQuery(plan: PlanSearchOption, query: string): boolean {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const haystack = planSearchHaystack(plan);
  return tokens.every((token) => haystack.includes(token));
}

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function planOptionLabel(plan: PlanSearchOption): string {
  const name = String(plan.name || '').trim();
  const amount = Number(plan.price);
  const priceInName = /r\$\s*\d/i.test(name);
  const price = !priceInName && Number.isFinite(amount) && amount > 0 ? ` — ${money.format(amount)}` : '';
  const download = plan.download_mbps;
  const upload = plan.upload_mbps;
  const speed =
    download != null && download !== '' && upload != null && upload !== ''
      ? ` — ${download}/${upload} Mbps`
      : download != null && download !== ''
        ? ` — ${download} Mbps`
        : '';
  return `${name}${price}${speed}`;
}

type Props = {
  plans: PlanSearchOption[];
  value: string;
  onChange: (planId: string) => void;
  placeholder: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  className?: string;
  overlay?: boolean;
};

export default function PlanSearchSelect({
  plans,
  value,
  onChange,
  placeholder,
  disabled = false,
  required = false,
  id,
  className = '',
  overlay = true,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const selected = plans.find((plan) => String(plan.id) === String(value));
  const filtered = plans.filter((plan) => planMatchesQuery(plan, query));

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => searchRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const choose = (planId: string) => {
    onChange(planId);
    setOpen(false);
    setQuery('');
  };

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, Math.max(filtered.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const plan = filtered[activeIndex];
      if (plan) choose(String(plan.id));
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={open ? 'relative z-30' : 'relative'}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          if (disabled) return;
          setOpen((current) => !current);
          setQuery('');
        }}
        className={`${className} flex items-center justify-between gap-2 text-left disabled:cursor-not-allowed`}
      >
        <span className={`min-w-0 truncate ${selected ? '' : 'text-gray-500'}`}>
          {selected ? planOptionLabel(selected) : placeholder}
        </span>
        <ChevronDown size={16} className="shrink-0 text-gray-400" />
      </button>
      <input
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute h-px w-px opacity-0"
        value={value}
        required={required && !disabled}
        disabled={disabled}
        onChange={() => undefined}
        onInvalid={(event) => {
          event.preventDefault();
          setOpen(true);
        }}
      />
      {open && !disabled ? (
        <div className={`${overlay ? 'absolute z-30' : 'relative'} mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-800`}>
          <div className="flex items-center gap-2 border-b border-gray-200 px-3 py-2 dark:border-gray-700">
            <Search size={14} className="shrink-0 text-gray-400" />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={onSearchKeyDown}
              placeholder="Pesquisar plano"
              className="w-full bg-transparent text-sm focus:outline-none"
            />
          </div>
          <ul id={listId} role="listbox" className="max-h-52 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-sm text-gray-500">Nenhum plano encontrado.</li>
            ) : (
              filtered.map((plan, index) => {
                const planId = String(plan.id);
                const active = index === activeIndex;
                return (
                  <li key={planId}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={planId === String(value)}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => choose(planId)}
                      className={`w-full px-3 py-2 text-left text-sm ${
                        active ? 'bg-gray-100 dark:bg-gray-700' : ''
                      }`}
                    >
                      {planOptionLabel(plan)}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
