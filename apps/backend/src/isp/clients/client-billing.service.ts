import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EfiService } from '../gateways/efi/efi.service';
import { AsaasService } from '../gateways/asaas/asaas.service';
import { SicoobService } from '../gateways/sicoob/sicoob.service';
import { LytexService } from '../gateways/lytex/lytex.service';
import { SicrediService } from '../gateways/sicredi/sicredi.service';
import { InternalBillingService } from '../gateways/internal/internal-billing.service';
import { HybridBoletoService } from '../gateways/internal/hybrid-boleto.service';
import { HybridBoletoPdfService } from '../gateways/internal/hybrid-boleto-pdf.service';
import { IspCompanyService } from '../company/isp-company.service';
import { ActivityLogsService } from './activity-logs/activity-logs.service';
import { ContractsService } from '../contracts/contracts.service';
import { PaymentPromisesService } from '../payment-promises/payment-promises.service';
import {
  assertPaymentAccountActive,
  assertSingleActiveAccountOrThrow,
  resolvePaymentAccount,
  ResolvedPaymentAccount,
} from '../gateways/gateway-billing.util';
import { InvoiceChargesService } from '../invoices/invoice-charges.service';
import { billingTodayString, toDateOnlyString } from '../invoices/invoice-late-charges.util';
import { CarneService } from '../financial/carne.service';
import { BoletoPdfResolver } from '../../common/storage/boleto-pdf-resolver';
import { UserCashboxService } from '../company-finance/user-cashbox.service';
import { NfcomService } from '../nfcom/nfcom.service';

