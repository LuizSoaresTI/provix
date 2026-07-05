/** Resolve o nome do NAS: direto no contrato ou pelo POP vinculado. */
export function contractNasNameExpr(schema: string, contractAlias = 'co'): string {
  return `COALESCE(
    n.name,
    (SELECT n2.name FROM \`${schema}\`.\`nas\` n2
      WHERE n2.pop_id = ${contractAlias}.pop_id AND n2.is_active = 1
      ORDER BY n2.id LIMIT 1)
  )`;
}
