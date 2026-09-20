/**
 * Plano sem linhas em service_plan_pops = disponivel em todos os POPs.
 * Plano com pelo menos um vinculo = so nesses POPs.
 */
export function servicePlanAvailableForPopSql(
  schema: string,
  planAlias = 'sp',
): string {
  return `(
    NOT EXISTS (
      SELECT 1 FROM \`${schema}\`.\`service_plan_pops\` spp0
      WHERE spp0.service_plan_id = ${planAlias}.id
    )
    OR EXISTS (
      SELECT 1 FROM \`${schema}\`.\`service_plan_pops\` spp1
      WHERE spp1.service_plan_id = ${planAlias}.id AND spp1.pop_id = ?
    )
  )`;
}

/** Plano livre ou vinculado a qualquer POP da lista (`IN (...)`). */
export function servicePlanAvailableForAnyPopsSql(
  schema: string,
  planAlias: string,
  popCount: number,
): string {
  if (popCount <= 0) {
    return '1=1';
  }
  const placeholders = Array.from({ length: popCount }, () => '?').join(', ');
  return `(
    NOT EXISTS (
      SELECT 1 FROM \`${schema}\`.\`service_plan_pops\` spp0
      WHERE spp0.service_plan_id = ${planAlias}.id
    )
    OR EXISTS (
      SELECT 1 FROM \`${schema}\`.\`service_plan_pops\` spp1
      WHERE spp1.service_plan_id = ${planAlias}.id AND spp1.pop_id IN (${placeholders})
    )
  )`;
}
