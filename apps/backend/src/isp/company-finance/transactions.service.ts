import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { CategoriesService } from './categories.service';

type TransactionFilters = {
  type?: string;
  dateFrom?: string;
  dateTo?: string;
};

@Injectable()
export class TransactionsService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private categoriesService: CategoriesService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  async findAll(slug: string, filters?: TransactionFilters) {
    const schema = this.schema(slug);
    let where = 'WHERE 1=1';
    const params: unknown[] = [];

    if (filters?.type) {
      where += ' AND t.type = ?';
      params.push(filters.type);
    }
    if (filters?.dateFrom) {
      where += ' AND t.transaction_date >= ?';
      params.push(filters.dateFrom);
    }
    if (filters?.dateTo) {
      where += ' AND t.transaction_date <= ?';
      params.push(filters.dateTo);
    }

    return this.dataSource.query(
      `SELECT t.*, c.name AS category_name
       FROM \`${schema}\`.\`fin_transactions\` t
       LEFT JOIN \`${schema}\`.\`fin_categories\` c ON c.id = t.category_id
       ${where}
       ORDER BY t.transaction_date DESC, t.id DESC`,
      params,
    );
  }

  async findOne(slug: string, id: number) {
    const schema = this.schema(slug);
    const [row] = await this.dataSource.query(
      `SELECT t.*, c.name AS category_name
       FROM \`${schema}\`.\`fin_transactions\` t
       LEFT JOIN \`${schema}\`.\`fin_categories\` c ON c.id = t.category_id
       WHERE t.id = ?`,
      [id],
    );
    if (!row) throw new NotFoundException('Lancamento nao encontrado');
    return row;
  }

  async create(slug: string, dto: CreateTransactionDto, createdBy?: number) {
    if (dto.categoryId) {
      await this.categoriesService.findOne(slug, dto.categoryId);
    }

    const schema = this.schema(slug);
    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.\`fin_transactions\`
        (type, category_id, description, amount, transaction_date, payment_method, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dto.type,
        dto.categoryId || null,
        dto.description,
        dto.amount,
        dto.transactionDate,
        dto.paymentMethod || null,
        dto.notes || null,
        createdBy || null,
      ],
    );
    return this.findOne(slug, result.insertId);
  }

  async delete(slug: string, id: number) {
    await this.findOne(slug, id);
    const schema = this.schema(slug);
    await this.dataSource.query(
      `DELETE FROM \`${schema}\`.\`fin_transactions\` WHERE id = ?`,
      [id],
    );
    return { message: 'Lancamento excluido' };
  }
}
