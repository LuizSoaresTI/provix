import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateAccountsReceivableDto } from './dto/create-accounts-receivable.dto';
import { UpdateAccountsReceivableDto } from './dto/update-accounts-receivable.dto';
import { ReceiveAccountDto } from './dto/receive-account.dto';

type ReceivableFilters = {
  status?: string;
  type?: string;
  dateFrom?: string;
  dateTo?: string;
};

@Injectable()
export class AccountsReceivableService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  async findAll(slug: string, filters?: ReceivableFilters) {
    const schema = this.schema(slug);
    let where = 'WHERE 1=1';
    const params: unknown[] = [];

    if (filters?.status) {
      where += ' AND ar.status = ?';
      params.push(filters.status);
    }
    if (filters?.type) {
      where += ' AND ar.type = ?';
      params.push(filters.type);
    }
    if (filters?.dateFrom) {
      where += ' AND ar.due_date >= ?';
      params.push(filters.dateFrom);
    }
    if (filters?.dateTo) {
      where += ' AND ar.due_date <= ?';
      params.push(filters.dateTo);
    }

    return this.dataSource.query(
      `SELECT ar.*, c.name AS linked_client_name
       FROM \`${schema}\`.\`fin_accounts_receivable\` ar
       LEFT JOIN \`${schema}\`.\`clients\` c ON c.id = ar.client_id
       ${where}
       ORDER BY ar.due_date ASC, ar.id DESC`,
      params,
    );
  }

  async findOne(slug: string, id: number) {
    const schema = this.schema(slug);
    const [row] = await this.dataSource.query(
      `SELECT ar.*, c.name AS linked_client_name
       FROM \`${schema}\`.\`fin_accounts_receivable\` ar
       LEFT JOIN \`${schema}\`.\`clients\` c ON c.id = ar.client_id
       WHERE ar.id = ?`,
      [id],
    );
    if (!row) throw new NotFoundException('Conta a receber nao encontrada');
    return row;
  }

  private async resolveClientName(schema: string, clientId?: number, clientName?: string) {
    if (!clientId) return clientName || null;

    const [client] = await this.dataSource.query(
      `SELECT name FROM \`${schema}\`.\`clients\` WHERE id = ?`,
      [clientId],
    );
    if (!client) throw new NotFoundException('Cliente nao encontrado');
    return client.name;
  }

  async create(slug: string, dto: CreateAccountsReceivableDto, createdBy?: number) {
    const schema = this.schema(slug);
    const resolvedClientName = await this.resolveClientName(schema, dto.clientId, dto.clientName);

    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.\`fin_accounts_receivable\`
        (type, description, client_id, client_name, amount, due_date, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dto.type,
        dto.description,
        dto.clientId || null,
        resolvedClientName,
        dto.amount,
        dto.dueDate,
        dto.notes || null,
        createdBy || null,
      ],
    );
    return this.findOne(slug, result.insertId);
  }

  async update(slug: string, id: number, dto: UpdateAccountsReceivableDto) {
    const account = await this.findOne(slug, id);
    if (account.status !== 'pending') {
      throw new BadRequestException('Somente contas pendentes podem ser editadas');
    }

    const schema = this.schema(slug);
    const fields: string[] = [];
    const values: unknown[] = [];

    if (dto.type !== undefined) { fields.push('type = ?'); values.push(dto.type); }
    if (dto.description !== undefined) { fields.push('description = ?'); values.push(dto.description); }
    if (dto.amount !== undefined) { fields.push('amount = ?'); values.push(dto.amount); }
    if (dto.dueDate !== undefined) { fields.push('due_date = ?'); values.push(dto.dueDate); }
    if (dto.notes !== undefined) { fields.push('notes = ?'); values.push(dto.notes); }

    if (dto.clientId !== undefined || dto.clientName !== undefined) {
      const clientId = dto.clientId !== undefined ? dto.clientId : account.client_id;
      const clientName = dto.clientName !== undefined ? dto.clientName : account.client_name;
      const resolved = await this.resolveClientName(schema, clientId || undefined, clientName || undefined);
      fields.push('client_id = ?');
      values.push(clientId || null);
      fields.push('client_name = ?');
      values.push(resolved);
    }

    if (fields.length > 0) {
      values.push(id);
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`fin_accounts_receivable\` SET ${fields.join(', ')} WHERE id = ?`,
        values,
      );
    }

    return this.findOne(slug, id);
  }

  async receive(slug: string, id: number, dto: ReceiveAccountDto) {
    const account = await this.findOne(slug, id);
    if (account.status === 'cancelled') {
      throw new BadRequestException('Conta cancelada nao pode ser recebida');
    }
    if (account.status === 'received') {
      throw new BadRequestException('Conta ja foi recebida');
    }

    const receivedAt = dto.receivedAt || new Date().toISOString().slice(0, 19).replace('T', ' ');
    const schema = this.schema(slug);

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`fin_accounts_receivable\`
       SET status = 'received', received_at = ?, received_amount = ?, payment_method = ?
       WHERE id = ?`,
      [receivedAt, dto.receivedAmount, dto.paymentMethod, id],
    );

    return this.findOne(slug, id);
  }

  async cancel(slug: string, id: number) {
    const account = await this.findOne(slug, id);
    if (account.status !== 'pending') {
      throw new BadRequestException('Somente contas pendentes podem ser canceladas');
    }

    const schema = this.schema(slug);
    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`fin_accounts_receivable\` SET status = 'cancelled' WHERE id = ?`,
      [id],
    );

    return this.findOne(slug, id);
  }

  async getStats(slug: string) {
    const schema = this.schema(slug);
    const monthStart = `${new Date().toISOString().slice(0, 7)}-01`;

    const [pending] = await this.dataSource.query(
      `SELECT COALESCE(SUM(amount), 0) AS total
       FROM \`${schema}\`.\`fin_accounts_receivable\`
       WHERE status = 'pending'`,
    );

    const [receivedMonth] = await this.dataSource.query(
      `SELECT COALESCE(SUM(received_amount), 0) AS total
       FROM \`${schema}\`.\`fin_accounts_receivable\`
       WHERE status = 'received' AND received_at >= ?`,
      [monthStart],
    );

    return {
      totalPending: +pending.total,
      totalReceivedThisMonth: +receivedMonth.total,
    };
  }
}
