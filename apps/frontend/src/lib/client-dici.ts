export type PersonType = '' | 'pf' | 'pj' | 'uso_proprio';
export type AddressZone = '' | 'urbana' | 'rural';

export function isPessoaJuridica(personType: string, cpfCnpj: string): boolean {
  if (personType === 'pj') return true;
  return cpfCnpj.replace(/\D/g, '').length === 14;
}

export function inferPersonTypeFromDocument(cpfCnpj: string): 'pf' | 'pj' | '' {
  const digits = cpfCnpj.replace(/\D/g, '');
  if (digits.length === 11) return 'pf';
  if (digits.length === 14) return 'pj';
  return '';
}

/** CEP da tela: no maximo 8 numeros, exibido como 00000-000. */
export function formatCepInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function fieldsFromViaCep(data: Record<string, unknown>) {
  return {
    addressStreet: String(data.logradouro || ''),
    addressNeighborhood: String(data.bairro || ''),
    addressCity: String(data.localidade || ''),
    addressState: String(data.uf || ''),
    addressIbgeCode: data.ibge ? String(data.ibge) : '',
  };
}

export const PERSON_TYPE_OPTIONS = [
  { value: 'pf', label: 'Pessoa Fisica' },
  { value: 'pj', label: 'Pessoa Juridica' },
  { value: 'uso_proprio', label: 'Uso proprio' },
] as const;

export const ADDRESS_ZONE_OPTIONS = [
  { value: 'urbana', label: 'Urbana' },
  { value: 'rural', label: 'Rural' },
] as const;
