'use client';

export type CarneCoverData = {
  client_name: string;
  client_document?: string;
  client_address?: string;
  client_number?: string;
  client_complement?: string;
  client_neighborhood?: string;
  client_city?: string;
  client_state?: string;
  client_zip?: string;
  plan_name: string;
  monthly_amount: number;
  due_day: number;
  months: number;
  total_value: number;
  first_due_date: string;
  last_due_date?: string;
  is_proportional?: boolean;
  provider_trade_name?: string;
  provider_name?: string;
  provider_cnpj?: string;
  provider_phone?: string;
  provider_email?: string;
  provider_address?: string;
  provider_website?: string;
  provider_logo?: string;
  fine_percent?: number;
  daily_interest_percent?: number;
};

const formatMoney = (v: number) =>
  `R$ ${parseFloat(String(v)).toFixed(2).replace('.', ',')}`;

const formatMonthYear = (d: string) => {
  if (!d) return '—';
  const date = new Date(d + 'T12:00:00');
  return date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
};

type Props = {
  data: CarneCoverData;
  forPrint?: boolean;
};

export function CarneCover({ data, forPrint = false }: Props) {
  const displayName = data.provider_trade_name || data.provider_name || 'Provedor';
  const logoUrl = data.provider_logo
    ? data.provider_logo.startsWith('http')
      ? data.provider_logo
      : `${typeof window !== 'undefined' ? window.location.origin : ''}${data.provider_logo}`
    : '';

  return (
    <div
      style={{
        fontFamily: 'Arial, sans-serif',
        padding: forPrint ? '32px' : '24px',
        maxWidth: '600px',
        color: '#111',
        background: '#fff',
      }}
    >
      {logoUrl && (
        <img
          src={logoUrl}
          alt="Logo"
          style={{ height: '60px', marginBottom: '16px', objectFit: 'contain' }}
        />
      )}
      <div style={{ fontSize: '18px', fontWeight: 'bold', color: '#DC2626' }}>{displayName}</div>
      <div style={{ fontSize: '12px', color: '#555', marginBottom: '24px', lineHeight: 1.45 }}>
        {data.provider_cnpj && <div>CNPJ: {data.provider_cnpj}</div>}
        {data.provider_phone && <div>Tel: {data.provider_phone}</div>}
        {data.provider_email && <div>{data.provider_email}</div>}
        {data.provider_address && <div>{data.provider_address}</div>}
        {data.provider_website && <div>{data.provider_website}</div>}
      </div>

      <div
        style={{
          fontSize: '16px',
          fontWeight: 'bold',
          textAlign: 'center',
          borderTop: '2px solid #DC2626',
          borderBottom: '2px solid #DC2626',
          padding: '12px 0',
          marginBottom: '24px',
          letterSpacing: '2px',
        }}
      >
        CARNE DE PAGAMENTO
      </div>

      <div style={{ marginBottom: '24px' }}>
        {[
          ['Cliente', data.client_name],
          ['CPF/CNPJ', data.client_document],
          ['Endereco', data.client_address
            ? [data.client_address, data.client_number, data.client_complement].filter(Boolean).join(', ')
            : ''],
          ['Bairro', data.client_neighborhood],
          ['Cidade/UF', data.client_city ? `${data.client_city} - ${data.client_state || ''}` : ''],
          ['CEP', data.client_zip],
        ].map(([label, value]) => (
          <div
            key={label}
            style={{
              display: 'flex',
              gap: '8px',
              borderBottom: '0.5px solid #eee',
              padding: '6px 0',
              fontSize: '13px',
            }}
          >
            <span style={{ color: '#555', width: '100px' }}>{label}:</span>
            <span style={{ fontWeight: 500 }}>{value || '—'}</span>
          </div>
        ))}
      </div>

      <div
        style={{
          background: '#f8f9fa',
          borderRadius: '8px',
          padding: '16px',
          marginBottom: '24px',
        }}
      >
        {[
          ['Plano', data.plan_name],
          ['Valor mensal', formatMoney(data.monthly_amount)],
          ['Vencimento', `Todo dia ${data.due_day}`],
          ['Total de parcelas', `${data.months} parcelas`],
          [
            'Periodo',
            data.last_due_date
              ? `${formatMonthYear(data.first_due_date)} a ${formatMonthYear(data.last_due_date)}`
              : formatMonthYear(data.first_due_date),
          ],
          ['Valor total', formatMoney(data.total_value)],
        ].map(([label, value]) => (
          <div
            key={label}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              borderBottom: '0.5px solid #e5e7eb',
              padding: '6px 0',
              fontSize: '13px',
            }}
          >
            <span style={{ color: '#555' }}>{label}</span>
            <span style={{ fontWeight: 500 }}>{value}</span>
          </div>
        ))}
      </div>

      <div style={{ fontSize: '12px', color: '#555', textAlign: 'center' }}>
        {data.is_proportional && (
          <div style={{ color: '#ca8a04', marginBottom: '8px' }}>
            * Primeira parcela proporcional ao periodo de ativacao
          </div>
        )}
        Emitido em: {new Date().toLocaleDateString('pt-BR')}
      </div>
    </div>
  );
}
