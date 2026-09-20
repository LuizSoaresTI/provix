import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InternalBillingService } from './internal-billing.service';
import { IspCompanyService } from '../../company/isp-company.service';
import { applyUnifiedPlanName } from '../../contracts/unified-billing.util';
import { isDueDatePast } from '../../invoices/invoice-late-charges.util';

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
    const [invoiceRow] = await this.dataSource.query(
      `
      SELECT
        i.id, i.total, i.amount, i.due_date, i.status, i.reference_month,
        i.pix_qrcode, i.pix_qrcode_image, i.payment_method, i.contract_id,
        i.payment_account_id AS invoice_payment_account_id,
        ct.payment_account_id AS contract_payment_account_id,
        cl.name AS client_name, cl.cpf_cnpj AS client_document,
        cl.address_street, cl.address_number, cl.address_complement,
        cl.address_neighborhood, cl.address_city, cl.address_state, cl.address_zip,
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

    if (!invoiceRow) throw new BadRequestException('Fatura nao encontrada');
    if (invoiceRow.status === 'paid') throw new BadRequestException('Fatura ja esta paga');
    await applyUnifiedPlanName(this.dataSource, slug, invoiceRow);

    const paymentAccountId =
      invoiceRow.invoice_payment_account_id ?? invoiceRow.contract_payment_account_id ?? null;

    const config = await this.internalBillingService.resolveInternalConfig(
      slug,
      paymentAccountId != null ? Number(paymentAccountId) : null,
    );
    if (!config) {
      throw new BadRequestException(
        'Cobranca Interna nao configurada. Configure em Contas Portadoras.',
      );
    }

    const accountId = config.id ? Number(config.id) : paymentAccountId ?? undefined;

    const baseAmount = parseFloat(invoiceRow.total ?? invoiceRow.amount);
    const discount = parseFloat(invoiceRow.early_payment_discount) || 0;
    const isOverdue = isDueDatePast(invoiceRow.due_date);
    const beforeDue = !isOverdue;
    const discountApplied = beforeDue && discount > 0;
    const chargeAmount = discountApplied
      ? Math.max(0, +(baseAmount - discount).toFixed(2))
      : baseAmount;

    if (!invoiceRow.pix_qrcode || invoiceRow.payment_method !== 'pix' || isOverdue) {
      await this.internalBillingService.generatePix(slug, invoiceId, chargeAmount, accountId);
    } else if (discountApplied) {
      await this.internalBillingService.generatePix(slug, invoiceId, chargeAmount, accountId);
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

    const clientAddressParts = [
      invoiceRow.address_street,
      invoiceRow.address_number,
      invoiceRow.address_complement,
      invoiceRow.address_neighborhood,
      invoiceRow.address_city,
      invoiceRow.address_state,
      invoiceRow.address_zip,
    ].filter(Boolean);

    return {
      invoice_id: invoiceId,
      client_name: invoiceRow.client_name,
      client_document: invoiceRow.client_document,
      client_address: clientAddressParts.length > 0 ? clientAddressParts.join(', ') : undefined,
      plan_name: invoiceRow.plan_name,
      plan_description: invoiceRow.plan_description,
      description: String(invoiceRow.plan_name || '').toLowerCase().includes('unificada')
        ? invoiceRow.plan_name
        : `Mensalidade referente a ${this.formatReferenceMonth(invoiceRow.reference_month)}`,
      amount: baseAmount,
      due_date: invoiceRow.due_date,
      early_payment_discount: discountApplied ? discount : 0,
      amount_with_discount: discountApplied ? chargeAmount : null,
      fine_percent: parseFloat(String(config.fine_percent)) || 2,
      daily_interest_percent: parseFloat(String(config.daily_interest_percent)) || 0.033,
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
