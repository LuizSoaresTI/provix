/**
 * Provix — Migration v110
 * Monitoramento SNMP: comunidade na OLT, inventario de ONU, historico de RX e alarmes.
 * Fabricantes cdata e hioso entram no cadastro. Huawei, Parks, ZTE e 2Flex permanecem.
 *
 * USO:
 *   node scripts/migrations/v110_olt_monitoramento.js --slug=<slug> | --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing, enumAddValuesIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v110';
const DESCRIPTION = 'Monitoramento SNMP de OLT — RX, alarmes, C-Data e HiOSO';
const SCRIPT_PATH = 'scripts/migrations/v110_olt_monitoramento.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await enumAddValuesIfMissing(
        conn,
        schema,
        'olts',
        'vendor',
        ['huawei', 'parks', 'zte', '2flex', 'cdata', 'hioso'],
        { exec },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'olts',
        'snmp_community',
        'VARCHAR(80) NULL',
        { exec, after: 'enable_password' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'olts',
        'snmp_port',
        'INT UNSIGNED NOT NULL DEFAULT 161',
        { exec, after: 'snmp_community' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'olts',
        'snmp_version',
        "ENUM('1','2c') NOT NULL DEFAULT '2c'",
        { exec, after: 'snmp_port' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'olts',
        'monitor_enabled',
        'TINYINT(1) NOT NULL DEFAULT 1',
        { exec, after: 'snmp_version' },
      );
      await addColumnIfMissing(
        conn,
        schema,
        'olts',
        'pon_standard',
        "ENUM('gpon','epon') NOT NULL DEFAULT 'gpon'",
        { exec, after: 'monitor_enabled' },
      );
      await exec(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`olt_monitor_olts\` (
          \`olt_id\` INT UNSIGNED NOT NULL,
          \`reachable\` TINYINT(1) NOT NULL DEFAULT 0,
          \`driver\` VARCHAR(40) NULL,
          \`sys_name\` VARCHAR(120) NULL,
          \`onu_total\` INT UNSIGNED NULL,
          \`onu_online\` INT UNSIGNED NULL,
          \`last_error\` VARCHAR(255) NULL,
          \`last_polled_at\` DATETIME NULL,
          \`duration_ms\` INT UNSIGNED NULL,
          PRIMARY KEY (\`olt_id\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await exec(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`olt_monitor_onus\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`olt_id\` INT UNSIGNED NOT NULL,
          \`slot\` INT UNSIGNED NOT NULL DEFAULT 0,
          \`port\` INT UNSIGNED NOT NULL DEFAULT 0,
          \`onu_id\` INT UNSIGNED NOT NULL DEFAULT 0,
          \`serial_number\` VARCHAR(64) NOT NULL DEFAULT '',
          \`name\` VARCHAR(120) NOT NULL DEFAULT '',
          \`run_state\` ENUM('online','los','power_off','offline','unknown') NOT NULL DEFAULT 'unknown',
          \`rx_dbm\` DECIMAL(7,2) NULL,
          \`down_cause\` VARCHAR(40) NOT NULL DEFAULT '',
          \`missed_polls\` INT UNSIGNED NOT NULL DEFAULT 0,
          \`last_polled_at\` DATETIME NULL,
          PRIMARY KEY (\`id\`),
          UNIQUE KEY \`uq_olt_monitor_onu\` (\`olt_id\`, \`slot\`, \`port\`, \`onu_id\`),
          KEY \`idx_olt_monitor_onus_state\` (\`olt_id\`, \`run_state\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await exec(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`olt_rx_samples\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`monitor_onu_id\` INT UNSIGNED NOT NULL,
          \`olt_id\` INT UNSIGNED NOT NULL,
          \`rx_dbm\` DECIMAL(7,2) NOT NULL,
          \`sampled_at\` DATETIME NOT NULL,
          PRIMARY KEY (\`id\`),
          KEY \`idx_olt_rx_samples_onu\` (\`monitor_onu_id\`, \`sampled_at\`),
          KEY \`idx_olt_rx_samples_at\` (\`sampled_at\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await exec(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`olt_rx_hourly\` (
          \`monitor_onu_id\` INT UNSIGNED NOT NULL,
          \`hour_start\` DATETIME NOT NULL,
          \`rx_min\` DECIMAL(7,2) NOT NULL,
          \`rx_max\` DECIMAL(7,2) NOT NULL,
          \`rx_sum\` DECIMAL(12,2) NOT NULL,
          \`samples\` INT UNSIGNED NOT NULL,
          PRIMARY KEY (\`monitor_onu_id\`, \`hour_start\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await exec(`
        CREATE TABLE IF NOT EXISTS \`${schema}\`.\`olt_alarms\` (
          \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
          \`olt_id\` INT UNSIGNED NOT NULL,
          \`alarm_key\` VARCHAR(120) NOT NULL,
          \`alarm_type\` ENUM('olt_unreachable','pon_down','onu_los','onu_power_off','onu_offline') NOT NULL,
          \`serial_number\` VARCHAR(64) NULL,
          \`slot\` INT UNSIGNED NULL,
          \`port\` INT UNSIGNED NULL,
          \`onu_id\` INT UNSIGNED NULL,
          \`message\` VARCHAR(255) NOT NULL,
          \`status\` ENUM('pending','open','cleared') NOT NULL DEFAULT 'pending',
          \`seen_count\` INT UNSIGNED NOT NULL DEFAULT 1,
          \`clear_count\` INT UNSIGNED NOT NULL DEFAULT 0,
          \`raised_at\` DATETIME NULL,
          \`cleared_at\` DATETIME NULL,
          \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`id\`),
          KEY \`idx_olt_alarms_open\` (\`olt_id\`, \`status\`),
          KEY \`idx_olt_alarms_key\` (\`olt_id\`, \`alarm_key\`, \`status\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
