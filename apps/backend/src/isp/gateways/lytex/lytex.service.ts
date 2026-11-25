import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { BoletoStorageWriter } from '../../../common/storage/boleto-storage-writer';
import { BoletoPdfResolver } from '../../../common/storage/boleto-pdf-resolver';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import * as QRCode from 'qrcode';
import { ActivityLogsService } from '../../clients/activity-logs/activity-logs.service';
import { applyUnifiedPlanName } from '../../contracts/unified-billing.util';
import { assertValidProviderSlug } from '../gateway-webhook.util';
import { extractPixEmvFromPdf } from './lytex-pix-from-pdf.util';
import { toDateOnlyString } from '../../invoices/invoice-late-charges.util';

export interface LytexConfig {
  id: number;
  client_id: string;
  client_secret: string;
  sandbox: number;
  active: number;
}

export interface LytexGenerateInvoiceParams {
  client: {
    type: 'pf' | 'pj';
    name: string;
    cpfCnpj: string;
    email?: string;
    cellphone?: string;
    treatmentPronoun?: 'you' | 'mr' | 'lady';
    address: {
      zip: string;
      city: string;
      street: string;
      state: string;
      zone: string;
      number?: string;
      complement?: string;
    };
  };
  /** Itens com value em REAIS (ex: 5.00). Convertidos para centavos antes do POST. */
  items?: Array<{ name: string; quantity: number; value: number }>;
  /** Total em REAIS. Usado se items nao for enviado. */
  totalValue?: number;
  /** Data de vencimento no formato date, ex: '2026-09-15'. */
  dueDate: string;
  paymentMethods: {
    pix: { enable: boolean };
    boleto: { enable: boolean };
    creditCard: { enable: boolean };
  };
  referenceId?: string;
}

export interface LytexInvoiceResult {
  _id: string | null;
  _hashId: string | null;
  status: string | null;
  paymentMethods: {
    pix: { qrcode: string | null; txId: string | null };
    boleto: {
      digitableLine: string | null;
      barcode: string | null;
      ourNumber: string | null;
      qrCode: { url?: string; txId?: string; emv?: string } | null;
    };
  };
  linkBoleto: string | null;
  linkCheckout: string | null;
  raw: Record<string, unknown>;
}

export type LytexLocalInvoice = {
  id: number;
  status: string;
  total?: number | string;
  amount?: number | string;
  discount?: number | string;
  payment_account_id?: number | string | null;
  gateway_charge_id?: string | null;
};

export type LytexConfirmSettleResult =
  | 'settled'
  | 'already_paid'
  | 'not_paid'
  | 'failed'
  | 'ignored';

interface LytexTokenCache {
  accessToken: string;
  refreshToken: string;
  expireAt: number;
  refreshExpireAt: number;
}

