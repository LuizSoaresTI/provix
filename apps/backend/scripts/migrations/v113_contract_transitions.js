const { runIspMigration } = require('./lib/isp-runner');
const { addIndexIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v113';
const DESCRIPTION = 'Histórico de transições dos contratos para churn mensal';
const SCRIPT_PATH = 'scripts/migrations/v113_contract_transitions.js';

async function apply({ conn, schema, exec }) {
  const events = `\`${schema}\`.contract_transitions`;
  await exec(`CREATE TABLE IF NOT EXISTS ${events} (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    contract_id INT UNSIGNED NULL,
    previous_status VARCHAR(24) NULL,
    next_status VARCHAR(24) NULL,
    happened_at DATETIME(6) NOT NULL
  ) ENGINE=InnoDB`);

  const [existing] = await conn.query(
    'SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = ? AND EVENT_OBJECT_TABLE = ?',
    [schema, 'contracts'],
  );
  // Capture all writers, including bulk changes. Soft-deleted contracts leave the base.
  for (const operation of ['INSERT', 'UPDATE', 'DELETE']) {
    const name = 'contract_transition_' + operation.toLowerCase();
    if (existing.some(row => row.TRIGGER_NAME === name)) continue;
    const before = operation === 'INSERT' ? 'NULL' : 'IF(OLD.deleted_at IS NULL, OLD.status, NULL)';
    const after = operation === 'DELETE' ? 'NULL' : 'IF(NEW.deleted_at IS NULL, NEW.status, NULL)';
    const id = operation === 'DELETE' ? 'OLD.id' : 'NEW.id';
    await exec(`CREATE TRIGGER \`${schema}\`.\`${name}\` AFTER ${operation} ON \`${schema}\`.contracts
      FOR EACH ROW BEGIN
        IF NOT (${before} <=> ${after}) THEN
          INSERT INTO ${events} (contract_id, previous_status, next_status, happened_at)
          VALUES (${id}, ${before}, ${after}, UTC_TIMESTAMP(6));
        END IF;
      END`);
  }
  // A single marker starts coverage only after all triggers exist. The index is
  // created last so a partially applied migration can be resumed by the runner.
  await exec(`INSERT INTO ${events} (happened_at)
    SELECT UTC_TIMESTAMP(6) FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM ${events} WHERE contract_id IS NULL)`);
  await addIndexIfMissing(conn, schema, 'contract_transitions', 'idx_contract_transition_date', 'happened_at, contract_id', { exec });
}

if (require.main === module) {
  runIspMigration({ version: VERSION, description: DESCRIPTION, scriptPath: SCRIPT_PATH, apply });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH, apply };
