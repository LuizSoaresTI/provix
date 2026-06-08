'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Phone, Search, User, X } from 'lucide-react';
import { globalSearch } from '@/lib/api';

type SearchResult = {
  client_id: number;
  client_name: string;
  phone?: string | null;
  cpf_cnpj?: string | null;
  contract_id?: number | null;
  pppoe_username?: string | null;
  contract_status?: string | null;
  plan_name?: string | null;
};

const statusColors: Record<string, string> = {
  active: '#16a34a',
  inactive: '#6b7280',
  suspended: '#F97316',
  cancelled: '#DC2626',
};

const statusLabels: Record<string, string> = {
  active: 'Ativo',
  inactive: 'Inativo',
  suspended: 'Suspenso',
  cancelled: 'Cancelado',
};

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

    if (value.trim().length < 2) {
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
    <div ref={containerRef} style={{ position: 'relative', margin: '8px 10px', zIndex: 100 }}>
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
          type="text"
          value={query}
          onChange={(e) => handleSearch(e.target.value)}
          onFocus={() => query.length >= 2 && setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="Pesquisar..."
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
            width: '300px',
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
            results.map((result, index) => (
              <button
                key={`${result.client_id}-${result.contract_id ?? index}`}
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
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '3px',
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
                    fontWeight: 500,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <User size={12} style={{ color: '#F97316', flexShrink: 0 }} aria-hidden="true" />
                  {result.client_name}
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '11px',
                    color: 'rgba(255,255,255,0.4)',
                    flexWrap: 'wrap',
                  }}
                >
                  {result.contract_id != null && (
                    <span style={{ color: '#F97316' }}>#{result.contract_id}</span>
                  )}
                  {result.pppoe_username && (
                    <span style={{ fontFamily: 'monospace' }}>{result.pppoe_username}</span>
                  )}
                  {result.plan_name && <span>{result.plan_name}</span>}
                  {result.contract_status && (
                    <span
                      style={{
                        color: statusColors[result.contract_status] || '#6b7280',
                        fontSize: '10px',
                      }}
                    >
                      {statusLabels[result.contract_status] || result.contract_status}
                    </span>
                  )}
                </div>

                {result.phone && (
                  <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.3)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Phone size={10} aria-hidden="true" />
                    {result.phone}
                  </div>
                )}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
