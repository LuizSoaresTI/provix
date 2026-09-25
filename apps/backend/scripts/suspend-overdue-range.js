/**
 * Marca como suspensos os contratos com titulo em aberto no intervalo de vencimento.
 * Depois use enforce-suspended-mikrotik.js para aplicar o IP 10.24 no Mikrotik.
 *
 * Uso:
 *   node scripts/suspend-overdue-range.js --slug=superget --from=2026-09-01 --to=2026-09-20
 */
const mysql = require('mysql2/promise');

async function main() {
  const args = process.argv.slice(2);
  const slug = (args.find((a) => a.startsWith('--slug=')) || '').slice('--slug='.length);
  const from = (args.find((a) => a.startsWith('--from=')) || '').slice('--from='.length);
  const to = (args.find((a) => a.startsWith('--to=')) || '').slice('--to='.length);
  if (!slug || !from || !to) {
    throw new Error('Uso: --slug=superget --from=2026-09-01 --to=2026-09-20');
  }

  const schema = `provix_isp_${slug}`;
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
  });

  const [rows] = await conn.query(
    `
    SELECT
      ct.id,
      ct.client_id,
      ct.status,
      ct.pppoe_username,
      ct.skip_auto_billing,
      cl.name,
      MIN(DATE_FORMAT(i.due_date, '%Y-%m-%d')) AS oldest_due,
      SUM(i.total) AS total_aberto
    FROM \`${schema}\`.\`contracts\` ct
    JOIN \`${schema}\`.\`clients\` cl ON cl.id = ct.client_id
    JOIN \`${schema}\`.\`invoices\` i ON i.contract_id = ct.id
    WHERE i.status IN ('pending', 'overdue')
      AND i.due_date >= ?
      AND i.due_date <= ?
      AND ct.status IN ('active', 'suspended')
      AND ct.pppoe_username IS NOT NULL
      AND TRIM(ct.pppoe_username) != ''
    GROUP BY ct.id, ct.client_id, ct.status, ct.pppoe_username, ct.skip_auto_billing, cl.name
    ORDER BY ct.status, cl.name
    `,
    [from, to],
  );

  let skippedPromise = 0;
  let skippedSkip = 0;
  let already = 0;
  let suspended = 0;

  for (const row of rows) {
    if (Number(row.skip_auto_billing) === 1) {
      skippedSkip += 1;
      console.log(`SKIP_AUTO contrato=${row.id} ${row.name}`);
      continue;
    }

    const [promiseRows] = await conn.query(
      `
      SELECT id FROM \`${schema}\`.\`payment_promises\`
      WHERE contract_id = ? AND status = 'active' AND promised_date >= CURDATE()
      LIMIT 1
      `,
      [row.id],
    );
    if (promiseRows[0]) {
      skippedPromise += 1;
      console.log(`SKIP_PROMESSA contrato=${row.id} ${row.name}`);
      continue;
    }

    await conn.query(
      `
      UPDATE \`${schema}\`.\`invoices\`
      SET status = 'overdue', updated_at = NOW()
      WHERE contract_id = ?
        AND status IN ('pending', 'overdue')
        AND due_date >= ? AND due_date <= ?
      `,
      [row.id, from, to],
    );

    if (row.status === 'suspended') {
      already += 1;
      console.log(`JA_SUSPENSO contrato=${row.id} ${row.name} login=${row.pppoe_username} due=${row.oldest_due}`);
      continue;
    }

    await conn.query(
      `
      UPDATE \`${schema}\`.\`contracts\`
      SET status = 'suspended', updated_at = NOW(), status_changed_at = NOW()
      WHERE id = ? AND status = 'active'
      `,
      [row.id],
    );

    const valor = Number(row.total_aberto || 0).toFixed(2);
    const dueStr = String(row.oldest_due || '').split('-').reverse().join('/');
    await conn.query(
      `
      INSERT INTO \`${schema}\`.\`activity_logs\`
        (client_id, contract_id, application, user_id, user_name, related_object, action, ip_address)
      VALUES (?, ?, 'provix', NULL, 'Sistema', ?, ?, NULL)
      `,
      [
        row.client_id,
        row.id,
        `Contrato #${row.id}`,
        `Bloqueio automatico — fatura(s) vencida(s) desde ${dueStr} — Total em aberto: R$ ${valor}`,
      ],
    );
    suspended += 1;
    console.log(`SUSPENSO contrato=${row.id} ${row.name} login=${row.pppoe_username} due=${row.oldest_due}`);
  }

  console.log(
    `RESUMO slug=${slug} encontrados=${rows.length} suspensos_agora=${suspended}` +
      ` ja_suspensos=${already} promessa=${skippedPromise} skip_auto=${skippedSkip}`,
  );
  await conn.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
