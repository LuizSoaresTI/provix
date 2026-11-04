/** Login e senha PPPoE sempre em minusculas. Manter alinhado com apps/backend/src/common/utils/normalize-pppoe.util.ts */

export function normalizePppoeCredential(value: string): string {
  return value.toLocaleLowerCase('en-US');
}
