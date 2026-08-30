import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { attachOnlineFlagsSafe } from '../isp/common/attach-online-flags.util';
import {
  buildRadiusUsername,
  RADIUS_ACCT_NOT_STALE_SQL,
} from '../isp/radius/huawei-vsa.util';

@Injectable()
export class PortalService {
  private readonly logger = new Logger(PortalService.name);

  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private resolveConnectionStatus(
    contractStatus: string,
    isOnline: boolean | null,
  ): 'online' | 'offline' | 'suspended' | 'inactive' {
    if (contractStatus === 'suspended') return 'suspended';
    if (contractStatus === 'inactive') return 'inactive';
    if (contractStatus === 'active' && isOnline === true) return 'online';
    return 'offline';
  }

  private async getConnectionIp(
    slug: string,
    schema: string,
    row: {
      id: number;
      nas_type?: string | null;
      pppoe_username?: string | null;
      is_online?: boolean | null;
    },
  ): Promise<string | null> {
    if (row.is_online !== true) return null;
    try {
      if (row.nas_type === 'mikrotik_api') {
        const [sess] = await this.dataSource.query(
          `
          SELECT ip_address
          FROM \`${schema}\`.pppoe_sessions
          WHERE contract_id = ? AND disconnected_at IS NULL
          ORDER BY connected_at DESC
          LIMIT 1
        `,
          [row.id],
        );
        return sess?.ip_address || null;
      }
      if (row.nas_type === 'radius_nas') {
        const username = buildRadiusUsername(String(row.pppoe_username || ''), slug);
        if (!username) return null;
        const [acct] = await this.dataSource.query(
          `
          SELECT framedipaddress
          FROM \`provix_radius\`.\`radacct\`
          WHERE provider_slug = ?
            AND username = ?
            AND acctstoptime IS NULL
            AND ${RADIUS_ACCT_NOT_STALE_SQL}
          ORDER BY acctstarttime DESC
          LIMIT 1
        `,
          [slug, username],
        );
        return acct?.framedipaddress || null;
      }
    } catch (err: any) {
      this.logger.warn(
        `getConnectionIp falhou slug=${slug} contract=${row.id}: ${err?.message || err}`,
      );
    }
    return null;
  }

  private invoicePaymentSelect(alias?: string) {
    const p = alias ? `${alias}.` : '';
    return `
      ${p}id, ${p}contract_id, ${p}total AS amount, ${p}due_date, ${p}status,
      ${p}gateway, ${p}payment_method, ${p}gateway_charge_id,
      ${p}pix_qrcode, ${p}pix_qrcode_image,
      ${p}boleto_barcode, ${p}boleto_link, ${p}boleto_pdf
    `;
  }

  private async getClientPendingInvoice(s: string, clientId: number) {
    const [pendingInvoice] = await this.dataSource.query(
      `
      SELECT ${this.invoicePaymentSelect('i')}
      FROM \`${s}\`.invoices i
      JOIN \`${s}\`.contracts ct ON ct.id = i.contract_id
      WHERE ct.client_id = ? AND i.status IN ('pending', 'overdue')
      ORDER BY i.due_date ASC
      LIMIT 1
    `,
      [clientId],
    );
    return pendingInvoice || null;
  }

  private async getContractBilling(s: string, contractId: number) {
    const [pendingInvoice] = await this.dataSource.query(
      `
      SELECT
        ${this.invoicePaymentSelect()}
      FROM \`${s}\`.invoices
      WHERE contract_id = ? AND status IN ('pending', 'overdue')
      ORDER BY due_date ASC
      LIMIT 1
    `,
      [contractId],
    );

    const [lastPaid] = await this.dataSource.query(
      `
      SELECT id, total AS amount, due_date, paid_at, payment_method
      FROM \`${s}\`.invoices
      WHERE contract_id = ? AND status = 'paid'
      ORDER BY paid_at DESC
      LIMIT 1
    `,
      [contractId],
    );

    return {
      pending_invoice: pendingInvoice || null,
      last_paid: lastPaid || null,
    };
  }

