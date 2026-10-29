/**
 * Provix — Migration v030
 * pops.emite_nfcom
 *
 * Nao remove nas.emite_nfcom. O DROP COLUMN da versao anterior apagava o
 * objeto da v029 depois do success ja gravado.
 *
 * USO:
 *   node scripts/migrations/v030_nfcom_emite_nfcom_por_pop.js --slug=bflink
 *   node scripts/migrations/v030_nfcom_emite_nfcom_por_pop.js --all [--dry-run]
 */
const { runIspMigration } = require('./lib/isp-runner');
const { addColumnIfMissing } = require('./lib/ddl-helpers');

runIspMigration({
  version: 'v030',
  description: 'pops.emite_nfcom — interruptor NFCom por POP',
  scriptPath: 'scripts/migrations/v030_nfcom_emite_nfcom_por_pop.js',
  async apply({ conn, schema, exec }) {
    await addColumnIfMissing(
      conn,
      schema,
      'pops',
      'emite_nfcom',
      "TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Se 0, bloqueia emissao de NFCom para contratos deste POP'",
      { exec, after: 'is_active' },
    );
  },
});
