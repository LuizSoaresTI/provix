import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';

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

  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private getBaseUrl(sandbox: boolean): string {
    return sandbox ? 'https://sandbox-api-pay.lytex.com.br' : 'https://api-pay.lytex.com.br';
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

  private mapInvoice(data: any): LytexInvoiceResult {
    const pix = data?.paymentMethods?.pix || {};
    const boleto = data?.paymentMethods?.boleto || {};
    return {
      _id: data?._id ? String(data._id) : null,
      _hashId: data?._hashId ? String(data._hashId) : null,
      status: data?.status != null ? String(data.status) : null,
      paymentMethods: {
        pix: {
          qrcode: pix.qrcode ? String(pix.qrcode) : null,
          txId: pix.txId ? String(pix.txId) : null,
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
    const baseUrl = this.getBaseUrl(config.sandbox === 1);
    const { status, data } = await this.httpJson(`${baseUrl}/v2/auth/obtain_token`, 'POST', {
      clientId: config.client_id,
      clientSecret: config.client_secret,
    });
    if (status >= 400) {
      this.logger.error(`Lytex obtain_token falhou status=${status}`);
      throw new BadRequestException(this.formatLytexError(status, data, JSON.stringify(data)));
    }
    return this.persistToken(cacheKey, data);
  }

  private async refreshToken(
    config: LytexConfig,
    cacheKey: string,
    cached: LytexTokenCache,
  ): Promise<string> {
    const baseUrl = this.getBaseUrl(config.sandbox === 1);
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
    const baseUrl = this.getBaseUrl(config.sandbox === 1);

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
    return invoice;
  }

  async generatePix(slug: string, invoiceId: string, accountId?: number) {
    return this.emitProvixInvoice(slug, invoiceId, accountId, { pix: true, boleto: false });
  }

  async generateBoleto(slug: string, invoiceId: string, accountId?: number) {
    return this.emitProvixInvoice(slug, invoiceId, accountId, { pix: true, boleto: true });
  }

  private async emitProvixInvoice(
    slug: string,
    invoiceId: string,
    accountId: number | undefined,
    methods: { pix: boolean; boleto: boolean },
  ) {
    const config = await this.resolveConfig(slug, accountId);
    const invoice = await this.getInvoiceData(slug, invoiceId);
    const docClean = String(invoice.client_document || '').replace(/\D/g, '');
    const isPj = docClean.length === 14 || invoice.client_person_type === 'pj';
    const dueDate = invoice.due_date
      ? new Date(invoice.due_date).toISOString().split('T')[0]
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const amount = parseFloat(invoice.total || invoice.amount);

    const result = await this.generateInvoice(
      slug,
      {
        client: {
          type: isPj ? 'pj' : 'pf',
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
        referenceId: `provix-${slug}-${invoice.id}`,
      },
      config.id,
    );

    const pixEmv =
      result.paymentMethods.pix.qrcode ||
      result.paymentMethods.boleto.qrCode?.emv ||
      null;
    const barcode =
      result.paymentMethods.boleto.barcode ||
      result.paymentMethods.boleto.digitableLine ||
      null;

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        gateway = 'lytex',
        payment_account_id = ?,
        gateway_charge_id = ?,
        payment_method = ?,
        boleto_barcode = ?,
        boleto_link = ?,
        pix_qrcode = ?,
        updated_at = NOW()
      WHERE id = ?
    `,
      [
        config.id,
        result._id,
        methods.boleto ? 'boleto' : 'pix',
        barcode,
        result.linkBoleto,
        pixEmv,
        invoiceId,
      ],
    );

    return {
      charge_id: result._id,
      barcode,
      linha_digitavel: result.paymentMethods.boleto.digitableLine,
      link: result.linkBoleto,
      pix_qrcode: pixEmv,
      expire_at: dueDate,
    };
  }

  async consultarFatura(slug: string, invoiceId: string): Promise<LytexInvoiceResult> {
    const config = await this.getConfig(slug);
    const token = await this.getAccessToken(slug, config);
    const baseUrl = this.getBaseUrl(config.sandbox === 1);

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

  async cancelarFatura(slug: string, invoiceId: string): Promise<LytexInvoiceResult> {
    const config = await this.getConfig(slug);
    const token = await this.getAccessToken(slug, config);
    const baseUrl = this.getBaseUrl(config.sandbox === 1);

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
  ): Promise<void> {
    const rawPayload = JSON.stringify(payload ?? null);
    const rawHeaders = JSON.stringify(headers ?? null);
    await this.dataSource.query(
      `
      INSERT INTO \`provix_isp_${slug}\`.gateway_webhook_logs
        (gateway, account_id, raw_payload, headers, processed)
      VALUES ('lytex', ?, ?, ?, 0)
    `,
      [accountId ?? null, rawPayload, rawHeaders],
    );
  }
}
