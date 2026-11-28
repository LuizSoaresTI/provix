/** CPF/CNPJ — algoritmo da Receita Federal. Campo vazio e considerado ausente. */

export function digitsOnly(value: string | null | undefined): string {
  return String(value || '').replace(/\D/g, '');
}

export const CPF_CNPJ_INVALIDO_ALERTA =
  'CPF/CNPJ invalido. Corrija o documento para cadastrar o cliente.';

export function isValidCpf(value: string): boolean {
  const digits = digitsOnly(value);
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
  const calc = (base: number) => {
    let sum = 0;
    for (let i = 0; i < base; i++) sum += parseInt(digits[i], 10) * (base + 1 - i);
    const mod = (sum * 10) % 11;
    return mod === 10 ? 0 : mod;
  };
  return calc(9) === parseInt(digits[9], 10) && calc(10) === parseInt(digits[10], 10);
}

export function isValidCnpj(value: string): boolean {
  const digits = digitsOnly(value);
  if (!/^\d{14}$/.test(digits) || /^(\d)\1{13}$/.test(digits)) return false;
  const calc = (weights: number[]) => {
    const sum = weights.reduce((acc, w, i) => acc + parseInt(digits[i], 10) * w, 0);
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };
  return (
    calc([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === parseInt(digits[12], 10) &&
    calc([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === parseInt(digits[13], 10)
  );
}

export function isValidCpfCnpj(value: string | null | undefined): boolean {
  const digits = digitsOnly(value);
  if (digits.length === 11) return isValidCpf(digits);
  if (digits.length === 14) return isValidCnpj(digits);
  return false;
}

/** null se valido. Se required=true, vazio tambem e erro. */
export function cpfCnpjCadastroError(
  value: string | null | undefined,
  required = false,
): string | null {
  const digits = digitsOnly(value);
  if (!digits) {
    return required ? 'Informe um CPF ou CNPJ valido para cadastrar o cliente.' : null;
  }
  if (digits.length === 11) {
    return isValidCpf(digits) ? null : CPF_CNPJ_INVALIDO_ALERTA;
  }
  if (digits.length === 14) {
    return isValidCnpj(digits) ? null : CPF_CNPJ_INVALIDO_ALERTA;
  }
  return CPF_CNPJ_INVALIDO_ALERTA;
}
