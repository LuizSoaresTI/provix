/** Base da aplicacao web (sem /api), derivada de API_BASE_URL do projeto. */
export function messagingAppBaseUrl(): string {
  return (process.env.API_BASE_URL || 'https://app.provixisp.com.br/api')
    .replace(/\/$/, '')
    .replace(/\/api$/, '');
}

/** Link que o cliente abre para ver a cobranca. Cai na central quando a fatura ainda nao tem boleto_link. */
export function messagingChargeLink(
  slug: string,
  boletoLink: string | null | undefined,
): string {
  const resolved = resolvePublicAssetUrl(boletoLink);
  if (resolved) return resolved;
  return `${messagingAppBaseUrl()}/${slug}/central/faturas`;
}

/** Converte caminho relativo (/uploads/...) em URL absoluta HTTPS. */
export function resolvePublicAssetUrl(value: string | null | undefined): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw) || raw.startsWith('data:')) {
    return raw;
  }
  if (raw.startsWith('/')) {
    return `${messagingAppBaseUrl()}${raw}`;
  }
  return raw;
}

/**
 * Evolution sendMedia aceita apenas URL http(s) ou base64 PURO.
 * Prefixo data:application/...;base64, causa: "Owned media must be a url or base64".
 */
export function toEvolutionCompatibleMedia(value: string | null | undefined): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';

  const dataUri = /^data:[^;]+;base64,(.+)$/is.exec(raw);
  if (dataUri?.[1]) {
    return dataUri[1].replace(/\s/g, '');
  }

  return raw;
}

/** URL amigavel para template SMS/WhatsApp (evita base64 enorme no texto). */
export function boletoPdfLabelForTemplate(pdf: string | null | undefined): string {
  const raw = String(pdf ?? '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('data:application/pdf')) return 'PDF do boleto em anexo';
  // Base64 puro (Evolution) — nao colocar no texto da mensagem
  if (raw.length > 200 && !raw.includes('://') && !/\s/.test(raw)) {
    return 'PDF do boleto em anexo';
  }
  return raw.length > 120 ? `${raw.slice(0, 117)}...` : raw;
}
