import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import * as fs from 'fs';
import * as https from 'https';
import * as QRCode from 'qrcode';
import { URL } from 'url';
import { decrypt } from '../../../common/utils/crypto.util';
import { ActivityLogsService } from '../../clients/activity-logs/activity-logs.service';
import {
  assertValidProviderSlug,
  buildAccountWebhookUrls,
  getApiBaseUrl,
  validateWebhookAccount,
} from '../gateway-webhook.util';
import { applyUnifiedPlanName } from '../../contracts/unified-billing.util';
import { toDateOnlyString } from '../../invoices/invoice-late-charges.util';

interface SicoobConfig {
  id?: number;
  client_id: string;
  sandbox: number;
  sicoob_cert_path: string;
  sicoob_cert_password: string;
  sicoob_numero_cooperativa: string;
  sicoob_numero_conta: string;
  sicoob_conta_cedente: string;
  sicoob_numero_contrato_cobranca: string | null;
  sicoob_pix_key: string;
  fine_percent: number;
  daily_interest_percent: number;
}

export interface SicoobPixResult {
  txid: string;
  qrcode: string;
  qrcode_image: string | null;
  valor: string;
}

export interface SicoobBoletoResult {
  nosso_numero: string;
  linha_digitavel: string;
  codigo_barras: string;
  pdf: string | null;
  qr_code: string | null;
  qr_code_image: string | null;
  valor: string;
}

@Injectable()
export class SicoobService {
  private readonly logger = new Logger(SicoobService.name);
  private tokenCache = new Map<string, { token: string; expiresAt: number }>();

