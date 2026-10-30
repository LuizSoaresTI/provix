import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as QRCode from 'qrcode';
import { decrypt } from '../../../common/utils/crypto.util';
import { BoletoStorageWriter } from '../../../common/storage/boleto-storage-writer';
import { ActivityLogsService } from '../../clients/activity-logs/activity-logs.service';
import { assertValidProviderSlug } from '../gateway-webhook.util';
import { applyUnifiedPlanName } from '../../contracts/unified-billing.util';
import { toDateOnlyString } from '../../invoices/invoice-late-charges.util';
import { extrairNossoNumeroDoCodigoBarras } from './sicredi-barcode.util';
import {
  SicrediApiError,
  SicrediBaixaResultado,
  SicrediBoletoConsulta,
  SicrediBoletoEmitido,
  SicrediContratoWebhook,
  SicrediHttpResult,
  SicrediNetworkError,
  SicrediTokenCache,
} from './sicredi.types';

interface SicrediConta {
  id: number;
  sandbox: number;
  apiKey: string;
  codigoAcesso: string;
  cooperativa: string;
  posto: string;
  codigoBeneficiario: string;
  tipoCobranca: 'HIBRIDO' | 'NORMAL';
  qrValidadeDias: number;
  finePercent: number;
  dailyInterestPercent: number;
}

const HTTP_TIMEOUT_MS = 20000;
const TOKEN_MARGIN_MS = 30000;
const CONCORRENCIA = 3;
const TIPO_JUROS_PERCENTUAL = 'B - PERCENTUAL';
const TIPO_MULTA_PERCENTUAL = 'B - PERCENTUAL';
const TIPO_DESCONTO_VALOR = 'A - VALOR';
const ESPECIE = 'DUPLICATA_SERVICO_INDICACAO';

