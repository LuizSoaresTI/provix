/**
 * NAS vinculado ao POP via nas_pops.
 * Sem linhas em nas_pops, cai no pop_id legado (compatibilidade).
 */
export function nasLinkedToPopExpr(
  schema: string,
  nasAlias: string,
  popExpr: string,
): string {
  return `(
    EXISTS (
      SELECT 1 FROM \`${schema}\`.\`nas_pops\` np
      WHERE np.nas_id = ${nasAlias}.id AND np.pop_id = ${popExpr}
    )
    OR (
      ${nasAlias}.pop_id = ${popExpr}
      AND NOT EXISTS (
        SELECT 1 FROM \`${schema}\`.\`nas_pops\` np0
        WHERE np0.nas_id = ${nasAlias}.id
      )
    )
  )`;
}

/** Mesmo predicado com placeholder `?` — passar o pop_id duas vezes. */
export function nasLinkedToPopSql(schema: string, nasAlias = 'n'): string {
  return nasLinkedToPopExpr(schema, nasAlias, '?');
}

export function normalizeNasPopIds(raw: unknown): number[] {
  const list = Array.isArray(raw) ? raw : raw == null || raw === '' ? [] : [raw];
  return [
    ...new Set(
      list
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
}
