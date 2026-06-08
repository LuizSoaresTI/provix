'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createPortalApi } from '@/lib/portal-api';

export default function PortalNewTicketPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState<any>(null);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      setError('Preencha assunto e descricao');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const api = createPortalApi(slug);
      const { data } = await api.post(`/portal/${slug}/tickets`, {
        title: title.trim(),
        description: description.trim(),
      });
      setSuccess(data);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Erro ao abrir chamado');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div
        style={{
          background: '#fff',
          border: '0.5px solid #e5e7eb',
          borderRadius: '12px',
          padding: '24px',
          textAlign: 'center',
        }}
      >
        <h2 style={{ fontSize: '18px', fontWeight: 500, color: '#16a34a' }}>
          Chamado aberto com sucesso!
        </h2>
        <p style={{ marginTop: '8px', fontSize: '14px', color: '#374151' }}>
          Numero: #{success.number}
        </p>
        <p style={{ marginTop: '16px', fontSize: '13px', color: '#6b7280' }}>
          Nossa equipe entrara em contato em breve pelo telefone cadastrado.
        </p>
        <Link
          href={`/${slug}/central`}
          style={{
            display: 'inline-block',
            marginTop: '20px',
            background: '#F97316',
            color: '#fff',
            padding: '10px 20px',
            borderRadius: '8px',
            fontSize: '13px',
            fontWeight: 500,
            textDecoration: 'none',
          }}
        >
          Voltar ao inicio
        </Link>
      </div>
    );
  }

  return (
    <div
      style={{
        background: '#fff',
        border: '0.5px solid #e5e7eb',
        borderRadius: '12px',
        padding: '18px',
      }}
    >
      <div
        style={{
          color: '#111',
          fontSize: '13px',
          fontWeight: 500,
          marginBottom: '16px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <i className="ti ti-headset" style={{ color: '#F97316', fontSize: '16px' }} aria-hidden="true" />
        Novo Chamado
      </div>

      <Link
        href={`/${slug}/central/chamados`}
        style={{ fontSize: '12px', color: '#DC2626', marginBottom: '16px', display: 'inline-block' }}
      >
        Voltar
      </Link>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div>
          <label style={{ display: 'block', fontSize: '12px', color: '#6b7280', marginBottom: '6px' }}>
            Assunto *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            style={{
              width: '100%',
              border: '0.5px solid #e5e7eb',
              borderRadius: '8px',
              padding: '10px 12px',
              fontSize: '13px',
            }}
            required
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '12px', color: '#6b7280', marginBottom: '6px' }}>
            Descricao *
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={5}
            placeholder="Descreva o problema"
            style={{
              width: '100%',
              border: '0.5px solid #e5e7eb',
              borderRadius: '8px',
              padding: '10px 12px',
              fontSize: '13px',
              resize: 'vertical',
            }}
            required
          />
        </div>

        {error && (
          <p style={{ background: '#fef2f2', color: '#DC2626', fontSize: '12px', padding: '10px', borderRadius: '8px' }}>
            {error}
          </p>
        )}

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            type="button"
            onClick={() => router.push(`/${slug}/central/chamados`)}
            style={{
              flex: 1,
              border: '0.5px solid #e5e7eb',
              borderRadius: '8px',
              padding: '10px',
              fontSize: '13px',
              background: '#fff',
              cursor: 'pointer',
            }}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading}
            style={{
              flex: 1,
              background: '#F97316',
              color: '#fff',
              border: 'none',
              borderRadius: '8px',
              padding: '10px',
              fontSize: '13px',
              fontWeight: 500,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading && <Loader2 size={16} className="animate-spin" />}
            Enviar Chamado
          </button>
        </div>
      </form>
    </div>
  );
}