  /** Bearer estatico publico do sandbox Sicoob — documentacao oficial de homologacao. */
  private static readonly SANDBOX_BOLETO_BEARER =
    '1301865f-c6bc-38f3-9f49-666dbcfc59c3';

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private activityLogsService: ActivityLogsService,
    private moduleRef: ModuleRef,
  ) {}

  private getUrls(sandbox: boolean) {
    if (sandbox) {
      return {
        auth: 'https://sandbox.sicoob.com.br/sicoob/sandbox/openapi/oauth/token',
        pix: 'https://sandbox.sicoob.com.br/sicoob/sandbox/pix/api/v2',
        boleto: 'https://sandbox.sicoob.com.br/sicoob/sandbox/cobranca-bancaria/v3',
      };
    }
    return {
      auth: 'https://auth.sicoob.com.br/auth/realms/cooperado/protocol/openid-connect/token',
      pix: 'https://api.sicoob.com.br/pix/api/v2',
      boleto: 'https://api.sicoob.com.br/cobranca-bancaria/v3',
    };
  }

  private getCertPassword(config: SicoobConfig): string {
    if (!config.sicoob_cert_password) {
      throw new BadRequestException('Senha do certificado Sicoob nao configurada');
    }
    try {
      return decrypt(config.sicoob_cert_password);
    } catch {
      throw new BadRequestException(
        'Senha do certificado Sicoob invalida ou corrompida. Reenvie o arquivo .pfx com a senha correta em Configuracoes > Gateway > Sicoob.',
      );
    }
  }

  private static mapTlsError(err: Error): BadRequestException {
    const msg = err.message || '';
    if (/mac verify|invalid password|pkcs12|bad decrypt|unsupported/i.test(msg)) {
      return new BadRequestException(
        'Senha do certificado Sicoob incorreta ou arquivo .pfx invalido. Reenvie o certificado com a senha correta em Configuracoes > Gateway > Sicoob.',
      );
    }
    return new BadRequestException(`Erro de conexao com Sicoob: ${msg}`);
  }

  private httpsRequest(
    url: string,
    method: string,
    headers: Record<string, string>,
    body: string | null,
    certPath?: string | null,
    certPassword?: string | null,
    throwOnHttpError = true,
  ): Promise<{ status: number; data: any }> {
    return new Promise((resolve, reject) => {
      const parsed = new URL(url);
      let agent: https.Agent | undefined;

      if (certPath) {
        if (!fs.existsSync(certPath)) {
          reject(new BadRequestException('Certificado Sicoob nao encontrado'));
          return;
        }
        const pfx = fs.readFileSync(certPath);
        try {
          agent = new https.Agent({
            pfx,
            passphrase: certPassword || '',
            rejectUnauthorized: true,
          });
        } catch (err) {
          reject(SicoobService.mapTlsError(err as Error));
          return;
        }
      }

      const reqHeaders: Record<string, string | number> = { ...headers };
      if (body) {
        reqHeaders['Content-Length'] = Buffer.byteLength(body);
      }

      let req: ReturnType<typeof https.request>;
      try {
        req = https.request(
        {
          hostname: parsed.hostname,
          port: parsed.port || 443,
          path: `${parsed.pathname}${parsed.search}`,
          method,
          headers: reqHeaders,
          ...(agent ? { agent } : {}),
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            let data: any;
            try {
              data = raw ? JSON.parse(raw) : {};
            } catch {
              data = { raw };
            }
            const status = res.statusCode || 200;
            if (status >= 400) {
              if (status === 404 && SicoobService.extractBoletoResult(data)) {
                resolve({ status: 200, data });
                return;
              }
              if (!throwOnHttpError) {
                resolve({ status, data });
                return;
              }
              reject(
                new BadRequestException(
                  SicoobService.formatSicoobError(status, data, raw),
                ),
              );
              return;
            }
            resolve({ status, data });
          });
        },
      );
      } catch (err) {
        reject(SicoobService.mapTlsError(err as Error));
        return;
      }

      req.on('error', (err) => {
        reject(SicoobService.mapTlsError(err));
      });

      if (body) req.write(body);
      req.end();
    });
  }

  private static formatSicoobError(statusCode: number, data: any, raw: string): string {
    if (Array.isArray(data?.mensagens)) {
      const detalhes = data.mensagens
        .filter((item: { mensagem?: string; codigo?: string }) =>
          item?.mensagem && item.mensagem !== 'string',
        )
        .map(
          (item: { mensagem?: string; codigo?: string }) =>
            `${item.codigo ? `[${item.codigo}] ` : ''}${item.mensagem}`,
        );
      if (detalhes.length) {
        let msg = `Sicoob API erro ${statusCode}: ${detalhes.join('; ')}`;
        const joined = detalhes.join(' ').toUpperCase();
        if (joined.includes('CONTRATO DE COBRANCA')) {
          msg +=
            '. Verifique em Gateways > Sicoob o campo Contrato de Cobranca (numero Sisbr da cooperativa, nao use 1 se o contrato for outro).';
        }
        return msg;
      }
    }
    if (data?.moreInformation) {
      return `Sicoob API erro ${statusCode}: ${data.moreInformation}`;
    }
    if (data?.httpMessage) {
      return `Sicoob API erro ${statusCode}: ${data.httpMessage}`;
    }
    if (statusCode === 404 && !String(raw || '').trim()) {
      return (
        'Sicoob API erro 404: a cooperativa devolveu resposta vazia na inclusao do boleto. ' +
        'O titulo pode ter sido registrado mesmo assim; tente gerar de novo.'
      );
    }
    return `Sicoob API erro ${statusCode}: ${raw}`;
  }

  private static extractBoletoResult(data: any): any | null {
    if (!data || typeof data !== 'object') {
      return null;
    }
    const resultado = data.resultado || data;
    if (
      resultado?.nossoNumero ||
      resultado?.nosso_numero ||
      resultado?.linhaDigitavel ||
      resultado?.linha_digitavel
    ) {
      return resultado;
    }
    return null;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async makeRequest(
    url: string,
    method: string,
    certPath: string | null | undefined,
    certPassword: string | null | undefined,
    options: {
      token?: string;
      clientId?: string;
      body?: unknown;
      contentType?: string;
      allowNotFound?: boolean;
    } = {},
  ): Promise<any> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const contentType = options.contentType || 'application/json';

    if (options.body !== undefined) {
      headers['Content-Type'] = contentType;
    }
    if (options.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }
    if (options.clientId) {
      headers.client_id = options.clientId;
    }

    const body =
      options.body === undefined
        ? null
        : contentType === 'application/x-www-form-urlencoded'
          ? String(options.body)
          : JSON.stringify(options.body);

    const { status, data } = await this.httpsRequest(
      url,
      method,
      headers,
      body,
      certPath,
      certPassword,
      !options.allowNotFound,
    );
    if (options.allowNotFound) {
      return { status, data };
    }
    return data;
  }

  async getConfig(slug: string): Promise<SicoobConfig> {
    const [config] = await this.dataSource.query(
      `SELECT id, client_id, sandbox, sicoob_cert_path, sicoob_cert_password,
              sicoob_numero_cooperativa, sicoob_numero_conta, sicoob_conta_cedente,
              sicoob_numero_contrato_cobranca, sicoob_pix_key, fine_percent, daily_interest_percent
       FROM \`provix_isp_${slug}\`.gateway_configs
       WHERE gateway = 'sicoob' AND active = 1 LIMIT 1`,
    );
    if (!config) {
      throw new BadRequestException('Configuracao Sicoob nao encontrada para este provedor');
    }
    if (!config.sicoob_cert_path && config.sandbox !== 1) {
      throw new BadRequestException('Certificado Sicoob nao configurado');
    }
    return config;
  }

  async getConfigById(slug: string, accountId: number): Promise<SicoobConfig> {
    const [config] = await this.dataSource.query(
      `
      SELECT id, gateway, client_id, sandbox, sicoob_cert_path, sicoob_cert_password,
             sicoob_numero_cooperativa, sicoob_numero_conta, sicoob_conta_cedente,
             sicoob_numero_contrato_cobranca, sicoob_pix_key, fine_percent, daily_interest_percent
      FROM \`provix_isp_${slug}\`.gateway_configs
      WHERE id = ?
      LIMIT 1
    `,
      [accountId],
    );
    if (!config) {
      throw new BadRequestException('Conta portadora Sicoob nao encontrada para este provedor');
    }
    if (config.gateway !== 'sicoob') {
      throw new BadRequestException('Conta portadora informada nao e do tipo Sicoob');
    }
    if (!config.sicoob_cert_path && config.sandbox !== 1) {
      throw new BadRequestException('Certificado Sicoob nao configurado');
    }
    return config;
  }

  private async resolveConfig(slug: string, accountId?: number): Promise<SicoobConfig> {
    if (accountId != null) {
      return this.getConfigById(slug, accountId);
    }
    return this.getConfig(slug);
  }

  private tokenCacheKey(slug: string, accountId?: number): string {
    if (accountId != null) {
      return `account:${accountId}`;
    }
    return `${slug}:sicoob`;
  }

  async getAccessToken(slug: string, config?: SicoobConfig, accountId?: number): Promise<string> {
    const cacheKey = this.tokenCacheKey(slug, accountId ?? config?.id);
    const cached = this.tokenCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.token;
    }

    const cfg = config || (await this.getConfig(slug));
    const certPassword = this.getCertPassword(cfg);
    const urls = this.getUrls(cfg.sandbox === 1);

    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: cfg.client_id,
      scope:
        'cob.read cob.write pix.read pix.write webhook.read webhook.write boletos_inclusao boletos_consulta boletos_alteracao webhooks_inclusao webhooks_consulta webhooks_alteracao',
    }).toString();

    const tokenData = await this.makeRequest(urls.auth, 'POST', cfg.sicoob_cert_path, certPassword, {
      body,
      contentType: 'application/x-www-form-urlencoded',
      clientId: cfg.client_id,
    });

    if (!tokenData?.access_token) {
      throw new BadRequestException('Sicoob nao retornou access_token');
    }

    const expiresIn = Number(tokenData.expires_in || 300);
    this.tokenCache.set(cacheKey, {
      token: tokenData.access_token,
      expiresAt: Date.now() + Math.max(expiresIn - 30, 60) * 1000,
    });

    return tokenData.access_token;
  }

  /** Sandbox usa bearer estatico sem mTLS; producao usa OAuth + certificado. */
  private async resolveSandboxAuth(
    slug: string,
    config: SicoobConfig,
    accountId?: number,
  ): Promise<{ token: string; certPath: string | null; certPassword: string | null }> {
    if (config.sandbox === 1) {
      return {
        token: SicoobService.SANDBOX_BOLETO_BEARER,
        certPath: null,
        certPassword: null,
      };
    }
    return {
      token: await this.getAccessToken(slug, config, accountId ?? config.id),
      certPath: config.sicoob_cert_path,
      certPassword: this.getCertPassword(config),
    };
  }

  async getInvoiceData(slug: string, invoiceId: string) {
    const [invoice] = await this.dataSource.query(
      `
      SELECT
        i.*,
        cl.name           AS client_name,
        cl.cpf_cnpj       AS client_document,
        cl.email          AS client_email,
        cl.phone          AS client_phone,
        cl.address_street AS client_address,
        cl.address_number AS client_address_number,
        cl.address_complement AS client_address_complement,
        cl.address_neighborhood AS client_neighborhood,
        cl.address_city   AS client_city,
        cl.address_state  AS client_state,
        cl.address_zip    AS client_zip,
        sp.name           AS plan_name,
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
    return applyUnifiedPlanName(this.dataSource, slug, invoice);
  }

  private formatDate(date: Date | string): string {
    return toDateOnlyString(date) || new Date(date).toISOString().split('T')[0];
  }

  private addDays(date: Date | string, days: number): string {
    const base = new Date(date);
    base.setDate(base.getDate() + days);
    return this.formatDate(base);
  }

  /** API Sicoob: maximo 40 caracteres por linha de instrucao. */
  private truncateInstrucao(text: string): string {
    return String(text).slice(0, 40);
  }

  private resolveNumeroContratoCobranca(config: SicoobConfig): number | null {
    const raw = String(config.sicoob_numero_contrato_cobranca || '').trim();
    if (!raw) return null;
    const numero = Number(raw);
    if (!Number.isFinite(numero) || numero <= 0) {
      throw new BadRequestException('Contrato de Cobranca Sicoob invalido na configuracao do gateway');
    }
    return numero;
  }

  /**
   * Sisbr rejeita alguns caracteres acentuados no pagador com erro generico
   * [5001] (ex.: "Rua Ipê" falha, "Rua Ipe" funciona). Remove diacriticos
   * so no payload da API — o cadastro do cliente permanece intacto.
   */
  private sanitizeSicoobText(value: string, maxLen: number): string {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);
  }

  private buildPagador(invoice: Record<string, any>) {
    const docClean = invoice.client_document?.replace(/\D/g, '') || '';
    let uf = String(invoice.client_state || '')
      .toUpperCase()
      .trim()
      .slice(0, 2);
    if (!/^[A-Z]{2}$/.test(uf) || uf === 'XX') {
      uf = 'RN';
    }

    let cep = String(invoice.client_zip || '').replace(/\D/g, '');
    if (cep.length !== 8) {
      cep = '59215000';
    }

    const numero = String(invoice.client_address_number || '').trim();
    let rua = this.sanitizeSicoobText(String(invoice.client_address || ''), 40)
      .replace(/^(Avenida|AVENIDA)\s+/i, 'Av ');
    const suffix = numero ? `, ${numero}` : '';
    let endereco = `${rua}${suffix}`.trim() || 'Nao informado';
    if (endereco.length > 40) {
      const keep = Math.max(8, 40 - suffix.length);
      endereco = `${rua.slice(0, keep).trim()}${suffix}`.slice(0, 40);
    }

    const complemento = this.sanitizeSicoobText(
      String(invoice.client_address_complement || ''),
      40,
    );
    const bairroBase = this.sanitizeSicoobText(
      String(invoice.client_neighborhood || 'Centro'),
      50,
    );
    const bairro = (complemento ? `${bairroBase} - ${complemento}` : bairroBase).slice(0, 50);

    const pagador: Record<string, string> = {
      numeroCpfCnpj: docClean || '00000000000',
      nome: this.sanitizeSicoobText(String(invoice.client_name || 'Pagador'), 100),
      endereco,
      bairro,
      cidade: this.sanitizeSicoobText(String(invoice.client_city || 'Nova Cruz'), 50),
      cep,
      uf,
    };

    if (invoice.client_email) {
      pagador.email = String(invoice.client_email).slice(0, 100);
    }

    return pagador;
  }

  private buildBoletoBody(config: SicoobConfig, invoice: Record<string, any>) {
    const valor = parseFloat(invoice.total || invoice.amount);
    const hoje = this.formatDate(new Date());
    const vencimento = invoice.due_date
      ? this.formatDate(invoice.due_date)
      : this.formatDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
    const finePercent = Number(config.fine_percent ?? 2);
    const dailyInterest = Number(config.daily_interest_percent ?? 0.033);
    const dataEncargo = this.addDays(vencimento, 1);
    const earlyDiscount = parseFloat(invoice.early_payment_discount || 0);
    const baseAmount = parseFloat(invoice.amount || invoice.total);

    const body: Record<string, unknown> = {
      numeroCliente: Number(config.sicoob_conta_cedente),
      codigoModalidade: 1,
      numeroContaCorrente: Number(config.sicoob_numero_conta || 0),
      codigoEspecieDocumento: 'DM',
      dataEmissao: hoje,
      dataVencimento: vencimento,
      valor: earlyDiscount > 0 ? baseAmount : valor,
      seuNumero: String(invoice.id).slice(0, 15),
      identificacaoEmissaoBoleto: 2,
      identificacaoDistribuicaoBoleto: 2,
      numeroParcela: 1,
      aceite: true,
      gerarPdf: false,
      codigoCadastrarPIX: 1,
      pagador: this.buildPagador(invoice),
      mensagensInstrucao: [
        this.truncateInstrucao(`Multa ${finePercent}% apos vencimento`),
        this.truncateInstrucao(`Juros ${dailyInterest}% ao dia`),
        this.truncateInstrucao('Atraso 7 dias: suspensao servico'),
        ...(String(invoice.plan_name || '').toLowerCase().includes('unificada')
          ? [this.truncateInstrucao(String(invoice.plan_name))]
          : []),
      ],
    };

    if (finePercent > 0) {
      body.tipoMulta = 2;
      body.dataMulta = dataEncargo;
      body.valorMulta = finePercent;
    } else {
      body.tipoMulta = 0;
    }

    if (dailyInterest > 0) {
      body.tipoJurosMora = 1;
      body.dataJurosMora = dataEncargo;
      body.valorJurosMora = dailyInterest;
    } else {
      body.tipoJurosMora = 0;
    }

    if (earlyDiscount > 0) {
      body.tipoDesconto = 1;
      body.dataPrimeiroDesconto = vencimento;
      body.valorPrimeiroDesconto = earlyDiscount;
    } else {
      body.tipoDesconto = 0;
    }

    const numeroContratoCobranca = this.resolveNumeroContratoCobranca(config);
    if (numeroContratoCobranca !== null) {
      body.numeroContratoCobranca = numeroContratoCobranca;
    }

    return body;
  }

  private boletoBelongsToInvoice(boleto: any, invoice: Record<string, any>): boolean {
    if (!boleto) return false;
    const seu = String(boleto.seuNumero || boleto.seu_numero || '').trim();
    const invoiceId = String(invoice.id).slice(0, 15);
    if (seu && seu === invoiceId) return true;
    const boletoValor = Number(
      boleto.valor || boleto.valorOriginal || boleto.valorDocumento || 0,
    );
    const invValor = Number(invoice.total || invoice.amount || 0);
    const doc = String(
      boleto.numeroCpfCnpjPagador || boleto.cpfCnpj || boleto.pagador?.numeroCpfCnpj || '',
    ).replace(/\D/g, '');
    const invDoc = String(invoice.client_document || '').replace(/\D/g, '');
    return Boolean(
      doc &&
        invDoc &&
        doc === invDoc &&
        invValor > 0 &&
        Math.abs(boletoValor - invValor) < 0.02,
    );
  }

  /**
   * Sandbox Sicoob nao processa POST /boletos (retorna 400 generico).
   * Homologacao usa GET /boletos/segunda-via com PDF mock oficial.
   */
  private async fetchBoletoSegundaViaSandbox(
    config: SicoobConfig,
    urls: ReturnType<SicoobService['getUrls']>,
    invoice: Record<string, any>,
    auth: { token: string; certPath: string | null; certPassword: string | null },
  ) {
    const params = new URLSearchParams({
      numeroCliente: String(Number(config.sicoob_conta_cedente)),
      codigoModalidade: '1',
      nossoNumero: String(invoice.id),
      gerarPdf: 'true',
    });
    const numeroContratoCobranca = this.resolveNumeroContratoCobranca(config);
    if (numeroContratoCobranca !== null) {
      params.set('numeroContratoCobranca', String(numeroContratoCobranca));
    }

    const response = await this.makeRequest(
      `${urls.boleto}/boletos/segunda-via?${params.toString()}`,
      'GET',
      auth.certPath,
      auth.certPassword,
      {
        token: auth.token,
        clientId: config.client_id,
      },
    );

    const resultado = response?.resultado || response;
    if (!resultado?.pdfBoleto && !resultado?.linhaDigitavel) {
      throw new BadRequestException('Sicoob sandbox nao retornou boleto na segunda via');
    }

    return resultado;
  }

  private boletoQueryParams(
    config: SicoobConfig,
    extra: Record<string, string>,
    withContrato: boolean,
  ): URLSearchParams {
    const params = new URLSearchParams({
      numeroCliente: String(Number(config.sicoob_conta_cedente)),
      codigoModalidade: '1',
      ...extra,
    });
    if (withContrato) {
      const numeroContratoCobranca = this.resolveNumeroContratoCobranca(config);
      if (numeroContratoCobranca !== null) {
        params.set('numeroContratoCobranca', String(numeroContratoCobranca));
      }
    }
    return params;
  }

  private async consultarBoletoPorNossoNumero(
    config: SicoobConfig,
    urls: ReturnType<SicoobService['getUrls']>,
    auth: { token: string; certPath: string | null; certPassword: string | null },
    nossoNumero: string,
  ) {
    const attempts = [true, false];
    for (const withContrato of attempts) {
      const params = this.boletoQueryParams(
        config,
        { nossoNumero: String(nossoNumero) },
        withContrato,
      );
      const response = await this.makeRequest(
        `${urls.boleto}/boletos?${params.toString()}`,
        'GET',
        auth.certPath,
        auth.certPassword,
        {
          token: auth.token,
          clientId: config.client_id,
          allowNotFound: true,
        },
      );
      const resultado = SicoobService.extractBoletoResult(response?.data || response);
      if (resultado) {
        return resultado;
      }
    }
    return null;
  }

  private async getProximoNossoNumero(
    config: SicoobConfig,
    urls: ReturnType<SicoobService['getUrls']>,
    auth: { token: string; certPath: string | null; certPassword: string | null },
  ): Promise<number | null> {
    const params = new URLSearchParams({
      numeroCliente: String(Number(config.sicoob_conta_cedente)),
      codigoModalidade: '1',
      quantidade: '1',
    });
    const numeroContratoCobranca = this.resolveNumeroContratoCobranca(config);
    if (numeroContratoCobranca !== null) {
      params.set('numeroContratoCobranca', String(numeroContratoCobranca));
    }
    const response = await this.makeRequest(
      `${urls.boleto}/boletos/faixas-nosso-numero?${params.toString()}`,
      'GET',
      auth.certPath,
      auth.certPassword,
      {
        token: auth.token,
        clientId: config.client_id,
        allowNotFound: true,
      },
    );
    const payload = response?.data || response;
    const faixas = Array.isArray(payload?.resultado) ? payload.resultado : [];
    let melhor: { numeroInicial?: number; quantidade?: number } | null = null;
    for (const faixa of faixas) {
      const quantidade = Number(faixa?.quantidade || 0);
      if (!melhor || quantidade > Number(melhor.quantidade || 0)) {
        melhor = faixa;
      }
    }
    const inicial = Number(melhor?.numeroInicial);
    return Number.isFinite(inicial) && inicial > 0 ? inicial : null;
  }

  private async findBoletoNaFaixaRecente(
    config: SicoobConfig,
    urls: ReturnType<SicoobService['getUrls']>,
    auth: { token: string; certPath: string | null; certPassword: string | null },
    seuNumero: string,
    proximoAntes: number | null,
    proximoAgora: number | null,
  ) {
    const candidatos = new Set<number>();
    if (proximoAgora && proximoAntes && proximoAgora > proximoAntes) {
      for (let nn = proximoAgora - 1; nn >= proximoAntes; nn -= 1) {
        candidatos.add(nn);
      }
    } else if (proximoAgora) {
      candidatos.add(proximoAgora - 1);
      candidatos.add(proximoAgora - 2);
      candidatos.add(proximoAgora - 3);
    }
    for (const nn of candidatos) {
      if (!Number.isFinite(nn) || nn <= 0) continue;
      const boleto = await this.consultarBoletoPorNossoNumero(config, urls, auth, String(nn));
      if (!boleto) continue;
      if (String(boleto.seuNumero || boleto.seu_numero || '') === seuNumero) {
        return boleto;
      }
    }
    return null;
  }

  private async findBoletoBySeuNumero(
    config: SicoobConfig,
    urls: ReturnType<SicoobService['getUrls']>,
    auth: { token: string; certPath: string | null; certPassword: string | null },
    invoice: Record<string, any>,
  ) {
    const seuNumero = String(invoice.id).slice(0, 15);
    const chargeId = String(invoice.gateway_charge_id || '').trim();
    if (invoice.gateway === 'sicoob' && /^\d+$/.test(chargeId)) {
      const byCharge = await this.consultarBoletoPorNossoNumero(
        config,
        urls,
        auth,
        chargeId,
      );
      if (this.boletoBelongsToInvoice(byCharge, invoice)) {
        return byCharge;
      }
    }

    const cpfCnpj = String(invoice.client_document || '').replace(/\D/g, '');
    if (cpfCnpj.length >= 11) {
      const queries = [
        new URLSearchParams({
          numeroCliente: String(Number(config.sicoob_conta_cedente)),
          codigoSituacao: '1',
        }),
        new URLSearchParams({
          numeroCliente: String(Number(config.sicoob_conta_cedente)),
        }),
      ];
      for (const params of queries) {
        const response = await this.makeRequest(
          `${urls.boleto}/pagadores/${encodeURIComponent(cpfCnpj)}/boletos?${params.toString()}`,
          'GET',
          auth.certPath,
          auth.certPassword,
          {
            token: auth.token,
            clientId: config.client_id,
            allowNotFound: true,
          },
        );
        const payload = response?.data || response;
        const lista = Array.isArray(payload?.resultado)
          ? payload.resultado
          : Array.isArray(payload)
            ? payload
            : [];
        const found = lista.find(
          (item: { seuNumero?: string }) => String(item?.seuNumero || '') === seuNumero,
        );
        if (found?.nossoNumero) {
          return (
            (await this.consultarBoletoPorNossoNumero(
              config,
              urls,
              auth,
              String(found.nossoNumero),
            )) || found
          );
        }
      }
    }

    const proximo = await this.getProximoNossoNumero(config, urls, auth);
    return this.findBoletoNaFaixaRecente(
      config,
      urls,
      auth,
      seuNumero,
      proximo ? proximo - 8 : null,
      proximo,
    );
  }

  private async fetchBoletoPdf(
    config: SicoobConfig,
    urls: ReturnType<SicoobService['getUrls']>,
    auth: { token: string; certPath: string | null; certPassword: string | null },
    nossoNumero: string,
  ) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      for (const withContrato of [true, false]) {
        const params = this.boletoQueryParams(
          config,
          { nossoNumero: String(nossoNumero), gerarPdf: 'true' },
          withContrato,
        );
        const response = await this.makeRequest(
          `${urls.boleto}/boletos/segunda-via?${params.toString()}`,
          'GET',
          auth.certPath,
          auth.certPassword,
          {
            token: auth.token,
            clientId: config.client_id,
            allowNotFound: true,
          },
        );
        const resultado = SicoobService.extractBoletoResult(response?.data || response);
        if (resultado?.pdfBoleto || resultado?.pdf || resultado?.linhaDigitavel) {
          return resultado;
        }
      }
      this.logger.warn(
        `Sicoob segunda-via 404 vazio nossoNumero=${nossoNumero} tentativa=${attempt}`,
      );
      await this.sleep(400 * attempt);
    }
    return null;
  }

  private extractBoletoPixEmv(resultado: any): string | null {
    if (!resultado || typeof resultado !== 'object') return null;
    const candidates = [
      resultado.qrCode,
      resultado.qr_code,
      resultado.codigoQrCode,
      resultado.codigoQrcode,
      resultado.qrCodePix,
      resultado.pixQrCode,
      resultado.emv,
      resultado.brcode,
      resultado.pix?.qrCode,
      resultado.pix?.qr_code,
      resultado.pix?.emv,
      resultado.pix?.brcode,
    ];
    for (const candidate of candidates) {
      const value = String(candidate || '').trim();
      if (value.startsWith('000201')) return value;
    }
    return null;
  }

  private async persistBoletoPix(slug: string, invoiceId: string | number, emv: string) {
    const qrDataUrl = await QRCode.toDataURL(emv, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 256,
    });
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        pix_qrcode = COALESCE(?, pix_qrcode),
        pix_qrcode_image = COALESCE(?, pix_qrcode_image),
        updated_at = NOW()
      WHERE id = ?
    `,
      [emv, qrDataUrl, invoiceId],
    );
    return { pix_qrcode: emv, pix_qrcode_image: qrDataUrl };
  }

  /**
   * Recupera o EMV PIX do boleto Sicoob (segunda via) sem emitir novo titulo.
   * Usado pela central do cliente quando o boleto existe mas pix_qrcode ficou vazio.
   */
  async ensureBoletoPix(slug: string, invoiceId: string | number) {
    const [invoice] = await this.dataSource.query(
      `
      SELECT pix_qrcode, pix_qrcode_image, gateway, gateway_charge_id, payment_account_id
      FROM \`provix_isp_${slug}\`.invoices
      WHERE id = ?
      LIMIT 1
    `,
      [invoiceId],
    );
    if (!invoice) {
      throw new BadRequestException('Fatura nao encontrada');
    }
    const existing = String(invoice.pix_qrcode || '').trim();
    if (existing.startsWith('000201')) {
      return {
        pix_qrcode: existing,
        pix_qrcode_image: invoice.pix_qrcode_image || null,
      };
    }

    const chargeId = String(invoice.gateway_charge_id || '').trim();
    if (invoice.gateway !== 'sicoob' || !/^\d+$/.test(chargeId)) {
      return { pix_qrcode: invoice.pix_qrcode || null, pix_qrcode_image: invoice.pix_qrcode_image || null };
    }

    const accountId = invoice.payment_account_id ? Number(invoice.payment_account_id) : undefined;
    const config = await this.resolveConfig(slug, accountId);
    const auth = await this.resolveSandboxAuth(slug, config, accountId ?? config.id);
    const urls = this.getUrls(config.sandbox === 1);

    let emv: string | null = null;
    const segundaVia = await this.fetchBoletoPdf(config, urls, auth, chargeId);
    emv = this.extractBoletoPixEmv(segundaVia);
    if (!emv) {
      const consulted = await this.consultarBoletoPorNossoNumero(config, urls, auth, chargeId);
      emv = this.extractBoletoPixEmv(consulted);
    }
    if (!emv) {
      this.logger.warn(
        `Sicoob boleto sem EMV PIX slug=${slug} invoice=${invoiceId} nossoNumero=${chargeId}`,
      );
      return { pix_qrcode: null, pix_qrcode_image: null };
    }

    return this.persistBoletoPix(slug, invoiceId, emv);
  }

  private async incluirBoletoComRecuperacao(
    config: SicoobConfig,
    urls: ReturnType<SicoobService['getUrls']>,
    auth: { token: string; certPath: string | null; certPassword: string | null },
    invoice: Record<string, any>,
    body: Record<string, unknown>,
  ) {
    const post = async (payload: Record<string, unknown>) =>
      this.makeRequest(
        `${urls.boleto}/boletos`,
        'POST',
        auth.certPath,
        auth.certPassword,
        {
          token: auth.token,
          clientId: config.client_id,
          body: payload,
          allowNotFound: true,
        },
      );

    const recover = async (proximoAntes: number | null, proximoAgora?: number | null) => {
      const bySeu = await this.findBoletoBySeuNumero(config, urls, auth, invoice);
      if (bySeu) return bySeu;
      const agora = proximoAgora ?? (await this.getProximoNossoNumero(config, urls, auth));
      return this.findBoletoNaFaixaRecente(
        config,
        urls,
        auth,
        String(invoice.id).slice(0, 15),
        proximoAntes,
        agora,
      );
    };

    const proximoAntes = await this.getProximoNossoNumero(config, urls, auth);
    const alreadyRegistered = await recover(proximoAntes);
    if (alreadyRegistered) {
      this.logger.log(
        `Sicoob boleto ja registrado para seuNumero=${invoice.id} nossoNumero=${alreadyRegistered.nossoNumero || alreadyRegistered.nosso_numero}`,
      );
      return alreadyRegistered;
    }

    const payloads: Record<string, unknown>[] = [body];
    const withoutPix = { ...body };
    delete withoutPix.codigoCadastrarPIX;
    payloads.push(withoutPix);

    for (let index = 0; index < payloads.length; index++) {
      const response = await post(payloads[index]);
      const resultado = SicoobService.extractBoletoResult(response?.data);
      if (resultado) {
        return resultado;
      }
      if (response?.status && response.status !== 404 && response.status >= 400) {
        throw new BadRequestException(
          SicoobService.formatSicoobError(
            response.status,
            response.data,
            JSON.stringify(response.data || {}),
          ),
        );
      }
      this.logger.warn(
        `Sicoob POST /boletos 404 vazio invoice=${invoice.id} payload=${index + 1}`,
      );

      for (let round = 1; round <= 5; round++) {
        await this.sleep(800 * round);
        const proximoAgora = await this.getProximoNossoNumero(config, urls, auth);
        const recovered = await recover(proximoAntes, proximoAgora);
        if (recovered) {
          return recovered;
        }
        if (proximoAntes && proximoAgora && proximoAgora > proximoAntes) {
          const emitido = await this.consultarBoletoPorNossoNumero(
            config,
            urls,
            auth,
            String(proximoAgora - 1),
          );
          if (emitido) {
            return emitido;
          }
        }
      }

      const proximoAgora = await this.getProximoNossoNumero(config, urls, auth);
      if (proximoAntes && proximoAgora && proximoAgora > proximoAntes) {
        break;
      }
    }

    const lastTry = await recover(proximoAntes);
    if (lastTry) {
      return lastTry;
    }

    throw new BadRequestException(
      'Sicoob nao confirmou a emissao do boleto. Aguarde um minuto e gere novamente; o titulo ja pode estar no Sisbr e sera importado automaticamente.',
    );
  }

  async generatePix(slug: string, invoiceId: string, accountId?: number): Promise<SicoobPixResult> {
    const config = await this.resolveConfig(slug, accountId);
    const invoice = await this.getInvoiceData(slug, invoiceId);
    const { token, certPath, certPassword } = await this.resolveSandboxAuth(
      slug,
      config,
      accountId ?? config.id,
    );
    const urls = this.getUrls(config.sandbox === 1);

    const docClean = invoice.client_document?.replace(/\D/g, '') || '';
    const valor = parseFloat(invoice.total || invoice.amount).toFixed(2);

    const devedor: Record<string, string> = { nome: invoice.client_name };
    if (docClean.length === 11) devedor.cpf = docClean;
    else if (docClean.length === 14) devedor.cnpj = docClean;

    const pixBody = {
      calendario: { expiracao: 3600 },
      devedor,
      valor: { original: valor },
      chave: config.sicoob_pix_key,
      solicitacaoPagador: `Fatura Provix #${invoice.id}`,
    };

    const pixResponse = await this.makeRequest(
      `${urls.pix}/cob`,
      'POST',
      certPath,
      certPassword,
      {
        token,
        clientId: config.client_id,
        body: pixBody,
      },
    );

    const txid = pixResponse?.txid;
    if (!txid) {
      throw new BadRequestException('Sicoob nao retornou txid na cobranca PIX');
    }

    const payload = pixResponse?.brcode;
    if (!payload) {
      throw new BadRequestException('Sicoob nao retornou o payload (brcode) na cobranca PIX');
    }

    const qrDataUrl = await QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 256,
    });

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        gateway = 'sicoob',
        payment_account_id = ?,
        gateway_charge_id = ?,
        payment_method = 'pix',
        pix_qrcode = ?,
        pix_qrcode_image = ?,
        updated_at = NOW()
      WHERE id = ?
    `,
      [config.id, txid, payload, qrDataUrl, invoiceId],
    );

    return {
      txid,
      qrcode: payload,
      qrcode_image: qrDataUrl,
      valor,
    };
  }

  async generateBoleto(slug: string, invoiceId: string, accountId?: number): Promise<SicoobBoletoResult> {
    const config = await this.resolveConfig(slug, accountId);
    const invoice = await this.getInvoiceData(slug, invoiceId);
    const auth = await this.resolveSandboxAuth(slug, config, accountId ?? config.id);
    const urls = this.getUrls(config.sandbox === 1);

    if (!config.sicoob_conta_cedente) {
      throw new BadRequestException('Conta Cedente Sicoob nao configurada');
    }

    const valor = parseFloat(invoice.total || invoice.amount);

    let resultado: any;
    if (config.sandbox === 1) {
      resultado = await this.fetchBoletoSegundaViaSandbox(config, urls, invoice, auth);
    } else {
      const chargeId = String(invoice.gateway_charge_id || '').trim();
      let existing: any = null;
      if (
        invoice.gateway === 'sicoob' &&
        invoice.payment_method === 'boleto' &&
        /^\d+$/.test(chargeId)
      ) {
        existing = await this.consultarBoletoPorNossoNumero(config, urls, auth, chargeId);
      }
      if (this.boletoBelongsToInvoice(existing, invoice)) {
        resultado = existing;
      } else {
        resultado = await this.incluirBoletoComRecuperacao(
          config,
          urls,
          auth,
          invoice,
          this.buildBoletoBody(config, invoice),
        );
      }
    }
    const nossoNumero = String(resultado?.nossoNumero || resultado?.nosso_numero || '');
    let linhaDigitavel = resultado?.linhaDigitavel || resultado?.linha_digitavel || '';
    let codigoBarras = resultado?.codigoBarras || resultado?.codigo_barras || '';
    let pdfRaw = resultado?.pdfBoleto || resultado?.pdf || null;
    let qrCode = this.extractBoletoPixEmv(resultado);

    if (config.sandbox !== 1 && nossoNumero && (!pdfRaw || !qrCode)) {
      const segundaVia = await this.fetchBoletoPdf(config, urls, auth, nossoNumero);
      if (segundaVia) {
        pdfRaw = segundaVia.pdfBoleto || segundaVia.pdf || pdfRaw;
        linhaDigitavel = linhaDigitavel || segundaVia.linhaDigitavel || segundaVia.linha_digitavel || '';
        codigoBarras = codigoBarras || segundaVia.codigoBarras || segundaVia.codigo_barras || '';
        qrCode = qrCode || this.extractBoletoPixEmv(segundaVia);
      }
    }
    const pdfStored = pdfRaw
      ? pdfRaw.startsWith('data:')
        ? pdfRaw
        : `data:application/pdf;base64,${pdfRaw}`
      : null;
    const qrDataUrl = qrCode
      ? await QRCode.toDataURL(qrCode, {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 256,
        })
      : null;

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        gateway = 'sicoob',
        payment_account_id = ?,
        gateway_charge_id = ?,
        payment_method = 'boleto',
        boleto_barcode = ?,
        boleto_link = ?,
        boleto_pdf = COALESCE(?, boleto_pdf),
        pix_qrcode = COALESCE(?, pix_qrcode),
        pix_qrcode_image = COALESCE(?, pix_qrcode_image),
        updated_at = NOW()
      WHERE id = ?
    `,
      [
        config.id,
        nossoNumero || String(invoice.id),
        linhaDigitavel || codigoBarras,
        null,
        pdfStored,
        qrCode,
        qrDataUrl,
        invoiceId,
      ],
    );

    return {
      nosso_numero: nossoNumero,
      linha_digitavel: linhaDigitavel,
      codigo_barras: codigoBarras,
      pdf: pdfStored,
      qr_code: qrCode,
      qr_code_image: qrDataUrl,
      valor: valor.toFixed(2),
    };
  }

  async consultarCobranca(slug: string, txid: string): Promise<any> {
    const config = await this.getConfig(slug);
    const token = await this.getAccessToken(slug, config);
    const certPassword = this.getCertPassword(config);
    const urls = this.getUrls(config.sandbox === 1);

    return this.makeRequest(
      `${urls.pix}/cob/${encodeURIComponent(txid)}`,
      'GET',
      config.sicoob_cert_path,
      certPassword,
      {
        token,
        clientId: config.client_id,
      },
    );
  }

  async cancelarCobranca(slug: string, txid: string): Promise<any> {
    const config = await this.getConfig(slug);
    const token = await this.getAccessToken(slug, config);
    const certPassword = this.getCertPassword(config);
    const urls = this.getUrls(config.sandbox === 1);

    return this.makeRequest(
      `${urls.pix}/cob/${encodeURIComponent(txid)}`,
      'PATCH',
      config.sicoob_cert_path,
      certPassword,
      {
        token,
        clientId: config.client_id,
        body: { status: 'REMOVIDA_PELO_USUARIO_RECEBEDOR' },
      },
    );
  }

  async baixarBoleto(slug: string, nossoNumero: string): Promise<any> {
    const config = await this.getConfig(slug);
    if (!config.sicoob_conta_cedente) {
      throw new BadRequestException('Conta Cedente Sicoob nao configurada');
    }

    const auth = await this.resolveSandboxAuth(slug, config);
    const urls = this.getUrls(config.sandbox === 1);

    const body: Record<string, unknown> = {
      numeroCliente: Number(config.sicoob_conta_cedente),
      codigoModalidade: 1,
    };

    const numeroContratoCobranca = this.resolveNumeroContratoCobranca(config);
    if (numeroContratoCobranca !== null) {
      body.numeroContratoCobranca = numeroContratoCobranca;
    }

    return this.makeRequest(
      `${urls.boleto}/boletos/${encodeURIComponent(String(nossoNumero))}/baixar`,
      'POST',
      auth.certPath,
      auth.certPassword,
      {
        token: auth.token,
        clientId: config.client_id,
        body,
      },
    );
  }

  /**
   * Cancela cobranca no Sicoob ao cancelar titulo no Provix.
   * Boleto: POST /boletos/{nossoNumero}/baixar — nossoNumero so aceita digitos.
   * PIX: PATCH /cob/{txid} — txid alfanumerico (26-35).
   * Nao usar pix_qrcode/boleto_barcode para decidir o endpoint: titulo PIX
   * pode ter barcode residual de boleto anterior, e o charge_id e o txid.
   */
  async cancelarTituloGateway(
    slug: string,
    invoice: {
      payment_method?: string | null;
      gateway_charge_id?: string | null;
      boleto_barcode?: string | null;
      pix_qrcode?: string | null;
    },
  ): Promise<{ boleto?: boolean; pix?: boolean }> {
    const result: { boleto?: boolean; pix?: boolean } = {};
    const chargeId = String(invoice.gateway_charge_id || '').trim();
    if (!chargeId) {
      return result;
    }

    const isNossoNumero = /^\d+$/.test(chargeId);
    const isPixCharge =
      invoice.payment_method === 'pix' || (!isNossoNumero && chargeId.length >= 26);

    if (isPixCharge) {
      await this.cancelarCobranca(slug, chargeId);
      result.pix = true;
      return result;
    }

    if (invoice.payment_method === 'boleto' || invoice.boleto_barcode) {
      await this.baixarBoleto(slug, chargeId);
      result.boleto = true;
    }

    return result;
  }

  private getWebhookUrl(slug: string): string {
    return `${getApiBaseUrl()}/webhooks/sicoob/pix/${slug}`;
  }

  private getBoletoWebhookUrl(slug: string): string {
    return `${getApiBaseUrl()}/webhooks/sicoob/boleto/${slug}`;
  }

  getAccountWebhookUrls(slug: string, accountId: number) {
    return buildAccountWebhookUrls('sicoob', slug, accountId);
  }

  private extractBoletoNotifications(payload: any): any[] {
    if (!payload) return [];
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload.boletos)) return payload.boletos;
    if (Array.isArray(payload.dados)) return payload.dados;
    if (Array.isArray(payload.notificacoes)) return payload.notificacoes;
    return [payload];
  }

  private extractNossoNumero(item: any): string | null {
    const nested = item?.resultado ?? item?.dados ?? item?.boleto ?? item?.titulo ?? null;
    const candidates = [
      item?.nossoNumero,
      item?.numeroNossoNumero,
      item?.nosso_numero,
      item?.numeroTitulo,
      item?.idBoleto,
      nested?.nossoNumero,
      nested?.numeroNossoNumero,
      nested?.nosso_numero,
    ];
    for (const raw of candidates) {
      if (raw === undefined || raw === null || raw === '') continue;
      return String(raw);
    }
    return null;
  }

  private async findSicoobInvoiceByChargeId(
    slug: string,
    chargeId: string,
    item?: Record<string, any>,
    accountId?: number,
  ): Promise<{ id: number } | null> {
    const schema = `provix_isp_${slug}`;
    const variants = new Set<string>([chargeId, chargeId.replace(/^0+/, '') || chargeId]);
    if (/^\d+$/.test(chargeId)) {
      variants.add(chargeId.padStart(10, '0'));
    }

    for (const id of variants) {
      const params: unknown[] = [id];
      let accountFilter = '';
      if (accountId != null) {
        accountFilter = ' AND payment_account_id = ?';
        params.push(accountId);
      }

      const [invoice] = await this.dataSource.query(
        `
        SELECT id FROM \`${schema}\`.\`invoices\`
        WHERE gateway_charge_id = ? AND gateway = 'sicoob' AND status != 'paid'${accountFilter}
        LIMIT 1
      `,
        params,
      );
      if (invoice) return invoice;
    }

    const seuNumero =
      item?.seuNumero ?? item?.resultado?.seuNumero ?? item?.dados?.seuNumero ?? null;
    if (seuNumero) {
      const params: unknown[] = [seuNumero];
      let accountFilter = '';
      if (accountId != null) {
        accountFilter = ' AND payment_account_id = ?';
        params.push(accountId);
      }

      const [invoice] = await this.dataSource.query(
        `
        SELECT id FROM \`${schema}\`.\`invoices\`
        WHERE id = ? AND gateway = 'sicoob' AND status != 'paid'${accountFilter}
        LIMIT 1
      `,
        params,
      );
      if (invoice) return invoice;
    }

    return null;
  }

  private parsePixValor(pix: Record<string, any>): number | null {
    const raw = pix?.valor ?? pix?.valorPago ?? pix?.valorOriginal;
    if (raw === undefined || raw === null) return null;
    const parsed = Number(String(raw).replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
  }

  private async findSicoobBoletoByPixFallback(
    slug: string,
    pix: Record<string, any>,
  ): Promise<{ id: number } | null> {
    const schema = `provix_isp_${slug}`;
    const txid = pix?.txid ? String(pix.txid) : null;

    if (txid) {
      const [byQr] = await this.dataSource.query(
        `
        SELECT id FROM \`${schema}\`.\`invoices\`
        WHERE gateway = 'sicoob'
          AND payment_method = 'boleto'
          AND status != 'paid'
          AND pix_qrcode LIKE ?
        LIMIT 1
      `,
        [`%${txid}%`],
      );
      if (byQr) return byQr;
    }

    const valor = this.parsePixValor(pix);
    if (valor !== null) {
      const [byValue] = await this.dataSource.query(
        `
        SELECT id FROM \`${schema}\`.\`invoices\`
        WHERE gateway = 'sicoob'
          AND payment_method = 'boleto'
          AND status != 'paid'
          AND ABS(total - ?) < 0.01
        ORDER BY updated_at DESC
        LIMIT 1
      `,
        [valor],
      );
      if (byValue) return byValue;
    }

    return null;
  }

  private async markInvoicePaid(slug: string, invoiceId: number, paidAt: Date): Promise<void> {
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        status = 'paid',
        paid_at = ?,
        gateway_paid_at = ?,
        updated_at = NOW()
      WHERE id = ?
    `,
      [paidAt, paidAt, invoiceId],
    );
  }

  private async logSicoobWebhookPayment(
    slug: string,
    invoiceId: number,
    channel: 'pix' | 'boleto',
    reference?: string,
  ): Promise<void> {
    const [inv] = await this.dataSource.query(
      `
      SELECT client_id, contract_id, total
      FROM \`provix_isp_${slug}\`.invoices
      WHERE id = ?
      LIMIT 1
    `,
      [invoiceId],
    );
    if (!inv) return;

    const valor = Number(inv.total || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const canal = channel === 'pix' ? 'PIX' : 'Boleto';
    const ref = reference ? ` — ref. ${reference}` : '';

    await this.activityLogsService.log(slug, {
      clientId: inv.client_id,
      contractId: inv.contract_id,
      application: 'provix',
      userName: 'Sicoob',
      relatedObject: `Fatura #${String(invoiceId).slice(0, 8)}`,
      action: `Pagamento recebido — Baixa automatica Sicoob (${canal} webhook) — R$ ${valor}${ref}`,
    });
  }

  private async reactivateAfterSicoobPayment(slug: string, invoiceId: number): Promise<void> {
    try {
      const [inv] = await this.dataSource.query(
        `
        SELECT contract_id
        FROM \`provix_isp_${slug}\`.invoices
        WHERE id = ?
        LIMIT 1
      `,
        [invoiceId],
      );
      if (!inv?.contract_id) return;
      // require dinamico evita dependencia circular SicoobService <-> ContractsService
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { ContractsService } = require('../../contracts/contracts.service');
      const contracts = this.moduleRef.get(ContractsService, { strict: false });
      if (!contracts) return;
      await contracts.reactivateIfNoOverdueDebt(slug, inv.contract_id, {
        userName: 'Sistema',
        action: `Contrato reativado apos baixa automatica via gateway Sicoob — fatura #${invoiceId}`,
      });
    } catch {
      /* reativacao best-effort — baixa da fatura ja aplicada */
    }
  }

  private extractBoletoPaidAt(item: any): Date {
    const raw =
      item?.dataPagamento ??
      item?.dataHoraPagamento ??
      item?.horario ??
      item?.dataHoraInicio ??
      item?.dataLiquidacao;
    if (!raw) return new Date();
    const paidAt = new Date(raw);
    return Number.isNaN(paidAt.getTime()) ? new Date() : paidAt;
  }

  async processPixWebhook(slug: string, payload: any, accountId?: number): Promise<void> {
    await assertValidProviderSlug(this.dataSource, slug);
    if (accountId != null) {
      await validateWebhookAccount(this.dataSource, slug, accountId, 'sicoob');
    }

    if (!payload?.pix || !Array.isArray(payload.pix)) return;

    for (const pix of payload.pix) {
      try {
        const txid = pix.txid;
        if (!txid) continue;

        let invoice: { id: number } | null = null;

        const params: unknown[] = [txid];
        let accountFilter = '';
        if (accountId != null) {
          accountFilter = ' AND payment_account_id = ?';
          params.push(accountId);
        }

        const [byTxid] = await this.dataSource.query(
          `
          SELECT id FROM \`provix_isp_${slug}\`.invoices
          WHERE gateway_charge_id = ? AND gateway = 'sicoob' AND status != 'paid'${accountFilter}
          LIMIT 1
        `,
          params,
        );
        invoice = byTxid || null;

        if (!invoice && accountId == null) {
          invoice = await this.findSicoobBoletoByPixFallback(slug, pix);
        }

        if (!invoice) continue;

        const paidAt = pix.horario ? new Date(pix.horario) : new Date();
        await this.markInvoicePaid(slug, invoice.id, paidAt);
        await this.logSicoobWebhookPayment(slug, invoice.id, 'pix', txid);
        await this.reactivateAfterSicoobPayment(slug, invoice.id);
      } catch {
        // try/catch por item — nao interrompe os demais
      }
    }
  }

  async registrarWebhook(slug: string): Promise<any> {
    try {
      const config = await this.getConfig(slug);
      const { token, certPath, certPassword } = await this.resolveSandboxAuth(slug, config);
      const urls = this.getUrls(config.sandbox === 1);
      const webhookUrl = this.getWebhookUrl(slug);

      return await this.makeRequest(
        `${urls.pix}/webhook/${encodeURIComponent(config.sicoob_pix_key)}`,
        'PUT',
        certPath,
        certPassword,
        {
          token,
          clientId: config.client_id,
          body: { webhookUrl },
        },
      );
    } catch (err: any) {
      throw new BadRequestException(
        err?.message || 'Erro ao registrar webhook PIX no Sicoob',
      );
    }
  }

  async registrarWebhookBoleto(slug: string): Promise<any> {
    try {
      const config = await this.getConfig(slug);
      const { token, certPath, certPassword } = await this.resolveSandboxAuth(slug, config);
      const urls = this.getUrls(config.sandbox === 1);
      const url = this.getBoletoWebhookUrl(slug);

      return await this.makeRequest(
        `${urls.boleto}/webhooks`,
        'POST',
        certPath,
        certPassword,
        {
          token,
          clientId: config.client_id,
          body: {
            url,
            codigoTipoMovimento: 7,
            codigoPeriodoMovimento: 1,
          },
        },
      );
    } catch (err: any) {
      throw new BadRequestException(
        err?.message || 'Erro ao registrar webhook de boleto no Sicoob',
      );
    }
  }

  async processBoletoPagamento(slug: string, payload: any, accountId?: number): Promise<void> {
    await assertValidProviderSlug(this.dataSource, slug);
    if (accountId != null) {
      await validateWebhookAccount(this.dataSource, slug, accountId, 'sicoob');
    }

    const items = this.extractBoletoNotifications(payload);

    for (const item of items) {
      try {
        const nossoNumero = this.extractNossoNumero(item);
        if (!nossoNumero) continue;

        const invoice = await this.findSicoobInvoiceByChargeId(slug, nossoNumero, item, accountId);
        if (!invoice) continue;

        const paidAt = this.extractBoletoPaidAt(item);
        await this.markInvoicePaid(slug, invoice.id, paidAt);
        await this.logSicoobWebhookPayment(slug, invoice.id, 'boleto', nossoNumero);
        await this.reactivateAfterSicoobPayment(slug, invoice.id);
      } catch {
        // try/catch por item — nao interrompe os demais
      }
    }
  }
}
