import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateStockLocationDto } from './dto/create-stock-location.dto';
import { UpdateStockLocationDto } from './dto/update-stock-location.dto';

const STOCK_LOCATION_COLS =
  'id, name, type, city, is_active, created_at, updated_at';

@Injectable()
export class StockLocationsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  async findAll(slug: string) {
    try {
      const schema = this.schema(slug);
      return this.dataSource.query(
        `SELECT ${STOCK_LOCATION_COLS} FROM \`${schema}\`.\`stock_locations\` ORDER BY name ASC`,
      );
    } catch (error) {
      throw new BadRequestException('Erro ao listar locais de estoque');
    }
  }

  async findOne(slug: string, id: number) {
    try {
      const schema = this.schema(slug);
      const [row] = await this.dataSource.query(
        `SELECT ${STOCK_LOCATION_COLS} FROM \`${schema}\`.\`stock_locations\` WHERE id = ?`,
        [id],
      );
      if (!row) throw new NotFoundException('Local de estoque nao encontrado');
      return row;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException('Erro ao buscar local de estoque');
    }
  }

  async create(slug: string, dto: CreateStockLocationDto) {
    try {
      const schema = this.schema(slug);
      const result = await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`stock_locations\` (name, type, city, is_active) VALUES (?, ?, ?, 1)`,
        [dto.name, dto.type || 'outro', dto.city || null],
      );
      return this.findOne(slug, result.insertId);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException('Erro ao criar local de estoque');
    }
  }

  async update(slug: string, id: number, dto: UpdateStockLocationDto) {
    try {
      await this.findOne(slug, id);

      const fields: string[] = [];
      const values: unknown[] = [];

      if (dto.name !== undefined) {
        fields.push('name = ?');
        values.push(dto.name);
      }
      if (dto.type !== undefined) {
        fields.push('type = ?');
        values.push(dto.type);
      }
      if (dto.city !== undefined) {
        fields.push('city = ?');
        values.push(dto.city);
      }
      if (dto.is_active !== undefined) {
        fields.push('is_active = ?');
        values.push(dto.is_active ? 1 : 0);
      }

      if (fields.length === 0) {
        return this.findOne(slug, id);
      }

      const schema = this.schema(slug);
      values.push(id);
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`stock_locations\` SET ${fields.join(', ')} WHERE id = ?`,
        values,
      );
      return this.findOne(slug, id);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException('Erro ao atualizar local de estoque');
    }
  }

  async remove(slug: string, id: number) {
    try {
      await this.findOne(slug, id);
      const schema = this.schema(slug);
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`stock_locations\` SET is_active = 0 WHERE id = ?`,
        [id],
      );
      return this.findOne(slug, id);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException('Erro ao desativar local de estoque');
    }
  }

  async assertLocationExists(slug: string, locationId: number) {
    const schema = this.schema(slug);
    const [row] = await this.dataSource.query(
      `SELECT id, is_active FROM \`${schema}\`.\`stock_locations\` WHERE id = ?`,
      [locationId],
    );
    if (!row) {
      throw new BadRequestException('Local de estoque informado nao existe');
    }
    return row;
  }
}
