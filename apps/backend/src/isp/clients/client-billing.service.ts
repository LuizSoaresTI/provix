import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EfiService } from '../gateways/efi/efi.service';
import { AsaasService } from '../gateways/asaas/asaas.service';
import { InternalBillingService } from '../gateways/internal/internal-billing.service';
import { HybridBoletoService } from '../gateways/internal/hybrid-boleto.service';
import { IspCompanyService } from '../company/isp-company.service';
import { ActivityLogsService } from './activity-logs/activity-logs.service';

@Injectable()
export class ClientBillingService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private efiService: EfiService,
    private asaasService: AsaasService,
    private internalBillingService: InternalBillingService,
    private hybridBoletoService: HybridBoletoService,
    private ispCompanyService: IspCompanyService,
    private activityLogsService: ActivityLogsService,
  ) {}

  private assertFinancialRole(role?: string) {
    if (!role || !['admin', 'financial'].includes(role)) {
      throw new ForbiddenException('Apenas financeiro ou admin podem executar esta acao');
    }
  }

  async findAll(slug: string, clientId: string, contractId?: string) {
    const whereContract = contractId ? 'AND ct.id = ?' : '';
    const params: any[] = [clientId];
    if (contractId) params.push(contractId);

    return this.dataSource.query(
      `
      SELECT
        i.id,
        i.contract_id,
        i.reference_month,
        i.amount,
        i.discount,
        i.fine,
        i.interest,
        i.total,
        i.due_date,
        i.status,
        i.paid_at,
        i.paid_by,
        i.paid_by_id,
        i.gateway,
        i.payment_method,
        i.gateway_charge_id,
        i.pix_qrcode,
        i.pix_qrcode_image,
        i.boleto_barcode,
        i.boleto_link,
        i.boleto_pdf,
        i.gateway_paid_at,
        sp.name AS plan_name,
        ct.pppoe_username,
        ct.status AS contract_status
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE ct.client_id = ? ${whereContract}
      ORDER BY i.due_date DESC
    `,
      params,
    );
  }

  async generatePix(slug: string, invoiceId: string, gateway: 'efi' | 'asaas' | 'internal') {
    if (gateway === 'internal') return this.internalBillingService.generatePix(slug, invoiceId);
    if (gateway === 'asaas') return this.asaasService.generatePix(slug, invoiceId);
    if (gateway === 'efi') return this.efiService.generatePix(slug, invoiceId);
    throw new BadRequestException('Gateway invalido');
  }

  async generateBoleto(slug: string, invoiceId: string, gateway: 'efi' | 'asaas' | 'internal', userRole?: string) {
    this.assertFinancialRole(userRole);
    if (gateway === 'internal') {
      throw new BadRequestException('Cobranca Interna suporta apenas PIX');
    }
    if (gateway === 'asaas') return this.asaasService.generateBoleto(slug, invoiceId);
    if (gateway === 'efi') return this.efiService.generateBoleto(slug, invoiceId);
    throw new BadRequestException('Gateway invalido');
  }

  async manualPay(
    slug: string,
    invoiceId: string,
    paidAt?: string,
    userRole?: string,
    userId?: string,
    ipAddress?: string,
  ) {
    this.assertFinancialRole(userRole);

    const [invoice] = await this.dataSource.query(
      `
      SELECT i.id, i.status, i.contract_id, ct.client_id
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      WHERE i.id = ?
    `,
      [invoiceId],
    );
    if (!invoice) throw new BadRequestException('Fatura nao encontrada');
    if (invoice.status === 'paid') throw new BadRequestException('Fatura ja paga');

    let userName = 'Sistema';
    if (userId) {
      const [user] = await this.dataSource.query(
        `SELECT name FROM \`provix_isp_${slug}\`.isp_users WHERE id = ? LIMIT 1`,
        [userId],
      );
      if (user?.name) userName = user.name;
    }

    const paidValue = paidAt
      ? `${paidAt} 12:00:00`
      : new Date().toISOString().slice(0, 19).replace('T', ' ');

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        status = 'paid',
        paid_at = ?,
        paid_by = ?,
        paid_by_id = ?,
        updated_at = NOW()
      WHERE id = ?
    `,
      [paidValue, userName, userId || null, invoiceId],
    );

    await this.activityLogsService.log(slug, {
      clientId: invoice.client_id,
      contractId: invoice.contract_id,
      application: 'provix',
      userId,
      userName,
      relatedObject: `Fatura #${invoiceId.slice(0, 8)}`,
      action: `Baixa manual realizada por ${userName} — Fatura #${invoiceId.slice(0, 8)}`,
      ipAddress,
    });

    return { message: 'Baixa realizada com sucesso', paid_by: userName };
  }

  async generateHybridBoleto(slug: string, invoiceId: string) {
    return this.hybridBoletoService.generate(slug, invoiceId);
  }

  async getReceiptData(slug: string, invoiceId: string) {
    const [data] = await this.dataSource.query(
      `
      SELECT
        i.id              AS invoice_id,
        i.total           AS amount,
        i.due_date,
        i.paid_at,
        i.status,
        i.payment_method,
        i.gateway,
        i.pix_qrcode,
        i.pix_qrcode_image,
        i.boleto_barcode,
        i.paid_by,
        sp.name           AS plan_name,
        sp.download_mbps,
        sp.upload_mbps,
        cl.name           AS client_name,
        cl.cpf_cnpj       AS client_document,
        cl.phone          AS client_phone,
        ct.id             AS contract_id,
        p.company_name    AS provider_name,
        p.trade_name      AS provider_trade_name,
        p.cnpj            AS provider_cnpj,
        p.phone           AS provider_phone,
        p.email           AS provider_email,
        p.city            AS provider_city,
        p.state           AS provider_state,
        p.logo_url        AS provider_logo
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = ct.client_id
      JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      JOIN provix_core.providers p ON p.slug = ?
      WHERE i.id = ?
    `,
      [slug, invoiceId],
    );

    if (!data) throw new NotFoundException('Fatura nao encontrada');

    const company = await this.ispCompanyService.getSettings(slug);
    return {
      ...data,
      provider_logo: company.logo_print_url || company.logo_url || data.provider_logo,
      provider_phone: company.phone || data.provider_phone,
      provider_email: company.email || data.provider_email,
      provider_city: company.city || data.provider_city,
      provider_state: company.state || data.provider_state,
    };
  }

  async updateDueDate(slug: string, invoiceId: string, dueDate: string, userRole?: string) {
    this.assertFinancialRole(userRole);

    const [invoice] = await this.dataSource.query(
      `SELECT id, status FROM \`provix_isp_${slug}\`.invoices WHERE id = ?`,
      [invoiceId],
    );
    if (!invoice) throw new BadRequestException('Fatura nao encontrada');
    if (invoice.status === 'paid') throw new BadRequestException('Fatura ja paga');

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        due_date = ?, updated_at = NOW()
      WHERE id = ?
    `,
      [dueDate, invoiceId],
    );

    return { message: 'Vencimento atualizado', due_date: dueDate };
  }
}
