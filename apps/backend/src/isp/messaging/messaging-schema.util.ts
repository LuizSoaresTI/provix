import { DataSource } from 'typeorm';

/**
 * Provedores que ainda nao receberam as migrations de mensageria (v073+) nao
 * possuem as tabelas do modulo. Os crons iteram todos os provedores ativos,
 * entao a checagem evita erro de "Table doesn't exist" a cada execucao.
 *
 * Sem cache de proposito: apos aplicar a migration o provedor passa a ser
 * processado no ciclo seguinte, sem precisar reiniciar o backend.
 */
export async function messagingTablesReady(
  dataSource: DataSource,
  slug: string,
  tables: string[],
): Promise<boolean> {
  const placeholders = tables.map(() => '?').join(', ');
  const [row] = await dataSource.query(
    `
    SELECT COUNT(*) AS total
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = ?
      AND TABLE_NAME IN (${placeholders})
  `,
    [`provix_isp_${slug}`, ...tables],
  );

  return Number(row?.total || 0) === tables.length;
}