  async getDashboard(slug: string, clientId: number, contractId: number) {
    const s = this.schema(slug);

    const [data] = await this.dataSource.query(
      `
      SELECT
        cl.name             AS client_name,
        cl.cpf_cnpj,
        cl.phone,
        ct.id               AS contract_id,
        ct.status           AS contract_status,
        ct.pppoe_username,
        ct.due_day,
        sp.name             AS plan_name,
        sp.download_mbps    AS download_speed,
        sp.upload_mbps      AS upload_speed,
        sp.price            AS plan_price,
        n.name              AS nas_name,
        p.company_name      AS provider_name,
        p.trade_name        AS provider_trade_name,
        p.phone             AS provider_phone,
        p.whatsapp          AS provider_whatsapp,
        p.logo_url          AS provider_logo,
        cs.logo_url         AS company_logo
      FROM \`${s}\`.clients cl
      JOIN \`${s}\`.contracts ct ON ct.id = ?
      JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${s}\`.nas n ON n.id = ct.nas_id
      JOIN provix_core.providers p ON p.slug = ?
      LEFT JOIN \`${s}\`.company_settings cs ON cs.id = 1
      WHERE cl.id = ?
    `,
      [contractId, slug, clientId],
    );

    if (!data) {
      throw new NotFoundException('Contrato nao encontrado');
    }

    data.provider_logo = data.company_logo || data.provider_logo;

    const pendingInvoice = await this.getClientPendingInvoice(s, clientId);

    const contractsList = await this.listContracts(slug, clientId);
    const flagged = await attachOnlineFlagsSafe(
      this.dataSource,
      slug,
      s,
      contractsList,
      this.logger,
    );
    const contracts = await Promise.all(
      flagged.map(async (ct: any) => {
        const billing = await this.getContractBilling(s, ct.id);
        const connection_status = this.resolveConnectionStatus(ct.status, ct.is_online);
        const connection_ip = await this.getConnectionIp(slug, s, ct);
        const { nas_type, is_online, ...publicCt } = ct;
        void nas_type;
        void is_online;
        return { ...publicCt, ...billing, connection_status, connection_ip };
      }),
    );

    const primary = contracts.find((ct: any) => Number(ct.id) === Number(contractId));
    data.connection_status = primary?.connection_status
      ?? this.resolveConnectionStatus(data.contract_status, false);
    data.connection_ip = primary?.connection_ip ?? null;

    const lastPaid = primary?.last_paid ?? null;

    const invoices = await this.dataSource.query(
      `
      SELECT
        id, total AS amount, due_date, paid_at, status,
        gateway, payment_method, gateway_charge_id,
        pix_qrcode, pix_qrcode_image,
        boleto_barcode, boleto_link, boleto_pdf
      FROM \`${s}\`.invoices
      WHERE contract_id = ? AND status IN ('pending', 'overdue', 'paid')
      ORDER BY due_date DESC
      LIMIT 12
    `,
      [contractId],
    );

    const allInvoices = await this.dataSource.query(
      `
      SELECT
        i.id, i.contract_id, i.total AS amount, i.due_date, i.paid_at, i.status,
        i.gateway, i.payment_method, i.gateway_charge_id,
        i.pix_qrcode, i.pix_qrcode_image,
        i.boleto_barcode, i.boleto_link, i.boleto_pdf,
        sp.name AS plan_name
      FROM \`${s}\`.invoices i
      JOIN \`${s}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE ct.client_id = ? AND i.status IN ('pending', 'overdue', 'paid')
      ORDER BY i.due_date DESC
      LIMIT 24
    `,
      [clientId],
    );

    return {
      client: data,
      pending_invoice: pendingInvoice || null,
      last_paid: lastPaid || null,
      invoices,
      contracts,
      all_invoices: allInvoices,
    };
  }

  async openTicket(
    slug: string,
    contractId: number,
    title: string,
    description: string,
  ) {
    if (!title?.trim() || !description?.trim()) {
      throw new BadRequestException('Assunto e descricao sao obrigatorios');
    }

    const s = this.schema(slug);
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const number = [
      String(now.getFullYear()).slice(2),
      pad(now.getMonth() + 1),
      pad(now.getDate()),
      pad(now.getHours()),
      pad(now.getMinutes()),
      pad(now.getSeconds()),
    ].join('');

    const result = await this.dataSource.query(
      `
      INSERT INTO \`${s}\`.occurrences
        (contract_id, number, type, title, description, status, opened_at)
      VALUES (?, ?, 'remote', ?, ?, 'open', NOW())
    `,
      [contractId, number, title.trim(), description.trim()],
    );

    return {
      id: result.insertId,
      number,
      message: 'Chamado aberto com sucesso',
    };
  }