@Injectable()
export class SicrediService {
  private readonly logger = new Logger(SicrediService.name);
  private readonly tokens = new Map<string, SicrediTokenCache>();
  private readonly tokenInflight = new Map<string, Promise<SicrediTokenCache>>();
  private readonly slots = new Map<string, number>();
  private readonly waits = new Map<string, Array<() => void>>();

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly activityLogsService: ActivityLogsService,
    private readonly boletoStorage: BoletoStorageWriter,
  ) {}

  async emitirBoleto(slug: string, invoiceId: string, accountId: number): Promise<SicrediBoletoEmitido> {
    const safe = await this.safeSlug(slug);
    const conta = await this.carregarConta(safe, accountId);
    const invoice = await this.carregarFatura(safe, invoiceId);
    this.exigirPendente(invoice);
    const existente = this.boletoJaEmitido(invoice);
    if (existente) return existente;
    this.exigirSeuNumero(invoice);

    return this.comSemaforo(this.chave(safe, conta.id), async () => {
      const atual = await this.carregarFatura(safe, invoiceId);
      this.exigirPendente(atual);
      const jaSalvo = this.boletoJaEmitido(atual);
      if (jaSalvo) return jaSalvo;
      this.exigirSeuNumero(atual);

      const body = this.montarPayload(conta, atual);
      const resposta = await this.cadastrarComRecuperacao(safe, conta, atual, body);
      const emitido = await this.persistirEmissao(safe, conta, atual, resposta);
      emitido.pdf = await this.tentarPdf(safe, conta, atual, emitido.linhaDigitavel);
      return emitido;
    });
  }

  async consultarBoleto(slug: string, accountId: number, nossoNumero: string): Promise<SicrediBoletoConsulta> {
    const safe = await this.safeSlug(slug);
    const conta = await this.carregarConta(safe, accountId);
    const nn = this.nossoNumeroValido(nossoNumero);
    return this.comSemaforo(this.chave(safe, conta.id), async () => {
      const data = await this.consultarPorNossoNumero(safe, conta, nn);
      return this.normalizarConsulta(data);
    });
  }

  async baixarBoleto(slug: string, accountId: number, nossoNumero: string): Promise<SicrediBaixaResultado> {
    const safe = await this.safeSlug(slug);
    const conta = await this.carregarConta(safe, accountId);
    const nn = this.nossoNumeroValido(nossoNumero);
    return this.comSemaforo(this.chave(safe, conta.id), async () => {
      const res = await this.cobranca(safe, conta, 'PATCH', `/boletos/${nn}/baixa`, {
        codigoBeneficiario: true,
      });
      this.recusarSeErro(res, [202]);
      const json = this.comoObjeto(res.json);
      return {
        statusComando: this.texto(json.statusComando),
        transactionId: this.texto(json.transactionId),
      };
    });
  }

  async listarLiquidadosDia(slug: string, accountId: number, dia: Date): Promise<unknown[]> {
    const safe = await this.safeSlug(slug);
    const conta = await this.carregarConta(safe, accountId);
    const diaBr = this.formatarDia(dia);
    return this.comSemaforo(this.chave(safe, conta.id), async () => {
      const items: unknown[] = [];
      for (let pagina = 0; pagina < 100; pagina += 1) {
        const query = new URLSearchParams({
          codigoBeneficiario: conta.codigoBeneficiario,
          dia: diaBr,
          pagina: String(pagina),
        });
        const res = await this.cobranca(safe, conta, 'GET', `/boletos/liquidados/dia?${query.toString()}`);
        this.recusarSeErro(res, [200]);
        const json = this.comoObjeto(res.json);
        const lote = Array.isArray(json.items) ? json.items : [];
        items.push(...lote);
        if (json.hasNext !== true) return items;
      }
      throw new SicrediApiError(502, 'Paginacao de liquidados nao encerrou');
    });
  }

  async testarConexao(
    slug: string,
    accountId: number,
  ): Promise<{ ok: boolean; ambiente: 'sandbox' | 'producao'; mensagem: string }> {
    const safe = await this.safeSlug(slug);
    const conta = await this.carregarConta(safe, accountId);
    const chave = this.chave(safe, conta.id);
    this.tokens.delete(chave);
    this.tokenInflight.delete(chave);
    const ambiente = conta.sandbox === 1 ? 'sandbox' : 'producao';
    try {
      await this.tokenValido(safe, conta);
      return { ok: true, ambiente, mensagem: 'Conexao com o Sicredi estabelecida' };
    } catch (err) {
      return { ok: false, ambiente, mensagem: this.mensagemConexao(err) };
    }
  }

  async consultarContratosWebhook(slug: string, accountId: number): Promise<SicrediContratoWebhook[]> {
    const safe = await this.safeSlug(slug);
    const conta = await this.carregarConta(safe, accountId);
    this.recusarWebhookSandbox(conta);
    return this.comSemaforo(this.chave(safe, conta.id), async () => {
      const query = new URLSearchParams({
        cooperativa: conta.cooperativa,
        posto: conta.posto,
        beneficiario: conta.codigoBeneficiario,
      });
      const res = await this.cobranca(safe, conta, 'GET', `/webhook/contratos/?${query.toString()}`);
      this.recusarSeErro(res, [200]);
      return this.normalizarContratos(res.json);
    });
  }

  async contratarWebhook(slug: string, accountId: number, url: string): Promise<void> {
    const safe = await this.safeSlug(slug);
    const conta = await this.carregarConta(safe, accountId);
    this.recusarWebhookSandbox(conta);
    await this.comSemaforo(this.chave(safe, conta.id), async () => {
      const res = await this.cobranca(safe, conta, 'POST', '/webhook/contrato/', {
        body: this.corpoContrato(conta, url),
      });
      this.recusarSeErro(res, [200, 201]);
    });
  }

  async alterarContratoWebhook(slug: string, accountId: number, contratoId: string, url: string): Promise<void> {
    const safe = await this.safeSlug(slug);
    const conta = await this.carregarConta(safe, accountId);
    this.recusarWebhookSandbox(conta);
    if (!/^[A-Za-z0-9-]{1,40}$/.test(contratoId)) {
      throw new BadRequestException('Contrato de webhook Sicredi invalido');
    }
    await this.comSemaforo(this.chave(safe, conta.id), async () => {
      const res = await this.cobranca(safe, conta, 'PUT', `/webhook/contrato/${contratoId}`, {
        body: this.corpoContrato(conta, url),
      });
      this.recusarSeErro(res, [200, 201]);
    });
  }

  async obterPdf(slug: string, invoiceId: string, accountId: number): Promise<string> {
    const safe = await this.safeSlug(slug);
    const conta = await this.carregarConta(safe, accountId);
    const invoice = await this.carregarFatura(safe, invoiceId);
    const linha = String(invoice.boleto_barcode || '').replace(/\D/g, '');
    if (!/^\d{47}$/.test(linha)) {
      throw new BadRequestException('Fatura sem linha digitavel Sicredi de 47 digitos');
    }
    return this.comSemaforo(this.chave(safe, conta.id), async () => {
      const pdf = await this.baixarPdf(safe, conta, linha);
      await this.gravarPdf(safe, invoiceId, pdf);
      return pdf;
    });
  }

  private async cadastrarComRecuperacao(
    slug: string,
    conta: SicrediConta,
    invoice: Record<string, any>,
    body: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    try {
      return await this.postBoleto(slug, conta, body);
    } catch (err) {
      if (!this.falhaRecuperavel(err)) throw err;
      this.logger.warn(`Sicredi POST incerto slug=${slug} invoice=${invoice.id} ${this.nomeErro(err)}`);
    }

    await this.esperar(1000);
    const achado = await this.procurarCadastrado(slug, conta, invoice);
    if (achado) return achado;

    try {
      return await this.postBoleto(slug, conta, body);
    } catch (err) {
      if (!this.falhaRecuperavel(err)) throw err;
      const segundaBusca = await this.procurarCadastrado(slug, conta, invoice);
      if (segundaBusca) return segundaBusca;
      throw err;
    }
  }

  private async postBoleto(
    slug: string,
    conta: SicrediConta,
    body: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const res = await this.cobranca(slug, conta, 'POST', '/boletos', { body });
    if (res.status !== 201) {
      throw new SicrediApiError(res.status, this.resumirCorpo(res));
    }
    return this.comoObjeto(res.json);
  }

  private async procurarCadastrado(
    slug: string,
    conta: SicrediConta,
    invoice: Record<string, any>,
  ): Promise<Record<string, unknown> | null> {
    const query = new URLSearchParams({
      codigoBeneficiario: conta.codigoBeneficiario,
      seuNumero: String(invoice.id),
    });
    let res: SicrediHttpResult;
    try {
      res = await this.cobranca(slug, conta, 'GET', `/boletos/cadastrados?${query.toString()}`);
    } catch (err) {
      if (err instanceof SicrediApiError && err.bankStatus === 404) return null;
      throw err;
    }
    if (res.status === 404) return null;
    this.recusarSeErro(res, [200]);
    const lista = Array.isArray(res.json) ? res.json : [];
    const item = lista.find((row) => this.texto(this.comoObjeto(row).seuNumero) === String(invoice.id));
    if (!item) return null;
    const bruto = this.comoObjeto(item);
    const codigoBarras = this.texto(bruto.codigoBarras);
    if (!codigoBarras) return null;
    const nossoNumero = extrairNossoNumeroDoCodigoBarras(codigoBarras);
    const confirmado = await this.consultarPorNossoNumero(slug, conta, nossoNumero);
    return {
      nossoNumero: this.texto(confirmado.nossoNumero) || nossoNumero,
      linhaDigitavel: this.texto(confirmado.linhaDigitavel) || this.texto(bruto.linhaDigitavel),
      codigoBarras: this.texto(confirmado.codigoBarras) || codigoBarras,
      txid: this.texto(confirmado.txId),
      qrCode: this.texto(confirmado.codigoQrCode) || this.texto(bruto.qrCode),
      recuperado: true,
    };
  }

  private async consultarPorNossoNumero(
    slug: string,
    conta: SicrediConta,
    nossoNumero: string,
  ): Promise<Record<string, unknown>> {
    const query = new URLSearchParams({
      codigoBeneficiario: conta.codigoBeneficiario,
      nossoNumero,
    });
    const res = await this.cobranca(slug, conta, 'GET', `/boletos?${query.toString()}`);
    this.recusarSeErro(res, [200]);
    return this.comoObjeto(res.json);
  }

  private normalizarConsulta(data: Record<string, unknown>): SicrediBoletoConsulta {
    const situacao = this.texto(data.situacao) || '';
    const liquidacao = this.comoObjeto(data.dadosLiquidacao);
    return {
      situacao,
      liquidado: situacao.startsWith('LIQUIDADO'),
      valorPago: this.numeroOuNulo(liquidacao.valor),
      dataPagamento: this.texto(liquidacao.data),
      juros: this.numeroOuNulo(liquidacao.juros),
      multa: this.numeroOuNulo(liquidacao.multa),
      desconto: this.numeroOuNulo(liquidacao.desconto),
      abatimento: this.numeroOuNulo(liquidacao.abatimento),
      txId: this.texto(data.txId),
      codigoQrCode: this.texto(data.codigoQrCode),
      linhaDigitavel: this.texto(data.linhaDigitavel),
    };
  }

  private async persistirEmissao(
    slug: string,
    conta: SicrediConta,
    invoice: Record<string, any>,
    resposta: Record<string, unknown>,
  ): Promise<SicrediBoletoEmitido> {
    const nossoNumero = this.texto(resposta.nossoNumero);
    const linhaDigitavel = this.texto(resposta.linhaDigitavel);
    const codigoBarras = this.texto(resposta.codigoBarras);
    const txid = this.texto(resposta.txid) || this.texto(resposta.txId);
    const qrCode = this.texto(resposta.qrCode) || this.texto(resposta.codigoQrCode);
    if (!nossoNumero || !linhaDigitavel) {
      throw new BadRequestException('Sicredi nao devolveu nossoNumero e linhaDigitavel');
    }
    if (conta.tipoCobranca === 'HIBRIDO' && !qrCode) {
      this.logger.warn(`Sicredi hibrido sem qrCode slug=${slug} invoice=${invoice.id} nossoNumero=${nossoNumero}`);
      await this.registrarTradicional(slug, invoice, nossoNumero);
    }
    const qrCodeImage = qrCode ? await this.qrImagem(qrCode) : null;
    const valor = this.valorFatura(invoice);
    const atualizado = await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.\`invoices\` SET
        gateway = 'sicredi',
        payment_account_id = ?,
        gateway_charge_id = ?,
        boleto_barcode = ?,
        pix_qrcode = ?,
        pix_qrcode_image = ?,
        boleto_link = NULL
      WHERE id = ? AND (gateway_charge_id IS NULL OR gateway_charge_id = '')
    `,
      [conta.id, nossoNumero, linhaDigitavel, qrCode, qrCodeImage, invoice.id],
    );
    const affected = Number(atualizado?.affectedRows ?? atualizado?.[0]?.affectedRows ?? 0);
    if (affected === 0) {
      const [ocupada] = await this.dataSource.query(
        `
        SELECT id, gateway, gateway_charge_id, payment_account_id
        FROM \`provix_isp_${slug}\`.\`invoices\`
        WHERE id = ?
        LIMIT 1
      `,
        [invoice.id],
      );
      throw new BadRequestException(
        `Conflito ao gravar boleto Sicredi da fatura ${invoice.id}: ja existe gateway_charge_id ${ocupada?.gateway_charge_id || '-'} (${ocupada?.gateway || '-'})`,
      );
    }
    return {
      nossoNumero,
      linhaDigitavel,
      codigoBarras,
      txid,
      qrCode,
      qrCodeImage,
      pdf: null,
      valor: valor.toFixed(2),
      recuperado: resposta.recuperado === true,
    };
  }

  private async tentarPdf(
    slug: string,
    conta: SicrediConta,
    invoice: Record<string, any>,
    linhaDigitavel: string,
  ): Promise<string | null> {
    try {
      const pdf = await this.baixarPdf(slug, conta, linhaDigitavel.replace(/\D/g, ''));
      await this.gravarPdf(slug, invoice.id, pdf);
      return pdf;
    } catch (err) {
      this.logger.warn(`Sicredi PDF adiado slug=${slug} invoice=${invoice.id} ${this.nomeErro(err)}`);
      return null;
    }
  }

  private async baixarPdf(slug: string, conta: SicrediConta, linhaDigitavel: string): Promise<string> {
    if (!/^\d{47}$/.test(linhaDigitavel)) {
      throw new BadRequestException('Linha digitavel Sicredi deve ter 47 digitos');
    }
    const query = new URLSearchParams({ linhaDigitavel });
    const res = await this.cobranca(slug, conta, 'GET', `/boletos/pdf?${query.toString()}`);
    this.recusarSeErro(res, [200, 201]);
    const dataUri = this.pdfParaDataUri(res);
    if (!dataUri) throw new BadRequestException('Sicredi nao devolveu o PDF do boleto');
    return dataUri;
  }

  private async gravarPdf(slug: string, invoiceId: string | number, dataUri: string): Promise<void> {
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.\`invoices\` SET boleto_pdf = ?
      WHERE id = ?
    `,
      [dataUri, invoiceId],
    );
    await this.boletoStorage.gravarDataUri(slug, invoiceId, dataUri);
  }

  private pdfParaDataUri(res: SicrediHttpResult): string | null {
    const tipo = res.contentType.toLowerCase();
    if (res.buffer.length >= 4 && res.buffer.subarray(0, 4).toString() === '%PDF') {
      return `data:application/pdf;base64,${res.buffer.toString('base64')}`;
    }
    if (tipo.includes('json') || (res.buffer[0] === 0x7b && res.json)) {
      const json = this.comoObjeto(res.json);
      const candidato = [json.pdf, json.boleto, json.arquivo, json.base64, json.conteudo, res.json]
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .find((item) => item.length > 0);
      if (!candidato) return null;
      if (candidato.startsWith('data:application/pdf')) return candidato;
      return `data:application/pdf;base64,${candidato.replace(/\s/g, '')}`;
    }
    if (tipo.includes('pdf') || tipo.includes('octet-stream')) {
      return `data:application/pdf;base64,${res.buffer.toString('base64')}`;
    }
    return null;
  }

  private montarPayload(conta: SicrediConta, invoice: Record<string, any>): Record<string, unknown> {
    const vencimento = this.dataIso(invoice.due_date) || this.dataIso(new Date());
    const desconto = parseFloat(invoice.early_payment_discount || 0);
    const face = desconto > 0 ? parseFloat(invoice.amount || invoice.total) : this.valorFatura(invoice);
    const body: Record<string, unknown> = {
      codigoBeneficiario: conta.codigoBeneficiario,
      tipoCobranca: conta.tipoCobranca,
      especieDocumento: ESPECIE,
      seuNumero: String(invoice.id),
      dataVencimento: vencimento,
      valor: this.dinheiro(face),
      pagador: this.pagador(invoice),
    };
    if (conta.finePercent > 0) {
      // multa tambem e number/double sem casas. fine_percent ja tem 2 casas; dinheiro() preserva essas 2.
      body.tipoMulta = TIPO_MULTA_PERCENTUAL;
      body.multa = this.dinheiro(conta.finePercent);
      if (conta.tipoCobranca === 'NORMAL') body.dataInicioMulta = this.somarDias(vencimento, 1);
    }
    if (conta.dailyInterestPercent > 0) {
      // OpenAPI cadastrarBoleto: juros e number/double, sem casas decimais.
      // Sem precisao documentada, o percentual diario vira mensal com 2 casas (0.033 -> 0.99).
      body.tipoJuros = TIPO_JUROS_PERCENTUAL;
      body.juros = this.dinheiro(conta.dailyInterestPercent * 30);
      body.tipoJurosPercentual = 'MENSAL';
      if (conta.tipoCobranca === 'NORMAL') body.dataInicioJuros = this.somarDias(vencimento, 1);
    }
    if (conta.tipoCobranca === 'HIBRIDO') {
      body.validadeAposVencimento = conta.qrValidadeDias;
    }
    if (desconto > 0) {
      body.tipoDesconto = TIPO_DESCONTO_VALOR;
      body.valorDesconto1 = this.dinheiro(desconto);
      body.dataDesconto1 = vencimento;
    }
    return body;
  }

  private pagador(invoice: Record<string, any>): Record<string, string> {
    const documento = String(invoice.client_document || '').replace(/\D/g, '');
    const tipoPessoa = documento.length === 11 ? 'PESSOA_FISICA' : documento.length === 14 ? 'PESSOA_JURIDICA' : '';
    if (!tipoPessoa) throw new BadRequestException('Documento do pagador deve ter 11 ou 14 digitos');
    const nome = this.semAcento(invoice.client_name, 40);
    if (!nome) throw new BadRequestException('Nome do pagador vazio');
    const numero = String(invoice.client_address_number || '').trim();
    const rua = this.semAcento(invoice.client_address, 40);
    const sufixo = numero ? ` ${numero}` : '';
    let endereco = `${rua}${sufixo}`.trim();
    if (endereco.length > 40) {
      endereco = `${rua.slice(0, Math.max(0, 40 - sufixo.length)).trim()}${sufixo}`.slice(0, 40).trim();
    }
    const cidade = this.semAcento(invoice.client_city, 40);
    const uf = String(invoice.client_state || '').toUpperCase().trim();
    const cep = String(invoice.client_zip || '').replace(/\D/g, '');
    const email = String(invoice.client_email || '').trim();
    const telefone = String(invoice.client_phone || '').replace(/\D/g, '');
    const pagador: Record<string, string> = { tipoPessoa, documento, nome };
    if (endereco) pagador.endereco = endereco;
    if (cidade) pagador.cidade = cidade;
    if (/^[A-Z]{2}$/.test(uf)) pagador.uf = uf;
    if (/^\d{8}$/.test(cep)) pagador.cep = cep;
    if (email.length <= 40 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) pagador.email = email;
    if (telefone.length === 10 || telefone.length === 11) pagador.telefone = telefone;
    return pagador;
  }

  private semAcento(valor: unknown, maximo: number): string {
    return String(valor || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maximo);
  }

  private exigirPendente(invoice: Record<string, any>): void {
    const status = String(invoice.status || '');
    if (status !== 'pending' && status !== 'overdue') {
      throw new BadRequestException('Fatura precisa estar pendente ou vencida para emitir boleto Sicredi');
    }
  }

  private exigirSeuNumero(invoice: Record<string, any>): void {
    if (String(invoice.id).length > 10) {
      throw new BadRequestException('seuNumero aceita no maximo 10 caracteres e o id da fatura excede esse limite');
    }
  }

  private boletoJaEmitido(invoice: Record<string, any>): SicrediBoletoEmitido | null {
    const charge = String(invoice.gateway_charge_id || '').trim();
    if (invoice.gateway !== 'sicredi' || !charge) return null;
    return {
      nossoNumero: charge,
      linhaDigitavel: this.texto(invoice.boleto_barcode) || '',
      codigoBarras: null,
      txid: null,
      qrCode: this.texto(invoice.pix_qrcode),
      qrCodeImage: this.texto(invoice.pix_qrcode_image),
      pdf: this.texto(invoice.boleto_pdf),
      valor: this.valorFatura(invoice).toFixed(2),
      recuperado: false,
    };
  }

  private async carregarFatura(slug: string, invoiceId: string): Promise<Record<string, any>> {
    const [invoice] = await this.dataSource.query(
      `
      SELECT
        i.id, i.status, i.amount, i.total, i.due_date, i.gateway, i.gateway_charge_id,
        i.payment_account_id, i.boleto_barcode, i.boleto_pdf, i.pix_qrcode, i.pix_qrcode_image,
        i.contract_id, ct.client_id,
        cl.name AS client_name, cl.cpf_cnpj AS client_document, cl.email AS client_email,
        cl.phone AS client_phone, cl.address_street AS client_address,
        cl.address_number AS client_address_number, cl.address_city AS client_city,
        cl.address_state AS client_state, cl.address_zip AS client_zip,
        sp.name AS plan_name, sp.early_payment_discount
      FROM \`provix_isp_${slug}\`.\`invoices\` i
      JOIN \`provix_isp_${slug}\`.\`contracts\` ct ON ct.id = i.contract_id
      JOIN \`provix_isp_${slug}\`.\`clients\` cl ON cl.id = ct.client_id
      JOIN \`provix_isp_${slug}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
      WHERE i.id = ?
      LIMIT 1
    `,
      [invoiceId],
    );
    if (!invoice) throw new BadRequestException('Fatura nao encontrada');
    return applyUnifiedPlanName(this.dataSource, slug, invoice);
  }

  private async carregarConta(slug: string, accountId: number): Promise<SicrediConta> {
    const id = Number(accountId);
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestException('Conta Sicredi invalida');
    const [row] = await this.dataSource.query(
      `
      SELECT
        id, sandbox, client_id, client_secret,
        sicredi_cooperativa, sicredi_posto, sicredi_codigo_beneficiario,
        sicredi_tipo_cobranca, qr_validade_apos_vencimento_dias,
        fine_percent, daily_interest_percent
      FROM \`provix_isp_${slug}\`.\`gateway_configs\`
      WHERE id = ? AND gateway = 'sicredi' AND active = 1 AND deleted_at IS NULL
      LIMIT 1
    `,
      [id],
    );
    if (!row) throw new BadRequestException('Conta Sicredi nao encontrada ou inativa');
    const cooperativa = this.codigoFixo(row.sicredi_cooperativa, 4, 'Cooperativa');
    const posto = this.codigoFixo(row.sicredi_posto, 2, 'Posto');
    const codigoBeneficiario = this.codigoFixo(row.sicredi_codigo_beneficiario, 5, 'Codigo do beneficiario');
    const tipoBruto = String(row.sicredi_tipo_cobranca || 'HIBRIDO').toUpperCase();
    if (tipoBruto !== 'HIBRIDO' && tipoBruto !== 'NORMAL') {
      throw new BadRequestException('Tipo de cobranca Sicredi invalido');
    }
    const validade = Number(row.qr_validade_apos_vencimento_dias ?? 30);
    return {
      id: Number(row.id),
      sandbox: Number(row.sandbox) === 1 ? 1 : 0,
      apiKey: this.descriptografar(row.client_id, 'x-api-key'),
      codigoAcesso: this.descriptografar(row.client_secret, 'Codigo de acesso'),
      cooperativa,
      posto,
      codigoBeneficiario,
      tipoCobranca: tipoBruto,
      qrValidadeDias: Number.isFinite(validade) ? validade : 30,
      finePercent: Number(row.fine_percent || 0),
      dailyInterestPercent: Number(row.daily_interest_percent || 0),
    };
  }

  private async cobranca(
    slug: string,
    conta: SicrediConta,
    method: string,
    path: string,
    opts: { body?: Record<string, unknown> | null; codigoBeneficiario?: boolean } = {},
    retried = false,
  ): Promise<SicrediHttpResult> {
    const token = await this.tokenValido(slug, conta);
    const headers: Record<string, string> = {
      'x-api-key': conta.apiKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      cooperativa: conta.cooperativa,
      posto: conta.posto,
    };
    if (opts.codigoBeneficiario) headers.codigoBeneficiario = conta.codigoBeneficiario;
    const res = await this.http(
      `${this.bases(conta).cobranca}${path}`,
      method,
      headers,
      opts.body === undefined ? null : JSON.stringify(opts.body),
    );
    if (res.status === 401 && !retried) {
      this.tokens.delete(this.chave(slug, conta.id));
      return this.cobranca(slug, conta, method, path, opts, true);
    }
    return res;
  }

  private async tokenValido(slug: string, conta: SicrediConta): Promise<string> {
    const chave = this.chave(slug, conta.id);
    const cache = this.tokens.get(chave);
    if (cache && cache.accessExpiresAt > Date.now()) return cache.accessToken;
    let pending = this.tokenInflight.get(chave);
    if (!pending) {
      pending = this.renovarToken(slug, conta, cache);
      this.tokenInflight.set(chave, pending);
      void pending.finally(() => {
        if (this.tokenInflight.get(chave) === pending) this.tokenInflight.delete(chave);
      }).catch(() => undefined);
    }
    const entry = await pending;
    return entry.accessToken;
  }

  private async renovarToken(
    slug: string,
    conta: SicrediConta,
    cache: SicrediTokenCache | undefined,
  ): Promise<SicrediTokenCache> {
    const chave = this.chave(slug, conta.id);
    if (cache && cache.refreshExpiresAt > Date.now() && cache.refreshToken) {
      try {
        const entry = await this.pedirToken(conta, {
          grant_type: 'refresh_token',
          refresh_token: cache.refreshToken,
        });
        this.tokens.set(chave, entry);
        return entry;
      } catch (err) {
        this.logger.warn(`Sicredi refresh falhou slug=${slug} conta=${conta.id} ${this.nomeErro(err)}`);
      }
    }
    const entry = await this.pedirToken(conta, {
      grant_type: 'password',
      username: `${conta.codigoBeneficiario}${conta.cooperativa}`,
      password: conta.codigoAcesso,
      scope: 'cobranca',
    });
    this.tokens.set(chave, entry);
    return entry;
  }

  private async pedirToken(conta: SicrediConta, campos: Record<string, string>): Promise<SicrediTokenCache> {
    const form = new URLSearchParams();
    for (const [nome, valor] of Object.entries(campos)) form.set(nome, valor);
    const res = await this.http(`${this.bases(conta).token}`, 'POST', {
      'x-api-key': conta.apiKey,
      context: 'COBRANCA',
      'Content-Type': 'application/x-www-form-urlencoded',
    }, form.toString());
    if (res.status < 200 || res.status >= 300) {
      throw new SicrediApiError(res.status, this.resumirCorpo(res));
    }
    const json = this.comoObjeto(res.json);
    const accessToken = this.texto(json.access_token);
    const refreshToken = this.texto(json.refresh_token);
    const expiresIn = Number(json.expires_in);
    const refreshExpiresIn = Number(json.refresh_expires_in);
    if (!accessToken || !Number.isFinite(expiresIn)) {
      throw new SicrediApiError(res.status, 'Resposta de token sem access_token ou expires_in');
    }
    const agora = Date.now();
    return {
      accessToken,
      accessExpiresAt: agora + expiresIn * 1000 - TOKEN_MARGIN_MS,
      refreshToken: refreshToken || '',
      refreshExpiresAt: Number.isFinite(refreshExpiresIn) ? agora + refreshExpiresIn * 1000 - TOKEN_MARGIN_MS : agora,
    };
  }

  private async http(url: string, method: string, headers: Record<string, string>, body: string | null): Promise<SicrediHttpResult> {
    try {
      const res = await fetch(url, {
        method,
        headers,
        body: body === null ? undefined : body,
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      });
      const buffer = Buffer.from(await res.arrayBuffer());
      const contentType = res.headers.get('content-type') || '';
      let json: unknown = null;
      if (contentType.includes('json') || buffer[0] === 0x7b || buffer[0] === 0x5b) {
        try {
          json = JSON.parse(buffer.toString('utf8'));
        } catch {
          json = null;
        }
      }
      return { status: res.status, contentType, json, buffer };
    } catch (err) {
      if (err instanceof SicrediNetworkError || err instanceof SicrediApiError) throw err;
      const nome = err instanceof Error ? err.name : '';
      if (nome === 'TimeoutError' || nome === 'AbortError') {
        throw new SicrediNetworkError('Sicredi nao respondeu dentro de 20s');
      }
      throw new SicrediNetworkError('Falha de rede ao contactar o Sicredi');
    }
  }

  private bases(conta: SicrediConta): { token: string; cobranca: string } {
    const base = conta.sandbox === 1
      ? 'https://api-parceiro.sicredi.com.br/sb'
      : 'https://api-parceiro.sicredi.com.br';
    return {
      token: `${base}/auth/openapi/token`,
      cobranca: `${base}/cobranca/boleto/v1`,
    };
  }

  private recusarWebhookSandbox(conta: SicrediConta): void {
    if (conta.sandbox === 1) {
      throw new BadRequestException('Webhook do Sicredi so existe em producao');
    }
  }

  private corpoContrato(conta: SicrediConta, url: string): Record<string, unknown> {
    return {
      cooperativa: conta.cooperativa,
      posto: conta.posto,
      codBeneficiario: conta.codigoBeneficiario,
      eventos: ['LIQUIDACAO'],
      url,
      urlStatus: 'ATIVO',
      contratoStatus: 'ATIVO',
    };
  }

  private normalizarContratos(json: unknown): SicrediContratoWebhook[] {
    const objeto = this.comoObjeto(json);
    const lista = Array.isArray(json)
      ? json
      : [objeto.items, objeto.contratos, objeto.content, objeto.data].find(Array.isArray) ||
        (objeto.idContrato || objeto.id ? [objeto] : []);
    return (lista as unknown[]).map((item) => {
      const row = this.comoObjeto(item);
      return {
        id: this.texto(row.idContrato) || this.texto(row.id) || '',
        url: this.texto(row.url) || '',
        urlStatus: this.texto(row.urlStatus),
        contratoStatus: this.texto(row.contratoStatus),
      };
    }).filter((row) => row.id || row.url);
  }

  private mensagemConexao(err: unknown): string {
    if (err instanceof SicrediApiError && err.bankStatus === 401) return 'Credenciais Sicredi invalidas';
    if (err instanceof SicrediNetworkError) return 'Nao foi possivel contactar o Sicredi';
    if (err instanceof SicrediApiError) return `Sicredi recusou a autenticacao (${err.bankStatus})`;
    if (err instanceof BadRequestException) {
      const resposta = err.getResponse();
      if (typeof resposta === 'string') return resposta;
      if (resposta && typeof resposta === 'object' && 'message' in resposta) {
        const texto = (resposta as { message: string | string[] }).message;
        return Array.isArray(texto) ? texto.join(' ') : String(texto);
      }
    }
    return 'Falha ao autenticar no Sicredi';
  }

  private falhaRecuperavel(err: unknown): boolean {
    if (err instanceof SicrediNetworkError) return true;
    return err instanceof SicrediApiError && err.bankStatus >= 500;
  }

  private recusarSeErro(res: SicrediHttpResult, ok: number[]): void {
    if (ok.includes(res.status)) return;
    throw new SicrediApiError(res.status, this.resumirCorpo(res));
  }

  private resumirCorpo(res: SicrediHttpResult): string {
    const json = this.comoObjeto(res.json);
    const mensagem = json.message || json.mensagem || json.error_description || json.error || json.detail || json.title;
    const texto = typeof mensagem === 'string' ? mensagem : res.json ? JSON.stringify(this.semSegredo(json)) : res.buffer.toString('utf8');
    return texto.replace(/access_token|refresh_token|x-api-key/gi, '[redigido]').slice(0, 300);
  }

  private semSegredo(json: Record<string, unknown>): Record<string, unknown> {
    const copia = { ...json };
    delete copia.access_token;
    delete copia.refresh_token;
    delete copia.password;
    return copia;
  }

  private async registrarTradicional(slug: string, invoice: Record<string, any>, nossoNumero: string): Promise<void> {
    try {
      await this.activityLogsService.log(slug, {
        clientId: invoice.client_id,
        contractId: invoice.contract_id,
        userName: 'Sicredi',
        relatedObject: `Fatura #${invoice.id}`,
        action: 'Sicredi registrou o boleto como tradicional, sem Pix',
      });
    } catch (err) {
      this.logger.warn(`Sicredi activity log falhou slug=${slug} invoice=${invoice.id} ${this.nomeErro(err)}`);
    }
  }

  private async qrImagem(emv: string): Promise<string> {
    return QRCode.toDataURL(emv, { errorCorrectionLevel: 'M', margin: 2, width: 256 });
  }

  private async safeSlug(slug: string): Promise<string> {
    const provider = await assertValidProviderSlug(this.dataSource, slug);
    return provider.slug;
  }

  private chave(slug: string, accountId: number): string {
    return `sicredi:${slug}:${accountId}`;
  }

  private codigoFixo(valor: unknown, tamanho: number, nome: string): string {
    const texto = String(valor ?? '').trim();
    if (!new RegExp(`^\\d{${tamanho}}$`).test(texto)) {
      throw new BadRequestException(`${nome} Sicredi deve ter ${tamanho} digitos, preservando zeros a esquerda`);
    }
    return texto;
  }

  private descriptografar(valor: unknown, nome: string): string {
    try {
      const texto = decrypt(String(valor || ''));
      if (!texto) throw new Error('vazio');
      return texto;
    } catch {
      throw new BadRequestException(`${nome} da conta Sicredi invalido. Grave a credencial novamente.`);
    }
  }

  private nossoNumeroValido(valor: string): string {
    const nn = String(valor || '').trim();
    if (!/^\d{9}$/.test(nn)) throw new BadRequestException('nossoNumero Sicredi deve ter 9 digitos');
    return nn;
  }

  private valorFatura(invoice: Record<string, any>): number {
    return this.dinheiro(parseFloat(invoice.total || invoice.amount || 0));
  }

  private dinheiro(valor: number): number {
    if (!Number.isFinite(valor)) return 0;
    return Math.round(valor * 100) / 100;
  }

  private dataIso(valor: Date | string): string {
    return toDateOnlyString(valor);
  }

  private somarDias(iso: string, dias: number): string {
    const [ano, mes, dia] = iso.split('-').map(Number);
    const data = new Date(Date.UTC(ano, mes - 1, dia + dias));
    return data.toISOString().slice(0, 10);
  }

  private formatarDia(dia: Date): string {
    const iso = toDateOnlyString(dia);
    const partes = iso.split('-');
    if (partes.length !== 3) throw new BadRequestException('Dia invalido para liquidados Sicredi');
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }

  private texto(valor: unknown): string | null {
    if (valor === undefined || valor === null) return null;
    const texto = String(valor).trim();
    return texto || null;
  }

  private numeroOuNulo(valor: unknown): number | null {
    if (valor === undefined || valor === null || valor === '') return null;
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : null;
  }

  private comoObjeto(valor: unknown): Record<string, any> {
    return valor && typeof valor === 'object' && !Array.isArray(valor) ? (valor as Record<string, any>) : {};
  }

  private nomeErro(err: unknown): string {
    return err instanceof Error ? err.name : 'erro';
  }

  private esperar(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async comSemaforo<T>(chave: string, fn: () => Promise<T>): Promise<T> {
    await this.ocuparSlot(chave);
    try {
      return await fn();
    } finally {
      this.liberarSlot(chave);
    }
  }

  private ocuparSlot(chave: string): Promise<void> {
    const usados = this.slots.get(chave) ?? 0;
    if (usados < CONCORRENCIA) {
      this.slots.set(chave, usados + 1);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const fila = this.waits.get(chave) ?? [];
      fila.push(() => resolve());
      this.waits.set(chave, fila);
    });
  }

  private liberarSlot(chave: string): void {
    const fila = this.waits.get(chave);
    const proximo = fila?.shift();
    if (fila && fila.length === 0) this.waits.delete(chave);
    if (proximo) {
      proximo();
      return;
    }
    const usados = this.slots.get(chave) ?? 1;
    if (usados <= 1) this.slots.delete(chave);
    else this.slots.set(chave, usados - 1);
  }
}
