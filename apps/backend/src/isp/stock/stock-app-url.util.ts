/** Base da aplicacao web (sem /api), derivada de API_BASE_URL do projeto. */
export function appBaseUrl(): string {
  return (process.env.API_BASE_URL || 'https://app.provixisp.com.br/api')
    .replace(/\/$/, '')
    .replace(/\/api$/, '');
}

export function stockItemPublicUrl(tombamentoCode: string): string {
  return `${appBaseUrl()}/e/${encodeURIComponent(tombamentoCode)}`;
}