  private async listContracts(slug: string, clientId: number) {
    const s = this.schema(slug);
    return this.dataSource.query(
      `
      SELECT
        ct.id,
        ct.status,
        ct.type,
        ct.pppoe_username,
        ct.due_day,
        ct.start_date,
        ct.gateway,
        ct.payment_type,
        sp.name             AS plan_name,
        sp.download_mbps    AS download_speed,
        sp.upload_mbps      AS upload_speed,
        sp.price            AS plan_price,
        n.name              AS nas_name,
        n.type              AS nas_type
      FROM \`${s}\`.contracts ct
      JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${s}\`.nas n ON n.id = ct.nas_id
      WHERE ct.client_id = ?
      ORDER BY
        CASE ct.status
          WHEN 'active' THEN 1
          WHEN 'inactive' THEN 2
          WHEN 'suspended' THEN 3
          WHEN 'cancelled' THEN 4
        END ASC,
        ct.id ASC
    `,
      [clientId],
    );
  }

  async getContracts(slug: string, clientId: number) {
    const rows = await this.listContracts(slug, clientId);
    return rows.map((row: { nas_type?: string }) => {
      const { nas_type, ...rest } = row;
      void nas_type;
      return rest;
    });
  }

  async getTickets(slug: string, contractId: number) {
    const s = this.schema(slug);
    return this.dataSource.query(
      `
      SELECT id, number, title, status, opened_at, closed_at
      FROM \`${s}\`.occurrences
      WHERE contract_id = ?
      ORDER BY opened_at DESC
      LIMIT 20
    `,
      [contractId],
    );
  }

  async getInvoicePayment(slug: string, clientId: number, invoiceId: number) {
    const s = this.schema(slug);
    const [data] = await this.dataSource.query(
      `
      SELECT ${this.invoicePaymentSelect('i')}
      FROM \`${s}\`.invoices i
      JOIN \`${s}\`.contracts ct ON ct.id = i.contract_id
      WHERE i.id = ? AND ct.client_id = ? AND i.status IN ('pending', 'overdue')
      LIMIT 1
    `,
      [invoiceId, clientId],
    );

    if (!data) {
      throw new NotFoundException('Cobranca nao disponivel para esta fatura');
    }

    return data;
  }

  async getReceipt(slug: string, contractId: number, invoiceId: number) {
    const s = this.schema(slug);
    const [data] = await this.dataSource.query(
      `
      SELECT
        i.id              AS invoice_id,
        i.total           AS amount,
        i.due_date,
        i.paid_at,
        i.status,
        i.payment_method,
        i.paid_by,
        sp.name           AS plan_name,
        cl.name           AS client_name,
        cl.cpf_cnpj       AS client_document,
        p.trade_name      AS provider_trade_name,
        p.company_name    AS provider_name
      FROM \`${s}\`.invoices i
      JOIN \`${s}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`${s}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      JOIN provix_core.providers p ON p.slug = ?
      WHERE i.id = ? AND i.contract_id = ? AND i.status = 'paid'
    `,
      [slug, invoiceId, contractId],
    );

    if (!data) {
      throw new NotFoundException('Comprovante nao disponivel');
    }

    return data;
  }

  async setPortalPassword(slug: string, contractId: number, password: string) {
    if (!password || password.length < 6) {
      throw new BadRequestException('Senha deve ter no minimo 6 caracteres');
    }

    const s = this.schema(slug);
    const [contract] = await this.dataSource.query(
      `SELECT id FROM \`${s}\`.contracts WHERE id = ? LIMIT 1`,
      [contractId],
    );
    if (!contract) {
      throw new NotFoundException('Contrato nao encontrado');
    }

    const hash = await bcrypt.hash(password, 10);
    await this.dataSource.query(
      `
      UPDATE \`${s}\`.contracts
      SET portal_password_hash = ?, updated_at = NOW()
      WHERE id = ?
    `,
      [hash, contractId],
    );

    return { message: 'Senha da central atualizada' };
  }
}