@Injectable()
export class ClientBillingService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private efiService: EfiService,
    private asaasService: AsaasService,
    private sicoobService: SicoobService,
    private lytexService: LytexService,
    private sicrediService: SicrediService,
    private internalBillingService: InternalBillingService,
    private hybridBoletoService: HybridBoletoService,
    private hybridBoletoPdfService: HybridBoletoPdfService,
    private ispCompanyService: IspCompanyService,
    private activityLogsService: ActivityLogsService,
    private moduleRef: ModuleRef,
    private nfcomService: NfcomService,
    private invoiceChargesService: InvoiceChargesService,
    private carneService: CarneService,
    private userCashboxService: UserCashboxService,
    private boletoPdfResolver: BoletoPdfResolver,
  ) {}

  private assertFinancialRole(role?: string) {
    if (!role || !['admin', 'financial'].includes(role)) {
      throw new ForbiddenException('Apenas financeiro ou admin podem executar esta acao');
    }
  }

  async findAll(slug: string, clientId: string, contractId?: string) {
    await this.invoiceChargesService.refreshForClient(slug, clientId, contractId);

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
        DATE_FORMAT(i.due_date, '%Y-%m-%d') AS due_date,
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
        i.gateway_paid_at,
        i.cancelled_at,
        i.cancelled_by,
        i.cancellation_reason,
        sp.name AS plan_name,
        ct.gateway AS contract_gateway,
        ct.pppoe_username,
        ct.status AS contract_status
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE ct.client_id = ? ${whereContract}
      ORDER BY i.due_date ASC, i.id ASC
    `,
      params,
    );
  }

  async findOne(slug: string, clientId: string, invoiceId: string) {
    const [invoice] = await this.dataSource.query(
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
        DATE_FORMAT(i.due_date, '%Y-%m-%d') AS due_date,
        i.status,
        i.gateway,
        i.payment_method,
        i.gateway_charge_id,
        i.pix_qrcode,
        i.pix_qrcode_image,
        i.boleto_barcode,
        i.boleto_link,
        i.boleto_pdf,
        i.payment_account_id,
        sp.name AS plan_name,
        ct.gateway AS contract_gateway
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE ct.client_id = ? AND i.id = ?
      LIMIT 1
    `,
      [clientId, invoiceId],
    );
    if (!invoice) throw new NotFoundException('Titulo nao encontrado');
    const invoiceGateway = String(invoice.gateway || '').toLowerCase();
    if (invoiceGateway === 'lytex') {
      try {
        const pdf = await this.lytexService.ensureBoletoPdf(slug, invoice.id);
        if (pdf) invoice.boleto_pdf = pdf;
      } catch {
        /* PDF opcional: o link da Lytex continua disponivel */
      }
    }
    if (invoiceGateway === 'sicredi' && !String(invoice.boleto_pdf || '').trim() && invoice.payment_account_id) {
      try {
        const pdf = await this.sicrediService.obterPdf(
          slug,
          String(invoice.id),
          Number(invoice.payment_account_id),
        );
        if (pdf) invoice.boleto_pdf = pdf;
      } catch {
        /* PDF Sicredi pode ser buscado de novo */
      }
    }
    if (invoiceGateway === 'lytex' || invoiceGateway === 'efi' || invoiceGateway === 'sicoob') {
      try {
        const pix =
          invoiceGateway === 'efi'
            ? await this.efiService.ensureBoletoPix(slug, invoice.id)
            : invoiceGateway === 'sicoob'
              ? await this.sicoobService.ensureBoletoPix(slug, invoice.id)
              : await this.lytexService.ensureBoletoPix(slug, invoice.id);
        if (pix.pix_qrcode) invoice.pix_qrcode = pix.pix_qrcode;
        if (pix.pix_qrcode_image) invoice.pix_qrcode_image = pix.pix_qrcode_image;
      } catch {
        /* PIX opcional: boleto/PDF continua disponivel */
      }
    }
    await this.boletoPdfResolver.prepararCopia(slug, invoice.id, invoice.boleto_pdf);
    invoice.boleto_pdf = await this.boletoPdfResolver.origem(slug, invoice.id, invoice.boleto_pdf);
    return invoice;
  }

  private async resolveAccountForInvoice(
    slug: string,
    invoiceId: string | number,
    requested?: string,
  ): Promise<ResolvedPaymentAccount> {
    const [row] = await this.dataSource.query(
      `
      SELECT ct.payment_account_id, ct.gateway AS contract_gateway
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      WHERE i.id = ?
      LIMIT 1
    `,
      [invoiceId],
    );

    if (!row) throw new NotFoundException('Titulo nao encontrado');

    let gatewayType = String(row.contract_gateway || '').trim() || undefined;
    const req = String(requested || '').trim();
    const allowed = ['efi', 'asaas', 'internal', 'sicoob', 'lytex', 'sicredi'];
    if (!gatewayType && allowed.includes(req)) {
      gatewayType = req;
    }

    const resolved = await resolvePaymentAccount(
      this.dataSource,
      slug,
      row.payment_account_id,
      gatewayType,
    );

    await assertSingleActiveAccountOrThrow(
      this.dataSource,
      slug,
      resolved.gateway,
      row.payment_account_id,
    );
    await assertPaymentAccountActive(this.dataSource, slug, resolved.accountId);

    return resolved;
  }

  private async dispatchChargeGeneration(
    slug: string,
    invoiceId: string,
    resolved: ResolvedPaymentAccount,
    method: 'pix' | 'boleto',
  ) {
    await this.invoiceChargesService.refreshInvoice(slug, invoiceId);

    const accountId = resolved.accountId;
    if (resolved.gateway === 'internal') {
      if (method !== 'pix') {
        throw new BadRequestException('Cobranca Interna suporta apenas PIX');
      }
      return this.internalBillingService.generatePix(slug, invoiceId, undefined, accountId);
    }
    if (resolved.gateway === 'asaas') {
      return method === 'pix'
        ? this.asaasService.generatePix(slug, invoiceId, accountId)
        : this.asaasService.generateBoleto(slug, invoiceId, accountId);
    }
    if (resolved.gateway === 'efi') {
      return method === 'pix'
        ? this.efiService.generatePix(slug, invoiceId, accountId)
        : this.efiService.generateBoleto(slug, invoiceId, accountId);
    }
    if (resolved.gateway === 'sicoob') {
      return method === 'pix'
        ? this.sicoobService.generatePix(slug, invoiceId, accountId)
        : this.sicoobService.generateBoleto(slug, invoiceId, accountId);
    }
    if (resolved.gateway === 'lytex') {
      return method === 'pix'
        ? this.lytexService.generatePix(slug, invoiceId, accountId)
        : this.lytexService.generateBoleto(slug, invoiceId, accountId);
    }
    if (resolved.gateway === 'sicredi') {
      if (method === 'pix') await this.registrarPixAvulsoSicredi(slug, invoiceId);
      return this.sicrediService.emitirBoleto(slug, invoiceId, accountId);
    }
    throw new BadRequestException('Gateway invalido');
  }

  async generatePix(slug: string, invoiceId: string, gateway: 'efi' | 'asaas' | 'internal' | 'sicoob' | 'lytex' | 'sicredi') {
    const resolved = await this.resolveAccountForInvoice(slug, invoiceId, gateway);
    return this.dispatchChargeGeneration(slug, invoiceId, resolved, 'pix');
  }

  async generateBoleto(
    slug: string,
    invoiceId: string,
    gateway: 'efi' | 'asaas' | 'internal' | 'sicoob' | 'lytex' | 'sicredi',
    userRole?: string,
  ) {
    this.assertFinancialRole(userRole);
    const resolved = await this.resolveAccountForInvoice(slug, invoiceId, gateway);
    if (resolved.gateway === 'efi') {
      const [invoice] = await this.dataSource.query(
        `
        SELECT
          i.id, i.contract_id, i.due_date, i.amount, i.total, i.payment_account_id,
          i.gateway, i.gateway_charge_id, i.pix_qrcode, i.boleto_barcode, i.boleto_pdf
        FROM \`provix_isp_${slug}\`.invoices i
        WHERE i.id = ?
        LIMIT 1
      `,
        [invoiceId],
      );
      if (!invoice) throw new NotFoundException('Titulo nao encontrado');
      if (this.hasCobrancaGerada(invoice)) {
        return { message: 'Cobranca Efi ja gerada neste titulo', invoice_id: invoice.id };
      }
      const siblings = await this.dataSource.query(
        `
        SELECT id, contract_id, due_date, amount, total, payment_account_id
        FROM \`provix_isp_${slug}\`.invoices
        WHERE contract_id = ?
          AND status IN ('pending', 'overdue', 'open')
          AND gateway = 'efi'
          AND (gateway_charge_id IS NULL OR gateway_charge_id = '')
          AND (boleto_pdf IS NULL OR boleto_pdf = '')
          AND (pix_qrcode IS NULL OR pix_qrcode = '')
        ORDER BY due_date ASC, id ASC
      `,
        [invoice.contract_id],
      );
      if (siblings.length >= 2) {
        await this.carneService.emitEfiCarnetOnExistingInvoices(slug, siblings);
        return {
          message: `Carne Efi gerado com ${siblings.length} parcelas`,
          invoice_ids: siblings.map((row: { id: number }) => row.id),
        };
      }
    }
    return this.dispatchChargeGeneration(slug, invoiceId, resolved, 'boleto');
  }

  private moneyAmount(raw: number | string | undefined): number | null {
    if (raw == null || raw === '') return null;
    const normalized = String(raw).trim().replace(/\s/g, '');
    const value = Number(
      normalized.includes(',') ? normalized.replace(/\./g, '').replace(',', '.') : normalized,
    );
    if (!Number.isFinite(value)) return null;
    return Math.round(value * 100) / 100;
  }

  private parseManualPaySplit(
    method: string,
    paidTotal: number,
    cashRaw?: number | string,
    otherMethodRaw?: string,
    otherRaw?: number | string,
  ): { cashAmount: number; otherMethod: string; otherAmount: number } | null {
    const informed =
      (cashRaw != null && String(cashRaw) !== '') ||
      (otherMethodRaw != null && String(otherMethodRaw).trim() !== '') ||
      (otherRaw != null && String(otherRaw) !== '');
    if (!informed) return null;
    if (method !== 'dinheiro') {
      throw new BadRequestException('Pagamento fracionado so vale para Dinheiro/Loja');
    }
    const cashAmount = this.moneyAmount(cashRaw);
    const otherAmount = this.moneyAmount(otherRaw);
    const otherMethod = String(otherMethodRaw || '').trim().toLowerCase();
    if (cashAmount == null || cashAmount <= 0 || otherAmount == null || otherAmount <= 0) {
      throw new BadRequestException('Informe os dois valores do pagamento fracionado');
    }
    if (!['pix', 'cartao', 'boleto'].includes(otherMethod)) {
      throw new BadRequestException('Selecione a outra forma: pix, cartao ou boleto');
    }
    const expected = Math.round(Number(paidTotal) * 100);
    const got = Math.round(cashAmount * 100) + Math.round(otherAmount * 100);
    if (got !== expected) {
      throw new BadRequestException(
        'A soma do pagamento fracionado precisa fechar o total do titulo, com juros quando eles forem cobrados',
      );
    }
    return { cashAmount, otherMethod, otherAmount };
  }

  async manualPay(
    slug: string,
    invoiceId: string,
    paidAt?: string,
    userRole?: string,
    userId?: string,
    ipAddress?: string,
    paymentMethod?: string,
    removeInterest = false,
    splitCashAmount?: number | string,
    splitOtherMethod?: string,
    splitOtherAmount?: number | string,
  ) {
    this.assertFinancialRole(userRole);

    const allowedMethods = ['pix', 'dinheiro', 'cartao', 'boleto'] as const;
    const method = String(paymentMethod || '')
      .trim()
      .toLowerCase();
    if (!allowedMethods.includes(method as (typeof allowedMethods)[number])) {
      throw new BadRequestException(
        'Informe a forma de pagamento: pix, dinheiro, cartao ou boleto',
      );
    }

    const methodLabels: Record<string, string> = {
      pix: 'PIX',
      dinheiro: 'Dinheiro/Loja',
      cartao: 'Cartao',
      boleto: 'Boleto',
    };

    await this.invoiceChargesService.refreshInvoice(slug, invoiceId);

    const [invoice] = await this.dataSource.query(
      `
      SELECT i.id, i.status, i.contract_id, i.amount, i.discount, i.fine, i.interest, i.total,
             ct.client_id, cl.name AS client_name
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = ct.client_id
      WHERE i.id = ?
    `,
      [invoiceId],
    );
    if (!invoice) throw new BadRequestException('Fatura nao encontrada');
    if (invoice.status === 'paid') throw new BadRequestException('Fatura ja paga');

    const amount = Number(invoice.amount);
    const discount = Number(invoice.discount || 0);
    let fine = Number(invoice.fine || 0);
    let interest = Number(invoice.interest || 0);
    let paidTotal = Number(invoice.total);
    if (removeInterest) {
      fine = 0;
      interest = 0;
      paidTotal = +(amount - discount).toFixed(2);
    }

    const split = this.parseManualPaySplit(
      method,
      paidTotal,
      splitCashAmount,
      splitOtherMethod,
      splitOtherAmount,
    );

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

    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `
        UPDATE \`provix_isp_${slug}\`.invoices SET
          status = 'paid',
          paid_at = ?,
          paid_by = ?,
          paid_by_id = ?,
          payment_method = ?,
          fine = ?,
          interest = ?,
          total = ?,
          updated_at = NOW()
        WHERE id = ?
      `,
        [paidValue, userName, userId || null, method, fine, interest, paidTotal, invoiceId],
      );

      if (split) {
        await manager.query(
          `
          INSERT INTO \`provix_isp_${slug}\`.invoice_manual_payment_parts
            (invoice_id, payment_method, amount)
          VALUES (?, 'dinheiro', ?), (?, ?, ?)
          `,
          [invoiceId, split.cashAmount, invoiceId, split.otherMethod, split.otherAmount],
        );
      }
    });

    const cashboxParts = split
      ? [
          { amount: split.cashAmount, paymentMethod: 'dinheiro' },
          { amount: split.otherAmount, paymentMethod: split.otherMethod },
        ]
      : [{ amount: paidTotal, paymentMethod: method }];
    for (const part of cashboxParts) {
      try {
        const partLabel = methodLabels[part.paymentMethod] || part.paymentMethod;
        await this.userCashboxService.registerManualPay(slug, {
          userId: userId || 0,
          userName,
          invoiceId,
          clientId: invoice.client_id,
          clientName: invoice.client_name,
          amount: part.amount,
          paymentMethod: part.paymentMethod,
          description: `Baixa manual fatura #${invoiceId} — ${invoice.client_name} — ${partLabel}`,
        });
      } catch {
        /* caixa do operador nao bloqueia a baixa — valor ja entrou no caixa da empresa */
      }
    }

    const jurosLabel = removeInterest
      ? ' com juros removidos'
      : Number(invoice.interest || 0) + Number(invoice.fine || 0) > 0
        ? ' com juros'
        : '';
    const splitLabel = split
      ? ` fracionada (${methodLabels.dinheiro} ${split.cashAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} + ${methodLabels[split.otherMethod] || split.otherMethod} ${split.otherAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})`
      : ` (${methodLabels[method] || method})`;
    await this.activityLogsService.log(slug, {
      clientId: invoice.client_id,
      contractId: invoice.contract_id,
      application: 'provix',
      userId,
      userName,
      relatedObject: `Fatura #${invoiceId.slice(0, 8)}`,
      action: `Baixa manual${splitLabel}${jurosLabel} realizada por ${userName} — Fatura #${invoiceId.slice(0, 8)}`,
      ipAddress,
    });

    try {
      const promises = this.moduleRef.get(PaymentPromisesService, { strict: false });
      await promises.fulfillByInvoice(slug, invoiceId);
    } catch {
      /* promessa opcional */
    }

    let contractReleased = false;
    let mikrotikWarning: string | undefined;
    try {
      const contracts = this.moduleRef.get(ContractsService, { strict: false });
      const unlock = await contracts.reactivateIfNoOverdueDebt(slug, invoice.contract_id, {
        userId,
        userName,
        ipAddress,
        action: `Contrato reativado apos baixa manual da fatura #${String(invoiceId).slice(0, 8)}`,
      });
      contractReleased = unlock.released;
      mikrotikWarning = unlock.mikrotikWarning;
    } catch (e: any) {
      mikrotikWarning = e?.message;
    }

    return {
      message: contractReleased
        ? 'Baixa realizada com sucesso — contrato desbloqueado'
        : 'Baixa realizada com sucesso',
      paid_by: userName,
      payment_method: method,
      contract_released: contractReleased,
      mikrotikWarning,
    };
  }

  async generateHybridBoleto(slug: string, invoiceId: string) {
    await this.invoiceChargesService.refreshInvoice(slug, invoiceId);
    return this.hybridBoletoService.generate(slug, invoiceId);
  }

  async generateHybridBoletoPdf(slug: string, invoiceId: string) {
    await this.invoiceChargesService.refreshInvoice(slug, invoiceId);
    return this.hybridBoletoPdfService.generatePdf(slug, invoiceId);
  }

  /**
   * PDF da API publica: boleto ja emitido no portador da fatura.
   * So a cobranca interna monta o boleto hibrido. Nao emite titulo novo.
   */
  async downloadPublicBoletoPdf(
    slug: string,
    invoiceId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const [invoice] = await this.dataSource.query(
      `
      SELECT
        i.id, i.gateway, i.payment_account_id, i.boleto_pdf, i.boleto_link,
        ct.gateway AS contract_gateway
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      WHERE i.id = ?
      LIMIT 1
    `,
      [invoiceId],
    );
    if (!invoice) throw new NotFoundException('Fatura nao encontrada');

    const gateway = String(invoice.gateway || invoice.contract_gateway || '').toLowerCase();
    let source = await this.fonteBoletoOficial(slug, invoice);

    if (!this.temPdfUtil(source) && gateway === 'sicoob') {
      source = await this.sicoobService.recuperarPdfBoletoEmitido(slug, invoiceId);
    } else if (!this.temPdfUtil(source) && gateway === 'lytex') {
      source = await this.lytexService.ensureBoletoPdf(slug, invoiceId);
    } else if (!this.temPdfUtil(source) && gateway === 'sicredi' && invoice.payment_account_id) {
      try {
        source = await this.sicrediService.obterPdf(
          slug,
          String(invoiceId),
          Number(invoice.payment_account_id),
        );
      } catch {
        source = source || null;
      }
    }

    if (this.temPdfUtil(source)) {
      const buffer = await this.bytesDoBoleto(String(source));
      return { buffer, filename: `boleto-${invoiceId}.pdf` };
    }

    if (!gateway || gateway === 'internal') {
      return this.generateHybridBoletoPdf(slug, invoiceId);
    }

    throw new BadRequestException('PDF do boleto nao disponivel para esta fatura');
  }

  private async fonteBoletoOficial(
    slug: string,
    invoice: { id: number | string; boleto_pdf?: string | null; boleto_link?: string | null },
  ): Promise<string | null> {
    const coluna = invoice.boleto_pdf == null ? '' : String(invoice.boleto_pdf);
    await this.boletoPdfResolver.prepararCopia(slug, invoice.id, coluna);
    const pdf = await this.boletoPdfResolver.origem(slug, invoice.id, coluna);
    const texto = String(pdf || '').trim();
    if (texto) return texto;
    const link = String(invoice.boleto_link || '').trim();
    return /^https?:\/\//i.test(link) ? link : null;
  }

  private temPdfUtil(source: string | null | undefined): boolean {
    return Boolean(String(source || '').trim());
  }

  private urlsPdfBoleto(source: string): string[] {
    const raw = String(source || '').trim();
    const urls: string[] = [];
    const push = (value: string) => {
      if (value && !urls.includes(value)) urls.push(value);
    };
    try {
      const parsed = new URL(raw);
      const host = parsed.hostname.toLowerCase();
      const path = parsed.pathname.replace(/\/+$/, '');
      if (host === 'download.sejaefi.com.br' || host === 'download.gerencianet.com.br') {
        const withoutV1 = path.replace(/^\/v1(?=\/)/, '');
        const withPdf = withoutV1.toLowerCase().endsWith('.pdf') ? withoutV1 : `${withoutV1}.pdf`;
        push(`https://download.sejaefi.com.br${withPdf}`);
      }
      if (host === 'visualizacao.gerencianet.com.br' || host === 'visualizacao.sejaefi.com.br') {
        const parts = path.split('/').filter(Boolean);
        const emissao = parts.indexOf('emissao');
        if (emissao >= 0 && parts[emissao + 1] && parts[emissao + 2]) {
          const carnet = parts[emissao + 1];
          const middle = parts[emissao + 2].replace(/^A4CL-/i, '');
          const charge = parts[emissao + 3];
          push(
            charge
              ? `https://download.sejaefi.com.br/${carnet}/${middle}/${charge}.pdf`
              : `https://download.sejaefi.com.br/${carnet}/${middle}.pdf`,
          );
        }
      }
    } catch {
      /* URL invalida */
    }
    push(raw);
    return urls;
  }

  private async bytesDoBoleto(source: string): Promise<Buffer> {
    const raw = String(source || '').trim();
    if (/^https?:\/\//i.test(raw)) {
      let ultimo = 'download falhou';
      for (const url of this.urlsPdfBoleto(raw)) {
        try {
          const res = await fetch(url, {
            redirect: 'follow',
            signal: AbortSignal.timeout(20000),
            headers: {
              Accept: 'application/pdf,*/*',
              'User-Agent': 'Provix-ISP/boleto-pdf',
            },
          });
          if (!res.ok) {
            ultimo = `HTTP ${res.status}`;
            continue;
          }
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.subarray(0, 5).toString() === '%PDF-') return buf;
          ultimo = 'resposta sem PDF';
        } catch (err) {
          ultimo = err instanceof Error ? err.message : 'download falhou';
        }
      }
      throw new BadRequestException(`Nao foi possivel baixar o PDF do boleto (${ultimo})`);
    }

    const b64 = raw.startsWith('data:') ? raw.slice(raw.indexOf(',') + 1) : raw;
    const buf = Buffer.from(b64.replace(/\s+/g, ''), 'base64');
    if (buf.subarray(0, 5).toString() !== '%PDF-') {
      throw new BadRequestException('PDF do boleto em formato invalido');
    }
    return buf;
  }

  async getReceiptData(slug: string, invoiceId: string) {
    const [data] = await this.dataSource.query(
      `
      SELECT
        i.id              AS invoice_id,
        i.total           AS amount,
        DATE_FORMAT(i.due_date, '%Y-%m-%d') AS due_date,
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

  private async resolveUserName(slug: string, userId?: string): Promise<string> {
    if (!userId) return 'Sistema';
    const [user] = await this.dataSource.query(
      `SELECT name FROM \`provix_isp_${slug}\`.isp_users WHERE id = ? LIMIT 1`,
      [userId],
    );
    return user?.name || 'Sistema';
  }

  private hasCobrancaGerada(invoice: Record<string, any>): boolean {
    return Boolean(
      invoice.gateway_charge_id ||
        invoice.pix_qrcode ||
        invoice.boleto_barcode ||
        invoice.boleto_pdf,
    );
  }

  private async registrarPixAvulsoSicredi(slug: string, invoiceId: string): Promise<void> {
    const [invoice] = await this.dataSource.query(
      `
      SELECT i.id, i.contract_id, ct.client_id
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      WHERE i.id = ?
      LIMIT 1
    `,
      [invoiceId],
    );
    if (!invoice) return;
    try {
      await this.activityLogsService.log(slug, {
        clientId: invoice.client_id,
        contractId: invoice.contract_id,
        userName: 'Sicredi',
        relatedObject: `Fatura #${invoice.id}`,
        action: 'Pedido de PIX em conta Sicredi: a API de Cobranca nao emite Pix avulso. Foi gerado o boleto, que no modo HIBRIDO ja inclui o QR Pix.',
      });
    } catch {
      /* o boleto segue mesmo se o historico falhar */
    }
  }

  private async cancelarBoletoSicredi(slug: string, invoice: Record<string, any>): Promise<string | null> {
    const chargeId = String(invoice.gateway_charge_id || '').trim();
    if (!chargeId) return null;
    const accountId = Number(invoice.payment_account_id);
    const falha = 'Nao foi possivel baixar o boleto no Sicredi; a fatura continua ativa. Tente novamente.';
    if (!Number.isInteger(accountId) || accountId <= 0) {
      await this.logTentativaSicredi(slug, invoice, 'Tentativa de baixa Sicredi sem conta portadora');
      return falha;
    }
    try {
      const baixa = await this.sicrediService.baixarBoleto(slug, accountId, chargeId);
      if (baixa.statusComando !== 'MOVIMENTO_ENVIADO') {
        await this.logTentativaSicredi(slug, invoice, 'Tentativa de baixa Sicredi sem confirmacao de envio');
        return falha;
      }
      await this.logTentativaSicredi(
        slug,
        invoice,
        `Baixa enviada ao Sicredi (processamento assincrono) — transactionId ${baixa.transactionId || '-'}`,
      );
      return null;
    } catch (err) {
      await this.logTentativaSicredi(
        slug,
        invoice,
        `Tentativa de baixa Sicredi falhou (${err instanceof Error ? err.name : 'erro'})`,
      );
      return falha;
    }
  }

  private async logTentativaSicredi(slug: string, invoice: Record<string, any>, action: string): Promise<void> {
    try {
      await this.activityLogsService.log(slug, {
        clientId: invoice.client_id,
        contractId: invoice.contract_id,
        userName: 'Sicredi',
        relatedObject: `Titulo #${invoice.id}`,
        action,
      });
    } catch {
      /* a resposta ao operador nao depende do historico */
    }
  }

  private async cancelGatewayCharge(
    slug: string,
    invoice: Record<string, any>,
  ): Promise<string | null> {
    if (!this.hasCobrancaGerada(invoice)) return null;

    const gateway = String(invoice.gateway || '').toLowerCase();
    try {
      if (gateway === 'sicoob') {
        await this.sicoobService.cancelarTituloGateway(slug, invoice);
        return null;
      }
      if (gateway === 'sicredi') {
        return this.cancelarBoletoSicredi(slug, invoice);
      }
      if (gateway === 'efi') {
        await this.efiService.cancelarTituloGateway(slug, invoice);
        return null;
      }
      if (gateway === 'lytex') {
        const chargeId = String(invoice.gateway_charge_id || '').trim();
        if (!chargeId) {
          return 'Lytex: titulo sem identificador da cobranca. Cancele o boleto no painel da Lytex.';
        }
        const accountId =
          invoice.payment_account_id != null && Number(invoice.payment_account_id) > 0
            ? Number(invoice.payment_account_id)
            : undefined;
        try {
          await this.lytexService.cancelarFatura(slug, chargeId, accountId);
        } catch (err: any) {
          const msg = String(err?.message || err || '');
          if (/j[aá] cancel|already cancel|cancelad/i.test(msg)) return null;
          throw err;
        }
        return null;
      }
      return `Portador ${gateway || 'desconhecido'}: cancelamento no gateway ainda nao integrado`;
    } catch (err: any) {
      return err?.message || 'Erro ao cancelar cobranca no gateway';
    }
  }

  async cancelTitulo(
    slug: string,
    invoiceId: string | number,
    reason: string,
    userRole?: string,
    userId?: string,
    ipAddress?: string,
  ) {
    this.assertFinancialRole(userRole);

    const trimmedReason = String(reason || '').trim();
    if (!trimmedReason) {
      throw new BadRequestException('Informe o motivo do cancelamento');
    }

    const [invoice] = await this.dataSource.query(
      `
      SELECT
        i.id,
        i.status,
        i.contract_id,
        i.gateway,
        i.gateway_charge_id,
        i.payment_account_id,
        i.payment_method,
        i.pix_qrcode,
        i.boleto_barcode,
        i.boleto_pdf,
        i.total,
        ct.client_id
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      WHERE i.id = ?
    `,
      [invoiceId],
    );

    if (!invoice) throw new NotFoundException('Titulo nao encontrado');
    if (invoice.status === 'paid') {
      throw new BadRequestException('Titulos pagos nao podem ser cancelados');
    }
    const userName = await this.resolveUserName(slug, userId);

    if (invoice.status === 'cancelled') {
      const gateway = String(invoice.gateway || '').toLowerCase();
      const chargeId = String(invoice.gateway_charge_id || '').trim();
      if (gateway === 'lytex' && chargeId) {
        const gatewayWarning = await this.cancelGatewayCharge(slug, invoice);
        if (gatewayWarning) throw new BadRequestException(gatewayWarning);
        await this.activityLogsService.log(slug, {
          clientId: invoice.client_id,
          contractId: invoice.contract_id,
          application: 'provix',
          userId,
          userName,
          relatedObject: `Titulo #${String(invoiceId).slice(0, 8)}`,
          action: `Cobranca Lytex cancelada — ref. ${chargeId} — titulo ja estava cancelado no Provix`,
          ipAddress,
        });
        return {
          message: 'Cobranca cancelada na Lytex',
          gateway_warning: null,
        };
      }
      throw new BadRequestException('Titulo ja esta cancelado');
    }

    const nfcomAviso = await this.nfcomService.cancelarNotasAutorizadasDaFatura(
      slug,
      Number(invoiceId),
      trimmedReason,
    );

    const gatewayWarning = await this.cancelGatewayCharge(slug, invoice);
    if (String(invoice.gateway || '').toLowerCase() === 'lytex' && gatewayWarning) {
      throw new BadRequestException(gatewayWarning);
    }
    if (String(invoice.gateway || '').toLowerCase() === 'sicredi' && gatewayWarning) {
      throw new BadRequestException(gatewayWarning);
    }

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        status = 'cancelled',
        cancelled_at = NOW(),
        cancelled_by = ?,
        cancelled_by_id = ?,
        cancellation_reason = ?,
        updated_at = NOW()
      WHERE id = ?
    `,
      [userName, userId || null, trimmedReason.slice(0, 500), invoiceId],
    );

    await this.nfcomService.excluirNotasNaoAutorizadasDaFatura(slug, Number(invoiceId));

    const portador = invoice.gateway ? String(invoice.gateway).toUpperCase() : 'LOCAL';
    const ref = invoice.gateway_charge_id ? ` — ref. ${invoice.gateway_charge_id}` : '';
    const aviso = [nfcomAviso, gatewayWarning].filter(Boolean).join(' — ') || null;
    const gatewayNote = aviso ? ` — Aviso: ${aviso}` : '';

    await this.activityLogsService.log(slug, {
      clientId: invoice.client_id,
      contractId: invoice.contract_id,
      application: 'provix',
      userId,
      userName,
      relatedObject: `Titulo #${String(invoiceId).slice(0, 8)}`,
      action: `Titulo cancelado — Portador ${portador}${ref} — Motivo: ${trimmedReason}${gatewayNote}`,
      ipAddress,
    });

    return {
      message: 'Titulo cancelado com sucesso',
      gateway_warning: aviso,
    };
  }

  /**
   * Desfaz cancelamento local do titulo (volta para pending/overdue).
   * Nao recria cobranca no gateway — operador deve gerar boleto novamente se necessario.
   */
  async uncancelTitulo(
    slug: string,
    invoiceId: string | number,
    userRole?: string,
    userId?: string,
    ipAddress?: string,
  ) {
    this.assertFinancialRole(userRole);

    const [invoice] = await this.dataSource.query(
      `
      SELECT
        i.id,
        i.status,
        i.contract_id,
        i.reference_month,
        i.due_date,
        i.gateway,
        i.gateway_charge_id,
        i.cancellation_reason,
        i.agreement_invoice_id,
        ct.client_id
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      WHERE i.id = ?
    `,
      [invoiceId],
    );

    if (!invoice) throw new NotFoundException('Titulo nao encontrado');
    if (invoice.status !== 'cancelled') {
      throw new BadRequestException('Apenas titulos cancelados podem ter o cancelamento desfeito');
    }

    if (invoice.agreement_invoice_id) {
      const [agreement] = await this.dataSource.query(
        `SELECT id, status FROM \`provix_isp_${slug}\`.invoices WHERE id = ? LIMIT 1`,
        [invoice.agreement_invoice_id],
      );
      if (agreement && agreement.status !== 'cancelled') {
        throw new BadRequestException(
          `Este titulo foi substituido pelo acordo #${agreement.id}. Cancele o acordo antes de desfazer.`,
        );
      }
    }

    if (invoice.reference_month) {
      const [dup] = await this.dataSource.query(
        `
        SELECT id FROM \`provix_isp_${slug}\`.invoices
        WHERE contract_id = ?
          AND reference_month = ?
          AND status != 'cancelled'
          AND id != ?
        LIMIT 1
      `,
        [invoice.contract_id, invoice.reference_month, invoiceId],
      );
      if (dup) {
        throw new BadRequestException(
          `Ja existe o titulo #${dup.id} ativo para o mesmo mes de referencia. Cancele ou exclua o outro antes de desfazer.`,
        );
      }
    }

    const today = billingTodayString();
    const dueRaw = invoice.due_date ? toDateOnlyString(invoice.due_date) : today;
    const nextStatus = dueRaw && dueRaw < today ? 'overdue' : 'pending';

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        status = ?,
        cancelled_at = NULL,
        cancelled_by = NULL,
        cancelled_by_id = NULL,
        cancellation_reason = NULL,
        updated_at = NOW()
      WHERE id = ?
    `,
      [nextStatus, invoiceId],
    );

    const userName = await this.resolveUserName(slug, userId);
    const prevReason = invoice.cancellation_reason
      ? ` (motivo anterior: ${invoice.cancellation_reason})`
      : '';

    await this.activityLogsService.log(slug, {
      clientId: invoice.client_id,
      contractId: invoice.contract_id,
      application: 'provix',
      userId,
      userName,
      relatedObject: `Titulo #${String(invoiceId).slice(0, 8)}`,
      action: `Cancelamento desfeito — titulo voltou como ${nextStatus === 'overdue' ? 'vencido' : 'pendente'}${prevReason}`,
      ipAddress,
    });

    return {
      message:
        nextStatus === 'overdue'
          ? 'Cancelamento desfeito. Titulo restaurado como vencido.'
          : 'Cancelamento desfeito. Titulo restaurado como pendente.',
      status: nextStatus,
      gateway_note: invoice.gateway_charge_id
        ? 'Se a cobranca foi cancelada no portador, gere o boleto novamente.'
        : null,
    };
  }

  async deleteInvoice(slug: string, invoiceId: string | number, userRole?: string) {
    this.assertFinancialRole(userRole);

    const [invoice] = await this.dataSource.query(
      `
      SELECT
        id,
        status,
        gateway_charge_id,
        pix_qrcode,
        boleto_barcode,
        boleto_pdf
      FROM \`provix_isp_${slug}\`.invoices
      WHERE id = ?
    `,
      [invoiceId],
    );

    if (!invoice) throw new NotFoundException('Titulo nao encontrado');

    if (invoice.status === 'paid') {
      throw new BadRequestException('Titulos pagos nao podem ser excluidos');
    }

    if (this.hasCobrancaGerada(invoice)) {
      throw new BadRequestException(
        'Titulo com cobranca gerada deve ser cancelado (nao excluido). Use Cancelar Titulo.',
      );
    }

    await this.dataSource.query(
      `DELETE FROM \`provix_isp_${slug}\`.invoices WHERE id = ?`,
      [invoiceId],
    );

    return { message: 'Titulo excluido com sucesso' };
  }
}
