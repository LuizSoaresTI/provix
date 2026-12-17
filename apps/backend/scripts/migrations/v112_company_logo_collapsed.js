const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v112';
const DESCRIPTION = 'Logo da empresa para o menu recolhido';
const SCRIPT_PATH = 'scripts/migrations/v112_company_logo_collapsed.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await addColumnIfMissing(conn, schema, 'company_settings', 'logo_collapsed_url',
        'VARCHAR(500) NULL', { exec, after: 'logo_url' });
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
