import { Injectable, BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { ActivityLogsService } from '../../clients/activity-logs/activity-logs.service';
import {
  assertValidProviderSlug,
  validateWebhookAccount,
  buildAccountWebhookUrls,
} from '../gateway-webhook.util';

@Injectable()
export class EfiService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private activityLogsService: ActivityLogsService,
  ) {}

  async getConfig(slug: string) {
    const [config] = await this.dataSource.query(
      `SELECT * FROM \`provix_isp_${slug}\`.gateway_configs WHERE gateway = 'efi' AND active = 1 LIMIT 1`
    );
    if (!config) throw new BadRequestException('Configuração Efí não encontrada para este provedor');
    return config;
  }

  async getConfigById(slug: string, accountId: number) {
    const [config] = await this.dataSource.query(
      `
      SELECT id, gateway, sandbox, client_id, client_secret, pix_key, pix_cert_path, active,
             fine_percent, daily_interest_percent
      FROM \`provix_isp_${slug}\`.gateway_configs
      WHERE id = ?
      LIMIT 1
    `,
      [accountId],
    );
    if (!config) {
      throw new BadRequestException('Conta portadora Efi nao encontrada para este provedor');
    }
    if (config.gateway !== 'efi') {
      throw new BadRequestException('Conta portadora informada nao e do tipo Efi');
    }
    return config;
  }

  private async resolveConfig(slug: string, accountId?: number) {
    if (accountId != null) {
      return this.getConfigById(slug, accountId);
    }
    return this.getConfig(slug);
  }

  private getEfiInstance(config: any) {
    try {
      // CommonJS require devolve { default: EfiPay }; a classe exige `new`
      const EfiPayModule = require('sdk-typescript-apis-efi');
      const EfiPay = EfiPayModule?.default ?? EfiPayModule;
      return new EfiPay({
        sandbox: config.sandbox === 1,
        client_id: config.client_id,
        client_secret: config.client_secret,
        pix_cert: config.pix_cert_path || '',
      });
    } catch (e: any) {
      if (e?.code === 'MODULE_NOT_FOUND') {
        throw new BadRequestException(
          'SDK Efí não instalado. Execute: npm install sdk-typescript-apis-efi',
        );
      }
      throw new BadRequestException(
        `Erro ao inicializar SDK Efí: ${e?.message || String(e)}`,
      );
    }
  }

  /** SDK Efí às vezes rejeita com string pura ("Unauthorized") em vez de Error. */
  private flattenEfiError(e: unknown): string {
    const seen = new Set<unknown>();
    const pick = (value: unknown): string => {
      if (value == null) return '';
      if (typeof value === 'string') {
        const text = value.trim();
        return text === '[object Object]' ? '' : text;
      }
      if (typeof value === 'number' || typeof value === 'boolean') return String(value);
      if (Array.isArray(value)) return value.map(pick).filter(Boolean).join(' — ');
      if (typeof value === 'object') {
        if (seen.has(value)) return '';
        seen.add(value);
        const obj = value as Record<string, any>;
        return (
          pick(obj.error_description) ||
          pick(obj.mensagem) ||
          (typeof obj.message === 'string' ? obj.message.trim() : pick(obj.message)) ||
          pick(obj.error) ||
          pick(obj.nome) ||
          pick(obj.response?.data) ||
          pick(obj.data)
        );
      }
      return '';
    };
    const text = pick(e);
    if (text) return text.slice(0, 400);
    try {
      return JSON.stringify(e).slice(0, 400);
    } catch {
      return 'Erro desconhecido da Efi';
    }
  }

  private mapEfiError(e: unknown): never {
    const msg = this.flattenEfiError(e);
    if (/unauthoriz/i.test(msg)) {
      throw new BadRequestException(
        'Efí rejeitou as credenciais (Unauthorized). Verifique Client ID, Client Secret e se o Sandbox corresponde ao ambiente das chaves no painel Efí (Client_Secret_...).',
      );
    }
    throw new BadRequestException(`Erro Efí: ${msg}`);
  }

  private async efiCall(fn: () => Promise<any>): Promise<any> {
    try {
      return await fn();
    } catch (e) {
      return this.mapEfiError(e);
    }
  }

  async getInvoiceData(slug: string, invoiceId: string) {
    const [invoice] = await this.dataSource.query(`
      SELECT
        i.*,
        cl.name           AS client_name,
        cl.cpf_cnpj       AS client_document,
        cl.email          AS client_email,
        cl.phone          AS client_phone,
        cl.whatsapp       AS client_whatsapp,
        cl.address_street AS client_address,
        cl.address_number AS client_address_number,
        cl.address_complement AS client_address_complement,
        cl.address_neighborhood AS client_neighborhood,
        cl.address_city   AS client_city,
        cl.address_state  AS client_state,
        cl.address_zip    AS client_zip,
        sp.name           AS plan_name
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = ct.client_id
      JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE i.id = ?
    `, [invoiceId]);
    if (!invoice) throw new BadRequestException('Fatura não encontrada');
    if (invoice.status === 'paid') throw new BadRequestException('Fatura já está paga');
    return invoice;
  }

  async generatePix(slug: string, invoiceId: string, accountId?: number): Promise<any> {
    const config = await this.resolveConfig(slug, accountId);
    const invoice = await this.getInvoiceData(slug, invoiceId);
    const efi = this.getEfiInstance(config);

    const valueInCents = Math.round(parseFloat(invoice.amount) * 100);
    const docClean = invoice.client_document?.replace(/\D/g, '') || '';

    const devedor: any = { nome: invoice.client_name };
    if (docClean.length === 11) devedor.cpf = docClean;
    else if (docClean.length === 14) devedor.cnpj = docClean;

    const body = {
      calendario: { expiracao: 3600 * 24 },
      devedor,
      valor: { original: (valueInCents / 100).toFixed(2) },
      chave: config.pix_key,
      solicitacaoPagador: `Fatura ${invoice.id} - ${invoice.plan_name}`,
      infoAdicionais: [{ nome: 'Provix', valor: `Fatura #${invoice.id}` }],
    };

    const pixResponse = await this.efiCall(() => efi.pixCreateImmediateCharge({}, body));
    const qrCodeResponse = await this.efiCall(() =>
      efi.pixGenerateQRCode({ id: pixResponse.loc.id }, {}),
    );

    await this.dataSource.query(`
      UPDATE \`provix_isp_${slug}\`.invoices SET
        gateway = 'efi',
        payment_account_id = ?,
        gateway_charge_id = ?,
        payment_method = 'pix',
        pix_qrcode = ?,
        pix_qrcode_image = ?,
        updated_at = NOW()
      WHERE id = ?
    `, [config.id, pixResponse.txid, qrCodeResponse.qrcode, qrCodeResponse.imagemQrcode, invoiceId]);

    return {
      txid: pixResponse.txid,
      qrcode: qrCodeResponse.qrcode,
      qrcode_image: qrCodeResponse.imagemQrcode,
      valor: (valueInCents / 100).toFixed(2),
    };
  }

  async generateBoleto(slug: string, invoiceId: string, accountId?: number): Promise<any> {
    const config = await this.resolveConfig(slug, accountId);
    const invoice = await this.getInvoiceData(slug, invoiceId);
    const efi = this.getEfiInstance(config);

    const valueInCents = Math.round(parseFloat(invoice.amount) * 100);
    const docClean = invoice.client_document?.replace(/\D/g, '') || '';
    const isLegalPerson = docClean.length === 14;

    const expireAt = invoice.due_date
      ? new Date(invoice.due_date).toISOString().split('T')[0]
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const customer: any = {
      name: invoice.client_name,
      email: invoice.client_email || undefined,
      phone_number: invoice.client_phone?.replace(/\D/g, '') || undefined,
      address: {
        street: invoice.client_address || 'Não informado',
        number: invoice.client_address_number || 'S/N',
        neighborhood: invoice.client_neighborhood || 'Não informado',
        zipcode: invoice.client_zip?.replace(/\D/g, '') || '00000000',
        city: invoice.client_city || 'Não informado',
        complement: '',
        state: invoice.client_state || 'XX',
      },
    };

    if (isLegalPerson) {
      customer.juridical_person = { corporate_name: invoice.client_name, cnpj: docClean };
    } else {
      customer.cpf = docClean;
    }

    const body = {
      items: [{ name: `Fatura ${invoice.id} - ${invoice.plan_name}`, value: valueInCents, amount: 1 }],
      payment: {
        banking_billet: {
          expire_at: expireAt,
          customer,
          configurations: { days_to_write_off: 30, fine: 200, interest: 33 },
          message: `Provix ISP - Fatura #${invoice.id}`,
        },
      },
    };

    const boletoResponse = await efi.createOneStepCharge({}, body);

    await this.dataSource.query(`
      UPDATE \`provix_isp_${slug}\`.invoices SET
        gateway = 'efi',
        payment_account_id = ?,
        gateway_charge_id = ?,
        payment_method = 'boleto',
        boleto_barcode = ?,
        boleto_link = ?,
        boleto_pdf = ?,
        pix_qrcode = ?,
        pix_qrcode_image = ?,
        updated_at = NOW()
      WHERE id = ?
    `, [
      config.id,
      String(boletoResponse.data.charge_id),
      boletoResponse.data.barcode,
      boletoResponse.data.link,
      boletoResponse.data.pdf?.charge || null,
      boletoResponse.data.pix?.qrcode || null,
      boletoResponse.data.pix?.qrcode_image || null,
      invoiceId,
    ]);

    return {
      charge_id: boletoResponse.data.charge_id,
      barcode: boletoResponse.data.barcode,
      link: boletoResponse.data.link,
      pdf: boletoResponse.data.pdf?.charge,
      pix_qrcode: boletoResponse.data.pix?.qrcode,
      expire_at: expireAt,
    };
  }

  private async logGatewayPayment(slug: string, invoiceId: string) {
    const [inv] = await this.dataSource.query(
      `SELECT client_id, contract_id, total FROM \`provix_isp_${slug}\`.invoices WHERE id = ? LIMIT 1`,
      [invoiceId],
    );
    if (!inv) return;
    await this.activityLogsService.log(slug, {
      clientId: inv.client_id,
      contractId: inv.contract_id,
      application: 'provix',
      userName: 'Sistema',
      relatedObject: `Fatura #${String(invoiceId).slice(0, 8)}`,
      action: `Fatura baixada — Baixa automatica via gateway`,
    });
  }

  async processPixWebhook(slug: string, body: any, accountId?: number): Promise<void> {
    await assertValidProviderSlug(this.dataSource, slug);
    if (accountId != null) {
      await validateWebhookAccount(this.dataSource, slug, accountId, 'efi');
    }

    const pixList: any[] = body?.pix || [];
    for (const pix of pixList) {
      const txid = pix.txid;
      if (!txid) continue;

      const params: unknown[] = [txid];
      let accountFilter = '';
      if (accountId != null) {
        accountFilter = ' AND payment_account_id = ?';
        params.push(accountId);
      }

      const [invoice] = await this.dataSource.query(
        `SELECT id FROM \`provix_isp_${slug}\`.invoices WHERE gateway_charge_id = ? AND gateway = 'efi' AND status != 'paid'${accountFilter} LIMIT 1`,
        params,
      );
      if (!invoice) continue;
      await this.dataSource.query(
        `UPDATE \`provix_isp_${slug}\`.invoices SET status = 'paid', paid_at = NOW(), gateway_paid_at = NOW(), updated_at = NOW() WHERE id = ?`,
        [invoice.id]
      );
      await this.logGatewayPayment(slug, invoice.id);
    }
  }

  getAccountWebhookUrls(slug: string, accountId: number) {
    return buildAccountWebhookUrls('efi', slug, accountId);
  }

  async processChargeNotification(slug: string, token: string, accountId?: number): Promise<void> {
    await assertValidProviderSlug(this.dataSource, slug);
    if (accountId != null) {
      await validateWebhookAccount(this.dataSource, slug, accountId, 'efi');
    }

    const config =
      accountId != null
        ? await this.getConfigById(slug, accountId)
        : await this.getConfig(slug);
    const efi = this.getEfiInstance(config);
    const notification = await this.efiCall(() => efi.getNotification({ token }, {}));
    const charges: any[] = notification?.data || [];
    for (const charge of charges) {
      // Formato Efí: status = { current, previous } e charge_id em identifiers
      const currentStatus =
        typeof charge?.status === 'object' && charge.status !== null
          ? charge.status.current
          : charge?.status;
      if (String(currentStatus || '').toLowerCase() !== 'paid') continue;

      const chargeId = String(
        charge?.identifiers?.charge_id ?? charge?.charge_id ?? '',
      ).trim();
      if (!chargeId) continue;

      const params: unknown[] = [chargeId];
      let accountFilter = '';
      if (accountId != null) {
        accountFilter = ' AND payment_account_id = ?';
        params.push(accountId);
      }

      const [invoice] = await this.dataSource.query(
        `SELECT id FROM \`provix_isp_${slug}\`.invoices WHERE gateway_charge_id = ? AND gateway = 'efi' AND status != 'paid'${accountFilter} LIMIT 1`,
        params,
      );
      if (!invoice) continue;
      await this.dataSource.query(
        `UPDATE \`provix_isp_${slug}\`.invoices SET status = 'paid', paid_at = NOW(), gateway_paid_at = NOW(), updated_at = NOW() WHERE id = ?`,
        [invoice.id]
      );
      await this.logGatewayPayment(slug, invoice.id);
    }
  }

  /**
   * Cancela cobranca na Efí ao cancelar titulo no Provix.
   * Boleto (API Cobranças): PUT /charge/:id/cancel — gateway_charge_id numerico.
   * PIX: pixUpdateCharge com status REMOVIDA_PELO_USUARIO_RECEBEDOR — charge_id = txid.
   */
  async cancelarTituloGateway(
    slug: string,
    invoice: {
      payment_method?: string | null;
      gateway_charge_id?: string | null;
      payment_account_id?: number | null;
      boleto_barcode?: string | null;
      pix_qrcode?: string | null;
    },
  ): Promise<{ boleto?: boolean; pix?: boolean }> {
    const result: { boleto?: boolean; pix?: boolean } = {};
    const chargeId = String(invoice.gateway_charge_id || '').trim();
    if (!chargeId) return result;

    const accountId =
      invoice.payment_account_id != null ? Number(invoice.payment_account_id) : undefined;
    const config = await this.resolveConfig(slug, accountId);
    const efi = this.getEfiInstance(config);

    const isNumericCharge = /^\d+$/.test(chargeId);
    const isPix =
      invoice.payment_method === 'pix' ||
      (!isNumericCharge && chargeId.length >= 26);

    if (isPix) {
      await this.efiCall(() =>
        efi.pixUpdateCharge(
          { txid: chargeId },
          { status: 'REMOVIDA_PELO_USUARIO_RECEBEDOR' },
        ),
      );
      result.pix = true;
      return result;
    }

    await this.efiCall(() => efi.cancelCharge({ id: Number(chargeId) }, {}));
    result.boleto = true;
    return result;
  }
}
