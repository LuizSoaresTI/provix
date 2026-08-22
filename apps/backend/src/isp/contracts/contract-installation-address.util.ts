export type ResolvedAddressSource = 'contract' | 'legacy' | 'client';

export type ResolvedInstallationAddress = {
  street: string | null;
  number: string | null;
  complement: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  ibgeCode: string | null;
  zone: string | null;
  zip: string | null;
  lat: string | null;
  lng: string | null;
  freeText: string | null;
  source: ResolvedAddressSource;
};

function trimOrNull(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s ? s : null;
}

function isSameAsClient(value: unknown): boolean {
  if (value === false || value === 0 || value === '0') return false;
  if (typeof value === 'string' && value.trim().toLowerCase() === 'false') return false;
  return true;
}

function fromStructured(
  street: unknown,
  number: unknown,
  complement: unknown,
  neighborhood: unknown,
  city: unknown,
  state: unknown,
  ibgeCode: unknown,
  zone: unknown,
  zip: unknown,
  lat: unknown,
  lng: unknown,
  source: ResolvedAddressSource,
): ResolvedInstallationAddress {
  return {
    street: trimOrNull(street),
    number: trimOrNull(number),
    complement: trimOrNull(complement),
    neighborhood: trimOrNull(neighborhood),
    city: trimOrNull(city),
    state: trimOrNull(state),
    ibgeCode: trimOrNull(ibgeCode),
    zone: trimOrNull(zone),
    zip: trimOrNull(zip),
    lat: trimOrNull(lat),
    lng: trimOrNull(lng),
    freeText: null,
    source,
  };
}

/**
 * Prioridade:
 * 1. install_address_* estruturado do contrato, se same_as_client=0 e houver rua
 * 2. installation_address texto livre legado
 * 3. endereco estruturado do cliente
 */
export function resolveContractInstallationAddress(
  contract: Record<string, unknown> | null | undefined,
  client?: Record<string, unknown> | null,
): ResolvedInstallationAddress {
  const c = contract || {};
  const cl = client || {};

  if (!isSameAsClient(c.install_address_same_as_client) && trimOrNull(c.install_address_street)) {
    return fromStructured(
      c.install_address_street,
      c.install_address_number,
      c.install_address_complement,
      c.install_address_neighborhood,
      c.install_address_city,
      c.install_address_state,
      c.install_address_ibge_code,
      c.install_address_zone,
      c.install_address_zip,
      c.install_address_lat,
      c.install_address_lng,
      'contract',
    );
  }

  const legacy = trimOrNull(c.installation_address);
  if (legacy) {
    return {
      street: null,
      number: null,
      complement: null,
      neighborhood: null,
      city: null,
      state: null,
      ibgeCode: null,
      zone: null,
      zip: null,
      lat: null,
      lng: null,
      freeText: legacy,
      source: 'legacy',
    };
  }

  return fromStructured(
    cl.address_street,
    cl.address_number,
    cl.address_complement,
    cl.address_neighborhood,
    cl.address_city,
    cl.address_state,
    cl.address_ibge_code,
    cl.address_zone,
    cl.address_zip,
    cl.address_lat,
    cl.address_lng,
    'client',
  );
}

export function formatResolvedAddress(addr: ResolvedInstallationAddress): string {
  if (addr.freeText) return addr.freeText;
  const line = [addr.street, addr.number, addr.complement, addr.neighborhood]
    .filter(Boolean)
    .join(', ');
  const city = [addr.city, addr.state].filter(Boolean).join('/');
  const parts = [line, city, addr.zip].filter(Boolean);
  return parts.join(' — ');
}

/** Ficha do contrato: "Rua, 123, Bairro, Cidade - UF" */
export function formatResolvedAddressFicha(addr: ResolvedInstallationAddress): string {
  if (addr.freeText) return addr.freeText;
  const parts = [addr.street, addr.number, addr.complement, addr.neighborhood, addr.city]
    .filter(Boolean);
  let line = parts.join(', ');
  if (addr.state) {
    line = line ? `${line} - ${addr.state}` : addr.state;
  }
  return line;
}

export function toServiceAddressVars(addr: ResolvedInstallationAddress): {
  SERVICO_ENDERECO: string;
  SERVICO_NUMERO: string;
  SERVICO_BAIRRO: string;
  SERVICO_CEP: string;
  SERVICO_CIDADE: string;
  SERVICO_UF: string;
  SERVICO_COMPLEMENTO: string;
} {
  if (addr.source === 'legacy') {
    return {
      SERVICO_ENDERECO: addr.freeText || '',
      SERVICO_NUMERO: '',
      SERVICO_BAIRRO: '',
      SERVICO_CEP: '',
      SERVICO_CIDADE: '',
      SERVICO_UF: '',
      SERVICO_COMPLEMENTO: '',
    };
  }
  return {
    SERVICO_ENDERECO: addr.street || '',
    SERVICO_NUMERO: addr.number || '',
    SERVICO_BAIRRO: addr.neighborhood || '',
    SERVICO_CEP: addr.zip || '',
    SERVICO_CIDADE: addr.city || '',
    SERVICO_UF: addr.state || '',
    SERVICO_COMPLEMENTO: addr.complement || '',
  };
}
