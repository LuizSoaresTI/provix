/**
 * Provix — Migration v029
 * nas.emite_nfcom
 *
 * A versao anterior gravava success em schema_migrations (linhas 82-89 do
 * arquivo de 25/06/2026) e a v030, nas linhas do DROP COLUMN, removia a
 * coluna depois. O registro ficava e o objeto sumia. Esta versao nao remove
 * a coluna e so grava success depois de reler information_schema.
 *
 * USO:
 *   node scripts/migrations/v029_nfcom_emite_nfcom_por_nas.js --slug=bflink
 *   node scripts/migrations/v029_nfcom_emite_nfcom_por_nas.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

runIspMigration({
  version: 'v029',
  description: 'nas.emite_nfcom — interruptor por NAS para emissao NFCom',
  scriptPath: 'scripts/migrations/v029_nfcom_emite_nfcom_por_nas.js',
  async apply({ conn, schema, exec }) {
    await addColumnIfMissing(
      conn,
      schema,
      'nas',
      'emite_nfcom',
      "TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Se 0, bloqueia emissao de NFCom para contratos deste NAS'",
      { exec, after: 'is_active' },
    );
  },
});
