import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { StockRemoverContratoDto } from './dto/stock-remover-contrato.dto';
import { StockLocationsService } from './stock-locations.service';
import { StockItemsService } from './stock-items.service';
import { extractTombamentoCode } from './stock-tombamento.util';
import {
  STOCK_MOVEMENT_COLS,
} from './stock.constants';

const CONTRACT_STOCK_ITEM_SELECT = `csi.id AS link_id, csi.contract_id, csi.stock_item_id,
  csi.installed_at, csi.removed_at, csi.install_latitude, csi.install_longitude,
  csi.created_at AS link_created_at,
  si.id AS item_id, si.product_id, si.serial_number, si.tombamento_code, si.status,
  si.current_location_id, si.current_technician_id, si.notes,
  si.created_at AS item_created_at, si.updated_at AS item_updated_at,
  sp.id AS product_id, sp.internal_code, sp.name AS product_name, sp.barcode,
  sp.category, sp.manufacturer, sp.unit_of_measure, sp.tracks_serial`;

@Injectable()
export class ContractStockService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private stockLocationsService: StockLocationsService,
    private stockItemsService: StockItemsService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  async findByContract(slug: string, contractId: number) {
    const schema = this.schema(slug);
    await this.assertContractExists(schema, contractId);

    const rows = await this.dataSource.query(
      `SELECT ${CONTRACT_STOCK_ITEM_SELECT}
       FROM \`${schema}\`.\`contract_stock_items\` csi
       INNER JOIN \`${schema}\`.\`stock_items\` si ON si.id = csi.stock_item_id
       INNER JOIN \`${schema}\`.\`stock_products\` sp ON sp.id = si.product_id
       WHERE csi.contract_id = ?
       ORDER BY csi.removed_at IS NULL DESC, csi.installed_at DESC`,
      [contractId],
    );

    const mapRow = (row: Record<string, unknown>) => ({
      link: {
        id: row.link_id,
        contract_id: row.contract_id,
        stock_item_id: row.stock_item_id,
        installed_at: row.installed_at,
        removed_at: row.removed_at,
        install_latitude:
          row.install_latitude != null ? String(row.install_latitude) : null,
        install_longitude:
          row.install_longitude != null ? String(row.install_longitude) : null,
        created_at: row.link_created_at,
      },
      item: {
        id: row.item_id,
        product_id: row.product_id,
        serial_number: row.serial_number,
        tombamento_code: row.tombamento_code,
        status: row.status,
        current_location_id: row.current_location_id,
        current_technician_id: row.current_technician_id,
        notes: row.notes,
        created_at: row.item_created_at,
        updated_at: row.item_updated_at,
      },
      product: {
        id: row.product_id,
        internal_code: row.internal_code,
        name: row.product_name,
        barcode: row.barcode,
        category: row.category,
        manufacturer: row.manufacturer,
        unit_of_measure: row.unit_of_measure,
        tracks_serial: row.tracks_serial,
      },
    });

    const installed: ReturnType<typeof mapRow>[] = [];
    const history: ReturnType<typeof mapRow>[] = [];

    for (const row of rows) {
      const mapped = mapRow(row);
      if (row.removed_at) {
        history.push(mapped);
      } else {
        installed.push(mapped);
      }
    }

    return {
      contract_id: contractId,
      installed,
      history,
    };
  }

  async removerDoContrato(
    slug: string,
    dto: StockRemoverContratoDto,
    userId?: number,
  ) {
    if (!dto.stock_item_id && !dto.tombamento_code) {
      throw new BadRequestException(
        'Informe stock_item_id ou tombamento_code para remover o equipamento do contrato',
      );
    }

    const schema = this.schema(slug);
    await this.assertContractExists(schema, dto.contract_id);

    let itemId = dto.stock_item_id;
    if (!itemId && dto.tombamento_code) {
      const code = extractTombamentoCode(dto.tombamento_code);
      const [found] = await this.dataSource.query(
        `SELECT id FROM \`${schema}\`.\`stock_items\` WHERE tombamento_code = ?`,
        [code],
      );
      if (!found) {
        throw new NotFoundException(
          `Nenhum item encontrado para o codigo de tombamento "${code}"`,
        );
      }
      itemId = found.id;
    }

    const item = await this.stockItemsService.findOneById(slug, itemId!);

    if (item.status !== 'instalado_cliente') {
      throw new BadRequestException(
        'Somente itens com status instalado_cliente podem ser removidos de um contrato por este endpoint',
      );
    }

    const [link] = await this.dataSource.query(
      `SELECT csi.id AS link_id, csi.contract_id, csi.stock_item_id,
              csi.installed_at, csi.removed_at, csi.created_at AS link_created_at
       FROM \`${schema}\`.\`contract_stock_items\` csi
       WHERE csi.contract_id = ? AND csi.stock_item_id = ? AND csi.removed_at IS NULL`,
      [dto.contract_id, itemId],
    );

    if (!link) {
      throw new BadRequestException(
        'Este item nao esta vinculado ativamente a este contrato',
      );
    }

    const comDefeito = !!dto.com_defeito;

    if (!comDefeito && !dto.destination_location_id) {
      throw new BadRequestException(
        'destination_location_id obrigatorio quando o equipamento nao e marcado com defeito',
      );
    }

    if (!comDefeito) {
      await this.stockLocationsService.assertLocationExists(
        slug,
        dto.destination_location_id!,
      );
    }

    const occurredAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const targetStatus = comDefeito ? 'com_defeito' : 'em_estoque';
    const destinationLocationId = comDefeito
      ? null
      : dto.destination_location_id!;

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await queryRunner.query(
        `UPDATE \`${schema}\`.\`contract_stock_items\`
         SET removed_at = ?
         WHERE id = ?`,
        [occurredAt, link.link_id],
      );

      if (comDefeito) {
        await queryRunner.query(
          `UPDATE \`${schema}\`.\`stock_items\`
           SET status = ?, current_location_id = NULL, current_technician_id = NULL
           WHERE id = ?`,
          [targetStatus, itemId],
        );
      } else {
        await queryRunner.query(
          `UPDATE \`${schema}\`.\`stock_items\`
           SET status = ?, current_location_id = ?, current_technician_id = NULL
           WHERE id = ?`,
          [targetStatus, destinationLocationId, itemId],
        );
      }

      const movementResult = await queryRunner.query(
        `INSERT INTO \`${schema}\`.\`stock_movements\`
         (movement_type, item_id, product_id, destination_location_id,
          contract_id, performed_by_user_id, occurred_at, notes)
         VALUES ('entrada_devolucao_cliente', ?, ?, ?, ?, ?, ?, ?)`,
        [
          itemId,
          item.product_id,
          destinationLocationId,
          dto.contract_id,
          userId ?? null,
          occurredAt,
          dto.notes || null,
        ],
      );

      const [updatedLink] = await queryRunner.query(
        `SELECT csi.id AS link_id, csi.contract_id, csi.stock_item_id,
                csi.installed_at, csi.removed_at, csi.created_at AS link_created_at
         FROM \`${schema}\`.\`contract_stock_items\` csi WHERE csi.id = ?`,
        [link.link_id],
      );
      const [updatedItem] = await queryRunner.query(
        `SELECT si.id AS item_id, si.product_id, si.serial_number, si.tombamento_code,
                si.status, si.current_location_id, si.current_technician_id, si.notes,
                si.created_at AS item_created_at, si.updated_at AS item_updated_at
         FROM \`${schema}\`.\`stock_items\` si WHERE si.id = ?`,
        [itemId],
      );
      const [movement] = await queryRunner.query(
        `SELECT ${STOCK_MOVEMENT_COLS} FROM \`${schema}\`.\`stock_movements\` sm WHERE sm.id = ?`,
        [movementResult.insertId],
      );

      await queryRunner.commitTransaction();

      return {
        com_defeito: comDefeito,
        link: updatedLink,
        item: updatedItem,
        movement,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }
      throw new BadRequestException(
        'Erro ao remover equipamento do contrato',
      );
    } finally {
      await queryRunner.release();
    }
  }

  private async assertContractExists(schema: string, contractId: number) {
    const [row] = await this.dataSource.query(
      `SELECT id, status FROM \`${schema}\`.\`contracts\` WHERE id = ?`,
      [contractId],
    );
    if (!row) {
      throw new NotFoundException('Contrato nao encontrado');
    }
    return row;
  }
}
