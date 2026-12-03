import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { ActivityLogsService } from '../../clients/activity-logs/activity-logs.service';
import {
  assertValidProviderSlug,
  validateWebhookAccount,
  buildAccountWebhookUrls,
  getApiBaseUrl,
} from '../gateway-webhook.util';
import { applyUnifiedPlanName } from '../../contracts/unified-billing.util';
import { billingTodayString, toDateOnlyString } from '../../invoices/invoice-late-charges.util';

@Injectable()
export class EfiService {
  private readonly logger = new Logger(EfiService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private activityLogsService: ActivityLogsService,
    private moduleRef: ModuleRef,
  ) {}

  async getConfig(slug: string) {
    const [config] = await this.dataSource.query(
      `SELECT * FROM \`provix_isp_${slug}\`.gateway_configs
       WHERE gateway = 'efi' AND active = 1
       ORDER BY is_default DESC, id ASC
       LIMIT 1`,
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

  /**
   * O SDK 1.0.2 grava api.gerencianet.com.br. O Cloudflare desse host
   * responde 403 HTML para o cliente Node. As rotas são as mesmas em
   * efipay.com.br. Se o pacote já apontar para lá, ou não expuser esse
   * mapa, a instância segue com o endereço que ela mesma trouxer.
   */
  private useCurrentEfiHosts(): void {
    let constantsModule: any;
    try {
      constantsModule = require('sdk-typescript-apis-efi/dist/src/constants');
    } catch (e: any) {
      if (e?.code === 'MODULE_NOT_FOUND') return;
      throw e;
    }
    const constants = constantsModule?.default ?? constantsModule;
    const apis = constants?.APIS;
    const hosts: Record<string, { PRODUCTION: string; SANDBOX: string }> = {
      DEFAULT: {
        PRODUCTION: 'https://cobrancas.api.efipay.com.br/v1',
        SANDBOX: 'https://cobrancas-h.api.efipay.com.br/v1',
      },
      PIX: {
        PRODUCTION: 'https://pix.api.efipay.com.br',
        SANDBOX: 'https://pix-h.api.efipay.com.br',
      },
    };
    for (const [name, url] of Object.entries(hosts)) {
      if (!apis?.[name]?.URL) continue;
      apis[name].URL.PRODUCTION = url.PRODUCTION;
      apis[name].URL.SANDBOX = url.SANDBOX;
    }
  }

  private getEfiInstance(config: any) {
    try {
      this.useCurrentEfiHosts();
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
    if (/<!DOCTYPE html/i.test(msg) || /attention required/i.test(msg)) {
      throw new BadRequestException(
        'Efí bloqueou a conexão (Cloudflare) antes de registrar o boleto. Tente de novo em alguns minutos.',
      );
    }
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
    return applyUnifiedPlanName(this.dataSource, slug, invoice);
  }

  private toIsoDate(value: unknown): string {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      const iso = toDateOnlyString(value);
      if (iso) return iso;
    }
    const raw = String(value || '').trim();
    const fromString = toDateOnlyString(raw);
    if (fromString) return fromString;
    throw new BadRequestException('Data de vencimento invalida para o carne Efi');
  }

  /**
   * A Efí exige UF no padrao IBGE (PE, RN, PB...). Cadastro vazio, minusculo
   * ou nome por extenso fazia a API recusar com "nao corresponde ao modelo".
   */
  private normalizeEfiUf(raw?: string | null): string {
    const EFI_UF =
      /^(?:A[CLPM]|BA|CE|DF|ES|GO|M[ATSG]|P[RBAEI]|R[JNSOR]|S[CEP]|TO)$/;
    const UF_BY_NAME: Record<string, string> = {
      ACRE: 'AC',
      ALAGOAS: 'AL',
      AMAPA: 'AP',
      AMAZONAS: 'AM',
      BAHIA: 'BA',
      CEARA: 'CE',
      'DISTRITO FEDERAL': 'DF',
      'ESPIRITO SANTO': 'ES',
      GOIAS: 'GO',
      MARANHAO: 'MA',
      'MATO GROSSO': 'MT',
      'MATO GROSSO DO SUL': 'MS',
      'MINAS GERAIS': 'MG',
      PARA: 'PA',
      PARAIBA: 'PB',
      PARANA: 'PR',
      PERNAMBUCO: 'PE',
      PIAUI: 'PI',
      'RIO DE JANEIRO': 'RJ',
      'RIO GRANDE DO NORTE': 'RN',
      'RIO GRANDE DO SUL': 'RS',
      RONDONIA: 'RO',
      RORAIMA: 'RR',
      'SANTA CATARINA': 'SC',
      'SAO PAULO': 'SP',
      SERGIPE: 'SE',
      TOCANTINS: 'TO',
    };
    const value = String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .trim();
    if (EFI_UF.test(value)) return value;
    if (UF_BY_NAME[value]) return UF_BY_NAME[value];
    const two = value.replace(/[^A-Z]/g, '').slice(0, 2);
    if (EFI_UF.test(two)) return two;
    return 'RN';
  }

  /**
   * A Efi exige telefone no padrao DDD + numero: ^[1-9]{2}9?[0-9]{8}$
   * (10 ou 11 digitos, DDD sem zero). Cadastro incompleto (ex: 2800368)
   * nao pode ir na cobranca — a API recusa o titulo inteiro.
   */
  private normalizeEfiPhone(...candidates: Array<string | null | undefined>): string | undefined {
    const efiPhone = /^[1-9]{2}9?[0-9]{8}$/;
    for (const raw of candidates) {
      let digits = String(raw || '').replace(/\D/g, '');
      if (!digits) continue;
      if (digits.startsWith('55') && digits.length >= 12) {
        digits = digits.slice(2);
      }
      digits = digits.replace(/^0+/, '');
      if (efiPhone.test(digits)) return digits;
    }
    return undefined;
  }

  private buildEfiCustomer(invoice: {
    client_name?: string;
    client_document?: string;
    client_email?: string;
    client_phone?: string;
    client_whatsapp?: string;
    client_address?: string;
    client_address_number?: string;
    client_address_complement?: string;
    client_neighborhood?: string;
    client_city?: string;
    client_state?: string;
    client_zip?: string;
  }) {
    const docClean = invoice.client_document?.replace(/\D/g, '') || '';
    const isLegalPerson = docClean.length === 14;
    const emailRaw = String(invoice.client_email || '').trim();
    const email =
      emailRaw && !/teste|test@|example\.com/i.test(emailRaw) ? emailRaw : undefined;
    const phone = this.normalizeEfiPhone(invoice.client_phone, invoice.client_whatsapp);
    const zipDigits = String(invoice.client_zip || '').replace(/\D/g, '');

    const customer: Record<string, unknown> = {
      name: invoice.client_name,
      email,
      address: {
        street: invoice.client_address || 'Não informado',
        number: invoice.client_address_number || 'S/N',
        neighborhood: invoice.client_neighborhood || 'Não informado',
        zipcode: zipDigits.length === 8 ? zipDigits : '59000000',
        city: invoice.client_city || 'Não informado',
        complement: invoice.client_address_complement || '',
        state: this.normalizeEfiUf(invoice.client_state),
      },
    };
    if (phone) customer.phone_number = phone;

    if (isLegalPerson) {
      customer.juridical_person = { corporate_name: invoice.client_name, cnpj: docClean };
    } else {
      customer.cpf = docClean;
    }
    return customer;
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
    const expireAt = invoice.due_date
      ? this.toIsoDate(invoice.due_date)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const customer = this.buildEfiCustomer(invoice);

    const finePercent = Number(config.fine_percent ?? 2);
    const dailyInterest = Number(config.daily_interest_percent ?? 0.033);

    const webhookUrls =
      config.id != null
        ? buildAccountWebhookUrls('efi', slug, Number(config.id))
        : { boleto: `${getApiBaseUrl()}/webhooks/efi/boleto/${slug}` };

    const body = {
      items: [{ name: String(invoice.plan_name || `Fatura ${invoice.id}`).slice(0, 255), value: valueInCents, amount: 1 }],
      metadata: {
        custom_id: String(invoice.id),
        notification_url: webhookUrls.boleto,
      },
      payment: {
        banking_billet: {
          expire_at: expireAt,
          customer,
          configurations: {
            days_to_write_off: 30,
            fine: Math.round(finePercent * 100),
            interest: Math.round(dailyInterest * 1000),
          },
          message: String(invoice.plan_name || `Provix ISP - Fatura #${invoice.id}`).slice(0, 80),
        },
      },
    };

    const boletoResponse = await this.efiCall(() => efi.createOneStepCharge({}, body));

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

  /**
   * Recupera o PIX do boleto Efí. Se o QR Bolix expirou, tenta PIX imediato
   * (quando ha chave) ou renova o vencimento na Efí sem mudar due_date local.
   */
  async ensureBoletoPix(
    slug: string,
    invoiceId: string | number,
  ): Promise<{ pix_qrcode: string | null; pix_qrcode_image: string | null }> {
    const [invoice] = await this.dataSource.query(
      `
      SELECT pix_qrcode, pix_qrcode_image, gateway, gateway_charge_id,
             payment_account_id, total, amount
      FROM \`provix_isp_${slug}\`.invoices
      WHERE id = ?
      LIMIT 1
    `,
      [invoiceId],
    );
    if (!invoice) throw new BadRequestException('Fatura nao encontrada');

    const existing = String(invoice.pix_qrcode || '').trim();
    if (existing.startsWith('000201')) {
      return {
        pix_qrcode: existing,
        pix_qrcode_image: invoice.pix_qrcode_image || null,
      };
    }

    const chargeId = String(invoice.gateway_charge_id || '').trim();
    if (String(invoice.gateway || '').toLowerCase() !== 'efi' || !/^\d+$/.test(chargeId)) {
      return { pix_qrcode: invoice.pix_qrcode || null, pix_qrcode_image: invoice.pix_qrcode_image || null };
    }

    const accountId = invoice.payment_account_id ? Number(invoice.payment_account_id) : undefined;
    const config = await this.resolveConfig(slug, accountId);
    const efi = this.getEfiInstance(config);

    let qrcode: string | null = null;
    let image: string | null = null;
    try {
      const pix = this.extractChargePix(
        await this.efiCall(() => efi.detailCharge({ id: Number(chargeId) }, {})),
      );
      qrcode = pix.qrcode;
      image = pix.image;
    } catch (err: any) {
      this.logger.warn(
        `Efí detailCharge PIX slug=${slug} invoice=${invoiceId} charge=${chargeId}: ${err?.message || err}`,
      );
    }

    if (!qrcode && String(config.pix_key || '').trim()) {
      try {
        const created = await this.createImmediatePixForInvoice(slug, invoiceId, invoice, config, efi);
        qrcode = created.pix_qrcode;
        image = created.pix_qrcode_image;
      } catch (err: any) {
        this.logger.warn(
          `Efí PIX imediato falhou slug=${slug} invoice=${invoiceId}: ${err?.message || err}`,
        );
      }
    }

    if (!qrcode) {
      try {
        const refreshed = await this.refreshExpiredBolixPix(slug, invoiceId, chargeId, efi);
        qrcode = refreshed.pix_qrcode;
        image = refreshed.pix_qrcode_image;
      } catch (err: any) {
        this.logger.warn(
          `Efí Bolix PIX slug=${slug} invoice=${invoiceId} charge=${chargeId}: ${err?.message || err}`,
        );
      }
    }

    if (!qrcode) {
      this.logger.warn(
        `Efí ensureBoletoPix sem PIX slug=${slug} invoice=${invoiceId} charge=${chargeId}`,
      );
      return { pix_qrcode: null, pix_qrcode_image: invoice.pix_qrcode_image || null };
    }

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        pix_qrcode = ?,
        pix_qrcode_image = COALESCE(?, pix_qrcode_image),
        updated_at = NOW()
      WHERE id = ?
    `,
      [qrcode, image || null, invoiceId],
    );

    return { pix_qrcode: qrcode, pix_qrcode_image: image || invoice.pix_qrcode_image || null };
  }

  private extractChargePix(detail: any): { qrcode: string | null; image: string | null } {
    const data = detail?.data || detail || {};
    const pix =
      data.pix ||
      data.payment?.banking_billet?.pix ||
      data.payment?.carnet?.pix ||
      {};
    return {
      qrcode: String(pix.qrcode || pix.qrCode || '').trim() || null,
      image: pix.qrcode_image || pix.qrcodeImage || null,
    };
  }

  /**
   * Bolix (boleto+PIX) perde o QR apos o vencimento. Sem chave/certificado PIX
   * na conta, a API de cobrancas permite renovar o vencimento na Efí e o PIX
   * volta no detailCharge. Nao altera due_date local da fatura.
   */
  private async refreshExpiredBolixPix(
    slug: string,
    invoiceId: string | number,
    chargeId: string,
    efi: any,
  ): Promise<{ pix_qrcode: string | null; pix_qrcode_image: string | null }> {
    const [y, m, d] = billingTodayString().split('-').map(Number);
    const expireAt = new Date(Date.UTC(y, m - 1, d + 7)).toISOString().slice(0, 10);

    const detail = await this.efiCall(() => efi.detailCharge({ id: Number(chargeId) }, {}));
    const data = detail?.data || detail || {};
    const carnetId = data.carnet?.carnet_id;
    const parcel = data.payment?.carnet?.parcel;
    if (carnetId && parcel) {
      await this.efiCall(() =>
        efi.updateCarnetParcel(
          { id: Number(carnetId), parcel: Number(parcel) },
          { expire_at: expireAt },
        ),
      );
    } else {
      await this.efiCall(() => efi.updateBillet({ id: Number(chargeId) }, { expire_at: expireAt }));
    }

    const pix = this.extractChargePix(
      await this.efiCall(() => efi.detailCharge({ id: Number(chargeId) }, {})),
    );
    if (!pix.qrcode) {
      return { pix_qrcode: null, pix_qrcode_image: null };
    }

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        pix_qrcode = ?,
        pix_qrcode_image = COALESCE(?, pix_qrcode_image),
        updated_at = NOW()
      WHERE id = ?
    `,
      [pix.qrcode, pix.image || null, invoiceId],
    );

    this.logger.log(
      `Efí Bolix PIX renovado slug=${slug} invoice=${invoiceId} charge=${chargeId} expire_at=${expireAt}`,
    );
    return { pix_qrcode: pix.qrcode, pix_qrcode_image: pix.image };
  }

  private async createImmediatePixForInvoice(
    slug: string,
    invoiceId: string | number,
    invoice: Record<string, any>,
    config: any,
    efi: any,
  ): Promise<{ pix_qrcode: string | null; pix_qrcode_image: string | null }> {
    let existingTxid = String(invoice.pix_txid || '').trim();
    if (!existingTxid) {
      try {
        const [row] = await this.dataSource.query(
          `SELECT pix_txid FROM \`provix_isp_${slug}\`.invoices WHERE id = ? LIMIT 1`,
          [invoiceId],
        );
        existingTxid = String(row?.pix_txid || '').trim();
      } catch {
        existingTxid = '';
      }
    }
    if (existingTxid) {
      try {
        const loc = await this.efiCall(() => efi.pixDetailCharge({ txid: existingTxid }, {}));
        const locId = loc?.loc?.id || loc?.location?.id;
        if (locId) {
          const qr = await this.efiCall(() => efi.pixGenerateQRCode({ id: locId }, {}));
          const qrcode = String(qr?.qrcode || '').trim() || null;
          if (qrcode) {
            await this.dataSource.query(
              `
              UPDATE \`provix_isp_${slug}\`.invoices SET
                pix_qrcode = ?,
                pix_qrcode_image = COALESCE(?, pix_qrcode_image),
                updated_at = NOW()
              WHERE id = ?
            `,
              [qrcode, qr?.imagemQrcode || null, invoiceId],
            );
            return { pix_qrcode: qrcode, pix_qrcode_image: qr?.imagemQrcode || null };
          }
        }
      } catch (err: any) {
        this.logger.warn(
          `Efí pix_txid existente invalido slug=${slug} invoice=${invoiceId}: ${err?.message || err}`,
        );
      }
    }

    if (!String(config.pix_key || '').trim()) {
      this.logger.warn(`Efí sem chave PIX slug=${slug} invoice=${invoiceId}`);
      return { pix_qrcode: null, pix_qrcode_image: null };
    }

    const invoiceData = await this.getInvoiceData(slug, String(invoiceId));
    const valueInCents = Math.round(parseFloat(String(invoice.total || invoice.amount || invoiceData.amount)) * 100);
    if (!Number.isFinite(valueInCents) || valueInCents <= 0) {
      return { pix_qrcode: null, pix_qrcode_image: null };
    }

    const docClean = invoiceData.client_document?.replace(/\D/g, '') || '';
    const devedor: any = { nome: invoiceData.client_name };
    if (docClean.length === 11) devedor.cpf = docClean;
    else if (docClean.length === 14) devedor.cnpj = docClean;

    const pixResponse = await this.efiCall(() =>
      efi.pixCreateImmediateCharge(
        {},
        {
          calendario: { expiracao: 3600 * 24 * 7 },
          devedor,
          valor: { original: (valueInCents / 100).toFixed(2) },
          chave: config.pix_key,
          solicitacaoPagador: `Fatura ${invoiceId} - ${invoiceData.plan_name}`,
          infoAdicionais: [{ nome: 'Provix', valor: `Fatura #${invoiceId}` }],
        },
      ),
    );
    const locId = pixResponse?.loc?.id;
    if (!locId) {
      return { pix_qrcode: null, pix_qrcode_image: null };
    }
    const qrCodeResponse = await this.efiCall(() => efi.pixGenerateQRCode({ id: locId }, {}));
    const qrcode = String(qrCodeResponse?.qrcode || '').trim() || null;
    if (!qrcode) {
      return { pix_qrcode: null, pix_qrcode_image: null };
    }

    try {
      await this.dataSource.query(
        `
        UPDATE \`provix_isp_${slug}\`.invoices SET
          pix_qrcode = ?,
          pix_qrcode_image = COALESCE(?, pix_qrcode_image),
          pix_txid = ?,
          updated_at = NOW()
        WHERE id = ?
      `,
        [qrcode, qrCodeResponse?.imagemQrcode || null, pixResponse.txid || null, invoiceId],
      );
    } catch {
      await this.dataSource.query(
        `
        UPDATE \`provix_isp_${slug}\`.invoices SET
          pix_qrcode = ?,
          pix_qrcode_image = COALESCE(?, pix_qrcode_image),
          updated_at = NOW()
        WHERE id = ?
      `,
        [qrcode, qrCodeResponse?.imagemQrcode || null, invoiceId],
      );
    }

    return { pix_qrcode: qrcode, pix_qrcode_image: qrCodeResponse?.imagemQrcode || null };
  }

  /**
   * Carnê nativo da Efí (POST /v1/carnet) — uma emissão, N parcelas.
   * Igual ao Receitanet; não usa createOneStepCharge por parcela.
   */
  async generateCarnet(
    slug: string,
    params: {
      accountId: number;
      expireAt: string;
      repeats: number;
      amount: number;
      planName: string;
      contractId: number;
      client: {
        name: string;
        document?: string;
        email?: string;
        phone?: string;
        whatsapp?: string;
        address?: string;
        number?: string;
        complement?: string;
        neighborhood?: string;
        city?: string;
        state?: string;
        zip?: string;
      };
    },
  ): Promise<{
    carnet_id: number;
    charges: Array<{
      charge_id: string;
      parcel: number;
      expire_at: string;
      value: number;
      barcode?: string;
      url?: string;
      pdf?: string | null;
      pix_qrcode?: string | null;
      pix_qrcode_image?: string | null;
    }>;
  }> {
    const repeats = Math.min(Math.max(Number(params.repeats) || 0, 1), 24);
    const valueInCents = Math.round(Number(params.amount) * 100);
    if (!valueInCents || valueInCents < 100) {
      throw new BadRequestException('Valor do carne Efi invalido');
    }

    const config = await this.resolveConfig(slug, params.accountId);
    const efi = this.getEfiInstance(config);
    const customer = this.buildEfiCustomer({
      client_name: params.client.name,
      client_document: params.client.document,
      client_email: params.client.email,
      client_phone: params.client.phone,
      client_whatsapp: params.client.whatsapp,
      client_address: params.client.address,
      client_address_number: params.client.number,
      client_address_complement: params.client.complement,
      client_neighborhood: params.client.neighborhood,
      client_city: params.client.city,
      client_state: params.client.state,
      client_zip: params.client.zip,
    });
    const finePercent = Number(config.fine_percent ?? 2);
    const dailyInterest = Number(config.daily_interest_percent ?? 0.033);
    const webhookUrls =
      config.id != null
        ? buildAccountWebhookUrls('efi', slug, Number(config.id))
        : { boleto: `${getApiBaseUrl()}/webhooks/efi/boleto/${slug}` };

    const itemName = String(params.planName || 'Mensalidade').slice(0, 80);
    const body = {
      items: [{ name: itemName, value: valueInCents, amount: 1 }],
      customer,
      expire_at: this.toIsoDate(params.expireAt),
      repeats,
      split_items: false,
      metadata: {
        custom_id: `contract-${params.contractId}`,
        notification_url: webhookUrls.boleto,
      },
      configurations: {
        fine: Math.round(finePercent * 100),
        interest: Math.round(dailyInterest * 1000),
      },
      message: `Provix ISP - ${itemName}`.slice(0, 80),
    };

    const response = await this.efiCall(() => efi.createCarnet({}, body));
    const data = response?.data || {};
    const rawCharges = Array.isArray(data.charges) ? data.charges : [];
    if (!data.carnet_id || rawCharges.length !== repeats) {
      throw new BadRequestException(
        `Efi retornou carne incompleto (esperado ${repeats} parcelas, recebido ${rawCharges.length})`,
      );
    }

    const charges = rawCharges
      .map((c: Record<string, any>) => ({
        charge_id: String(c.charge_id || ''),
        parcel: Number(c.parcel) || 0,
        expire_at: this.toIsoDate(c.expire_at),
        value: Number(c.value) || valueInCents,
        barcode: c.barcode,
        url: c.parcel_link || c.url,
        pdf: c.pdf?.charge || null,
        pix_qrcode: c.pix?.qrcode || null,
        pix_qrcode_image: c.pix?.qrcode_image || null,
      }))
      .sort((a, b) => a.parcel - b.parcel);

    return {
      carnet_id: Number(data.carnet_id),
      charges,
    };
  }

  private async markInvoicePaidFromGateway(slug: string, invoiceId: string | number): Promise<void> {
    await this.dataSource.query(
      `UPDATE \`provix_isp_${slug}\`.invoices
       SET status = 'paid', paid_at = NOW(), gateway_paid_at = NOW(), updated_at = NOW()
       WHERE id = ? AND status != 'paid'`,
      [invoiceId],
    );
    await this.logGatewayPayment(slug, String(invoiceId));
    try {
      const [inv] = await this.dataSource.query(
        `SELECT contract_id FROM \`provix_isp_${slug}\`.invoices WHERE id = ? LIMIT 1`,
        [invoiceId],
      );
      if (!inv?.contract_id) return;
      // require dinamico evita dependencia circular EfiService <-> ContractsService
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { ContractsService } = require('../../contracts/contracts.service');
      const contracts = this.moduleRef.get(ContractsService, { strict: false });
      if (!contracts) return;
      await contracts.reactivateIfNoOverdueDebt(slug, inv.contract_id, {
        userName: 'Sistema',
        action: `Contrato reativado apos baixa automatica via gateway Efí — fatura #${invoiceId}`,
      });
    } catch {
      /* reativacao best-effort — baixa da fatura ja aplicada */
    }
  }

  /**
   * Consulta a cobranca na Efí e aplica baixa local se estiver paid.
   * Usado para reconciliar quando o webhook nao chegou (ex.: notification_url ausente).
   */
  async reconcileInvoicePayment(slug: string, invoiceId: string, accountId?: number): Promise<{
    reconciled: boolean;
    efi_status?: string;
    message: string;
  }> {
    const config = await this.resolveConfig(slug, accountId);
    const [invoice] = await this.dataSource.query(
      `
      SELECT id, status, gateway, gateway_charge_id, payment_account_id
      FROM \`provix_isp_${slug}\`.invoices
      WHERE id = ?
      LIMIT 1
    `,
      [invoiceId],
    );
    if (!invoice) throw new BadRequestException('Fatura nao encontrada');
    if (invoice.status === 'paid') {
      return { reconciled: false, efi_status: 'paid', message: 'Fatura ja esta paga no Provix' };
    }
    if (invoice.gateway !== 'efi' || !invoice.gateway_charge_id) {
      throw new BadRequestException('Fatura sem cobranca Efí vinculada');
    }

    const efi = this.getEfiInstance(config);
    const detail = await this.efiCall(() =>
      efi.detailCharge({ id: Number(invoice.gateway_charge_id) }, {}),
    );
    const status = detail?.data?.status || detail?.status;
    if (status !== 'paid') {
      return {
        reconciled: false,
        efi_status: String(status || 'unknown'),
        message: `Cobranca Efí ainda nao esta paga (status: ${status})`,
      };
    }

    await this.markInvoicePaidFromGateway(slug, invoice.id);
    return {
      reconciled: true,
      efi_status: 'paid',
      message: `Fatura #${invoiceId} baixada com sucesso (reconciliacao Efí)`,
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

      const params: unknown[] = accountId != null ? [txid, txid, accountId] : [txid, txid];
      const accountFilter = accountId != null ? ' AND payment_account_id = ?' : '';

      const [invoice] = await this.dataSource.query(
        `SELECT id FROM \`provix_isp_${slug}\`.invoices
         WHERE gateway = 'efi' AND status != 'paid'
           AND (gateway_charge_id = ? OR pix_txid = ?)${accountFilter}
         LIMIT 1`,
        params,
      );
      if (!invoice) continue;
      await this.markInvoicePaidFromGateway(slug, invoice.id);
    }
  }

  getAccountWebhookUrls(slug: string, accountId: number) {
    return buildAccountWebhookUrls('efi', slug, accountId);
  }

  async logRawWebhook(
    slug: string,
    payload: unknown,
    headers: Record<string, unknown>,
    accountId?: number | null,
  ): Promise<number | null> {
    try {
      await assertValidProviderSlug(this.dataSource, slug);
      const rawPayload = JSON.stringify(payload ?? null);
      const rawHeaders = JSON.stringify(headers ?? null);
      const result = await this.dataSource.query(
        `
        INSERT INTO \`provix_isp_${slug}\`.gateway_webhook_logs
          (gateway, account_id, raw_payload, headers, processed)
        VALUES ('efi', ?, ?, ?, 0)
      `,
        [accountId ?? null, rawPayload, rawHeaders],
      );
      return (result?.insertId as number) || null;
    } catch (err: any) {
      this.logger.warn(
        `Efi webhook log falhou slug=${slug}: ${err?.message || err}`,
      );
      return null;
    }
  }

  async markWebhookProcessed(slug: string, logId: number): Promise<void> {
    try {
      await this.dataSource.query(
        `
        UPDATE \`provix_isp_${slug}\`.gateway_webhook_logs
        SET processed = 1
        WHERE id = ? AND gateway = 'efi'
      `,
        [logId],
      );
    } catch (err: any) {
      this.logger.warn(
        `Efi webhook mark processed falhou slug=${slug} id=${logId}: ${err?.message || err}`,
      );
    }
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
      await this.markInvoicePaidFromGateway(slug, invoice.id);
    }
  }

  /**
   * Cancela cobranca na Efí ao cancelar titulo no Provix.
   * Boleto avulso: PUT /charge/:id/cancel — gateway_charge_id numerico.
   * Parcela de carnê: PUT /carnet/:id/parcel/:parcel/cancel.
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

    try {
      await this.efiCall(() => efi.cancelCharge({ id: Number(chargeId) }, {}));
    } catch (err) {
      const text = this.efiErrorText(err);
      if (this.isEfiAlreadyCancelled(text)) {
        result.boleto = true;
        return result;
      }
      if (!this.isEfiCarnetParcelError(text)) throw err;
      await this.cancelarParcelaCarne(efi, Number(chargeId));
    }
    result.boleto = true;
    return result;
  }

  private efiErrorText(err: unknown): string {
    if (err instanceof BadRequestException) {
      const res = err.getResponse();
      if (typeof res === 'string') return res;
      if (res && typeof res === 'object' && 'message' in res) {
        const msg = (res as { message: string | string[] }).message;
        return Array.isArray(msg) ? msg.join(' ') : String(msg);
      }
    }
    return err instanceof Error ? err.message : String(err);
  }

  private isEfiAlreadyCancelled(text: string): boolean {
    return /j[aá] cancelad|already cancel|status.*(canceled|cancelled)/i.test(text);
  }

  private isEfiCarnetParcelError(text: string): boolean {
    return /carnet/i.test(text) && /parcel/i.test(text);
  }

  private async cancelarParcelaCarne(efi: any, chargeId: number): Promise<void> {
    const detail = await this.efiCall(() => efi.detailCharge({ id: chargeId }, {}));
    const data = detail?.data || detail || {};
    const carnetId = Number(data?.carnet?.carnet_id || data?.payment?.carnet?.carnet_id);
    const parcel = Number(data?.payment?.carnet?.parcel || data?.carnet?.parcel);
    if (!Number.isInteger(carnetId) || carnetId <= 0 || !Number.isInteger(parcel) || parcel <= 0) {
      throw new BadRequestException(
        'Erro Efí: cobranca pertence a um carne, mas a parcela nao foi identificada para cancelamento.',
      );
    }
    try {
      await this.efiCall(() => efi.cancelCarnetParcel({ id: carnetId, parcel }, {}));
    } catch (err) {
      if (this.isEfiAlreadyCancelled(this.efiErrorText(err))) return;
      throw err;
    }
  }
}
