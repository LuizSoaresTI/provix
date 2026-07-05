import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';

export const MULTI_ACTIVE_ACCOUNT_BLOCK_MESSAGE =
  'Existem multiplas contas ativas do tipo {tipo} para este provedor. A geracao de cobranca fica bloqueada nesse cenario ate o roteamento de webhook por conta estar disponivel. Desative uma das contas em Portadores antes de continuar.';

export type GatewayChargeType = 'efi' | 'asaas' | 'sicoob' | 'internal';

export interface ResolvedPaymentAccount {
  accountId: number;
  gateway: GatewayChargeType;
}

export function formatMultiActiveAccountError(gatewayType: string): string {
  return MULTI_ACTIVE_ACCOUNT_BLOCK_MESSAGE.replace('{tipo}', gatewayType);
}

export async function assertSingleActiveAccountOrThrow(
  dataSource: DataSource,
  slug: string,
  gatewayType: string,
): Promise<void> {
  if (gatewayType === 'internal') return;

  const schema = `provix_isp_${slug}`;
  const [row] = await dataSource.query(
    `
    SELECT COUNT(*) AS total
    FROM \`${schema}\`.gateway_configs
    WHERE gateway = ? AND active = 1
  `,
    [gatewayType],
  );

  if (Number(row?.total ?? 0) > 1) {
    throw new BadRequestException(formatMultiActiveAccountError(gatewayType));
  }
}

export async function loadGatewayAccountById(
  dataSource: DataSource,
  slug: string,
  accountId: number,
): Promise<{ id: number; gateway: string; active: number }> {
  const schema = `provix_isp_${slug}`;
  const [account] = await dataSource.query(
    `
    SELECT id, gateway, active
    FROM \`${schema}\`.gateway_configs
    WHERE id = ?
    LIMIT 1
  `,
    [accountId],
  );

  if (!account) {
    throw new BadRequestException('Conta portadora nao encontrada para este provedor');
  }

  return account;
}

export async function loadDefaultGatewayAccount(
  dataSource: DataSource,
  slug: string,
  gatewayType: string,
): Promise<{ id: number; gateway: string; active: number } | null> {
  const schema = `provix_isp_${slug}`;
  const [account] = await dataSource.query(
    `
    SELECT id, gateway, active
    FROM \`${schema}\`.gateway_configs
    WHERE gateway = ? AND is_default = 1
    ORDER BY id ASC
    LIMIT 1
  `,
    [gatewayType],
  );

  return account || null;
}

export async function resolvePaymentAccount(
  dataSource: DataSource,
  slug: string,
  paymentAccountId: number | null | undefined,
  gatewayType: string | null | undefined,
): Promise<ResolvedPaymentAccount> {
  const allowed: GatewayChargeType[] = ['efi', 'asaas', 'sicoob', 'internal'];
  let account: { id: number; gateway: string; active: number } | null = null;

  if (paymentAccountId) {
    account = await loadGatewayAccountById(dataSource, slug, paymentAccountId);
  } else {
    const gw = String(gatewayType || '').trim();
    if (allowed.includes(gw as GatewayChargeType)) {
      account = await loadDefaultGatewayAccount(dataSource, slug, gw);
    }
  }

  if (!account) {
    throw new BadRequestException('Portador de cobranca do contrato nao configurado');
  }

  const gateway = account.gateway as GatewayChargeType;
  if (!allowed.includes(gateway)) {
    throw new BadRequestException('Tipo de gateway invalido na conta portadora');
  }

  return { accountId: account.id, gateway };
}

export async function assertPaymentAccountActive(
  dataSource: DataSource,
  slug: string,
  accountId: number,
): Promise<void> {
  const account = await loadGatewayAccountById(dataSource, slug, accountId);
  if (!account.active) {
    throw new BadRequestException(
      'A conta portadora vinculada ao contrato esta inativa. Ajuste o portador do contrato em Portadores antes de gerar a cobranca.',
    );
  }
}

/** Valida conta para vinculo em contrato (existe, schema do provider, active=1) e retorna gateway coerente. */
export async function assertActivePaymentAccountForContract(
  dataSource: DataSource,
  slug: string,
  accountId: number,
): Promise<ResolvedPaymentAccount> {
  const account = await loadGatewayAccountById(dataSource, slug, accountId);
  if (!account.active) {
    throw new BadRequestException(
      'A conta portadora selecionada esta inativa. Escolha uma conta ativa ou reative a conta em Portadores.',
    );
  }
  const gateway = account.gateway as GatewayChargeType;
  const allowed: GatewayChargeType[] = ['efi', 'asaas', 'sicoob', 'internal'];
  if (!allowed.includes(gateway)) {
    throw new BadRequestException('Tipo de gateway invalido na conta portadora');
  }
  return { accountId: account.id, gateway };
}
