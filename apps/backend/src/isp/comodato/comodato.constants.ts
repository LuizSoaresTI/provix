import { ComodatoContractType } from '../stock/comodato-template.entity';

export const COMODATO_CONTRACT_TYPES: ComodatoContractType[] = [
  'residencial',
  'residencial_comodato',
  'empresarial',
];

export function isComodatoContractType(
  value: string,
): value is ComodatoContractType {
  return (COMODATO_CONTRACT_TYPES as string[]).includes(value);
}
