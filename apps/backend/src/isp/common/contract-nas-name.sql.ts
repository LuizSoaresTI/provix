/** Resolve o nome do NAS: direto no contrato, pelo POP ou pela ultima sessao PPPoE. */
export function contractNasNameExpr(schema: string, contractAlias = 'co'): string {
  return `COALESCE(
    n.name,
    (SELECT n2.name FROM \`${schema}\`.\`nas\` n2
      WHERE n2.pop_id = ${contractAlias}.pop_id AND n2.is_active = 1
      ORDER BY n2.id LIMIT 1),
    (SELECT n3.name FROM \`${schema}\`.\`pppoe_sessions\` ps
      INNER JOIN \`${schema}\`.\`nas\` n3 ON n3.id = ps.nas_id
      WHERE ps.contract_id = ${contractAlias}.id
      ORDER BY ps.connected_at DESC LIMIT 1)
  )`;
}
