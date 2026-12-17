import type { DataSource } from 'typeorm';

type Movement = {
  month_key: string;
  active_delta: number | string;
  activations: number | string;
  cancellations: number | string;
};

export function churnSeries(currentMonth: string, trackingSince: string, active: number, rows: Movement[]) {
  const [year, month] = currentMonth.split('-').map(Number);
  let closing = active;
  return Array.from({ length: 6 }, (_, offset) => {
    const key = new Date(Date.UTC(year, month - 1 - offset, 1)).toISOString().slice(0, 7);
    if (key < trackingSince.slice(0, 7)) return { month: key, metrics: null };
    const row = rows.find(item => item.month_key === key);
    // Revert every change in the active population, including suspension,
    // restoration and removal. These changes are not new sales or cancellations.
    const opening = closing - Number(row?.active_delta ?? 0);
    if (opening < 0) throw new Error('Histórico de contratos inconsistente.');
    closing = opening;
    const activations = Number(row?.activations ?? 0);
    const cancellations = Number(row?.cancellations ?? 0);
    return {
      month: key,
      metrics: {
        partial: key === trackingSince.slice(0, 7),
        opening,
        activations,
        cancellations,
        net: activations - cancellations,
        rate: opening > 0 ? cancellations * 100 / opening : null,
      },
    };
  }).reverse();
}

export async function readMonthlyChurn(db: DataSource, slug: string) {
  const schema = `\`provix_isp_${slug}\``;
  // One consistent read of the current population and all changes in the window.
  // Dates are grouped in Brasília time. The tracking marker has no contract.
  try {
    const [snapshot, ...rows] = await db.query(`
      SELECT NULL AS month_key, NULL AS active_delta, NULL AS activations, NULL AS cancellations,
        DATE_FORMAT(UTC_TIMESTAMP() - INTERVAL 3 HOUR, '%Y-%m') AS current_month,
        DATE_FORMAT(MIN(happened_at) - INTERVAL 3 HOUR, '%Y-%m-%d %H:%i:%s') AS tracking_since,
        (SELECT COUNT(*) FROM ${schema}.contracts WHERE status = 'active' AND deleted_at IS NULL) AS active_count
      FROM ${schema}.contract_transitions WHERE contract_id IS NULL
      UNION ALL
      SELECT DATE_FORMAT(happened_at - INTERVAL 3 HOUR, '%Y-%m') AS month_key,
        SUM(IF(next_status = 'active', 1, 0) - IF(previous_status = 'active', 1, 0)),
        COUNT(DISTINCT CASE WHEN next_status = 'active'
          AND (previous_status IS NULL OR previous_status = 'inactive') THEN contract_id END),
        COUNT(DISTINCT CASE WHEN next_status = 'cancelled'
          AND previous_status IS NOT NULL THEN contract_id END),
        NULL, NULL, NULL
      FROM ${schema}.contract_transitions
      WHERE contract_id IS NOT NULL
        AND happened_at >= (SELECT MIN(happened_at) FROM ${schema}.contract_transitions WHERE contract_id IS NULL)
        AND happened_at >= DATE_FORMAT(UTC_TIMESTAMP() - INTERVAL 3 HOUR - INTERVAL 5 MONTH, '%Y-%m-01 03:00:00')
      GROUP BY month_key
      ORDER BY month_key ASC
    `);
    if (!snapshot?.tracking_since) return { trackingSince: null, months: [] };
    return {
      trackingSince: snapshot.tracking_since,
      months: churnSeries(snapshot.current_month, snapshot.tracking_since, Number(snapshot.active_count), rows),
    };
  } catch (error) {
    if (error?.code === 'ER_NO_SUCH_TABLE' && String(error.message).includes('contract_transitions')) {
      return { trackingSince: null, months: [] };
    }
    throw error;
  }
}
