import { Injectable, BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  assertValidProviderSlug,
  validateWebhookAccount,
  buildAccountWebhookUrls,
} from '../gateway-webhook.util';
import { applyUnifiedPlanName } from '../../contracts/unified-billing.util';
import { toDateOnlyString } from '../../invoices/invoice-late-charges.util';

@Injectable()
export class AsaasService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private getBaseUrl(sandbox: boolean): string {
    return sandbox
      ? 'https://api-sandbox.asaas.com/v3'
      : 'https://api.asaas.com/v3';
  }

  private getHeaders(apiKey: string) {
    return {
      'Content-Type': 'application/json',
      access_token: apiKey,
    };
  }

  async getConfig(slug: string) {
    const [config] = await this.dataSource.query(
      `SELECT * FROM \`provix_isp_${slug}\`.gateway_configs
       WHERE gateway = 'asaas' AND active = 1 LIMIT 1`,
    );
    if (!config) {
      throw new BadRequestException('Configuracao Asaas nao encontrada para este provedor');
    }
    return config;
  }

  async getConfigById(slug: string, accountId: number) {
    const [config] = await this.dataSource.query(
      `
      SELECT id, gateway, sandbox, client_id, client_secret, active,
             fine_percent, daily_interest_percent
      FROM \`provix_isp_${slug}\`.gateway_configs
      WHERE id = ?
      LIMIT 1
    `,
      [accountId],
    );
    if (!config) {
      throw new BadRequestException('Conta portadora Asaas nao encontrada para este provedor');
    }
    if (config.gateway !== 'asaas') {
      throw new BadRequestException('Conta portadora informada nao e do tipo Asaas');
    }
    return config;
  }

  private async resolveConfig(slug: string, accountId?: number) {
    if (accountId != null) {
      return this.getConfigById(slug, accountId);
    }
    return this.getConfig(slug);
  }

  async getInvoiceData(slug: string, invoiceId: string) {
    const [invoice] = await this.dataSource.query(
      `
      SELECT
        i.*,
        cl.id             AS client_id,
        cl.name           AS client_name,
        cl.cpf_cnpj       AS client_document,
        cl.email          AS client_email,
        cl.phone          AS client_phone,
        cl.address_street AS client_address,
        cl.address_number AS client_address_number,
        cl.address_neighborhood AS client_neighborhood,
        cl.address_city   AS client_city,
        cl.address_state  AS client_state,
        cl.address_zip    AS client_zip,
        cl.asaas_customer_id AS asaas_customer_id,
        sp.name           AS plan_name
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
    return applyUnifiedPlanName(this.dataSource, slug, invoice);
  }

  async ensureAsaasCustomer(slug: string, invoice: any, config: any): Promise<string> {
    if (invoice.asaas_customer_id) {
      return invoice.asaas_customer_id;
    }

    const baseUrl = this.getBaseUrl(config.sandbox === 1);
    const headers = this.getHeaders(config.client_secret);
    const cpfCnpj = invoice.client_document?.replace(/\D/g, '');

    if (cpfCnpj) {
      const searchRes = await fetch(
        `${baseUrl}/customers?cpfCnpj=${cpfCnpj}&limit=1`,
        { headers },
      );
      const searchData = await searchRes.json();
      if (searchData?.data?.length > 0) {
        const existingId = searchData.data[0].id;
        await this.dataSource.query(
          `UPDATE \`provix_isp_${slug}\`.clients SET asaas_customer_id = ? WHERE id = ?`,
          [existingId, invoice.client_id],
        );
        return existingId;
      }
    }

    const customerBody: Record<string, string> = {
      name: invoice.client_name,
    };
    if (cpfCnpj) customerBody.cpfCnpj = cpfCnpj;
    if (invoice.client_email) customerBody.email = invoice.client_email;
    if (invoice.client_phone) {
      customerBody.mobilePhone = invoice.client_phone.replace(/\D/g, '');
    }
    if (invoice.client_address) customerBody.address = invoice.client_address;
    if (invoice.client_address_number) {
      customerBody.addressNumber = invoice.client_address_number;
    }
    if (invoice.client_neighborhood) customerBody.province = invoice.client_neighborhood;
    if (invoice.client_zip) {
      customerBody.postalCode = invoice.client_zip.replace(/\D/g, '');
    }

    const createRes = await fetch(`${baseUrl}/customers`, {
      method: 'POST',
      headers,
      body: JSON.stringify(customerBody),
    });

    const customerData = await createRes.json();
    if (!customerData?.id) {
      throw new BadRequestException(
        `Erro ao criar cliente no Asaas: ${JSON.stringify(customerData)}`,
      );
    }

    await this.dataSource.query(
      `UPDATE \`provix_isp_${slug}\`.clients SET asaas_customer_id = ? WHERE id = ?`,
      [customerData.id, invoice.client_id],
    );

    return customerData.id;
  }

  async generatePix(slug: string, invoiceId: string, accountId?: number): Promise<any> {
    const config = await this.resolveConfig(slug, accountId);
    const invoice = await this.getInvoiceData(slug, invoiceId);
    const customerId = await this.ensureAsaasCustomer(slug, invoice, config);

    const baseUrl = this.getBaseUrl(config.sandbox === 1);
    const headers = this.getHeaders(config.client_secret);

    const dueDate = invoice.due_date
      ? toDateOnlyString(invoice.due_date)
      : new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const payRes = await fetch(`${baseUrl}/payments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        customer: customerId,
        billingType: 'PIX',
        value: parseFloat(invoice.amount),
        dueDate,
        description: `Fatura #${invoice.id} - ${invoice.plan_name}`,
        externalReference: `provix_invoice_${invoiceId}`,
      }),
    });

    const payData = await payRes.json();
    if (!payData?.id) {
      throw new BadRequestException(
        `Erro ao criar cobranca PIX no Asaas: ${JSON.stringify(payData)}`,
      );
    }

    const qrRes = await fetch(`${baseUrl}/payments/${payData.id}/pixQrCode`, { headers });
    const qrData = await qrRes.json();

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        gateway = 'asaas',
        payment_account_id = ?,
        gateway_charge_id = ?,
        payment_method = 'pix',
        pix_qrcode = ?,
        pix_qrcode_image = ?,
        updated_at = NOW()
      WHERE id = ?
    `,
      [
        config.id,
        payData.id,
        qrData.payload || null,
        qrData.encodedImage ? `data:image/png;base64,${qrData.encodedImage}` : null,
        invoiceId,
      ],
    );

    return {
      payment_id: payData.id,
      qrcode: qrData.payload,
      qrcode_image: qrData.encodedImage
        ? `data:image/png;base64,${qrData.encodedImage}`
        : null,
      expiration_date: qrData.expirationDate,
      valor: parseFloat(invoice.amount).toFixed(2),
    };
  }

  async generateBoleto(slug: string, invoiceId: string, accountId?: number): Promise<any> {
    const config = await this.resolveConfig(slug, accountId);
    const invoice = await this.getInvoiceData(slug, invoiceId);
    const customerId = await this.ensureAsaasCustomer(slug, invoice, config);

    const baseUrl = this.getBaseUrl(config.sandbox === 1);
    const headers = this.getHeaders(config.client_secret);

    const dueDate = invoice.due_date
      ? toDateOnlyString(invoice.due_date)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const finePercent = Number(config.fine_percent ?? 2);
    const dailyInterest = Number(config.daily_interest_percent ?? 0.033);

    const payRes = await fetch(`${baseUrl}/payments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        customer: customerId,
        billingType: 'BOLETO',
        value: parseFloat(invoice.amount),
        dueDate,
        description: `Fatura #${invoice.id} - ${invoice.plan_name}`,
        externalReference: `provix_invoice_${invoiceId}`,
        fine: { value: finePercent },
        interest: { value: dailyInterest },
        daysAfterDueDateToRegistrationCancellation: 30,
      }),
    });

    const payData = await payRes.json();
    if (!payData?.id) {
      throw new BadRequestException(
        `Erro ao criar boleto no Asaas: ${JSON.stringify(payData)}`,
      );
    }

    const barcodeRes = await fetch(
      `${baseUrl}/payments/${payData.id}/identificationField`,
      { headers },
    );
    const barcodeData = await barcodeRes.json();

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        gateway = 'asaas',
        payment_account_id = ?,
        gateway_charge_id = ?,
        payment_method = 'boleto',
        boleto_barcode = ?,
        boleto_link = ?,
        boleto_pdf = ?,
        updated_at = NOW()
      WHERE id = ?
    `,
      [
        config.id,
        payData.id,
        barcodeData.identificationField || null,
        payData.invoiceUrl || null,
        payData.bankSlipUrl || null,
        invoiceId,
      ],
    );

    return {
      payment_id: payData.id,
      barcode: barcodeData.identificationField,
      bank_slip_url: payData.bankSlipUrl,
      invoice_url: payData.invoiceUrl,
      due_date: dueDate,
    };
  }

  async processWebhook(slug: string, body: any, accountId?: number): Promise<void> {
    await assertValidProviderSlug(this.dataSource, slug);
    if (accountId != null) {
      await validateWebhookAccount(this.dataSource, slug, accountId, 'asaas');
    }

    const event: string = body?.event;
    const payment = body?.payment;

    if (!['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED'].includes(event)) return;
    if (!payment?.id) return;

    const params: unknown[] = [payment.id];
    let accountFilter = '';
    if (accountId != null) {
      accountFilter = ' AND payment_account_id = ?';
      params.push(accountId);
    }

    const [invoice] = await this.dataSource.query(
      `
      SELECT id FROM \`provix_isp_${slug}\`.invoices
      WHERE gateway_charge_id = ? AND gateway = 'asaas' AND status != 'paid'${accountFilter}
      LIMIT 1
    `,
      params,
    );

    if (!invoice) return;

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        status = 'paid',
        paid_at = NOW(),
        gateway_paid_at = NOW(),
        updated_at = NOW()
      WHERE id = ?
    `,
      [invoice.id],
    );
  }

  getAccountWebhookUrls(slug: string, accountId: number) {
    return buildAccountWebhookUrls('asaas', slug, accountId);
  }
}
