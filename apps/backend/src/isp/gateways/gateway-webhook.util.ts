import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** Mesmo alfabeto de jwt.strategy.ts (hifen + underscore). */
export const PROVIDER_SLUG_RE = /^[a-z0-9_-]+$/i;

export function getApiBaseUrl(): string {
  return (process.env.API_BASE_URL || 'https://app.provixisp.com.br/api').replace(/\/$/, '');
}

export async function assertValidProviderSlug(
  dataSource: DataSource,
  slug: string,
): Promise<{ id: string; slug: string }> {
  const normalized = String(slug || '');
  if (!normalized || !PROVIDER_SLUG_RE.test(normalized)) {
    throw new BadRequestException('Provedor invalido');
  }

  const [provider] = await dataSource.query(
    `
    SELECT p.id, p.slug
    FROM \`provix_core\`.\`providers\` p
    WHERE p.slug = ? AND p.status IN ('active', 'trial')
    LIMIT 1
  `,
    [normalized],
  );

  if (!provider) {
    throw new BadRequestException('Provedor invalido');
  }

  return provider;
}

export async function validateWebhookAccount(
  dataSource: DataSource,
  slug: string,
  accountId: number,
  expectedGateway: string,
): Promise<void> {
  await assertValidProviderSlug(dataSource, slug);

  const [row] = await dataSource.query(
    `
    SELECT id, gateway
    FROM \`provix_isp_${slug}\`.gateway_configs
    WHERE id = ?
    LIMIT 1
  `,
    [accountId],
  );

  if (!row) {
    throw new BadRequestException(
      `Conta portadora ${accountId} nao encontrada para o provedor ${slug}`,
    );
  }

  if (row.gateway !== expectedGateway) {
    throw new BadRequestException(
      `Conta ${accountId} nao pertence ao gateway ${expectedGateway} (tipo atual: ${row.gateway})`,
    );
  }
}

export function buildAccountWebhookUrls(
  gateway: string,
  slug: string,
  accountId: number,
): Record<string, string> {
  const base = getApiBaseUrl();

  if (gateway === 'efi') {
    return {
      pix: `${base}/webhooks/efi/pix/${slug}/${accountId}`,
      boleto: `${base}/webhooks/efi/boleto/${slug}/${accountId}`,
    };
  }

  if (gateway === 'asaas') {
    return {
      payment: `${base}/webhooks/asaas/${slug}/${accountId}`,
    };
  }

  if (gateway === 'sicoob') {
    return {
      pix: `${base}/webhooks/sicoob/pix/${slug}/${accountId}`,
      boleto: `${base}/webhooks/sicoob/boleto/${slug}/${accountId}`,
    };
  }

  if (gateway === 'lytex') {
    return {
      payment: `${base}/webhooks/lytex/${slug}`,
    };
  }

  return {};
}

export function buildLegacyWebhookUrls(gateway: string, slug: string): Record<string, string> {
  const base = getApiBaseUrl();

  if (gateway === 'efi') {
    return {
      pix: `${base}/webhooks/efi/pix/${slug}`,
      boleto: `${base}/webhooks/efi/boleto/${slug}`,
    };
  }

  if (gateway === 'asaas') {
    return {
      payment: `${base}/webhooks/asaas/${slug}`,
    };
  }

  if (gateway === 'sicoob') {
    return {
      pix: `${base}/webhooks/sicoob/pix/${slug}`,
      boleto: `${base}/webhooks/sicoob/boleto/${slug}`,
    };
  }

  if (gateway === 'lytex') {
    return {
      payment: `${base}/webhooks/lytex/${slug}`,
    };
  }

  return {};
}
