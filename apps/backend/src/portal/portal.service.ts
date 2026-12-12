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
import { SicoobService } from '../isp/gateways/sicoob/sicoob.service';
import { EfiService } from '../isp/gateways/efi/efi.service';
import { LytexService } from '../isp/gateways/lytex/lytex.service';
import { SicrediService } from '../isp/gateways/sicredi/sicredi.service';
import { NetworkMaintenancesService } from '../isp/network-maintenances/network-maintenances.service';
import { BoletoPdfResolver } from '../common/storage/boleto-pdf-resolver';

@Injectable()
export class PortalService {
  private readonly logger = new Logger(PortalService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private sicoobService: SicoobService,
    private efiService: EfiService,
    private lytexService: LytexService,
    private sicrediService: SicrediService,
    private networkMaintenancesService: NetworkMaintenancesService,
    private boletoPdfResolver: BoletoPdfResolver,
  ) {}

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
          SELECT framedipaddress, framedipv6prefix, delegatedipv6prefix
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
        const ipv4 = String(acct?.framedipaddress || '').trim();
        if (ipv4 && ipv4 !== '0.0.0.0') return ipv4;
        const prefix = String(acct?.framedipv6prefix || '').trim();
        if (prefix) return prefix;
        const pd = String(acct?.delegatedipv6prefix || '').trim();
        return pd || null;
      }
    } catch (err: any) {
      this.logger.warn(
        `getConnectionIp falhou slug=${slug} contract=${row.id}: ${err?.message || err}`,
      );
    }
    return null;
  }

  private asText(value: unknown): string | null {
    if (value == null) return null;
    if (Buffer.isBuffer(value)) {
      const s = value.toString('utf8').trim();
      return s || null;
    }
    const s = String(value).trim();
    return s || null;
  }

  /**
   * Lista da central: nunca mencionar boleto_pdf (LONGTEXT).
   * Qualquer referencia ao PDF na listagem faz o MariaDB ler megabytes
   * de outras faturas e o dashboard passa de 50ms para 6-9s.
   */
  private invoiceListSelect(alias?: string) {
    const p = alias ? `${alias}.` : '';
    return `
      ${p}id, ${p}contract_id, ${p}total AS amount, DATE_FORMAT(${p}due_date, '%Y-%m-%d') AS due_date, ${p}status,
      ${p}gateway, ${p}payment_method, ${p}gateway_charge_id,
      ${p}pix_qrcode,
      ${p}boleto_barcode, ${p}boleto_link,
      ((${p}boleto_barcode IS NOT NULL AND ${p}boleto_barcode != '')
        OR (${p}boleto_link IS NOT NULL AND ${p}boleto_link != '')
        OR (${p}storage_key IS NOT NULL AND ${p}storage_key != '')) AS has_boleto_pdf
    `;
  }

  private invoicePaymentSelect(alias?: string) {
    const p = alias ? `${alias}.` : '';
    return `
      ${this.invoiceListSelect(alias)},
      ${p}pix_qrcode_image
    `;
  }

  private hydrateInvoicePayment(row: Record<string, any>) {
    row.pix_qrcode = this.asText(row.pix_qrcode);
    if ('pix_qrcode_image' in row) {
      row.pix_qrcode_image = this.asText(row.pix_qrcode_image);
    }
    row.boleto_barcode = this.asText(row.boleto_barcode);
    row.boleto_link = this.asText(row.boleto_link);
    if ('boleto_pdf' in row) {
      row.boleto_pdf = this.asText(row.boleto_pdf);
    }
    row.has_boleto_pdf = Boolean(
      Number(row.has_boleto_pdf) || row.boleto_barcode || row.boleto_link || row.boleto_pdf,
    );
    return row;
  }

  private async getClientPendingInvoice(s: string, clientId: number) {
    const [pendingInvoice] = await this.dataSource.query(
      `
      SELECT ${this.invoiceListSelect()}
      FROM \`${s}\`.invoices
      WHERE client_id = ? AND status IN ('pending', 'overdue')
      ORDER BY due_date ASC
      LIMIT 1
    `,
      [clientId],
    );
    return pendingInvoice ? this.hydrateInvoicePayment(pendingInvoice) : null;
  }

  private async getContractsBilling(s: string, contractIds: number[]) {
    const billing = new Map<number, { pending_invoice: any; last_paid: any }>();
    for (const id of contractIds) {
      billing.set(Number(id), { pending_invoice: null, last_paid: null });
    }
    if (!contractIds.length) return billing;

    const placeholders = contractIds.map(() => '?').join(',');
    const pendingRows: Record<string, any>[] = await this.dataSource.query(
      `
      SELECT ${this.invoiceListSelect()}
      FROM \`${s}\`.invoices
      WHERE contract_id IN (${placeholders}) AND status IN ('pending', 'overdue')
      ORDER BY due_date ASC
    `,
      contractIds,
    );
    for (const row of pendingRows) {
      const id = Number(row.contract_id);
      const current = billing.get(id);
      if (current && !current.pending_invoice) {
        current.pending_invoice = this.hydrateInvoicePayment(row);
      }
    }

    const lastPaidRows: Record<string, any>[] = await this.dataSource.query(
      `
      SELECT i.id, i.contract_id, i.total AS amount, i.due_date, i.paid_at, i.payment_method
      FROM \`${s}\`.invoices i
      INNER JOIN (
        SELECT contract_id, MAX(paid_at) AS paid_at
        FROM \`${s}\`.invoices
        WHERE contract_id IN (${placeholders}) AND status = 'paid'
        GROUP BY contract_id
      ) last ON last.contract_id = i.contract_id AND last.paid_at = i.paid_at
      WHERE i.status = 'paid'
    `,
      contractIds,
    );
    for (const row of lastPaidRows) {
      const id = Number(row.contract_id);
      const current = billing.get(id);
      if (current && !current.last_paid) {
        current.last_paid = row;
      }
    }

    return billing;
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

    const [pendingInvoice, contractsList, invoices, allInvoices] = await Promise.all([
      this.getClientPendingInvoice(s, clientId),
      this.listContracts(slug, clientId),
      this.dataSource.query(
        `
        SELECT ${this.invoiceListSelect()}, paid_at
        FROM \`${s}\`.invoices
        WHERE contract_id = ? AND status IN ('pending', 'overdue', 'paid')
        ORDER BY due_date ASC, id ASC
        LIMIT 12
      `,
        [contractId],
      ),
      this.dataSource.query(
        `
        SELECT ${this.invoiceListSelect('i')}, i.paid_at, sp.name AS plan_name
        FROM \`${s}\`.invoices i
        JOIN \`${s}\`.contracts ct ON ct.id = i.contract_id
        JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
        WHERE i.client_id = ? AND i.status IN ('pending', 'overdue', 'paid')
        ORDER BY i.due_date ASC, i.id ASC
        LIMIT 24
      `,
        [clientId],
      ),
    ]);

    const flagged = await attachOnlineFlagsSafe(
      this.dataSource,
      slug,
      s,
      contractsList,
      this.logger,
    );
    const billingByContract = await this.getContractsBilling(
      s,
      flagged.map((ct) => Number(ct.id)),
    );
    const contracts = await Promise.all(
      flagged.map(async (ct: any) => {
        const billing = billingByContract.get(Number(ct.id)) || {
          pending_invoice: null,
          last_paid: null,
        };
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
    const maintenances = await this.networkMaintenancesService.forClient(slug, clientId);

    return {
      client: data,
      pending_invoice: pendingInvoice || null,
      last_paid: lastPaid || null,
      invoices: invoices.map((row: Record<string, any>) => this.hydrateInvoicePayment(row)),
      contracts,
      all_invoices: allInvoices.map((row: Record<string, any>) => this.hydrateInvoicePayment(row)),
      maintenances,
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

    this.hydrateInvoicePayment(data);

    const [pdfRow] = await this.dataSource.query(
      `SELECT boleto_pdf FROM \`${s}\`.invoices WHERE id = ? LIMIT 1`,
      [invoiceId],
    );
    const pdfColuna = this.asText(pdfRow?.boleto_pdf);
    await this.boletoPdfResolver.prepararCopia(slug, invoiceId, pdfColuna);
    const pdf = await this.boletoPdfResolver.origem(slug, invoiceId, pdfColuna);
    data.boleto_pdf = pdf;
    data.has_boleto_pdf = Boolean(data.has_boleto_pdf || data.boleto_pdf);

    if (!data.pix_qrcode) {
      const gateway = String(data.gateway || '').toLowerCase();
      try {
        const pix =
          gateway === 'sicoob'
            ? await this.sicoobService.ensureBoletoPix(slug, invoiceId)
            : gateway === 'efi'
              ? await this.efiService.ensureBoletoPix(slug, invoiceId)
              : gateway === 'lytex'
                ? await this.lytexService.ensureBoletoPix(slug, invoiceId)
                : null;
        if (pix?.pix_qrcode) {
          data.pix_qrcode = this.asText(pix.pix_qrcode);
          data.pix_qrcode_image = this.asText(pix.pix_qrcode_image);
        }
      } catch (err: any) {
        this.logger.warn(
          `Portal PIX ${gateway || 'gateway'} nao recuperado slug=${slug} invoice=${invoiceId}: ${err?.message || err}`,
        );
      }
    }

    if (String(data.gateway || '').toLowerCase() === 'sicredi' && !data.boleto_pdf && data.boleto_barcode) {
      try {
        const [conta] = await this.dataSource.query(
          `SELECT payment_account_id FROM \`${s}\`.invoices WHERE id = ? LIMIT 1`,
          [invoiceId],
        );
        if (conta?.payment_account_id) {
          const gerado = await this.sicrediService.obterPdf(slug, String(invoiceId), Number(conta.payment_account_id));
          data.boleto_pdf = gerado;
          data.has_boleto_pdf = true;
        }
      } catch (err) {
        this.logger.warn(`Portal PDF Sicredi fatura=${invoiceId} ${err instanceof Error ? err.name : 'erro'}`);
      }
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
    const normalized = typeof password === 'string' ? password.trim() : '';
    if (normalized.length < 6) {
      throw new BadRequestException('Senha deve ter no minimo 6 caracteres');
    }

    const s = this.schema(slug);
    const [contract] = await this.dataSource.query(
      `SELECT id, client_id FROM \`${s}\`.contracts WHERE id = ? LIMIT 1`,
      [contractId],
    );
    if (!contract) {
      throw new NotFoundException('Contrato nao encontrado');
    }

    const hash = await bcrypt.hash(normalized, 10);
    // A central entra pelo CPF e escolhe um contrato. A mesma senha precisa
    // valer em todos os contratos ativos, senao o primeiro cadastro nao autentica.
    await this.dataSource.query(
      `
      UPDATE \`${s}\`.contracts
      SET portal_password_hash = ?, updated_at = NOW()
      WHERE id = ?
         OR (client_id = ? AND status != 'cancelled' AND deleted_at IS NULL)
    `,
      [hash, contractId, contract.client_id],
    );

    try {
      await this.dataSource.query(
        `
        UPDATE \`${s}\`.\`client_pre_registrations\`
        SET portal_password = ?
        WHERE client_id = ?
        `,
        [normalized, contract.client_id],
      );
    } catch {
      /* ficha antiga sem a coluna continua so com o hash no contrato */
    }

    return { message: 'Senha da central atualizada', portal_password: normalized };
  }
}
