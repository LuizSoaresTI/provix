/**
 * Campo livre do codigo de barras Sicredi (banco 748).
 * Fonte: CNAB 400 Cobranca, secoes 10.2 e 10.3.
 * https://developers.sicredi.com.br/public/docs/getting-started-cnabs-400-billing.md
 *
 * Posicoes 1-based do codigo de 44 digitos:
 * 20 tipo de cobranca, 21 carteira, 22-30 nosso numero (9),
 * 31-34 cooperativa, 35-36 posto, 37-41 beneficiario,
 * 42 indicador de valor, 43 filler, 44 DV do campo livre.
 */
export function extrairNossoNumeroDoCodigoBarras(codigoBarras: string): string {
  const codigo = String(codigoBarras || '').trim();
  if (!/^\d{44}$/.test(codigo)) {
    throw new Error('Codigo de barras Sicredi deve ter 44 digitos');
  }
  if (!codigo.startsWith('748')) {
    throw new Error('Codigo de barras nao pertence ao banco Sicredi (748)');
  }
  return codigo.slice(21, 30);
}
