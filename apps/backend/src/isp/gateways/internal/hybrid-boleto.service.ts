import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InternalBillingService } from './internal-billing.service';
import { IspCompanyService } from '../../company/isp-company.service';

@Injectable()
export class HybridBoletoService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private internalBillingService: InternalBillingService,
    private ispCompanyService: IspCompanyService,
  ) {}

  private formatReferenceMonth(ref: string) {
    if (!ref || !ref.includes('-')) return ref;
    const [y, m] = ref.split('-');
    return `${m}/${y}`;
  }

  async generate(slug: string, invoiceId: string) {
    const config = await this.internalBillingService.getConfig(slug);
    if (!config) {
      throw new BadRequestException('Cobranca Interna nao configurada. Configure em Gateway.');
    }

    const [invoice] = await this.dataSource.query(
      `
      SELECT
        i.id, i.total, i.amount, i.due_date, i.status, i.reference_month,
        i.pix_qrcode, i.pix_qrcode_image, i.payment_method,
        cl.name AS client_name, cl.cpf_cnpj AS client_document,
        sp.name AS plan_name, sp.description AS plan_description,
        sp.early_payment_discount
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = ct.client_id
      JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE i.id = ?
    `,
      [invoiceId],
    );

    if (!invoice) throw new BadRequestException('Fatura nao encontrada');
    if (invoice.status === 'paid') throw new BadRequestException('Fatura ja esta paga');

    const baseAmount = parseFloat(invoice.total ?? invoice.amount);
    const discount = parseFloat(invoice.early_payment_discount) || 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(invoice.due_date);
    due.setHours(0, 0, 0, 0);
    const beforeDue = today <= due;
    const discountApplied = beforeDue && discount > 0;
    const chargeAmount = discountApplied
      ? Math.max(0, +(baseAmount - discount).toFixed(2))
      : baseAmount;

    if (!invoice.pix_qrcode || invoice.payment_method !== 'pix') {
      await this.internalBillingService.generatePix(slug, invoiceId, chargeAmount);
    } else if (discountApplied) {
      await this.internalBillingService.generatePix(slug, invoiceId, chargeAmount);
    }

    const [updated] = await this.dataSource.query(
      `SELECT pix_qrcode, pix_qrcode_image FROM \`provix_isp_${slug}\`.invoices WHERE id = ?`,
      [invoiceId],
    );

    const company = await this.ispCompanyService.getSettings(slug);
    const addressParts = [
      company.street,
      company.number,
      company.neighborhood,
      company.city,
      company.state,
    ].filter(Boolean);

    return {
      invoice_id: invoiceId,
      client_name: invoice.client_name,
      client_document: invoice.client_document,
      plan_name: invoice.plan_name,
      plan_description: invoice.plan_description,
      description: `Mensalidade referente a ${this.formatReferenceMonth(invoice.reference_month)}`,
      amount: baseAmount,
      due_date: invoice.due_date,
      early_payment_discount: discountApplied ? discount : 0,
      amount_with_discount: discountApplied ? chargeAmount : null,
      fine_percent: parseFloat(config.fine_percent) || 2,
      daily_interest_percent: parseFloat(config.daily_interest_percent) || 0.033,
      pix_qrcode: updated?.pix_qrcode,
      pix_qrcode_image: updated?.pix_qrcode_image,
      pix_key: config.pix_key,
      provider_name: company.company_name,
      provider_trade_name: company.trade_name,
      provider_cnpj: company.cnpj,
      provider_phone: company.phone,
      provider_whatsapp: company.whatsapp,
      provider_email: company.email,
      provider_logo: company.logo_print_url || company.logo_url,
      provider_address: addressParts.join(', '),
      boleto_address: company.boleto_address || addressParts.join(', '),
      boleto_footer_message: company.boleto_footer_message,
      manual_settlement: true,
    };
  }
}
