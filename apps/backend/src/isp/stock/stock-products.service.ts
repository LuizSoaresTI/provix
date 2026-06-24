import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateStockProductDto } from './dto/create-stock-product.dto';
import { UpdateStockProductDto } from './dto/update-stock-product.dto';
import { StockLocationsService } from './stock-locations.service';

const STOCK_PRODUCT_COLS = `id, internal_code, name, barcode, category, manufacturer, model,
  unit_cost, unit_price, unit_of_measure, tracks_serial, min_stock_alert,
  default_location_id, is_active, created_at, updated_at`;

@Injectable()
export class StockProductsService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private stockLocationsService: StockLocationsService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private parseActiveFilter(ativo?: string): boolean | null {
    if (ativo === undefined || ativo === '') return null;
    const normalized = ativo.toLowerCase();
    if (['true', '1', 'ativo'].includes(normalized)) return true;
    if (['false', '0', 'inativo'].includes(normalized)) return false;
    throw new BadRequestException(
      'Filtro ativo invalido. Use: true, false, ativo ou inativo',
    );
  }

  async findAll(
    slug: string,
    filters?: { nome?: string; categoria?: string; ativo?: string },
  ) {
    try {
      const schema = this.schema(slug);
      let sql = `SELECT ${STOCK_PRODUCT_COLS} FROM \`${schema}\`.\`stock_products\` WHERE 1=1`;
      const params: unknown[] = [];

      if (filters?.nome) {
        sql += ' AND name LIKE ?';
        params.push(`%${filters.nome}%`);
      }
      if (filters?.categoria) {
        sql += ' AND category = ?';
        params.push(filters.categoria);
      }

      const activeFilter = this.parseActiveFilter(filters?.ativo);
      if (activeFilter === true) {
        sql += ' AND is_active = 1';
      } else if (activeFilter === false) {
        sql += ' AND is_active = 0';
      }

      sql += ' ORDER BY name ASC';
      return this.dataSource.query(sql, params);
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('Erro ao listar produtos de estoque');
    }
  }

  async findOne(slug: string, id: number) {
    try {
      const schema = this.schema(slug);
      const [row] = await this.dataSource.query(
        `SELECT ${STOCK_PRODUCT_COLS} FROM \`${schema}\`.\`stock_products\` WHERE id = ?`,
        [id],
      );
      if (!row) throw new NotFoundException('Produto de estoque nao encontrado');
      return row;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException('Erro ao buscar produto de estoque');
    }
  }

  async create(slug: string, dto: CreateStockProductDto) {
    try {
      if (dto.default_location_id) {
        await this.stockLocationsService.assertLocationExists(
          slug,
          dto.default_location_id,
        );
      }

      const schema = this.schema(slug);
      const result = await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`stock_products\`
         (internal_code, name, barcode, category, manufacturer, model, unit_cost, unit_price,
          unit_of_measure, tracks_serial, min_stock_alert, default_location_id, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          dto.internal_code || null,
          dto.name,
          dto.barcode || null,
          dto.category || null,
          dto.manufacturer || null,
          dto.model || null,
          dto.unit_cost ?? null,
          dto.unit_price ?? null,
          dto.unit_of_measure || 'unidade',
          dto.tracks_serial ? 1 : 0,
          dto.min_stock_alert ?? null,
          dto.default_location_id ?? null,
        ],
      );
      return this.findOne(slug, result.insertId);
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new BadRequestException('Erro ao criar produto de estoque');
    }
  }

  private async assertTracksSerialChangeAllowed(
    slug: string,
    productId: number,
    currentTracksSerial: unknown,
    newTracksSerial: boolean,
  ) {
    const wasTracking = !!currentTracksSerial;
    if (wasTracking && newTracksSerial === false) {
      const schema = this.schema(slug);
      const [countRow] = await this.dataSource.query(
        `SELECT COUNT(*) AS total FROM \`${schema}\`.\`stock_items\` WHERE product_id = ?`,
        [productId],
      );
      if (Number(countRow?.total) > 0) {
        throw new BadRequestException(
          'Nao e possivel desativar o rastreamento por serie deste produto porque ja existem itens de estoque vinculados. Remova ou transfira os itens antes de alterar esta configuracao.',
        );
      }
    }
  }

  async update(slug: string, id: number, dto: UpdateStockProductDto) {
    try {
      const product = await this.findOne(slug, id);

      if (dto.tracks_serial !== undefined) {
        await this.assertTracksSerialChangeAllowed(
          slug,
          id,
          product.tracks_serial,
          dto.tracks_serial,
        );
      }

      if (dto.default_location_id) {
        await this.stockLocationsService.assertLocationExists(
          slug,
          dto.default_location_id,
        );
      }

      const fields: string[] = [];
      const values: unknown[] = [];

      if (dto.internal_code !== undefined) {
        fields.push('internal_code = ?');
        values.push(dto.internal_code || null);
      }
      if (dto.name !== undefined) {
        fields.push('name = ?');
        values.push(dto.name);
      }
      if (dto.barcode !== undefined) {
        fields.push('barcode = ?');
        values.push(dto.barcode || null);
      }
      if (dto.category !== undefined) {
        fields.push('category = ?');
        values.push(dto.category || null);
      }
      if (dto.manufacturer !== undefined) {
        fields.push('manufacturer = ?');
        values.push(dto.manufacturer || null);
      }
      if (dto.model !== undefined) {
        fields.push('model = ?');
        values.push(dto.model || null);
      }
      if (dto.unit_cost !== undefined) {
        fields.push('unit_cost = ?');
        values.push(dto.unit_cost);
      }
      if (dto.unit_price !== undefined) {
        fields.push('unit_price = ?');
        values.push(dto.unit_price);
      }
      if (dto.unit_of_measure !== undefined) {
        fields.push('unit_of_measure = ?');
        values.push(dto.unit_of_measure);
      }
      if (dto.tracks_serial !== undefined) {
        fields.push('tracks_serial = ?');
        values.push(dto.tracks_serial ? 1 : 0);
      }
      if (dto.min_stock_alert !== undefined) {
        fields.push('min_stock_alert = ?');
        values.push(dto.min_stock_alert);
      }
      if (dto.default_location_id !== undefined) {
        fields.push('default_location_id = ?');
        values.push(dto.default_location_id);
      }
      if (dto.is_active !== undefined) {
        fields.push('is_active = ?');
        values.push(dto.is_active ? 1 : 0);
      }

      if (fields.length === 0) {
        return product;
      }

      const schema = this.schema(slug);
      values.push(id);
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`stock_products\` SET ${fields.join(', ')} WHERE id = ?`,
        values,
      );
      return this.findOne(slug, id);
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new BadRequestException('Erro ao atualizar produto de estoque');
    }
  }

  async remove(slug: string, id: number) {
    try {
      await this.findOne(slug, id);
      const schema = this.schema(slug);
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`stock_products\` SET is_active = 0 WHERE id = ?`,
        [id],
      );
      return this.findOne(slug, id);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException('Erro ao desativar produto de estoque');
    }
  }
}
