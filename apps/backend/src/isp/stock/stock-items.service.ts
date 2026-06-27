import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as QRCode from 'qrcode';
import {
  ACTIONS_BY_STATUS,
  STOCK_ITEM_ACTION_LABELS,
  StockItemAction,
} from './stock-item-actions.constants';
import { StockItemStatus } from './stock-item.entity';
import {
  STOCK_ITEM_COLS,
  STOCK_LOCATION_COLS,
  STOCK_PRODUCT_COLS,
} from './stock.constants';
import { extractTombamentoCode } from './stock-tombamento.util';
import { stockItemPublicUrl } from './stock-app-url.util';

type InstallationEpisodeRow = {
  link_id: number;
  contract_id: number;
  client_id: number;
  client_name: string;
  contract_status: string;
  pppoe_username: string | null;
  installed_at: string;
  removed_at: string | null;
  is_active: boolean;
  install_latitude: string | null;
  install_longitude: string | null;
};

@Injectable()
export class StockItemsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private mapInstallationEpisode(
    row: Record<string, unknown>,
  ): InstallationEpisodeRow {
    return {
      link_id: Number(row.link_id),
      contract_id: Number(row.contract_id),
      client_id: Number(row.client_id),
      client_name: String(row.client_name || ''),
      contract_status: String(row.contract_status || ''),
      pppoe_username: (row.pppoe_username as string | null) ?? null,
      installed_at: row.installed_at as string,
      removed_at: (row.removed_at as string | null) ?? null,
      is_active: row.removed_at == null,
      install_latitude:
        row.install_latitude != null ? String(row.install_latitude) : null,
      install_longitude:
        row.install_longitude != null ? String(row.install_longitude) : null,
    };
  }

  private async loadInstallationHistory(
    schema: string,
    stockItemId: number,
  ): Promise<InstallationEpisodeRow[]> {
    const rows = await this.dataSource.query(
      `SELECT csi.id AS link_id, csi.contract_id, csi.stock_item_id,
              csi.installed_at, csi.removed_at,
              csi.install_latitude, csi.install_longitude,
              c.id, c.client_id, c.status AS contract_status, c.pppoe_username,
              cl.name AS client_name
       FROM \`${schema}\`.\`contract_stock_items\` csi
       INNER JOIN \`${schema}\`.\`contracts\` c ON c.id = csi.contract_id
       INNER JOIN \`${schema}\`.\`clients\` cl ON cl.id = c.client_id
       WHERE csi.stock_item_id = ?
       ORDER BY csi.installed_at DESC, csi.id DESC`,
      [stockItemId],
    );

    return rows.map((row: Record<string, unknown>) =>
      this.mapInstallationEpisode(row),
    );
  }

  async findOneById(slug: string, id: number) {
    const schema = this.schema(slug);
    const [row] = await this.dataSource.query(
      `SELECT ${STOCK_ITEM_COLS} FROM \`${schema}\`.\`stock_items\` si WHERE si.id = ?`,
      [id],
    );
    if (!row) {
      throw new NotFoundException('Item de estoque nao encontrado');
    }
    return row;
  }

  async findByTombamentoCode(slug: string, rawCode: string) {
    const code = extractTombamentoCode(rawCode);
    if (!code) {
      throw new NotFoundException(
        'Nenhum item encontrado para o codigo de tombamento informado',
      );
    }

    const schema = this.schema(slug);
    const [item] = await this.dataSource.query(
      `SELECT ${STOCK_ITEM_COLS} FROM \`${schema}\`.\`stock_items\` si
       WHERE si.tombamento_code = ?`,
      [code],
    );

    if (!item) {
      throw new NotFoundException(
        `Nenhum item encontrado para o codigo de tombamento "${code}"`,
      );
    }

    const [product] = await this.dataSource.query(
      `SELECT ${STOCK_PRODUCT_COLS} FROM \`${schema}\`.\`stock_products\` sp
       WHERE sp.id = ?`,
      [item.product_id],
    );

    let currentLocation = null;
    if (item.current_location_id) {
      const [location] = await this.dataSource.query(
        `SELECT ${STOCK_LOCATION_COLS} FROM \`${schema}\`.\`stock_locations\` sl
         WHERE sl.id = ?`,
        [item.current_location_id],
      );
      currentLocation = location || null;
    }

    let currentTechnician = null;
    if (item.current_technician_id) {
      const [technician] = await this.dataSource.query(
        `SELECT id, name, email, phone FROM \`${schema}\`.\`isp_users\`
         WHERE id = ?`,
        [item.current_technician_id],
      );
      currentTechnician = technician || null;
    }

    let currentContract = null;
    const [contractLink] = await this.dataSource.query(
      `SELECT csi.id AS link_id, csi.contract_id, csi.installed_at, csi.removed_at,
              c.id, c.client_id, c.status, c.pppoe_username, cl.name AS client_name
       FROM \`${schema}\`.\`contract_stock_items\` csi
       INNER JOIN \`${schema}\`.\`contracts\` c ON c.id = csi.contract_id
       INNER JOIN \`${schema}\`.\`clients\` cl ON cl.id = c.client_id
       WHERE csi.stock_item_id = ? AND csi.removed_at IS NULL
       ORDER BY csi.installed_at DESC
       LIMIT 1`,
      [item.id],
    );
    if (contractLink) {
      currentContract = {
        link_id: contractLink.link_id,
        contract_id: contractLink.contract_id,
        installed_at: contractLink.installed_at,
        status: contractLink.status,
        pppoe_username: contractLink.pppoe_username,
        client_id: contractLink.client_id,
        client_name: contractLink.client_name,
      };
    }

    const status = item.status as StockItemStatus;
    const actions = (ACTIONS_BY_STATUS[status] || []).map(
      (action: StockItemAction) => ({
        key: action,
        label: STOCK_ITEM_ACTION_LABELS[action],
      }),
    );

    const installation_history = await this.loadInstallationHistory(
      schema,
      item.id,
    );
    const ultimo_cliente =
      installation_history.length > 0 ? installation_history[0] : null;

    return {
      item,
      product: product || null,
      current_location: currentLocation,
      current_technician: currentTechnician,
      current_contract: currentContract,
      public_url: stockItemPublicUrl(item.tombamento_code),
      actions,
      installation_history,
      ultimo_cliente,
    };
  }

  async generateQrCodePng(slug: string, id: number): Promise<Buffer> {
    try {
      const item = await this.findOneById(slug, id);
      const url = stockItemPublicUrl(item.tombamento_code);
      return await QRCode.toBuffer(url, {
        type: 'png',
        width: 300,
        margin: 2,
        errorCorrectionLevel: 'M',
      });
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException('Erro ao gerar QR Code do item');
    }
  }
}
