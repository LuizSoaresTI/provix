'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Search, X } from 'lucide-react';
import { globalSearch } from '@/lib/api';
import { formatCpfCnpj } from '@/lib/portal-utils';

type SearchResult = {
  client_id: number;
  client_name: string;
  phone?: string | null;
  cpf_cnpj?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_complement?: string | null;
  address_neighborhood?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  address_zip?: string | null;
  contract_id?: number | null;
  pppoe_username?: string | null;
  contract_status?: string | null;
  client_status?: string | null;
};

const loginColors: Record<string, string> = {
  active: '#16a34a',
  inactive: '#6b7280',
  suspended: '#F97316',
  cancelled: '#DC2626',
};

function formatAddress(result: SearchResult): string {
  const parts = [
    result.address_street,
    result.address_number,
    result.address_complement,
    result.address_neighborhood,
    result.address_city,
    result.address_state,
  ]
    .map((p) => (p || '').trim())
    .filter(Boolean);

  const zip = (result.address_zip || '').trim();
  if (zip) parts.push(`CEP: ${zip}`);

  return parts.join(', ');
}

function formatDoc(cpfCnpj?: string | null): string {
  if (!cpfCnpj) return '';
  const digits = cpfCnpj.replace(/\D/g, '');
  if (!digits) return cpfCnpj;
  return formatCpfCnpj(digits);
}

export function GlobalSearch() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearch = useCallback((value: string) => {
    setQuery(value);
    clearTimeout(debounceRef.current);

    const trimmed = value.trim().replace(/^#+/, '');
    const isNumeric = /^\d+$/.test(trimmed);
    const tooShort = isNumeric ? trimmed.length < 1 : trimmed.length < 2;

    if (tooShort) {
      setResults([]);
      setOpen(false);
      return;
    }

    setLoading(true);
    setOpen(true);

    debounceRef.current = setTimeout(async () => {
      try {
        const { data } = await globalSearch(value.trim());
        setResults(data || []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);
  }, []);

  const handleSelect = (result: SearchResult) => {
    router.push(`/clientes/${result.client_id}`);
    setQuery('');
    setResults([]);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
      inputRef.current?.blur();
    }
  };

  return (
    <div ref={containerRef} data-tour="busca" style={{ position: 'relative', margin: '8px 10px', zIndex: 100 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          background: 'rgba(255,255,255,0.06)',
          border: `0.5px solid ${open ? 'rgba(249,115,22,0.5)' : 'rgba(255,255,255,0.1)'}`,
          borderRadius: '8px',
          padding: '8px 10px',
          transition: 'border-color 0.2s',
        }}
      >
        <Search size={14} style={{ color: 'rgba(255,255,255,0.35)', flexShrink: 0 }} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          name="global-search"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => handleSearch(e.target.value)}
          onFocus={() => {
            const t = query.trim().replace(/^#+/, '');
            const ok = /^\d+$/.test(t) ? t.length >= 1 : t.length >= 2;
            if (ok) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Contrato, CPF, nome, login..."
          style={{
            background: 'none',
            border: 'none',
            outline: 'none',
            color: '#fff',
            fontSize: '13px',
            width: '100%',
          }}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setOpen(false);
            }}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'rgba(255,255,255,0.3)',
              padding: 0,
              lineHeight: 1,
            }}
            aria-label="Limpar busca"
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </div>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 'calc(100% + 8px)',
            width: '600px',
            maxWidth: 'calc(100vw - 280px)',
            background: '#1a1d24',
            border: '0.5px solid rgba(255,255,255,0.12)',
            borderRadius: '10px',
            overflow: 'hidden',
            boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
            zIndex: 9999,
          }}
        >
          {loading && (
            <div
              style={{
                padding: '12px 14px',
                color: 'rgba(255,255,255,0.4)',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              Buscando...
            </div>
          )}

          {!loading && results.length === 0 && (
            <div style={{ padding: '12px 14px', color: 'rgba(255,255,255,0.4)', fontSize: '12px' }}>
              Nenhum resultado para &quot;{query}&quot;
            </div>
          )}

          {!loading &&
            results.map((result, index) => {
              const doc = formatDoc(result.cpf_cnpj);
              const login = result.pppoe_username || '';
              const address = formatAddress(result);
              const loginColor = loginColors[result.contract_status || ''] || '#fff';

              return (
                <button
                  key={result.client_id}
                  type="button"
                  onClick={() => handleSelect(result)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    background: 'none',
                    border: 'none',
                    borderBottom:
                      index < results.length - 1 ? '0.5px solid rgba(255,255,255,0.06)' : 'none',
                    padding: '10px 14px',
                    cursor: 'pointer',
                    display: 'block',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(249,115,22,0.08)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'none';
                  }}
                >
                  <div
                    style={{
                      color: '#fff',
                      fontSize: '13px',
                      fontWeight: 600,
                      lineHeight: 1.35,
                      wordBreak: 'break-word',
                    }}
                  >
                    {result.client_name}
                    {doc ? ` - ${doc}` : ''}
                    {` - Cliente ID:${result.client_id}`}
                    {result.client_status === 'cancelled' ? ' - Cancelado' : ''}
                    {login ? (
                      <>
                        {' - Login: '}
                        <span style={{ color: loginColor }}>{login}</span>
                      </>
                    ) : null}
                    {result.contract_id != null ? ` Contrato ID: ${result.contract_id}` : ''}
                    {login ? ` - Login: ${login}` : ''}
                  </div>

                  {address && (
                    <div
                      style={{
                        marginTop: '2px',
                        fontSize: '10px',
                        color: 'rgba(255,255,255,0.4)',
                        lineHeight: 1.3,
                      }}
                    >
                      {address}
                    </div>
                  )}
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}
