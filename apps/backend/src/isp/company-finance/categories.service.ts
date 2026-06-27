import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoriesService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  async findAll(slug: string, type?: string) {
    const schema = this.schema(slug);
    let sql = `SELECT * FROM \`${schema}\`.\`fin_categories\` WHERE active = 1`;
    const params: unknown[] = [];
    if (type) {
      sql += ' AND type = ?';
      params.push(type);
    }
    sql += ' ORDER BY is_default DESC, name ASC';
    return this.dataSource.query(sql, params);
  }

  async findOne(slug: string, id: number) {
    const schema = this.schema(slug);
    const [row] = await this.dataSource.query(
      `SELECT * FROM \`${schema}\`.\`fin_categories\` WHERE id = ?`,
      [id],
    );
    if (!row) throw new NotFoundException('Categoria nao encontrada');
    return row;
  }

  async create(slug: string, dto: CreateCategoryDto) {
    const schema = this.schema(slug);
    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.\`fin_categories\` (name, type, is_default, active) VALUES (?, ?, 0, 1)`,
      [dto.name, dto.type],
    );
    return this.findOne(slug, result.insertId);
  }

  async update(slug: string, id: number, dto: UpdateCategoryDto) {
    const category = await this.findOne(slug, id);
    if (category.is_default) {
      throw new BadRequestException('Categorias padrao do sistema nao podem ser alteradas');
    }
    if (!dto.name) return category;

    const schema = this.schema(slug);
    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`fin_categories\` SET name = ? WHERE id = ?`,
      [dto.name, id],
    );
    return this.findOne(slug, id);
  }

  async toggleActive(slug: string, id: number) {
    const category = await this.findOne(slug, id);
    if (category.is_default) {
      throw new BadRequestException('Categorias padrao do sistema nao podem ser desativadas');
    }

    const schema = this.schema(slug);
    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`fin_categories\` SET active = ? WHERE id = ?`,
      [category.active ? 0 : 1, id],
    );
    return this.findOne(slug, id);
  }

  async findSubtypes(slug: string, categoryId: number) {
    await this.findOne(slug, categoryId);
    const schema = this.schema(slug);
    return this.dataSource.query(
      `SELECT * FROM \`${schema}\`.\`fin_expense_subtypes\`
       WHERE category_id = ? AND active = 1
       ORDER BY is_default DESC, name ASC`,
      [categoryId],
    );
  }
}
