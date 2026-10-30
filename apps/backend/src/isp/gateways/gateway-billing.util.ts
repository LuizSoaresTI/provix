import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';

export const MULTI_ACTIVE_ACCOUNT_BLOCK_MESSAGE =
  'Existem multiplas contas ativas do tipo {tipo} sem conta padrao definida. Defina uma conta padrao em Portadores ou vincule uma conta portadora ao contrato antes de gerar a cobranca.';

export type GatewayChargeType = 'efi' | 'asaas' | 'sicoob' | 'internal' | 'lytex' | 'sicredi';
export type ContractPaymentGateway = GatewayChargeType;

export interface ResolvedPaymentAccount {
  accountId: number;
  gateway: GatewayChargeType;
}

export function formatMultiActiveAccountError(gatewayType: string): string {
  return MULTI_ACTIVE_ACCOUNT_BLOCK_MESSAGE.replace('{tipo}', gatewayType);
}

/**
 * Bloqueia cobranca apenas quando nao ha como resolver qual conta usar:
 * - contrato sem payment_account_id
 * - mais de uma conta ativa do mesmo tipo
 * - nenhuma delas marcada como padrao (is_default)
 *
 * Com payment_account_id no contrato ou conta padrao definida, multi-conta e permitido
 * (webhooks Efi/Asaas/Sicoob ja roteiam por accountId na URL).
 */
export async function assertSingleActiveAccountOrThrow(
  dataSource: DataSource,
  slug: string,
  gatewayType: string,
  paymentAccountId?: number | null,
): Promise<void> {
  if (gatewayType === 'internal') return;
  if (paymentAccountId) return;

  const schema = `provix_isp_${slug}`;
  const rows = await dataSource.query(
    `
    SELECT id, is_default
    FROM \`${schema}\`.gateway_configs
    WHERE gateway = ? AND active = 1 AND deleted_at IS NULL
  `,
    [gatewayType],
  );

  if (rows.length <= 1) return;

  const hasDefault = rows.some((row: { is_default: number }) => Number(row.is_default) === 1);
  if (hasDefault) return;

  throw new BadRequestException(formatMultiActiveAccountError(gatewayType));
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
    WHERE id = ? AND deleted_at IS NULL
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
    WHERE gateway = ? AND is_default = 1 AND deleted_at IS NULL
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
  const allowed: GatewayChargeType[] = ['efi', 'asaas', 'sicoob', 'internal', 'lytex', 'sicredi'];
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
): Promise<{ accountId: number; gateway: ContractPaymentGateway }> {
  const account = await loadGatewayAccountById(dataSource, slug, accountId);
  if (!account.active) {
    throw new BadRequestException(
      'A conta portadora selecionada esta inativa. Escolha uma conta ativa ou reative a conta em Portadores.',
    );
  }
  const gateway = account.gateway as ContractPaymentGateway;
  const allowed: ContractPaymentGateway[] = ['efi', 'asaas', 'sicoob', 'internal', 'lytex', 'sicredi'];
  if (!allowed.includes(gateway)) {
    throw new BadRequestException('Tipo de gateway invalido na conta portadora');
  }
  return { accountId: account.id, gateway };
}
