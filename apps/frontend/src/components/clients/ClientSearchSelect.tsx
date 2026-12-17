'use client';

import { useEffect, useRef, useState } from 'react';
import {
  IoChevronDownOutline,
  IoCloseOutline,
  IoSearchOutline,
  IoSyncOutline,
} from 'react-icons/io5';
import { getClients } from '@/lib/isp-api';
import { initials } from '@/lib/dashboard-utils';
import { formatCpfCnpj } from '@/lib/portal-utils';

export type ClientOption = {
  id: number;
  name: string;
  cpf_cnpj?: string | null;
  email?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  status?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_complement?: string | null;
  address_neighborhood?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  address_zip?: string | null;
};

type Props = {
  value: string;
  selectedLabel?: string;
  onSelect: (client: ClientOption | null) => void;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
};

function formatDoc(value?: string | null): string {
  if (!value) return '';
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11 || digits.length === 14) return formatCpfCnpj(digits);
  return value;
}

export default function ClientSearchSelect({
  value,
  selectedLabel = '',
  onSelect,
  disabled = false,
  required = false,
  placeholder = 'Buscar cliente por nome, CPF/CNPJ ou e-mail...',
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<ClientOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    if (!open || disabled) return;
    clearTimeout(debounceRef.current);
    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const params: Record<string, string | number> = { page: 1, limit: 25 };
        if (query.trim()) params.search = query.trim();
        const { data } = await getClients(params);
        const list: ClientOption[] = Array.isArray(data?.data) ? data.data : [];
        setOptions(list);
        setActiveIndex(0);
      } catch {
        setOptions([]);
      } finally {
        setLoading(false);
      }
    }, query.trim() ? 250 : 0);

    return () => clearTimeout(debounceRef.current);
  }, [open, query, disabled]);

  const handleChoose = (client: ClientOption) => {
    onSelect(client);
    setOpen(false);
    setQuery('');
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelect(null);
    setQuery('');
    setOpen(true);
    window.setTimeout(() => inputRef.current?.focus(), 10);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setOpen(true);
      return;
    }
    if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
      return;
    }
    if (e.key === 'ArrowDown' && options.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % options.length);
      return;
    }
    if (e.key === 'ArrowUp' && options.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      return;
    }
    if (e.key === 'Enter' && open && options[activeIndex]) {
      e.preventDefault();
      handleChoose(options[activeIndex]);
    }
  };

  const displayValue = open ? query : selectedLabel;

  return (
    <div ref={containerRef} className="relative">
      {/* Input oculto apenas para validação HTML5 required quando nada selecionado */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
        />
      )}

      <div className="relative flex items-center">
        <IoSearchOutline
          size={15}
          className="pointer-events-none absolute left-3.5 text-gray-400"
        />
        <input
          ref={inputRef}
          type="text"
          data-case="preserve"
          disabled={disabled}
          value={displayValue}
          placeholder={selectedLabel && open ? selectedLabel : placeholder}
          onFocus={() => {
            if (!disabled) setOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          spellCheck={false}
          className="w-full rounded-xl border border-black/[0.08] bg-white py-2.5 pl-9 pr-14 text-[13px] text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-black/25 disabled:cursor-not-allowed disabled:bg-[#F5F6F8] disabled:text-gray-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-white/35 dark:focus:border-white/25 dark:disabled:bg-white/[0.02]"
        />

        <div className="absolute right-2.5 flex items-center gap-1">
          {loading && open && (
            <IoSyncOutline size={14} className="animate-spin text-primary-ink" />
          )}
          {!disabled && value && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Limpar cliente selecionado"
              className="flex h-6 w-6 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-black/[0.05] hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <IoCloseOutline size={15} />
            </button>
          )}
          {!disabled && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => {
                setOpen((prev) => !prev);
                if (!open) window.setTimeout(() => inputRef.current?.focus(), 10);
              }}
              aria-label="Abrir lista de clientes"
              className="flex h-6 w-6 items-center justify-center rounded-full text-gray-400 transition-colors hover:text-gray-700 dark:hover:text-white"
            >
              <IoChevronDownOutline
                size={14}
                className={`transition-transform ${open ? 'rotate-180' : ''}`}
              />
            </button>
          )}
        </div>
      </div>

      {open && !disabled && (
        <div className="custom-scrollbar absolute left-0 right-0 top-full z-50 mt-1.5 max-h-64 overflow-y-auto rounded-2xl border border-black/10 bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-[#15171C]">
          {loading && options.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-gray-400">
              <IoSyncOutline size={15} className="animate-spin" />
              Buscando clientes...
            </div>
          ) : options.length === 0 ? (
            <div className="px-3 py-5 text-center text-xs text-gray-400 dark:text-white/40">
              {query.trim()
                ? `Nenhum cliente encontrado para "${query.trim()}"`
                : 'Nenhum cliente disponível'}
            </div>
          ) : (
            options.map((c, idx) => {
              const selected = String(c.id) === String(value);
              const highlighted = idx === activeIndex;
              const doc = formatDoc(c.cpf_cnpj);
              return (
                <button
                  key={c.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleChoose(c);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    highlighted
                      ? 'bg-[#F5F6F8] dark:bg-white/[0.08]'
                      : 'hover:bg-[#F9FAFB] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="provix-avatar-sm !h-7 !w-7 !text-[10px]">
                    {initials(c.name || '?')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-gray-900 dark:text-white">
                      {c.name}
                    </div>
                    <div className="truncate text-[10.5px] text-gray-400 tabular-nums dark:text-white/45">
                      ID #{c.id}
                      {doc ? ` · ${doc}` : ''}
                    </div>
                  </div>
                  {selected && (
                    <span className="h-2 w-2 flex-shrink-0 rounded-full bg-emerald-500" />
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
