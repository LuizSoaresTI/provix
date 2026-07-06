import { appBaseUrl } from '../../isp/stock/stock-app-url.util';

export function portalImpersonationExchangeUrl(slug: string, exchangeToken: string): string {
  const base = appBaseUrl();
  const token = encodeURIComponent(exchangeToken);
  return `${base}/${slug}/central/suporte-acesso?token=${token}`;
}
