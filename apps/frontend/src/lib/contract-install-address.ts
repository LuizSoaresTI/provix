import { fieldsFromViaCep, type AddressZone } from '@/lib/client-dici';

export type InstallAddressForm = {
  sameAsClient: boolean;
  zip: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  ibgeCode: string;
  zone: AddressZone;
  lat: string;
  lng: string;
};

export const emptyInstallAddressForm = (): InstallAddressForm => ({
  sameAsClient: true,
  zip: '',
  street: '',
  number: '',
  complement: '',
  neighborhood: '',
  city: '',
  state: '',
  ibgeCode: '',
  zone: '',
  lat: '',
  lng: '',
});

function isSameAsClientFlag(value: unknown): boolean {
  if (value === false || value === 0 || value === '0') return false;
  if (typeof value === 'string' && value.trim().toLowerCase() === 'false') return false;
  return true;
}

export function installAddressFormFromContract(contract: Record<string, unknown> | null | undefined): InstallAddressForm {
  const c = contract || {};
  return {
    sameAsClient: isSameAsClientFlag(c.install_address_same_as_client),
    zip: String(c.install_address_zip || ''),
    street: String(c.install_address_street || ''),
    number: String(c.install_address_number || ''),
    complement: String(c.install_address_complement || ''),
    neighborhood: String(c.install_address_neighborhood || ''),
    city: String(c.install_address_city || ''),
    state: String(c.install_address_state || ''),
    ibgeCode: String(c.install_address_ibge_code || ''),
    zone: (c.install_address_zone === 'urbana' || c.install_address_zone === 'rural'
      ? c.install_address_zone
      : '') as AddressZone,
    lat: c.install_address_lat != null && c.install_address_lat !== '' ? String(c.install_address_lat) : '',
    lng: c.install_address_lng != null && c.install_address_lng !== '' ? String(c.install_address_lng) : '',
  };
}

function trimOrUndef(value: string): string | undefined {
  const s = value.trim();
  return s ? s : undefined;
}