@Injectable()
export class LytexService {
  private readonly logger = new Logger(LytexService.name);
  private tokenCache = new Map<string, LytexTokenCache>();

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private activityLogsService: ActivityLogsService,
    private moduleRef: ModuleRef,
    private boletoStorage: BoletoStorageWriter,
    private boletoPdfResolver: BoletoPdfResolver,
  ) {}

  private getBaseUrl(sandbox: boolean): string {
    return sandbox ? 'https://sandbox-api-pay.lytex.com.br' : 'https://api-pay.lytex.com.br';
  }

  private isSandboxFlag(sandbox: unknown): boolean {
    return sandbox === 1 || sandbox === true || sandbox === '1';
  }

  private sandboxMismatchMessage(wantedSandbox: boolean): string {
    return wantedSandbox
      ? 'Credenciais Lytex autenticam na API de producao, mas a conta portadora esta marcada como Sandbox. Desmarque Sandbox em Configuracoes > Contas portadoras e tente novamente.'
      : 'Credenciais Lytex autenticam na API sandbox, mas a conta portadora esta em producao. Marque Sandbox em Configuracoes > Contas portadoras e tente novamente.';
  }

  private async requestObtainToken(
    clientId: string,
    clientSecret: string,
    sandbox: boolean,
  ): Promise<{ status: number; data: any }> {
    return this.httpJson(`${this.getBaseUrl(sandbox)}/v2/auth/obtain_token`, 'POST', {
      clientId,
      clientSecret,
    });
  }

  private async obtainOrExplain(
    clientId: string,
    clientSecret: string,
    sandbox: boolean,
  ): Promise<any> {
    const { status, data } = await this.requestObtainToken(clientId, clientSecret, sandbox);
    if (status < 400) {
      return data;
    }
    if (status === 401 || status === 403) {
      const other = await this.requestObtainToken(clientId, clientSecret, !sandbox);
      if (other.status < 400) {
        throw new BadRequestException(this.sandboxMismatchMessage(sandbox));
      }
    }
    this.logger.error(`Lytex obtain_token falhou status=${status} sandbox=${sandbox}`);
    throw new BadRequestException(this.formatLytexError(status, data, JSON.stringify(data)));
  }

  async verifyCredentials(clientId: string, clientSecret: string, sandbox: boolean): Promise<void> {
    await this.obtainOrExplain(clientId.trim(), clientSecret.trim(), sandbox);
  }

  private tokenCacheKey(slug: string, accountId?: number): string {
    if (accountId != null) {
      return `account:${accountId}`;
    }
    return `${slug}:lytex`;
  }

  /**
   * API Lytex espera valores em centavos (integer).
   * Este metodo SEMPRE recebe reais e converte — nao confiar que o caller ja mandou centavos.
   */
  private reaisToCents(valueReais: number, field: string): number {
    const n = Number(valueReais);
    if (!Number.isFinite(n) || n <= 0) {
      throw new BadRequestException(`Lytex: valor invalido em ${field}`);
    }
    const cents = Math.round(n * 100);
    if (cents < 1) {
      throw new BadRequestException(`Lytex: valor em ${field} resultou em 0 centavos`);
    }
    return cents;
  }

  private extractPixEmv(data: any): string | null {
    const pix = data?.paymentMethods?.pix || data?.pix || {};
    const boleto = data?.paymentMethods?.boleto || data?.boleto || {};
    const pixQr = pix.qrCode && typeof pix.qrCode === 'object' ? pix.qrCode : {};
    const boletoQr = boleto.qrCode && typeof boleto.qrCode === 'object' ? boleto.qrCode : {};
    const candidates = [
      pix.qrcode,
      typeof pix.qrCode === 'string' ? pix.qrCode : null,
      pix.emv,
      pix.copyPaste,
      pix.brCode,
      pixQr.emv,
      pixQr.qrcode,
      pixQr.copyPaste,
      typeof boleto.qrCode === 'string' ? boleto.qrCode : null,
      boletoQr.emv,
      boletoQr.qrcode,
      boletoQr.copyPaste,
    ];
    for (const candidate of candidates) {
      const value = String(candidate || '').trim();
      if (value.startsWith('000201')) return value;
    }
    return null;
  }

  private sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async persistPixFields(
    slug: string,
    invoiceId: string | number,
    emv: string | null,
  ): Promise<string | null> {
    const payload = String(emv || '').trim();
    if (!payload.startsWith('000201')) return null;
    let qrDataUrl: string | null = null;
    try {
      qrDataUrl = await QRCode.toDataURL(payload, {
        errorCorrectionLevel: 'M',
        margin: 4,
        width: 384,
      });
    } catch (err: any) {
      this.logger.warn(`Lytex QR image falhou fatura=#${invoiceId}: ${err?.message || err}`);
    }
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        pix_qrcode = COALESCE(?, pix_qrcode),
        pix_qrcode_image = COALESCE(?, pix_qrcode_image),
        updated_at = NOW()
      WHERE id = ?
    `,
      [payload, qrDataUrl, invoiceId],
    );
    return payload;
  }

  private async waitForPixEmv(
    slug: string,
    lytexInvoiceId: string,
    accountId: number | undefined,
    first: LytexInvoiceResult,
    retries = 4,
  ): Promise<LytexInvoiceResult> {
    let current = first;
    if (this.extractPixEmv(current.raw) || current.paymentMethods.pix.qrcode) {
      return current;
    }
    for (let attempt = 0; attempt < retries; attempt += 1) {
      await this.sleep(500);
      try {
        current = await this.consultarFatura(slug, lytexInvoiceId, accountId);
      } catch (err: any) {
        this.logger.warn(
          `Lytex waitForPixEmv consulta falhou id=${lytexInvoiceId}: ${err?.message || err}`,
        );
        continue;
      }
      if (this.extractPixEmv(current.raw) || current.paymentMethods.pix.qrcode) {
        return current;
      }
    }
    return current;
  }

  private mapInvoice(data: any): LytexInvoiceResult {
    const pix = data?.paymentMethods?.pix || {};
    const boleto = data?.paymentMethods?.boleto || {};
    const emv = this.extractPixEmv(data);
    return {
      _id: data?._id ? String(data._id) : null,
      _hashId: data?._hashId ? String(data._hashId) : null,
      status: data?.status != null ? String(data.status) : null,
      paymentMethods: {
        pix: {
          qrcode: emv || (pix.qrcode ? String(pix.qrcode) : null),
          txId: pix.txId
            ? String(pix.txId)
            : pix.qrCode && typeof pix.qrCode === 'object' && pix.qrCode.txId
              ? String(pix.qrCode.txId)
              : null,
        },
        boleto: {
          digitableLine: boleto.digitableLine ? String(boleto.digitableLine) : null,
          barcode: boleto.barcode ? String(boleto.barcode) : null,
          ourNumber: boleto.ourNumber ? String(boleto.ourNumber) : null,
          qrCode: boleto.qrCode && typeof boleto.qrCode === 'object' ? boleto.qrCode : null,
        },
      },
      linkBoleto: data?.linkBoleto ? String(data.linkBoleto) : null,
      linkCheckout: data?.linkCheckout ? String(data.linkCheckout) : null,
      raw: data && typeof data === 'object' ? data : {},
    };
  }

  private formatLytexError(status: number, data: any, raw: string): string {
    if (data?.message) {
      const msg = Array.isArray(data.message) ? data.message.join('; ') : String(data.message);
      return `Lytex API erro ${status}: ${msg}`;
    }
    if (data?.error && typeof data.error === 'string') {
      return `Lytex API erro ${status}: ${data.error}`;
    }
    return `Lytex API erro ${status}: ${raw}`;
  }

  private async httpJson(
    url: string,
    method: string,
    body: unknown | undefined,
    token?: string,
  ): Promise<{ status: number; data: any }> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    // OpenAPI securitySchemes.lytexAuth = oauth2 clientCredentials.
    // Intro diz "Authorization no header com o valor do token"; Bearer e o padrao OAuth2.
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err: any) {
      this.logger.error(`Lytex HTTP falhou ${method} ${url}: ${err?.message || err}`);
      throw new BadRequestException(`Erro de conexao com Lytex: ${err?.message || err}`);
    }

    const raw = await res.text();
    let data: any;
    try {
      data = raw ? JSON.parse(raw) : {};
    } catch {
      data = { raw };
    }

    return { status: res.status, data };
  }

  async getConfig(slug: string): Promise<LytexConfig> {
    const [config] = await this.dataSource.query(
      `
      SELECT id, client_id, client_secret, sandbox, active
      FROM \`provix_isp_${slug}\`.gateway_configs
      WHERE gateway = 'lytex' AND active = 1
      LIMIT 1
    `,
    );
    if (!config) {
      throw new BadRequestException('Configuracao Lytex nao encontrada para este provedor');
    }
    if (!config.client_id || !config.client_secret) {
      throw new BadRequestException('Configuracao Lytex incompleta (client_id/client_secret)');
    }
    return config;
  }

  private async persistToken(
    cacheKey: string,
    data: { accessToken?: string; refreshToken?: string; expireAt?: string; refreshExpireAt?: string },
  ): Promise<string> {
    if (!data?.accessToken) {
      throw new BadRequestException('Lytex nao retornou accessToken');
    }
    const expireAt = data.expireAt ? new Date(data.expireAt).getTime() : Date.now() + 5 * 60 * 1000;
    const refreshExpireAt = data.refreshExpireAt
      ? new Date(data.refreshExpireAt).getTime()
      : expireAt;
    this.tokenCache.set(cacheKey, {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken || '',
      expireAt,
      refreshExpireAt,
    });
    return data.accessToken;
  }

  private async obtainToken(config: LytexConfig, cacheKey: string): Promise<string> {
    const data = await this.obtainOrExplain(
      config.client_id,
      config.client_secret,
      this.isSandboxFlag(config.sandbox),
    );
    return this.persistToken(cacheKey, data);
  }

  private async refreshToken(
    config: LytexConfig,
    cacheKey: string,
    cached: LytexTokenCache,
  ): Promise<string> {
    const baseUrl = this.getBaseUrl(this.isSandboxFlag(config.sandbox));
    const { status, data } = await this.httpJson(`${baseUrl}/v2/auth/refresh_token`, 'POST', {
      accessToken: cached.accessToken,
      refreshToken: cached.refreshToken,
    });
    if (status === 410 || status === 401) {
      this.logger.warn(`Lytex refresh_token status=${status} — gerando token novo`);
      this.tokenCache.delete(cacheKey);
      return this.obtainToken(config, cacheKey);
    }
    if (status >= 400) {
      this.logger.error(`Lytex refresh_token falhou status=${status} — fallback obtain_token`);
      this.tokenCache.delete(cacheKey);
      return this.obtainToken(config, cacheKey);
    }
    return this.persistToken(cacheKey, data);
  }

  async getAccessToken(slug: string, config?: LytexConfig): Promise<string> {
    const cfg = config || (await this.getConfig(slug));
    const cacheKey = this.tokenCacheKey(slug, cfg.id);
    const cached = this.tokenCache.get(cacheKey);
    const now = Date.now();
    const renewSkewMs = 30 * 1000;

    if (cached && cached.expireAt - renewSkewMs > now) {
      return cached.accessToken;
    }

    try {
      if (cached && cached.refreshToken && cached.refreshExpireAt > now) {
        return await this.refreshToken(cfg, cacheKey, cached);
      }
      return await this.obtainToken(cfg, cacheKey);
    } catch (err: any) {
      if (err instanceof BadRequestException) {
        throw err;
      }
      this.logger.error(`Lytex getAccessToken: ${err?.message || err}`);
      throw new BadRequestException(`Erro ao obter token Lytex: ${err?.message || err}`);
    }
  }

  async generateInvoice(
    slug: string,
    params: LytexGenerateInvoiceParams,
    accountId?: number,
  ): Promise<LytexInvoiceResult> {
    const config = await this.resolveConfig(slug, accountId);
    const token = await this.getAccessToken(slug, config);
    const baseUrl = this.getBaseUrl(this.isSandboxFlag(config.sandbox));

    const body: Record<string, unknown> = {
      client: {
        type: params.client.type,
        name: params.client.name,
        cpfCnpj: String(params.client.cpfCnpj || '').replace(/\D/g, ''),
        ...(params.client.email ? { email: params.client.email } : {}),
        ...(params.client.cellphone
          ? { cellphone: String(params.client.cellphone).replace(/\D/g, '') }
          : {}),
        ...(params.client.treatmentPronoun
          ? { treatmentPronoun: params.client.treatmentPronoun }
          : {}),
        address: {
          zip: String(params.client.address.zip || '').replace(/\D/g, ''),
          city: params.client.address.city,
          street: params.client.address.street,
          state: String(params.client.address.state || '').toUpperCase().slice(0, 2),
          zone: params.client.address.zone,
          ...(params.client.address.number ? { number: params.client.address.number } : {}),
          ...(params.client.address.complement
            ? { complement: params.client.address.complement }
            : {}),
        },
      },
      dueDate: params.dueDate,
      paymentMethods: {
        pix: { enable: !!params.paymentMethods?.pix?.enable },
        boleto: { enable: !!params.paymentMethods?.boleto?.enable },
        creditCard: { enable: !!params.paymentMethods?.creditCard?.enable },
      },
    };

    if (params.items?.length) {
      body.items = params.items.map((item, index) => ({
        name: item.name,
        quantity: Number(item.quantity) || 1,
        value: this.reaisToCents(item.value, `items[${index}].value`),
      }));
    } else if (params.totalValue != null) {
      const cents = this.reaisToCents(params.totalValue, 'totalValue');
      body.totalValue = cents;
      body.items = [{ name: 'Cobranca', quantity: 1, value: cents }];
    } else {
      throw new BadRequestException('Lytex: informe items[] ou totalValue em reais');
    }

    if (params.referenceId) {
      body.referenceId = params.referenceId;
    }

    try {
      const { status, data } = await this.httpJson(`${baseUrl}/v2/invoices`, 'POST', body, token);
      if (status >= 400) {
        this.logger.error(`Lytex POST /v2/invoices status=${status}`);
        throw new BadRequestException(this.formatLytexError(status, data, JSON.stringify(data)));
      }
      return this.mapInvoice(data);
    } catch (err: any) {
      if (err instanceof BadRequestException) {
        throw err;
      }
      this.logger.error(`Lytex generateInvoice: ${err?.message || err}`);
      throw new BadRequestException(`Erro ao criar fatura Lytex: ${err?.message || err}`);
    }
  }

  async resolveConfig(slug: string, accountId?: number): Promise<LytexConfig> {
    if (accountId != null) {
      const [config] = await this.dataSource.query(
        `
        SELECT id, client_id, client_secret, sandbox, active
        FROM \`provix_isp_${slug}\`.gateway_configs
        WHERE id = ? AND gateway = 'lytex'
        LIMIT 1
      `,
        [accountId],
      );
      if (!config) {
        throw new BadRequestException('Conta Lytex nao encontrada para este provedor');
      }
      if (!config.active) {
        throw new BadRequestException('A conta Lytex selecionada esta inativa');
      }
      if (!config.client_id || !config.client_secret) {
        throw new BadRequestException('Configuracao Lytex incompleta (client_id/client_secret)');
      }
      return config;
    }
    return this.getConfig(slug);
  }

  /**
   * Config para GET autenticado (webhook). Aceita conta inativa: a baixa so
   * confirma status na API, e faturas podem ter sido emitidas antes de a
   * portadora ser desativada (ex: bflink id=2).
   */
  private async resolveConfigForConsult(slug: string, accountId?: number): Promise<LytexConfig> {
    if (accountId != null) {
      const [config] = await this.dataSource.query(
        `
        SELECT id, client_id, client_secret, sandbox, active
        FROM \`provix_isp_${slug}\`.gateway_configs
        WHERE id = ? AND gateway = 'lytex'
        LIMIT 1
      `,
        [accountId],
      );
      if (!config) {
        throw new BadRequestException('Conta Lytex nao encontrada para este provedor');
      }
      if (!config.client_id || !config.client_secret) {
        throw new BadRequestException('Configuracao Lytex incompleta (client_id/client_secret)');
      }
      return config;
    }
    return this.getConfig(slug);
  }

  private async getInvoiceData(slug: string, invoiceId: string) {
    const [invoice] = await this.dataSource.query(
      `
      SELECT
        i.id, i.amount, i.total, i.due_date, i.status, i.contract_id,
        i.gateway, i.payment_method, i.gateway_charge_id, i.payment_account_id,
        cl.name AS client_name,
        cl.cpf_cnpj AS client_document,
        cl.email AS client_email,
        cl.phone AS client_phone,
        cl.person_type AS client_person_type,
        cl.address_street AS client_address,
        cl.address_number AS client_address_number,
        cl.address_complement AS client_address_complement,
        cl.address_neighborhood AS client_neighborhood,
        cl.address_city AS client_city,
        cl.address_state AS client_state,
        cl.address_zip AS client_zip,
        cl.address_zone AS client_address_zone,
        sp.name AS plan_name
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = ct.client_id
      JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE i.id = ?
      LIMIT 1
    `,
      [invoiceId],
    );
    if (!invoice) throw new BadRequestException('Fatura nao encontrada');
    if (invoice.status === 'paid') throw new BadRequestException('Fatura ja esta paga');
    return applyUnifiedPlanName(this.dataSource, slug, invoice);
  }

  async generatePix(slug: string, invoiceId: string, accountId?: number) {
    return this.emitProvixInvoice(slug, invoiceId, accountId, { pix: true, boleto: false });
  }

  async generateBoleto(slug: string, invoiceId: string, accountId?: number) {
    return this.emitProvixInvoice(slug, invoiceId, accountId, { pix: true, boleto: true });
  }

  async ensureBoletoPix(
    slug: string,
    invoiceId: string | number,
  ): Promise<{ pix_qrcode: string | null; pix_qrcode_image: string | null }> {
    const [invoice] = await this.dataSource.query(
      `
      SELECT pix_qrcode, pix_qrcode_image, gateway, gateway_charge_id, payment_account_id
      FROM \`provix_isp_${slug}\`.invoices
      WHERE id = ?
      LIMIT 1
    `,
      [invoiceId],
    );
    if (!invoice) throw new BadRequestException('Fatura nao encontrada');

    const existing = String(invoice.pix_qrcode || '').trim();
    if (existing.startsWith('000201')) {
      if (!String(invoice.pix_qrcode_image || '').trim()) {
        await this.persistPixFields(slug, invoiceId, existing);
      }
      const [fresh] = await this.dataSource.query(
        `SELECT pix_qrcode, pix_qrcode_image FROM \`provix_isp_${slug}\`.invoices WHERE id = ? LIMIT 1`,
        [invoiceId],
      );
      return {
        pix_qrcode: fresh?.pix_qrcode || existing,
        pix_qrcode_image: fresh?.pix_qrcode_image || invoice.pix_qrcode_image || null,
      };
    }

    if (String(invoice.gateway || '').toLowerCase() !== 'lytex') {
      return { pix_qrcode: invoice.pix_qrcode || null, pix_qrcode_image: invoice.pix_qrcode_image || null };
    }

    let emv: string | null = null;
    const chargeId = String(invoice.gateway_charge_id || '').trim();
    const accountId = invoice.payment_account_id ? Number(invoice.payment_account_id) : undefined;
    if (chargeId) {
      try {
        const consulted = await this.consultarFatura(slug, chargeId, accountId);
        const hydrated = await this.waitForPixEmv(slug, chargeId, accountId, consulted, 1);
        emv = this.extractPixEmv(hydrated.raw) || hydrated.paymentMethods.pix.qrcode || null;
      } catch (err: any) {
        this.logger.warn(
          `Lytex ensureBoletoPix consulta fatura=#${invoiceId}: ${err?.message || err}`,
        );
      }
    }

    if (!emv) {
      const [pdfRow] = await this.dataSource.query(
        `SELECT boleto_pdf FROM \`provix_isp_${slug}\`.invoices WHERE id = ? LIMIT 1`,
        [invoiceId],
      );
      const pdf = await this.boletoPdfResolver.origem(slug, invoiceId, pdfRow?.boleto_pdf || '');
      emv = await extractPixEmvFromPdf(pdf || '');
    }

    if (!emv) {
      return { pix_qrcode: null, pix_qrcode_image: invoice.pix_qrcode_image || null };
    }
    await this.persistPixFields(slug, invoiceId, emv);
    const [fresh] = await this.dataSource.query(
      `SELECT pix_qrcode, pix_qrcode_image FROM \`provix_isp_${slug}\`.invoices WHERE id = ? LIMIT 1`,
      [invoiceId],
    );
    return {
      pix_qrcode: fresh?.pix_qrcode || emv,
      pix_qrcode_image: fresh?.pix_qrcode_image || null,
    };
  }

  private async emitProvixInvoice(
    slug: string,
    invoiceId: string,
    accountId: number | undefined,
    methods: { pix: boolean; boleto: boolean },
  ) {
    const config = await this.resolveConfig(slug, accountId);
    const invoice = await this.getInvoiceData(slug, invoiceId);
    const existingCharge = String(invoice.gateway_charge_id || '').trim();
    if (existingCharge && String(invoice.gateway || '').toLowerCase() === 'lytex') {
      const pix = await this.ensureBoletoPix(slug, invoiceId);
      const pdf = methods.boleto ? await this.ensureBoletoPdf(slug, invoiceId) : null;
      return {
        charge_id: existingCharge,
        barcode: null,
        linha_digitavel: null,
        link: null,
        pdf,
        pix_qrcode: pix.pix_qrcode,
        pix_qrcode_image: pix.pix_qrcode_image,
        expire_at: invoice.due_date
          ? toDateOnlyString(invoice.due_date)
          : null,
      };
    }

    const docClean = String(invoice.client_document || '').replace(/\D/g, '');
    const isPj = docClean.length === 14 || invoice.client_person_type === 'pj';
    const dueDate = invoice.due_date
      ? toDateOnlyString(invoice.due_date)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const amount = parseFloat(invoice.total || invoice.amount);
    const invoiceBody = {
      client: {
        type: isPj ? 'pj' as const : 'pf' as const,
        name: invoice.client_name,
        cpfCnpj: docClean,
        email: invoice.client_email || undefined,
        cellphone: invoice.client_phone || undefined,
        address: {
          zip: invoice.client_zip || '',
          city: invoice.client_city || 'Nao informado',
          street: invoice.client_address || 'Nao informado',
          state: invoice.client_state || 'RN',
          zone: invoice.client_neighborhood || invoice.client_address_zone || 'Centro',
          number: invoice.client_address_number || undefined,
          complement: invoice.client_address_complement || undefined,
        },
      },
      items: [
        {
          name: `Fatura ${invoice.id} - ${invoice.plan_name || 'Servico'}`,
          quantity: 1,
          value: amount,
        },
      ],
      dueDate,
      paymentMethods: {
        pix: { enable: methods.pix },
        boleto: { enable: methods.boleto },
        creditCard: { enable: false },
      },
    };

    const baseRef = `provix-${slug}-${invoice.id}`;
    let result;
    try {
      result = await this.generateInvoice(slug, { ...invoiceBody, referenceId: baseRef }, config.id);
    } catch (err) {
      const msg = err instanceof BadRequestException ? JSON.stringify(err.getResponse()) : String(err);
      if (!/reference/i.test(msg)) throw err;
      result = await this.generateInvoice(
        slug,
        { ...invoiceBody, referenceId: `${baseRef}-r${Date.now()}` },
        config.id,
      );
    }

    if (result._id && !this.extractPixEmv(result.raw) && !result.paymentMethods.pix.qrcode) {
      result = await this.waitForPixEmv(slug, result._id, config.id, result);
    }

    const pixEmv =
      this.extractPixEmv(result.raw) ||
      result.paymentMethods.pix.qrcode ||
      result.paymentMethods.boleto.qrCode?.emv ||
      null;
    const barcode =
      result.paymentMethods.boleto.barcode ||
      result.paymentMethods.boleto.digitableLine ||
      null;

    const boletoPdf = methods.boleto
      ? await this.downloadPrintPdf(result.linkBoleto)
      : null;
    const pixImage = pixEmv
      ? await QRCode.toDataURL(pixEmv, {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 256,
        }).catch(() => null)
      : null;

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        gateway = 'lytex',
        payment_account_id = ?,
        gateway_charge_id = ?,
        payment_method = ?,
        boleto_barcode = ?,
        boleto_link = ?,
        boleto_pdf = COALESCE(?, boleto_pdf),
        pix_qrcode = ?,
        pix_qrcode_image = COALESCE(?, pix_qrcode_image),
        updated_at = NOW()
      WHERE id = ?
    `,
      [
        config.id,
        result._id,
        methods.boleto ? 'boleto' : 'pix',
        barcode,
        result.linkBoleto,
        boletoPdf,
        pixEmv,
        pixImage,
        invoiceId,
      ],
    );
    await this.boletoStorage.gravarDataUri(slug, invoiceId, boletoPdf);

    return {
      charge_id: result._id,
      barcode,
      linha_digitavel: result.paymentMethods.boleto.digitableLine,
      link: result.linkBoleto,
      pdf: boletoPdf,
      pix_qrcode: pixEmv,
      pix_qrcode_image: pixImage,
      expire_at: dueDate,
    };
  }

  isLytexPrintUrl(url?: string | null): boolean {
    if (!url) return false;
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host === 'lytex.com.br' || host.endsWith('.lytex.com.br');
    } catch {
      return false;
    }
  }

  /**
   * O HTML da Lytex as vezes e impresso antes da imagem do codigo de barras carregar.
   * Nesse PDF o lugar das barras fica um icone de 14x16. O boleto pronto traz a imagem
   * larga (cerca de 830x120). Sem o icone pequeno, o PDF e aceito: o codigo pode ser vetor.
   */
  private pdfLytexSemCodigoBarras(pdf: string | Buffer | null | undefined): boolean {
    const buf = this.bytesDoPdf(pdf);
    if (!buf || buf.subarray(0, 4).toString('utf8') !== '%PDF') return false;
    const texto = buf.toString('latin1');
    let temIconeQuebrado = false;
    let temBarras = false;
    const re =
      /\/Subtype\s*\/Image[\s\S]{0,240}?\/Width\s+(\d+)[\s\S]{0,40}?\/Height\s+(\d+)/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(texto))) {
      const largura = Number(match[1]);
      const altura = Number(match[2]);
      if (largura >= 400 && altura >= 40 && altura <= 220 && largura / altura >= 4) {
        temBarras = true;
      }
      if (largura > 0 && largura <= 20 && altura > 0 && altura <= 20) {
        temIconeQuebrado = true;
      }
    }
    return temIconeQuebrado && !temBarras;
  }

  private bytesDoPdf(pdf: string | Buffer | null | undefined): Buffer | null {
    if (!pdf) return null;
    if (Buffer.isBuffer(pdf)) return pdf;
    const raw = String(pdf).trim();
    if (!raw || raw.startsWith('http://') || raw.startsWith('https://')) return null;
    if (raw.startsWith('%PDF')) return Buffer.from(raw, 'latin1');
    const base64 = raw.startsWith('data:') ? raw.slice(raw.indexOf(',') + 1) : raw;
    if (!base64) return null;
    try {
      const buf = Buffer.from(base64, 'base64');
      return buf.subarray(0, 4).toString('utf8') === '%PDF' ? buf : null;
    } catch {
      return null;
    }
  }

  private async baixarPdfLytexUmaVez(link: string): Promise<string | null> {
    try {
      const res = await fetch(link, {
        redirect: 'follow',
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) {
        this.logger.warn(`Lytex print PDF HTTP ${res.status}`);
        return null;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.subarray(0, 4).toString('utf8') !== '%PDF') {
        this.logger.warn('Lytex print URL nao retornou PDF');
        return null;
      }
      return `data:application/pdf;base64,${buf.toString('base64')}`;
    } catch (err: any) {
      this.logger.warn(`Lytex downloadPrintPdf falhou: ${err?.message || err}`);
      return null;
    }
  }

  async downloadPrintPdf(url?: string | null, tentativas = 4): Promise<string | null> {
    const link = String(url || '').trim();
    if (!this.isLytexPrintUrl(link)) return null;
    const limite = Math.min(4, Math.max(1, tentativas));
    let ultimo: string | null = null;
    for (let tentativa = 1; tentativa <= limite; tentativa += 1) {
      const pdf = await this.baixarPdfLytexUmaVez(link);
      if (!pdf) return ultimo;
      ultimo = pdf;
      if (!this.pdfLytexSemCodigoBarras(pdf)) return pdf;
      this.logger.warn(`Lytex PDF sem codigo de barras tentativa=${tentativa}`);
      if (tentativa < limite) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    }
    return ultimo;
  }

  async ensureBoletoPdf(slug: string, invoiceId: string | number): Promise<string | null> {
    const [row] = await this.dataSource.query(
      `
      SELECT boleto_pdf, boleto_link
      FROM \`provix_isp_${slug}\`.invoices
      WHERE id = ?
      LIMIT 1
    `,
      [invoiceId],
    );
    if (!row) return null;

    const existing = String(row.boleto_pdf || '').trim();
    const link = this.isLytexPrintUrl(row.boleto_link)
      ? String(row.boleto_link).trim()
      : this.isLytexPrintUrl(existing)
        ? existing
        : '';

    let atual: string | null = null;
    if (existing && !this.isLytexPrintUrl(existing)) {
      atual = await this.boletoPdfResolver.origem(slug, invoiceId, existing);
      if (atual && !this.pdfLytexSemCodigoBarras(atual)) return atual;
    }

    if (!link) return atual || existing || null;

    const pdf = await this.downloadPrintPdf(link, 1);
    if (!pdf) return atual || existing || null;
    if (this.pdfLytexSemCodigoBarras(pdf)) {
      this.logger.warn(
        `Lytex PDF segue sem codigo de barras invoice=${invoiceId} provider=${slug}`,
      );
      return atual || pdf;
    }

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices
      SET boleto_pdf = ?, updated_at = NOW()
      WHERE id = ?
    `,
      [pdf, invoiceId],
    );
    await this.boletoStorage.gravarDataUri(slug, invoiceId, pdf);
    return pdf;
  }

  async consultarFatura(
    slug: string,
    invoiceId: string,
    accountId?: number,
  ): Promise<LytexInvoiceResult> {
    const config = await this.resolveConfigForConsult(slug, accountId);
    const token = await this.getAccessToken(slug, config);
    const baseUrl = this.getBaseUrl(this.isSandboxFlag(config.sandbox));

    try {
      const { status, data } = await this.httpJson(
        `${baseUrl}/v2/invoices/${encodeURIComponent(invoiceId)}`,
        'GET',
        undefined,
        token,
      );
      if (status >= 400) {
        this.logger.error(`Lytex GET /v2/invoices/${invoiceId} status=${status}`);
        throw new BadRequestException(this.formatLytexError(status, data, JSON.stringify(data)));
      }
      return this.mapInvoice(data);
    } catch (err: any) {
      if (err instanceof BadRequestException) {
        throw err;
      }
      this.logger.error(`Lytex consultarFatura: ${err?.message || err}`);
      throw new BadRequestException(`Erro ao consultar fatura Lytex: ${err?.message || err}`);
    }
  }

  async cancelarFatura(
    slug: string,
    invoiceId: string,
    accountId?: number,
  ): Promise<LytexInvoiceResult> {
    const config = await this.resolveConfig(slug, accountId);
    const token = await this.getAccessToken(slug, config);
    const baseUrl = this.getBaseUrl(this.isSandboxFlag(config.sandbox));

    try {
      const { status, data } = await this.httpJson(
        `${baseUrl}/v2/invoices/cancel/${encodeURIComponent(invoiceId)}`,
        'PUT',
        undefined,
        token,
      );
      if (status >= 400) {
        this.logger.error(`Lytex PUT /v2/invoices/cancel/${invoiceId} status=${status}`);
        throw new BadRequestException(this.formatLytexError(status, data, JSON.stringify(data)));
      }
      return this.mapInvoice(data);
    } catch (err: any) {
      if (err instanceof BadRequestException) {
        throw err;
      }
      this.logger.error(`Lytex cancelarFatura: ${err?.message || err}`);
      throw new BadRequestException(`Erro ao cancelar fatura Lytex: ${err?.message || err}`);
    }
  }

  async logRawWebhook(
    slug: string,
    payload: unknown,
    headers: Record<string, unknown>,
    accountId?: number | null,
  ): Promise<number | null> {
    await assertValidProviderSlug(this.dataSource, slug);
    const rawPayload = JSON.stringify(payload ?? null);
    const rawHeaders = JSON.stringify(headers ?? null);
    const result = await this.dataSource.query(
      `
      INSERT INTO \`provix_isp_${slug}\`.gateway_webhook_logs
        (gateway, account_id, raw_payload, headers, processed)
      VALUES ('lytex', ?, ?, ?, 0)
    `,
      [accountId ?? null, rawPayload, rawHeaders],
    );
    return (result?.insertId as number) || null;
  }

  async markWebhookProcessed(slug: string, logId: number): Promise<void> {
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.gateway_webhook_logs
      SET processed = 1
      WHERE id = ? AND gateway = 'lytex'
    `,
      [logId],
    );
  }

  /**
   * GET autenticado + conferencia de status/valor + baixa.
   * Usado pelo webhook e pelo cron de conciliacao — nao baixar sem confirmar na API.
   */
  async confirmAndSettleInvoice(
    slug: string,
    invoice: LytexLocalInvoice,
    lytexInvoiceId: string,
    opts?: {
      source?: 'webhook' | 'reconciliation';
      webhookStatus?: string;
      paidAtRaw?: unknown;
      paidAtSql?: string | null;
    },
  ): Promise<LytexConfirmSettleResult> {
    const source = opts?.source === 'reconciliation' ? 'reconciliation' : 'webhook';
    const logPrefix = source === 'webhook' ? 'Lytex webhook' : 'Lytex conciliacao';

    const parsedAccount = Number(invoice.payment_account_id);
    const consultAccountId =
      invoice.payment_account_id != null && Number.isInteger(parsedAccount) && parsedAccount > 0
        ? parsedAccount
        : undefined;

    let confirmed: LytexInvoiceResult;
    try {
      confirmed = await this.consultarFatura(slug, lytexInvoiceId, consultAccountId);
    } catch (err: any) {
      const retryHint =
        source === 'webhook' ? ' — baixa nao aplicada (retry via conciliacao)' : ' — sem baixa';
      this.logger.error(
        `${logPrefix}: consulta autenticada falhou slug=${slug} invoiceId=${lytexInvoiceId} fatura=#${invoice.id}: ${err?.message || err}${retryHint}`,
      );
      return 'failed';
    }

    if (!this.isLytexPaidStatus(confirmed.status)) {
      if (source === 'webhook') {
        this.logger.error(
          `Lytex webhook SUSPEITO: payload diz paid mas API autenticada nao confirma. slug=${slug} invoiceId=${lytexInvoiceId} fatura=#${invoice.id} webhookStatus=${opts?.webhookStatus ?? '-'} apiStatus=${confirmed.status ?? '-'}`,
        );
      } else {
        this.logger.log(
          `Lytex conciliacao: ainda nao paga na API slug=${slug} invoiceId=${lytexInvoiceId} fatura=#${invoice.id} apiStatus=${confirmed.status ?? '-'}`,
        );
      }
      return 'not_paid';
    }

    const apiAmount = this.extractLytexAmountRaw(confirmed);
    const accepted = this.acceptedLytexPayment(apiAmount, invoice);
    if (apiAmount == null || !accepted.ok) {
      this.logger.error(
        `${logPrefix} SUSPEITO: valor diverge. slug=${slug} invoiceId=${lytexInvoiceId} fatura=#${invoice.id} localCents=${accepted.totalCents} faceCents=${accepted.faceCents} apiAmount=${apiAmount ?? '-'}`,
      );
      return 'failed';
    }

    if (invoice.status === 'paid') {
      this.logger.log(
        `${logPrefix} idempotente: fatura #${invoice.id} ja paga slug=${slug} invoiceId=${lytexInvoiceId} apiStatus=${confirmed.status}`,
      );
      return 'already_paid';
    }
    if (invoice.status !== 'pending' && invoice.status !== 'overdue') {
      this.logger.warn(
        `${logPrefix} pago ignorado fatura #${invoice.id} status=${invoice.status}`,
      );
      return 'ignored';
    }

    let paidAtSql: string | null = opts?.paidAtSql ?? null;
    if (source === 'webhook') {
      paidAtSql = paidAtSql || this.lytexDateToSql(opts?.paidAtRaw);
    } else if (!paidAtSql) {
      const raw = confirmed.raw || {};
      const paymentData =
        raw.paymentData && typeof raw.paymentData === 'object'
          ? (raw.paymentData as Record<string, unknown>)
          : {};
      const lastPayment =
        raw.lastPayment && typeof raw.lastPayment === 'object'
          ? (raw.lastPayment as Record<string, unknown>)
          : {};
      paidAtSql =
        this.lytexDateToSql(paymentData.payedAt) || this.lytexDateToSql(lastPayment.payedAt);
    }

    await this.markInvoicePaidFromGateway(
      slug,
      invoice.id,
      paidAtSql,
      accepted.adjustToFace ? accepted.paidReais : null,
    );
    this.logger.log(
      `${logPrefix}: baixa aplicada fatura #${invoice.id} slug=${slug} invoiceId=${lytexInvoiceId}` +
        (accepted.adjustToFace ? ' valor original do boleto' : ''),
    );
    return 'settled';
  }

  /**
   * Payload real (bflink): webhookType liquidateInvoice, data.status paid,
   * data.invoiceId = gateway_charge_id, data.referenceId = provix-{slug}-{invoiceId}.
   * scheduleInvoicePayment / status processing nao baixa.
   *
   * A doc oficial da Lytex nao especifica como validar `signature`. Nao chutamos
   * HMAC. Mitigacao: GET autenticado consultarFatura ANTES de qualquer baixa.
   */
  async processWebhook(slug: string, payload: any, _accountId?: number): Promise<boolean> {
    await assertValidProviderSlug(this.dataSource, slug);
    try {
      if (!payload || typeof payload !== 'object') return true;
      const data =
        payload.data && typeof payload.data === 'object' ? payload.data : payload;
      const webhookStatus = String(data.status || '').toLowerCase();
      if (webhookStatus !== 'paid') return true;

      const chargeId = data.invoiceId ? String(data.invoiceId) : '';
      const referenceId = data.referenceId ? String(data.referenceId) : '';
      const invoice = await this.findInvoiceForWebhook(slug, chargeId, referenceId, _accountId);
      if (!invoice) {
        this.logger.warn(
          `Lytex webhook pago sem fatura local slug=${slug} chargeId=${chargeId || '-'} ref=${referenceId || '-'}`,
        );
        return false;
      }

      const lytexInvoiceId = chargeId || String(invoice.gateway_charge_id || '');
      if (!lytexInvoiceId) {
        this.logger.error(
          `Lytex webhook pago sem invoiceId da API slug=${slug} fatura=#${invoice.id}`,
        );
        return false;
      }

      const result = await this.confirmAndSettleInvoice(slug, invoice, lytexInvoiceId, {
        source: 'webhook',
        webhookStatus,
        paidAtSql: this.lytexDateToSql(data.payedAt) || this.lytexDateToSql(data.paidAt),
      });
      return result === 'settled' || result === 'already_paid' || result === 'ignored';
    } catch (err: any) {
      this.logger.error(
        `Lytex processWebhook falhou slug=${slug}: ${err?.message || err}`,
      );
      return false;
    }
  }

  private isLytexPaidStatus(status: string | null | undefined): boolean {
    const s = String(status || '').toLowerCase();
    return s === 'paid' || s === 'liquidated' || s === 'payed';
  }

  /** Valor bruto da API (centavos no contrato OpenAPI; aceita reais no match). */
  private extractLytexAmountRaw(result: LytexInvoiceResult): number | null {
    const raw = result.raw || {};
    const paymentData =
      raw.paymentData && typeof raw.paymentData === 'object'
        ? (raw.paymentData as Record<string, unknown>)
        : {};
    const lastPayment =
      raw.lastPayment && typeof raw.lastPayment === 'object'
        ? (raw.lastPayment as Record<string, unknown>)
        : {};
    const candidates = [
      paymentData.payedValue,
      lastPayment.payedValue,
      lastPayment.value,
      raw.totalValue,
      raw.invoiceValue,
    ];
    for (const c of candidates) {
      const n = Number(c);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return null;
  }

  private lytexAmountsMatch(apiAmount: number, localCents: number): boolean {
    return this.lytexPaidReais(apiAmount, localCents) != null;
  }

  /** Converte o valor da API para reais quando ele bate com o alvo em centavos ou em reais. */
  private lytexPaidReais(apiAmount: number, localCents: number): number | null {
    if (!Number.isFinite(apiAmount) || !Number.isFinite(localCents) || localCents <= 0) return null;
    const apiRounded = Math.round(apiAmount);
    if (Math.abs(apiRounded - localCents) <= 1) return apiRounded / 100;
    const apiAsReaisToCents = Math.round(apiAmount * 100);
    if (Math.abs(apiAsReaisToCents - localCents) <= 1) return apiAmount;
    return null;
  }

  /**
   * A multa e os juros diarios ficam so na fatura. O boleto registrado na Lytex
   * continua no valor original. A baixa aceita o total corrigido ou esse valor.
   */
  private acceptedLytexPayment(
    apiAmount: number | null,
    invoice: LytexLocalInvoice,
  ): { ok: boolean; totalCents: number; faceCents: number; paidReais: number; adjustToFace: boolean } {
    const amount = Number(invoice.amount);
    const discount = Number(invoice.discount ?? 0);
    const total = Number(invoice.total ?? invoice.amount);
    const safeAmount = Number.isFinite(amount) ? amount : 0;
    const safeDiscount = Number.isFinite(discount) ? discount : 0;
    const faceCents = Math.round((safeAmount - safeDiscount) * 100);
    const totalCents = Math.round((Number.isFinite(total) ? total : safeAmount) * 100);
    const empty = { ok: false, totalCents, faceCents, paidReais: 0, adjustToFace: false };
    if (apiAmount == null) return empty;

    const paidTotal = this.lytexPaidReais(apiAmount, totalCents);
    if (paidTotal != null) {
      return { ok: true, totalCents, faceCents, paidReais: paidTotal, adjustToFace: false };
    }
    const paidFace = faceCents > 0 ? this.lytexPaidReais(apiAmount, faceCents) : null;
    if (paidFace != null && Math.abs(faceCents - totalCents) > 1) {
      return { ok: true, totalCents, faceCents, paidReais: paidFace, adjustToFace: true };
    }
    return empty;
  }

  private async findInvoiceForWebhook(
    slug: string,
    chargeId: string,
    referenceId: string,
    accountId?: number,
  ): Promise<{
    id: number;
    status: string;
    total?: number | string;
    amount?: number | string;
    payment_account_id?: number | string | null;
    gateway_charge_id?: string | null;
  } | null> {
    const fields =
      'id, status, total, amount, discount, payment_account_id, gateway_charge_id';
    const accountFilter = accountId != null ? ' AND payment_account_id = ?' : '';
    if (chargeId) {
      const params: unknown[] = [chargeId];
      if (accountId != null) params.push(accountId);
      const [byCharge] = await this.dataSource.query(
        `
        SELECT ${fields}
        FROM \`provix_isp_${slug}\`.invoices
        WHERE gateway = 'lytex' AND gateway_charge_id = ?${accountFilter}
        LIMIT 1
      `,
        params,
      );
      if (byCharge) return byCharge;
    }

    const refMatch = referenceId.match(/^provix-(.+)-(\d+)(?:-r\d+)?$/i);
    if (refMatch && refMatch[1] === slug) {
      const invoiceId = Number(refMatch[2]);
      if (Number.isInteger(invoiceId) && invoiceId > 0) {
        const params: unknown[] = [invoiceId];
        if (accountId != null) params.push(accountId);
        const [byRef] = await this.dataSource.query(
          `
          SELECT ${fields}
          FROM \`provix_isp_${slug}\`.invoices
          WHERE id = ? AND gateway = 'lytex'${accountFilter}
          LIMIT 1
        `,
          params,
        );
        if (byRef) return byRef;
      }
    }
    return null;
  }

  private lytexDateToSql(raw: unknown): string | null {
    if (!raw) return null;
    const d = new Date(String(raw));
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 19).replace('T', ' ');
  }

  private async markInvoicePaidFromGateway(
    slug: string,
    invoiceId: number,
    paidAtSql?: string | null,
    faceTotal?: number | null,
  ): Promise<void> {
    const paidExpr = paidAtSql ? '?' : 'NOW()';
    const params: unknown[] = [];
    if (paidAtSql) params.push(paidAtSql, paidAtSql);
    const feeReset =
      faceTotal != null && Number.isFinite(faceTotal)
        ? ', fine = 0, interest = 0, total = ?'
        : '';
    if (feeReset) params.push(Number(faceTotal).toFixed(2));
    params.push(invoiceId);
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        status = 'paid',
        paid_at = ${paidExpr},
        gateway_paid_at = ${paidExpr}${feeReset},
        updated_at = NOW()
      WHERE id = ? AND status IN ('pending', 'overdue')
    `,
      params,
    );

    const [inv] = await this.dataSource.query(
      `
      SELECT client_id, contract_id, total
      FROM \`provix_isp_${slug}\`.invoices
      WHERE id = ?
      LIMIT 1
    `,
      [invoiceId],
    );
    if (inv) {
      const valor = Number(inv.total || 0).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      const ajuste =
        faceTotal != null
          ? ' — valor pago do boleto; multa e juros locais nao estavam no boleto'
          : '';
      await this.activityLogsService.log(slug, {
        clientId: inv.client_id,
        contractId: inv.contract_id,
        application: 'provix',
        userName: 'Sistema',
        relatedObject: `Fatura #${String(invoiceId).slice(0, 8)}`,
        action: `Fatura baixada — Baixa automatica via gateway Lytex — R$ ${valor}${ajuste}`,
      });
    }

    try {
      if (!inv?.contract_id) return;
      // require dinamico evita dependencia circular LytexService <-> ContractsService
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { ContractsService } = require('../../contracts/contracts.service');
      const contracts = this.moduleRef.get(ContractsService, { strict: false });
      if (!contracts) return;
      await contracts.reactivateIfNoOverdueDebt(slug, inv.contract_id, {
        userName: 'Sistema',
        action: `Contrato reativado apos baixa automatica via gateway Lytex — fatura #${invoiceId}`,
      });
    } catch {
      /* reativacao best-effort — baixa da fatura ja aplicada */
    }
  }
}
