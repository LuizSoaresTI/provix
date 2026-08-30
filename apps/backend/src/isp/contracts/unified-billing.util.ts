import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';

export type UnifiedBillingMember = {
  id: number;
  client_id: number;
  price: number;
  plan_price: number;
  plan_name: string;
  start_date: string | Date;
  status: string;
  created_at: string | Date;
  unified_billing_parent_id: number | null;
  promo_enabled: number;
  promo_price: number;
  promo_months: number;
};

export type UnifiedBillingGroup = {
  parentId: number;
  isChild: boolean;
  isParent: boolean;
  members: UnifiedBillingMember[];
  boletoMessage: string;
  totalContractPrice: number;
};

function schemaName(slug: string) {
  return `provix_isp_${slug}`;
}

function billPrice(member: UnifiedBillingMember): number {
  const contractPrice = Number(member.price);
  if (Number.isFinite(contractPrice) && contractPrice > 0) return contractPrice;
  const planPrice = Number(member.plan_price);
  return Number.isFinite(planPrice) ? planPrice : 0;
}

export function buildUnifiedBoletoMessage(
  members: Array<{ id: number; plan_name?: string | null }>,
): string {
  const parts = members.map((m) => `ID ${m.id} ${String(m.plan_name || 'Plano').trim()}`.trim());
  return `Cobrança Unificada, ${parts.join(' + ')}`;
}

export async function getUnifiedBillingGroup(
  dataSource: DataSource,
  slug: string,
  contractId: number | string,
): Promise<UnifiedBillingGroup | null> {
  const schema = schemaName(slug);
  const id = Number(contractId);
  if (!Number.isInteger(id) || id <= 0) return null;

  const [self] = await dataSource.query(
    `
    SELECT id, client_id, unified_billing_parent_id
    FROM \`${schema}\`.\`contracts\`
    WHERE id = ?
    LIMIT 1
  `,
    [id],
  );
  if (!self) return null;

  const parentId = self.unified_billing_parent_id
    ? Number(self.unified_billing_parent_id)
    : Number(self.id);

  const members: UnifiedBillingMember[] = await dataSource.query(
    `
    SELECT
      ct.id,
      ct.client_id,
      ct.price,
      ct.start_date,
      ct.status,
      ct.created_at,
      ct.unified_billing_parent_id,
      sp.name AS plan_name,
      sp.price AS plan_price,
      sp.promo_enabled,
      sp.promo_price,
      sp.promo_months
    FROM \`${schema}\`.\`contracts\` ct
    LEFT JOIN \`${schema}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
    WHERE ct.client_id = ?
      AND ct.status != 'cancelled'
      AND (ct.id = ? OR ct.unified_billing_parent_id = ?)
    ORDER BY ct.created_at ASC, ct.id ASC
  `,
    [self.client_id, parentId, parentId],
  );

  const isChild = Boolean(self.unified_billing_parent_id);
  const isParent = !isChild && members.length > 1;
  const boletoMessage =
    members.length > 1
      ? buildUnifiedBoletoMessage(members)
      : String(members[0]?.plan_name || '');
  const totalContractPrice = members.reduce((sum, m) => sum + billPrice(m), 0);

  return {
    parentId,
    isChild,
    isParent,
    members,
    boletoMessage,
    totalContractPrice,
  };
}

export async function resolveUnifiedPlanLabel(
  dataSource: DataSource,
  slug: string,
  contractId: number | string | null | undefined,
  fallback: string,
): Promise<string> {
  if (contractId == null || contractId === '') return fallback;
  const group = await getUnifiedBillingGroup(dataSource, slug, contractId);
  if (group && group.members.length > 1) return group.boletoMessage;
  return fallback;
}

export async function applyUnifiedPlanName<T extends { contract_id?: number; plan_name?: string }>(
  dataSource: DataSource,
  slug: string,
  invoice: T,
): Promise<T> {
  const label = await resolveUnifiedPlanLabel(
    dataSource,
    slug,
    invoice.contract_id,
    invoice.plan_name || '',
  );
  if (label) invoice.plan_name = label;
  return invoice;
}

export async function saveUnifiedBillingGroup(
  dataSource: DataSource,
  slug: string,
  clientId: number,
  enabled: boolean,
  contractIds: number[],
): Promise<{ parentId: number | null; memberIds: number[] }> {
  const schema = schemaName(slug);

  const [client] = await dataSource.query(
    `SELECT id FROM \`${schema}\`.\`clients\` WHERE id = ? LIMIT 1`,
    [clientId],
  );
  if (!client) throw new BadRequestException('Cliente nao encontrado');

  await dataSource.query(
    `
    UPDATE \`${schema}\`.\`contracts\`
    SET unified_billing_parent_id = NULL, updated_at = NOW()
    WHERE client_id = ?
  `,
    [clientId],
  );

  if (!enabled) {
    return { parentId: null, memberIds: [] };
  }

  const uniqueIds = [...new Set(contractIds.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0))];
  if (uniqueIds.length < 2) {
    throw new BadRequestException(
      'Selecione pelo menos dois contratos para unificar a cobranca',
    );
  }

  const placeholders = uniqueIds.map(() => '?').join(', ');
  const rows = await dataSource.query(
    `
    SELECT id, client_id, status, created_at
    FROM \`${schema}\`.\`contracts\`
    WHERE id IN (${placeholders})
    ORDER BY created_at ASC, id ASC
  `,
    uniqueIds,
  );

  if (rows.length !== uniqueIds.length) {
    throw new BadRequestException('Um ou mais contratos selecionados nao foram encontrados');
  }
  if (rows.some((row: { client_id: number }) => Number(row.client_id) !== Number(clientId))) {
    throw new BadRequestException('Todos os contratos devem ser do mesmo cliente');
  }
  if (rows.some((row: { status: string }) => row.status === 'cancelled')) {
    throw new BadRequestException('Nao e possivel unificar contrato cancelado');
  }

  const parentId = Number(rows[0].id);
  const childIds = rows.slice(1).map((row: { id: number }) => Number(row.id));
  const childPlaceholders = childIds.map(() => '?').join(', ');

  await dataSource.query(
    `
    UPDATE \`${schema}\`.\`contracts\`
    SET unified_billing_parent_id = ?, updated_at = NOW()
    WHERE id IN (${childPlaceholders})
  `,
    [parentId, ...childIds],
  );

  return { parentId, memberIds: rows.map((row: { id: number }) => Number(row.id)) };
}