function optionalNumber(value: string): number | undefined {
  const s = value.trim().replace(',', '.');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

export function installAddressToCreatePayload(form: InstallAddressForm): Record<string, unknown> {
  if (form.sameAsClient) return {};
  return {
    installAddressSameAsClient: false,
    installAddressStreet: trimOrUndef(form.street),
    installAddressNumber: trimOrUndef(form.number),
    installAddressComplement: trimOrUndef(form.complement),
    installAddressNeighborhood: trimOrUndef(form.neighborhood),
    installAddressCity: trimOrUndef(form.city),
    installAddressState: trimOrUndef(form.state),
    installAddressIbgeCode: trimOrUndef(form.ibgeCode),
    installAddressZone: form.zone || undefined,
    installAddressZip: trimOrUndef(form.zip),
    installAddressLat: optionalNumber(form.lat),
    installAddressLng: optionalNumber(form.lng),
  };
}

export function installAddressToUpdatePayload(form: InstallAddressForm): Record<string, unknown> {
  if (form.sameAsClient) {
    return { installAddressSameAsClient: true };
  }
  return {
    installAddressSameAsClient: false,
    installAddressStreet: form.street.trim() || null,
    installAddressNumber: form.number.trim() || null,
    installAddressComplement: form.complement.trim() || null,
    installAddressNeighborhood: form.neighborhood.trim() || null,
    installAddressCity: form.city.trim() || null,
    installAddressState: form.state.trim() || null,
    installAddressIbgeCode: form.ibgeCode.trim() || null,
    installAddressZone: form.zone || null,
    installAddressZip: form.zip.trim() || null,
    installAddressLat: optionalNumber(form.lat) ?? null,
    installAddressLng: optionalNumber(form.lng) ?? null,
  };
}

export function validateInstallAddressForm(form: InstallAddressForm): string | null {
  if (form.sameAsClient) return null;
  if (!form.street.trim()) return 'Informe a rua do endereco de instalacao.';
  const zipDigits = form.zip.replace(/\D/g, '');
  if (form.zip.trim() && zipDigits.length !== 8) return 'CEP de instalacao invalido.';
  const lat = form.lat.trim();
  const lng = form.lng.trim();
  if (lat && !Number.isFinite(Number(lat.replace(',', '.')))) return 'Latitude invalida.';
  if (lng && !Number.isFinite(Number(lng.replace(',', '.')))) return 'Longitude invalida.';
  return null;
}

export async function lookupViaCep(zip: string): Promise<Partial<InstallAddressForm> | null> {
  const cep = zip.replace(/\D/g, '');
  if (cep.length !== 8) return null;
  const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
  const d = await r.json();
  if (d?.erro) return null;
  const mapped = fieldsFromViaCep(d);
  return {
    zip: cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : zip,
    street: mapped.addressStreet,
    neighborhood: mapped.addressNeighborhood,
    city: mapped.addressCity,
    state: mapped.addressState,
    ibgeCode: mapped.addressIbgeCode,
  };
}

function textOrEmpty(value: unknown): string {
  return value != null ? String(value).trim() : '';
}

export function formatContractInstallAddress(contract: Record<string, unknown> | null | undefined): {
  sameAsClient: boolean;
  line: string;
  source: 'contract' | 'legacy' | 'client';
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  zip: string;
  freeText: string;
} {
  const empty = {
    street: '',
    number: '',
    complement: '',
    neighborhood: '',
    city: '',
    state: '',
    zip: '',
    freeText: '',
  };
  const c = contract || {};
  const resolved = c.installation_address_resolved as
    | {
        formatted?: string | null;
        street?: string | null;
        number?: string | null;
        complement?: string | null;
        neighborhood?: string | null;
        city?: string | null;
        state?: string | null;
        zip?: string | null;
        freeText?: string | null;
        source?: 'contract' | 'legacy' | 'client';
        same_as_client?: boolean;
      }
    | undefined;

  if (resolved) {
    const source = resolved.source || (resolved.same_as_client ? 'client' : 'contract');
    const fields = {
      street: textOrEmpty(resolved.street),
      number: textOrEmpty(resolved.number),
      complement: textOrEmpty(resolved.complement),
      neighborhood: textOrEmpty(resolved.neighborhood),
      city: textOrEmpty(resolved.city),
      state: textOrEmpty(resolved.state),
      zip: textOrEmpty(resolved.zip),
      freeText: textOrEmpty(resolved.freeText),
    };
    const fallback =
      source === 'client' ? 'Endereco do cliente nao cadastrado' : 'Endereco de instalacao nao informado';
    return {
      sameAsClient: source === 'client',
      source,
      line: textOrEmpty(resolved.formatted) || fields.freeText || fallback,
      ...fields,
    };
  }

  const sameAsClient = isSameAsClientFlag(c.install_address_same_as_client);
  if (!sameAsClient && String(c.install_address_street || '').trim()) {
    const line = [
      c.install_address_street,
      c.install_address_number,
      c.install_address_complement,
      c.install_address_neighborhood,
    ]
      .map((p) => (p != null ? String(p).trim() : ''))
      .filter(Boolean)
      .join(', ');
    const city = [c.install_address_city, c.install_address_state].filter(Boolean).join('/');
    const zip = c.install_address_zip ? String(c.install_address_zip) : '';
    return {
      sameAsClient: false,
      source: 'contract',
      line: [line, city, zip].filter(Boolean).join(' — '),
      street: textOrEmpty(c.install_address_street),
      number: textOrEmpty(c.install_address_number),
      complement: textOrEmpty(c.install_address_complement),
      neighborhood: textOrEmpty(c.install_address_neighborhood),
      city: textOrEmpty(c.install_address_city),
      state: textOrEmpty(c.install_address_state),
      zip: textOrEmpty(c.install_address_zip),
      freeText: '',
    };
  }
  const legacy = String(c.installation_address || '').trim();
  if (legacy) {
    return { ...empty, sameAsClient: false, source: 'legacy', line: legacy, freeText: legacy };
  }
  return {
    ...empty,
    sameAsClient: true,
    source: 'client',
    line: 'Endereco do cliente nao cadastrado',
  };
}
