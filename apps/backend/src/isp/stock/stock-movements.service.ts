import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';
import { StockEntradaDto } from './dto/stock-entrada.dto';
import { StockAcaoDto } from './dto/stock-acao.dto';
import { StockLocationsService } from './stock-locations.service';
import { StockProductsService } from './stock-products.service';
import { StockItemsService } from './stock-items.service';
import {
  generateUniqueTombamentoCode,
  extractTombamentoCode,
} from './stock-tombamento.util';
import {
  assertActionAllowed,
  getMovementTypeForAction,
  getTargetStatus,
  STOCK_ITEM_ACTION_LABELS,
  StockItemAction,
} from './stock-item-actions.constants';
import { StockItemStatus } from './stock-item.entity';
import { STOCK_ITEM_COLS, STOCK_MOVEMENT_COLS } from './stock.constants';
import { parseInstallGeoCoords } from './stock-geo.util';

@Injectable()
export class StockMovementsService {
  private readonly logger = new Logger(StockMovementsService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private stockLocationsService: StockLocationsService,
    private stockProductsService: StockProductsService,
    private stockItemsService: StockItemsService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private async resolveReplacementValue(
    queryRunner: QueryRunner,
    schema: string,
    itemId: number,
  ): Promise<string | null> {
    try {
      const [row] = await queryRunner.query(
        `SELECT sp.unit_price
         FROM \`${schema}\`.\`stock_items\` si
         INNER JOIN \`${schema}\`.\`stock_products\` sp ON sp.id = si.product_id
         WHERE si.id = ?`,
        [itemId],
      );
      if (row?.unit_price == null) {
        return null;
      }
      return String(row.unit_price);
    } catch (error) {
      this.logger.warn(
        `Falha ao buscar unit_price para replacement_value (item_id=${itemId}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  async registrarEntrada(
    slug: string,
    dto: StockEntradaDto,
    userId?: number,
  ) {
    const product = await this.stockProductsService.findOne(slug, dto.product_id);
    if (!product.is_active) {
      throw new BadRequestException('Produto inativo nao pode receber entrada');
    }

    await this.stockLocationsService.assertLocationExists(slug, dto.location_id);

    const tracksSerial = !!product.tracks_serial;
    const occurredAt = dto.occurred_at || new Date().toISOString().slice(0, 19).replace('T', ' ');

    if (tracksSerial) {
      return this.entradaItensSeriados(slug, dto, product, occurredAt, userId);
    }

    return this.entradaPorQuantidade(slug, dto, product, occurredAt, userId);
  }

  private async entradaItensSeriados(
    slug: string,
    dto: StockEntradaDto,
    product: { id: number },
    occurredAt: string,
    userId?: number,
  ) {
    const quantity = dto.quantity ?? 1;
    if (quantity < 1 || quantity > 500) {
      throw new BadRequestException('Quantidade deve estar entre 1 e 500');
    }

    if (dto.serial_numbers?.length) {
      if (dto.serial_numbers.length !== quantity) {
        throw new BadRequestException(
          'A lista de numeros de serie deve ter o mesmo tamanho da quantidade informada',
        );
      }
    }

    const schema = this.schema(slug);
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const createdItems: Record<string, unknown>[] = [];
      const createdMovements: Record<string, unknown>[] = [];

      for (let i = 0; i < quantity; i++) {
        const tombamentoCode = await generateUniqueTombamentoCode(
          queryRunner,
          schema,
          slug,
        );
        const serialNumber = dto.serial_numbers?.[i] || null;

        const itemResult = await queryRunner.query(
          `INSERT INTO \`${schema}\`.\`stock_items\`
           (product_id, serial_number, tombamento_code, status, current_location_id)
           VALUES (?, ?, ?, 'em_estoque', ?)`,
          [product.id, serialNumber, tombamentoCode, dto.location_id],
        );

        const itemId = itemResult.insertId;

        const movementResult = await queryRunner.query(
          `INSERT INTO \`${schema}\`.\`stock_movements\`
           (movement_type, item_id, product_id, destination_location_id,
            performed_by_user_id, occurred_at, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            dto.movement_type,
            itemId,
            product.id,
            dto.location_id,
            userId ?? null,
            occurredAt,
            dto.notes || null,
          ],
        );

        const [item] = await queryRunner.query(
          `SELECT ${STOCK_ITEM_COLS} FROM \`${schema}\`.\`stock_items\` si WHERE si.id = ?`,
          [itemId],
        );
        const [movement] = await queryRunner.query(
          `SELECT ${STOCK_MOVEMENT_COLS} FROM \`${schema}\`.\`stock_movements\` sm WHERE sm.id = ?`,
          [movementResult.insertId],
        );

        createdItems.push(item);
        createdMovements.push(movement);
      }

      await queryRunner.commitTransaction();

      return {
        type: 'serial',
        quantity,
        items: createdItems,
        movements: createdMovements,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('Erro ao registrar entrada de itens seriados');
    } finally {
      await queryRunner.release();
    }
  }

  private async entradaPorQuantidade(
    slug: string,
    dto: StockEntradaDto,
    product: { id: number },
    occurredAt: string,
    userId?: number,
  ) {
    const quantity = dto.quantity;
    if (!quantity || quantity <= 0) {
      throw new BadRequestException(
        'Quantidade obrigatoria para produtos sem rastreamento por serie',
      );
    }

    const schema = this.schema(slug);
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const movementResult = await queryRunner.query(
        `INSERT INTO \`${schema}\`.\`stock_movements\`
         (movement_type, product_id, quantity, destination_location_id,
          performed_by_user_id, occurred_at, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          dto.movement_type,
          product.id,
          quantity,
          dto.location_id,
          userId ?? null,
          occurredAt,
          dto.notes || null,
        ],
      );

      const [movement] = await queryRunner.query(
        `SELECT ${STOCK_MOVEMENT_COLS} FROM \`${schema}\`.\`stock_movements\` sm WHERE sm.id = ?`,
        [movementResult.insertId],
      );

      await queryRunner.commitTransaction();

      return {
        type: 'quantity',
        quantity,
        movement,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw new BadRequestException('Erro ao registrar entrada por quantidade');
    } finally {
      await queryRunner.release();
    }
  }

  async executarAcao(slug: string, dto: StockAcaoDto, userId?: number) {
    if (!dto.tombamento_code && !dto.item_id) {
      throw new BadRequestException(
        'Informe tombamento_code ou item_id para executar a acao',
      );
    }

    const schema = this.schema(slug);
    let item: Record<string, unknown>;

    if (dto.item_id) {
      item = await this.stockItemsService.findOneById(slug, dto.item_id);
    } else {
      const code = extractTombamentoCode(dto.tombamento_code!);
      const [found] = await this.dataSource.query(
        `SELECT ${STOCK_ITEM_COLS} FROM \`${schema}\`.\`stock_items\` si
         WHERE si.tombamento_code = ?`,
        [code],
      );
      if (!found) {
        throw new NotFoundException(
          `Nenhum item encontrado para o codigo de tombamento "${code}"`,
        );
      }
      item = found;
    }

    const currentStatus = item.status as StockItemStatus;
    const action = dto.action as StockItemAction;

    try {
      assertActionAllowed(currentStatus, action);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error
          ? error.message
          : `Acao "${STOCK_ITEM_ACTION_LABELS[action]}" nao permitida para o status atual`,
      );
    }

    await this.validateActionPayload(slug, action, currentStatus, dto, item);

    const movementType = getMovementTypeForAction(action, currentStatus);
    const targetStatus = getTargetStatus(action, currentStatus);
    const occurredAt = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const itemId = item.id as number;
      const originLocationId = (item.current_location_id as number | null) ?? null;
      const originTechnicianId =
        (item.current_technician_id as number | null) ?? null;

      let destinationLocationId: number | null = null;
      let destinationTechnicianId: number | null = null;
      let contractId: number | null = null;

      switch (action) {
        case 'enviar_tecnico':
          destinationTechnicianId = dto.destination_technician_id!;
          await queryRunner.query(
            `UPDATE \`${schema}\`.\`stock_items\`
             SET status = ?, current_location_id = NULL, current_technician_id = ?
             WHERE id = ?`,
            [targetStatus, destinationTechnicianId, itemId],
          );
          break;

        case 'transferir_local':
          destinationLocationId = dto.destination_location_id!;
          await queryRunner.query(
            `UPDATE \`${schema}\`.\`stock_items\`
             SET status = ?, current_location_id = ?, current_technician_id = NULL
             WHERE id = ?`,
            [targetStatus, destinationLocationId, itemId],
          );
          break;

        case 'instalar_cliente': {
          contractId = dto.contract_id!;
          const installGeo = parseInstallGeoCoords(
            dto.latitude,
            dto.longitude,
            `item_id=${itemId}, contract_id=${contractId}`,
          );
          const replacementValue = await this.resolveReplacementValue(
            queryRunner,
            schema,
            itemId,
          );
          await queryRunner.query(
            `UPDATE \`${schema}\`.\`stock_items\`
             SET status = ?, current_location_id = NULL, current_technician_id = NULL
             WHERE id = ?`,
            [targetStatus, itemId],
          );
          await queryRunner.query(
            `UPDATE \`${schema}\`.\`contract_stock_items\`
             SET removed_at = ?
             WHERE stock_item_id = ? AND removed_at IS NULL`,
            [occurredAt, itemId],
          );
          await queryRunner.query(
            `INSERT INTO \`${schema}\`.\`contract_stock_items\`
             (contract_id, stock_item_id, installed_at, install_latitude, install_longitude, replacement_value)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              contractId,
              itemId,
              occurredAt,
              installGeo.install_latitude,
              installGeo.install_longitude,
              replacementValue,
            ],
          );
          break;
        }

        case 'devolver_estoque':
          destinationLocationId = dto.destination_location_id!;
          await queryRunner.query(
            `UPDATE \`${schema}\`.\`stock_items\`
             SET status = ?, current_location_id = ?, current_technician_id = NULL
             WHERE id = ?`,
            [targetStatus, destinationLocationId, itemId],
          );
          if (currentStatus === 'instalado_cliente') {
            await queryRunner.query(
              `UPDATE \`${schema}\`.\`contract_stock_items\`
               SET removed_at = ?
               WHERE stock_item_id = ? AND removed_at IS NULL`,
              [occurredAt, itemId],
            );
          }
          break;

        case 'marcar_defeito':
          await queryRunner.query(
            `UPDATE \`${schema}\`.\`stock_items\`
             SET status = ?, current_location_id = NULL, current_technician_id = NULL
             WHERE id = ?`,
            [targetStatus, itemId],
          );
          await queryRunner.query(
            `UPDATE \`${schema}\`.\`contract_stock_items\`
             SET removed_at = ?
             WHERE stock_item_id = ? AND removed_at IS NULL`,
            [occurredAt, itemId],
          );
          break;

        case 'baixar':
          await queryRunner.query(
            `UPDATE \`${schema}\`.\`stock_items\`
             SET status = ?, current_location_id = NULL, current_technician_id = NULL
             WHERE id = ?`,
            [targetStatus, itemId],
          );
          break;
      }

      const movementResult = await queryRunner.query(
        `INSERT INTO \`${schema}\`.\`stock_movements\`
         (movement_type, item_id, product_id, origin_location_id, destination_location_id,
          destination_technician_id, contract_id, performed_by_user_id, occurred_at, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          movementType,
          itemId,
          item.product_id,
          originLocationId,
          destinationLocationId,
          destinationTechnicianId,
          contractId,
          userId ?? null,
          occurredAt,
          dto.notes || null,
        ],
      );

      const [updatedItem] = await queryRunner.query(
        `SELECT ${STOCK_ITEM_COLS} FROM \`${schema}\`.\`stock_items\` si WHERE si.id = ?`,
        [itemId],
      );
      const [movement] = await queryRunner.query(
        `SELECT ${STOCK_MOVEMENT_COLS} FROM \`${schema}\`.\`stock_movements\` sm WHERE sm.id = ?`,
        [movementResult.insertId],
      );

      await queryRunner.commitTransaction();

      return {
        action,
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
      throw new BadRequestException('Erro ao executar movimentacao do item');
    } finally {
      await queryRunner.release();
    }
  }

  private async validateActionPayload(
    slug: string,
    action: StockItemAction,
    currentStatus: StockItemStatus,
    dto: StockAcaoDto,
    item: Record<string, unknown>,
  ) {
    const schema = this.schema(slug);

    switch (action) {
      case 'enviar_tecnico':
        if (!dto.destination_technician_id) {
          throw new BadRequestException(
            'destination_technician_id obrigatorio para enviar item ao tecnico',
          );
        }
        await this.assertTechnicianExists(schema, dto.destination_technician_id);
        break;

      case 'transferir_local':
      case 'devolver_estoque':
        if (!dto.destination_location_id) {
          throw new BadRequestException(
            'destination_location_id obrigatorio para esta acao',
          );
        }
        await this.stockLocationsService.assertLocationExists(
          slug,
          dto.destination_location_id,
        );
        break;

      case 'instalar_cliente':
        if (!dto.contract_id) {
          throw new BadRequestException(
            'contract_id obrigatorio para instalar item em cliente',
          );
        }
        await this.assertContractExists(schema, dto.contract_id);
        if (currentStatus === 'instalado_cliente') {
          throw new BadRequestException(
            'Item ja esta instalado em cliente. Devolva ao estoque antes de instalar em outro contrato.',
          );
        }
        break;

      case 'marcar_defeito':
        if (currentStatus !== 'instalado_cliente') {
          throw new BadRequestException(
            'Somente itens instalados em cliente podem ser marcados como defeito por esta acao',
          );
        }
        break;

      case 'baixar':
        if (item.status === 'baixado') {
          throw new BadRequestException('Item ja esta baixado');
        }
        break;
    }
  }

  private async assertTechnicianExists(schema: string, technicianId: number) {
    const [row] = await this.dataSource.query(
      `SELECT id, name, is_active FROM \`${schema}\`.\`isp_users\` WHERE id = ?`,
      [technicianId],
    );
    if (!row || !row.is_active) {
      throw new BadRequestException('Tecnico informado nao existe ou esta inativo');
    }
  }

  private async assertContractExists(schema: string, contractId: number) {
    const [row] = await this.dataSource.query(
      `SELECT id, status FROM \`${schema}\`.\`contracts\` WHERE id = ?`,
      [contractId],
    );
    if (!row) {
      throw new BadRequestException('Contrato informado nao existe');
    }
    if (row.status === 'cancelled') {
      throw new BadRequestException(
        'Nao e possivel instalar equipamento em contrato cancelado',
      );
    }
  }
}
