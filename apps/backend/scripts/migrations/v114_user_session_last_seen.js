const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

const VERSION = 'v114';
const DESCRIPTION = 'Ultima atividade da sessao do usuario do sistema';
const SCRIPT_PATH = 'scripts/migrations/v114_user_session_last_seen.js';

if (require.main === module) {
  runIspMigration({
    version: VERSION,
    description: DESCRIPTION,
    scriptPath: SCRIPT_PATH,
    async apply({ conn, schema, exec }) {
      await addColumnIfMissing(conn, schema, 'user_sessions', 'last_seen_at',
        'DATETIME NULL', { exec, after: 'logged_out_at' });
    },
  });
}

module.exports = { VERSION, DESCRIPTION, SCRIPT_PATH };
