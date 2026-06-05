import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class NotesService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  async findAll(slug: string, clientId: string) {
    const s = this.schema(slug);
    return this.dataSource.query(
      `SELECT
        n.*,
        u.name AS created_by_name,
        sp.name AS plan_name
      FROM \`${s}\`.client_notes n
      LEFT JOIN \`${s}\`.isp_users u ON u.id = n.created_by
      LEFT JOIN \`${s}\`.contracts ct ON ct.id = n.contract_id
      LEFT JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE n.client_id = ?
      ORDER BY n.created_at DESC`,
      [clientId],
    );
  }

  async create(
    slug: string,
    clientId: string,
    contractId: string | null,
    note: string,
    userId?: string,
  ) {
    if (!contractId) {
      throw new BadRequestException('Contrato obrigatorio para anotacao');
    }
    if (!note?.trim()) {
      throw new BadRequestException('Texto da anotacao obrigatorio');
    }

    const s = this.schema(slug);
    const result = await this.dataSource.query(
      `INSERT INTO \`${s}\`.client_notes
        (client_id, contract_id, note, created_by)
      VALUES (?, ?, ?, ?)`,
      [clientId, contractId, note.trim(), userId || null],
    );

    return { id: result.insertId, message: 'Anotacao salva com sucesso' };
  }

  async remove(slug: string, id: number) {
    const s = this.schema(slug);
    await this.dataSource.query(
      `DELETE FROM \`${s}\`.client_notes WHERE id = ?`,
      [id],
    );
    return { message: 'Anotacao removida' };
  }
}
