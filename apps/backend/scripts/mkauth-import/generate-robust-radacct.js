#!/usr/bin/env node
/**
 * Gera radacct.sql sintetico grande para teste de streaming (50k+ linhas).
 * Uso: node scripts/mkauth-import/generate-robust-radacct.js [--lines=50000]
 */
const fs = require('fs');
const path = require('path');

const linesArg = process.argv.find((a) => a.startsWith('--lines='));
const totalNoiseLines = linesArg ? parseInt(linesArg.split('=')[1], 10) : 50000;
const outDir = path.join(__dirname, 'test-fixtures-robust');
const outFile = path.join(outDir, 'radacct.sql');

if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

const stream = fs.createWriteStream(outFile, { encoding: 'latin1' });

stream.write(
  'INSERT INTO `radacct` (`username`,`nasipaddress`,`acctstarttime`) VALUES\n',
);

const criticalSessions = [
  "('syn_multinas','192.168.10.1','2024-06-01 08:00:00')",
  "('syn_multinas','192.168.10.1','2024-08-15 09:30:00')",
  "('syn_multinas','192.168.10.1','2024-11-20 11:00:00')",
  "('syn_multinas','192.168.20.1','2025-06-25 16:45:00')",
  "('syn_normal01','192.168.20.1','2025-06-10 12:00:00')",
];

const rows = [...criticalSessions];

for (let i = 0; i < totalNoiseLines; i++) {
  const user = `noise_user_${String(i).padStart(5, '0')}`;
  const nas = i % 2 === 0 ? '192.168.10.1' : '192.168.20.1';
  const day = String((i % 28) + 1).padStart(2, '0');
  const month = String((i % 12) + 1).padStart(2, '0');
  const year = 2020 + (i % 5);
  rows.push(`('${user}','${nas}','${year}-${month}-${day} 10:00:00')`);
}

for (let i = 0; i < rows.length; i++) {
  const suffix = i < rows.length - 1 ? ',\n' : ';\n';
  stream.write(rows[i] + suffix);
}

stream.end(() => {
  const stat = fs.statSync(outFile);
  console.log(`Gerado: ${outFile}`);
  console.log(`Linhas de sessao: ${rows.length}`);
  console.log(`Tamanho: ${(stat.size / 1024 / 1024).toFixed(2)} MB`);
});
