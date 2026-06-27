import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateAccountsPayableDto } from './dto/create-accounts-payable.dto';
import { UpdateAccountsPayableDto } from './dto/update-accounts-payable.dto';
import { PayAccountDto } from './dto/pay-account.dto';
import { CategoriesService } from './categories.service';

type PayableFilters = {
  status?: string;
  categoryId?: string;
  dateFrom?: string;
  dateTo?: string;
};

@Injectable()
export class AccountsPayableService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private categoriesService: CategoriesService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private baseSelect(schema: string) {
    return `
      SELECT ap.*,
        c.name AS category_name,
        st.name AS subtype_name
      FROM \`${schema}\`.\`fin_accounts_payable\` ap
      JOIN \`${schema}\`.\`fin_categories\` c ON c.id = ap.category_id
      LEFT JOIN \`${schema}\`.\`fin_expense_subtypes\` st ON st.id = ap.subtype_id
    `;
  }

  async findAll(slug: string, filters?: PayableFilters) {
    const schema = this.schema(slug);
    let where = 'WHERE 1=1';
    const params: unknown[] = [];

    if (filters?.status) {
      where += ' AND ap.status = ?';
      params.push(filters.status);
    }
    if (filters?.categoryId) {
      where += ' AND ap.category_id = ?';
      params.push(+filters.categoryId);
    }
    if (filters?.dateFrom) {
      where += ' AND ap.due_date >= ?';
      params.push(filters.dateFrom);
    }
    if (filters?.dateTo) {
      where += ' AND ap.due_date <= ?';
      params.push(filters.dateTo);
    }

    return this.dataSource.query(
      `${this.baseSelect(schema)} ${where} ORDER BY ap.due_date ASC, ap.id DESC`,
      params,
    );
  }

  async findOne(slug: string, id: number) {
    const schema = this.schema(slug);
    const [row] = await this.dataSource.query(
      `${this.baseSelect(schema)} WHERE ap.id = ?`,
      [id],
    );
    if (!row) throw new NotFoundException('Conta a pagar nao encontrada');
    return row;
  }

  async create(slug: string, dto: CreateAccountsPayableDto, createdBy?: number) {
    await this.categoriesService.findOne(slug, dto.categoryId);

    if (dto.subtypeId) {
      const subtypes = await this.categoriesService.findSubtypes(slug, dto.categoryId);
      if (!subtypes.some((s: { id: number }) => s.id === dto.subtypeId)) {
        throw new BadRequestException('Sub-tipo invalido para a categoria informada');
      }
    }

    const schema = this.schema(slug);
    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.\`fin_accounts_payable\`
        (category_id, subtype_id, description, supplier, amount, due_date, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dto.categoryId,
        dto.subtypeId || null,
        dto.description,
        dto.supplier || null,
        dto.amount,
        dto.dueDate,
        dto.notes || null,
        createdBy || null,
      ],
    );
    return this.findOne(slug, result.insertId);
  }

  async update(slug: string, id: number, dto: UpdateAccountsPayableDto) {
    const account = await this.findOne(slug, id);
    if (account.status !== 'pending') {
      throw new BadRequestException('Somente contas pendentes podem ser editadas');
    }

    const categoryId = dto.categoryId ?? account.category_id;
    if (dto.categoryId) await this.categoriesService.findOne(slug, dto.categoryId);

    if (dto.subtypeId) {
      const subtypes = await this.categoriesService.findSubtypes(slug, categoryId);
      if (!subtypes.some((s: { id: number }) => s.id === dto.subtypeId)) {
        throw new BadRequestException('Sub-tipo invalido para a categoria informada');
      }
    }

    const schema = this.schema(slug);
    const fields: string[] = [];
    const values: unknown[] = [];

    if (dto.categoryId !== undefined) { fields.push('category_id = ?'); values.push(dto.categoryId); }
    if (dto.subtypeId !== undefined) { fields.push('subtype_id = ?'); values.push(dto.subtypeId); }
    if (dto.description !== undefined) { fields.push('description = ?'); values.push(dto.description); }
    if (dto.supplier !== undefined) { fields.push('supplier = ?'); values.push(dto.supplier); }
    if (dto.amount !== undefined) { fields.push('amount = ?'); values.push(dto.amount); }
    if (dto.dueDate !== undefined) { fields.push('due_date = ?'); values.push(dto.dueDate); }
    if (dto.notes !== undefined) { fields.push('notes = ?'); values.push(dto.notes); }

    if (fields.length > 0) {
      values.push(id);
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`fin_accounts_payable\` SET ${fields.join(', ')} WHERE id = ?`,
        values,
      );
    }

    return this.findOne(slug, id);
  }

  async pay(slug: string, id: number, dto: PayAccountDto) {
    const account = await this.findOne(slug, id);
    if (account.status === 'cancelled') {
      throw new BadRequestException('Conta cancelada nao pode ser paga');
    }
    if (account.status === 'paid') {
      throw new BadRequestException('Conta ja esta paga');
    }

    const paidAt = dto.paidAt || new Date().toISOString().slice(0, 19).replace('T', ' ');
    const schema = this.schema(slug);

    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`fin_accounts_payable\`
       SET status = 'paid', paid_at = ?, paid_amount = ?, payment_method = ?
       WHERE id = ?`,
      [paidAt, dto.paidAmount, dto.paymentMethod, id],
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
      `UPDATE \`${schema}\`.\`fin_accounts_payable\` SET status = 'cancelled' WHERE id = ?`,
      [id],
    );

    return this.findOne(slug, id);
  }

  async getStats(slug: string) {
    const schema = this.schema(slug);
    const today = new Date().toISOString().slice(0, 10);
    const monthStart = `${today.slice(0, 7)}-01`;

    const [pending] = await this.dataSource.query(
      `SELECT COALESCE(SUM(amount), 0) AS total
       FROM \`${schema}\`.\`fin_accounts_payable\`
       WHERE status = 'pending'`,
    );

    const [overdue] = await this.dataSource.query(
      `SELECT COALESCE(SUM(amount), 0) AS total
       FROM \`${schema}\`.\`fin_accounts_payable\`
       WHERE status IN ('pending', 'overdue') AND due_date < ?`,
      [today],
    );

    const [paidMonth] = await this.dataSource.query(
      `SELECT COALESCE(SUM(paid_amount), 0) AS total
       FROM \`${schema}\`.\`fin_accounts_payable\`
       WHERE status = 'paid' AND paid_at >= ?`,
      [monthStart],
    );

    return {
      totalPending: +pending.total,
      totalOverdue: +overdue.total,
      totalPaidThisMonth: +paidMonth.total,
    };
  }
}
