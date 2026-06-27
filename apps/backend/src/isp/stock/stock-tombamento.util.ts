import { BadRequestException } from '@nestjs/common';
import { QueryRunner } from 'typeorm';

export function tombamentoPrefix(providerSlug: string): string {
  const cleaned = providerSlug.replace(/[^a-z0-9]/gi, '').toUpperCase();
  return (cleaned.substring(0, 4) || 'PRVX').substring(0, 4);
}

export async function generateUniqueTombamentoCode(
  queryRunner: QueryRunner,
  schema: string,
  providerSlug: string,
): Promise<string> {
  const prefix = tombamentoPrefix(providerSlug);

  const rows = await queryRunner.query(
    `SELECT tombamento_code FROM \`${schema}\`.\`stock_items\`
     WHERE tombamento_code LIKE ?
     ORDER BY id DESC LIMIT 1`,
    [`${prefix}-%`],
  );

  let nextSeq = 1;
  const latest = rows[0]?.tombamento_code as string | undefined;
  if (latest) {
    const match = latest.match(/-(\d+)$/);
    if (match) {
      nextSeq = parseInt(match[1], 10) + 1;
    }
  }

  for (let attempt = 0; attempt < 100; attempt++) {
    const code = `${prefix}-${String(nextSeq + attempt).padStart(6, '0')}`;
    const existing = await queryRunner.query(
      `SELECT id FROM \`${schema}\`.\`stock_items\` WHERE tombamento_code = ? LIMIT 1`,
      [code],
    );
    if (!existing[0]) {
      return code;
    }
  }

  throw new BadRequestException(
    'Nao foi possivel gerar codigo de tombamento unico. Tente novamente.',
  );
}

export function extractTombamentoCode(input: string): string {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/\/e\/([^/?#]+)\/?$/i);
  if (urlMatch) {
    return decodeURIComponent(urlMatch[1]);
  }
  return trimmed;
}
