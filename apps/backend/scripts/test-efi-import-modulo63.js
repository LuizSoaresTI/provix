/**
 * Teste modulo 63 — importacao Efi (preview + commit + duplicidade)
 * Uso: node scripts/test-efi-import-modulo63.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const { NestFactory } = require('@nestjs/core');
const distCandidates = [
  path.join(__dirname, '../dist/src'),
  path.join(__dirname, '../dist'),
];
const distRoot = distCandidates.find((p) => fs.existsSync(path.join(p, 'app.module.js')));
if (!distRoot) throw new Error('Build dist nao encontrado. Execute npm run build.');

const { AppModule } = require(path.join(distRoot, 'app.module'));
const { EfiImportService } = require(path.join(distRoot, 'isp/invoices/efi-import.service'));
const mysql = require('mysql2/promise');

const SLUG = 'bflink';
const SCHEMA = 'provix_isp_bflink';
const TEST_CHARGES = ['TEST-EFI-IMPORT-63-001', 'TEST-EFI-IMPORT-63-002', 'TEST-EFI-IMPORT-63-003'];

function buildTestXls(filePath) {
  const rows = [
    ['Nome', 'Documento', 'Nº Cobranca', 'Valor Total', 'Status', 'Data de Vencimento do Boleto', 'Valor Pago', 'Data de Pagamento', 'Codigo de Barras', 'Juros', 'Multa', 'Desconto'],
    ['FRANCISCO LUIZ BEZERRA SOARES', '075.252.974-95', 'TEST-EFI-IMPORT-63-001', '99,90', 'Pago', '15/01/2025', '99,90', '20/01/2025 10:30:00', '75690000000999900000000000000000000000000000', '0', '0', '0'],
    ['CLIENTE INEXISTENTE TESTE', '00000000000', 'TEST-EFI-IMPORT-63-002', '50,00', 'Aguardando', '10/02/2025', '', '', '75690000000500000000000000000000000000000000', '0', '0', '0'],
    ['FRANCISCO LUIZ BEZERRA SOARES', '07525297495', 'TEST-EFI-IMPORT-63-003', '10,00', 'STATUS_DESCONHECIDO_XYZ', '05/03/2025', '', '', '75690000000100000000000000000000000000000000', '1,00', '2,00', '0,50'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Relatorio');
  XLSX.writeFile(wb, filePath);
}

(async () => {
  const xlsPath = path.join(__dirname, 'test-efi-import-modulo63.xlsx');
  buildTestXls(xlsPath);
  const buffer = fs.readFileSync(xlsPath);

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const efiImport = app.get(EfiImportService);
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: SCHEMA,
  });

  console.log('=== PREVIEW ===');
  const preview = await efiImport.preview(SLUG, buffer);
  console.log(JSON.stringify({
    total_rows: preview.total_rows,
    importable_rows: preview.importable_rows,
    rows: preview.rows.map((r) => ({
      row_index: r.row_index,
      document_normalized: r.document_normalized,
      client: r.client,
      contract: r.contract,
      status_mapped: r.status_mapped,
      warnings: r.warnings,
      can_import: r.can_import,
      proposed: r.proposed,
    })),
  }, null, 2));

  const commitLines = preview.rows
    .filter((r) => r.can_import)
    .map((r) => ({
      row_index: r.row_index,
      client_id: r.proposed.client_id,
      contract_id: r.proposed.contract_id,
      gateway_charge_id: r.proposed.gateway_charge_id,
      reference_month: r.proposed.reference_month,
      amount: r.proposed.amount,
      total: r.proposed.total,
      discount: r.proposed.discount,
      fine: r.proposed.fine,
      interest: r.proposed.interest,
      status: r.proposed.status,
      due_date: r.proposed.due_date,
      boleto_barcode: r.proposed.boleto_barcode,
      paid_at: r.proposed.paid_at,
    }));

  console.log('\n=== COMMIT (1a vez) ===');
  const commit1 = await efiImport.commit(SLUG, commitLines, { userName: 'test-modulo63' });
  console.log(JSON.stringify(commit1, null, 2));

  console.log('\n=== COMMIT (2a vez — duplicidade) ===');
  const commit2 = await efiImport.commit(SLUG, commitLines, { userName: 'test-modulo63' });
  console.log(JSON.stringify(commit2, null, 2));

  const [inv] = await conn.query(
    `SELECT id, client_id, contract_id, gateway_charge_id, status, total, notes FROM invoices WHERE gateway_charge_id IN (?)`,
    [TEST_CHARGES],
  );
  console.log('\n=== INVOICES CRIADAS ===');
  console.log(JSON.stringify(inv, null, 2));

  console.log('\n=== CLEANUP ===');
  const [del] = await conn.query(`DELETE FROM invoices WHERE gateway_charge_id IN (?)`, [TEST_CHARGES]);
  console.log('deleted:', del.affectedRows);

  await conn.end();
  await app.close();
  fs.unlinkSync(xlsPath);
  console.log('\nTEST_OK');
})().catch((e) => {
  console.error('FAIL', e);
  process.exit(1);
});
