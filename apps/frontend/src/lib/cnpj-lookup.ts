import { formatCepInput } from '@/lib/client-dici';

export type CnpjLookupResult = {
  razaoSocial?: string;
  inscricaoEstadual?: string;
  email?: string;
  phone?: string;
  addressZip?: string;
  addressStreet?: string;
  addressNumber?: string;
  addressComplement?: string;
  addressNeighborhood?: string;
  addressCity?: string;
  addressState?: string;
  addressIbgeCode?: string;
};

/**
 * Máscara inteligente progressiva:
 * - Até 11 dígitos: 000.000.000-00 (CPF)
 * - De 12 a 14 dígitos: 00.000.000/0000-00 (CNPJ)
 */
export function maskCpfCnpj(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 14);
  if (digits.length <= 11) {
    return digits
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1-$2');
  }
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

/**
 * Gera senha aleatória contendo apenas letras e números.
 */
export function generateAlphanumericPassword(length = 6): string {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = letters + digits;
  const chars: string[] = [
    letters[Math.floor(Math.random() * letters.length)],
    digits[Math.floor(Math.random() * digits.length)],
  ];
  while (chars.length < length) {
    chars.push(all[Math.floor(Math.random() * all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function formatBrPhone(ddd?: string | null, phone?: string | null): string {
  const digits = `${ddd || ''}${phone || ''}`.replace(/\D/g, '');
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return digits;
}

function pickInscricaoEstadual(estabelecimento: any): string {
  const list = Array.isArray(estabelecimento?.inscricoes_estaduais)
    ? estabelecimento.inscricoes_estaduais
    : [];
  if (list.length === 0) return '';

  const uf = String(estabelecimento?.estado?.sigla || '').toUpperCase();
  const preferred =
    list.find(
      (ie: any) =>
        ie?.ativo &&
        String(ie?.estado?.sigla || '').toUpperCase() === uf &&
        ie?.inscricao_estadual,
    ) ||
    list.find((ie: any) => ie?.ativo && ie?.inscricao_estadual) ||
    list.find((ie: any) => ie?.inscricao_estadual);

  return String(preferred?.inscricao_estadual || '').replace(/\D/g, '').slice(0, 14);
}

async function fetchFromCnpjWs(cnpj: string): Promise<CnpjLookupResult | null> {
  const res = await fetch(`https://publica.cnpj.ws/cnpj/${cnpj}`);
  if (!res.ok) return null;
  const data = await res.json();
  const est = data?.estabelecimento;
  if (!est) return null;

  const street = [est.tipo_logradouro, est.logradouro]
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .join(' ');

  return {
    razaoSocial: String(data.razao_social || est.nome_fantasia || '').trim(),
    inscricaoEstadual: pickInscricaoEstadual(est),
    email: String(est.email || '').trim().toLowerCase(),
    phone: formatBrPhone(est.ddd1, est.telefone1),
    addressZip: est.cep ? formatCepInput(String(est.cep)) : '',
    addressStreet: street,
    addressNumber: String(est.numero || '').trim(),
    addressComplement: String(est.complemento || '').trim(),
    addressNeighborhood: String(est.bairro || '').trim(),
    addressCity: String(est.cidade?.nome || '').trim(),
    addressState: String(est.estado?.sigla || '').trim().toUpperCase().slice(0, 2),
    addressIbgeCode: est.cidade?.ibge_id ? String(est.cidade.ibge_id) : '',
  };
}

async function fetchFromBrasilApi(cnpj: string): Promise<CnpjLookupResult | null> {
  const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`);
  if (!res.ok) return null;
  const data = await res.json();

  const street = [data.descricao_tipo_de_logradouro, data.logradouro]
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .join(' ');

  let ibge = data.codigo_municipio_ibge ? String(data.codigo_municipio_ibge) : '';
  const cepDigits = String(data.cep || '').replace(/\D/g, '');
  if (!ibge && cepDigits.length === 8) {
    try {
      const via = await fetch(`https://viacep.com.br/ws/${cepDigits}/json/`);
      const viaJson = await via.json();
      if (!viaJson?.erro && viaJson?.ibge) {
        ibge = String(viaJson.ibge);
      }
    } catch {
      // ignora fallback de IBGE
    }
  }

  return {
    razaoSocial: String(data.razao_social || data.nome_fantasia || '').trim(),
    inscricaoEstadual: '',
    email: String(data.email || '').trim().toLowerCase(),
    phone: formatBrPhone('', data.ddd_telefone_1),
    addressZip: cepDigits ? formatCepInput(cepDigits) : '',
    addressStreet: street,
    addressNumber: String(data.numero || '').trim(),
    addressComplement: String(data.complemento || '').trim(),
    addressNeighborhood: String(data.bairro || '').trim(),
    addressCity: String(data.municipio || '').trim(),
    addressState: String(data.uf || '').trim().toUpperCase().slice(0, 2),
    addressIbgeCode: ibge,
  };
}

/**
 * Consulta automática de CNPJ (tenta publica.cnpj.ws primeiro para trazer Inscrição Estadual,
 * com fallback automático para BrasilAPI caso haja rate-limit ou indisponibilidade).
 */
export async function lookupCnpj(rawCnpj: string): Promise<CnpjLookupResult | null> {
  const cnpj = rawCnpj.replace(/\D/g, '');
  if (cnpj.length !== 14) return null;

  try {
    const primary = await fetchFromCnpjWs(cnpj);
    if (primary) return primary;
  } catch {
    // segue para fallback
  }

  try {
    return await fetchFromBrasilApi(cnpj);
  } catch {
    return null;
  }
}
