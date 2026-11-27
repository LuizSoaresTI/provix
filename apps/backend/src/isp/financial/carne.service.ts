import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InternalBillingService } from '../gateways/internal/internal-billing.service';
import { SicoobService } from '../gateways/sicoob/sicoob.service';
import { EfiService } from '../gateways/efi/efi.service';
import { AsaasService } from '../gateways/asaas/asaas.service';
import { LytexService } from '../gateways/lytex/lytex.service';
import { SicrediService } from '../gateways/sicredi/sicredi.service';
import { IspCompanyService } from '../company/isp-company.service';
import {
  assertPaymentAccountActive,
  assertSingleActiveAccountOrThrow,
  resolvePaymentAccount,
  ResolvedPaymentAccount,
} from '../gateways/gateway-billing.util';
import { getUnifiedBillingGroup, resolveUnifiedPlanLabel } from '../contracts/unified-billing.util';
import { billingTodayString, toDateOnlyString } from '../invoices/invoice-late-charges.util';

export type CarneParcela = {
  numero: number;
  due_date: string;
  amount: number;
  is_proportional: boolean;
};

@Injectable()
export class CarneService {
  private readonly logger = new Logger(CarneService.name);
  private readonly carneLocks = new Set<string>();

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private internalBillingService: InternalBillingService,
    private sicoobService: SicoobService,
    private efiService: EfiService,
    private asaasService: AsaasService,
    private lytexService: LytexService,
    private sicrediService: SicrediService,
    private ispCompanyService: IspCompanyService,
  ) {}

  private buildDueDate(year: number, month: number, dueDay: number): Date {
    const lastDay = new Date(year, month + 1, 0).getDate();
    const day = Math.min(Math.max(dueDay, 1), lastDay);
    return new Date(year, month, day);
  }

  /**
   * Avanca meses civis sem estourar fevereiro (31/01 + 1 mes = 28/02, nao 03/03).
   * Em meses de 31 dias volta para o dia 31; em meses de 30 fica no dia 30.
   */
  addDueMonths(from: Date, monthsToAdd: number, dueDay: number): Date {
    const totalMonths = from.getFullYear() * 12 + from.getMonth() + monthsToAdd;
    const year = Math.floor(totalMonths / 12);
    const month = totalMonths % 12;
    return this.buildDueDate(year, month, dueDay);
  }

  private formatDateISO(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private referenceMonth(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  private formatReferenceMonthLabel(ref: string) {
    if (!ref || !ref.includes('-')) return ref;
    const [y, m] = ref.split('-');
    return `${m}/${y}`;
  }

  private async resolveCarneFineConfig(slug: string, paymentAccountId: number | null) {
    const config = await this.internalBillingService.resolveInternalConfig(
      slug,
      paymentAccountId != null ? Number(paymentAccountId) : null,
    );
    if (!config) {
      return { fine_percent: undefined as number | undefined, daily_interest_percent: undefined as number | undefined };
    }
    return {
      fine_percent: parseFloat(String(config.fine_percent)) || 2,
      daily_interest_percent: parseFloat(String(config.daily_interest_percent)) || 0.033,
    };
  }

  calculateProportional(
    activationDate: Date,
    dueDay: number,
    monthlyAmount: number,
    prorateAfterDueDay = false,
  ): { firstDueDate: Date; firstAmount: number; isProportional: boolean } {
    const activationDay = activationDate.getDate();
    const activationMonth = activationDate.getMonth();
    const activationYear = activationDate.getFullYear();

    const daysInMonth = new Date(activationYear, activationMonth + 1, 0).getDate();
    const effectiveDueDay = Math.min(dueDay, daysInMonth);

    let firstDueDate: Date;
    let firstAmount: number;
    let isProportional = false;

    const daysUntilDue = effectiveDueDay - activationDay;
    const activatedAfterDue = activationDay > effectiveDueDay;

    if (activatedAfterDue && prorateAfterDueDay) {
      const daysUntilNextDue = daysInMonth - activationDay + effectiveDueDay;
      const proportional = (monthlyAmount / daysInMonth) * daysUntilNextDue;
      firstDueDate = this.buildDueDate(activationYear, activationMonth + 1, dueDay);
      if (proportional < 5) {
        firstAmount = monthlyAmount;
      } else {
        firstAmount = Math.round(proportional * 100) / 100;
        isProportional = true;
      }
      return { firstDueDate, firstAmount, isProportional };
    }

    const skipProportional =
      activationDay === effectiveDueDay ||
      activatedAfterDue ||
      daysUntilDue <= 5;

    if (skipProportional) {
      firstDueDate = this.buildDueDate(activationYear, activationMonth + 1, dueDay);
      firstAmount = monthlyAmount;
    } else {
      const proportional = (monthlyAmount / daysInMonth) * daysUntilDue;

      if (proportional < 5) {
        firstDueDate = this.buildDueDate(activationYear, activationMonth + 1, dueDay);
        firstAmount = monthlyAmount;
      } else {
        firstDueDate = this.buildDueDate(activationYear, activationMonth, dueDay);
        firstAmount = Math.round(proportional * 100) / 100;
        isProportional = true;
      }
    }

    return { firstDueDate, firstAmount, isProportional };
  }

  private dateAtNoon(ymd: string): Date {
    const [year, month, day] = ymd.split('-').map(Number);
    return new Date(year, month - 1, day, 12, 0, 0);
  }

  /** Ultimo vencimento ja ocorrido antes de hoje. Ativacao depois dele ainda nao fechou um ciclo. */
  private lastDueYmd(todayYmd: string, dueDay: number): string {
    const [year, month, day] = todayYmd.split('-').map(Number);
    const thisMonthDue = this.buildDueDate(year, month - 1, dueDay);
    if (day > thisMonthDue.getDate()) return this.formatDateISO(thisMonthDue);
    return this.formatDateISO(this.buildDueDate(year, month - 2, dueDay));
  }

  private startedAfterLastDue(startYmd: string, todayYmd: string, dueDay: number): boolean {
    if (!startYmd || !todayYmd || startYmd > todayYmd) return false;
    return startYmd > this.lastDueYmd(todayYmd, dueDay);
  }

  private async getContractData(slug: string, contractId: number) {
    const [contract] = await this.dataSource.query(
      `
      SELECT
        ct.id, ct.client_id, ct.due_day, ct.start_date, ct.gateway, ct.payment_account_id, ct.pppoe_username,
        sp.price AS monthly_amount, sp.name AS plan_name,
        cl.name AS client_name, cl.cpf_cnpj AS client_document,
        cl.email AS client_email, cl.phone AS client_phone, cl.whatsapp AS client_whatsapp,
        cl.address_street AS client_address,
        cl.address_number AS client_number,
        cl.address_complement AS client_complement,
        cl.address_neighborhood AS client_neighborhood,
        cl.address_city AS client_city,
        cl.address_state AS client_state,
        cl.address_zip AS client_zip
      FROM \`provix_isp_${slug}\`.contracts ct
      JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = ct.client_id
      WHERE ct.id = ?
    `,
      [contractId],
    );

    if (!contract) throw new BadRequestException('Contrato nao encontrado');

    const group = await getUnifiedBillingGroup(this.dataSource, slug, contractId);
    if (group?.isChild) {
      throw new BadRequestException(
        `Este contrato esta na cobranca unificada do contrato #${group.parentId}. Gere o carne no contrato principal.`,
      );
    }
    if (group?.isParent) {
      contract.monthly_amount = group.totalContractPrice;
      contract.plan_name = group.boletoMessage;
      contract.unified_parent = true;
    }

    return contract;
  }

  private buildParcelas(
    firstDueDate: Date,
    firstAmount: number,
    isProportional: boolean,
    monthlyAmount: number,
    months: number,
    dueDay: number,
  ): CarneParcela[] {
    const parcelas: CarneParcela[] = [];

    parcelas.push({
      numero: 1,
      due_date: this.formatDateISO(firstDueDate),
      amount: firstAmount,
      is_proportional: isProportional,
    });

    for (let i = 1; i < months; i++) {
      const dueDate = this.addDueMonths(firstDueDate, i, dueDay);
      parcelas.push({
        numero: i + 1,
        due_date: this.formatDateISO(dueDate),
        amount: monthlyAmount,
        is_proportional: false,
      });
    }

    return parcelas;
  }

  private async resolveContractAccount(
    slug: string,
    contract: { payment_account_id?: number | null; gateway?: string | null },
  ): Promise<ResolvedPaymentAccount> {
    const resolved = await resolvePaymentAccount(
      this.dataSource,
      slug,
      contract.payment_account_id,
      contract.gateway,
    );
    await assertSingleActiveAccountOrThrow(
      this.dataSource,
      slug,
      resolved.gateway,
      contract.payment_account_id,
    );
    await assertPaymentAccountActive(this.dataSource, slug, resolved.accountId);
    return resolved;
  }

  private async generateCarneCharge(
    slug: string,
    invoiceId: number,
    account: ResolvedPaymentAccount,
    amount: number,
  ): Promise<void> {
    const id = String(invoiceId);
    const accountId = account.accountId;
    if (account.gateway === 'sicoob') {
      await this.sicoobService.generateBoleto(slug, id, accountId);
      return;
    }
    if (account.gateway === 'efi') {
      await this.efiService.generateBoleto(slug, id, accountId);
      return;
    }
    if (account.gateway === 'asaas') {
      await this.asaasService.generateBoleto(slug, id, accountId);
      return;
    }
    if (account.gateway === 'lytex') {
      await this.lytexService.generateBoleto(slug, id, accountId);
      return;
    }
    if (account.gateway === 'sicredi') {
      await this.sicrediService.emitirBoleto(slug, id, accountId);
      return;
    }
    await this.internalBillingService.generatePix(slug, id, amount, accountId);
  }

  private isSicoobSisbrRefusal(message: string): boolean {
    const msg = String(message || '').toUpperCase();
    return (
      msg.includes('[5001]') ||
      msg.includes('[0004]') ||
      msg.includes('NAO FOI POSSIVEL REALIZAR OPERACAO') ||
      msg.includes('NÃO FOI POSSÍVEL REALIZAR OPERAÇÃO') ||
      msg.includes('ERRO INTERNO DO SERVIDOR')
    );
  }

  /** Timeout ou inclusao sem confirmacao. O titulo fica em aberto: o nosso numero pode ja existir no Sisbr. */
  private isSicoobSlowResponse(message: string): boolean {
    const msg = String(message || '').toLowerCase();
    return msg.includes('demorou demais') || msg.includes('nao confirmou a emissao');
  }

  private chargeErrorMessage(error: unknown): string {
    if (error instanceof BadRequestException) {
      const res = error.getResponse();
      if (typeof res === 'string') return res;
      if (res && typeof res === 'object' && 'message' in res) {
        const msg = (res as { message: string | string[] }).message;
        return Array.isArray(msg) ? msg.join(' ') : String(msg);
      }
    }
    if (error instanceof Error) return error.message;
    return String(error);
  }

  async previewCarne(
    slug: string,
    contractId: number,
    months: number,
    activationDate?: Date,
  ) {
    const contract = await this.getContractData(slug, contractId);
    const resolved = await resolvePaymentAccount(
      this.dataSource,
      slug,
      contract.payment_account_id,
      contract.gateway,
    );

    if (resolved.gateway === 'internal') {
      const config = await this.internalBillingService.getConfigById(slug, resolved.accountId).catch(
        () => null,
      );
      if (!config) {
        const legacy = await this.internalBillingService.getConfig(slug);
        if (!legacy) {
          throw new BadRequestException('Cobranca Interna nao configurada para este provedor');
        }
      }
    }

    const todayYmd = activationDate ? this.formatDateISO(activationDate) : billingTodayString();
    const today = activationDate || this.dateAtNoon(todayYmd);
    const dueDay = contract.due_day || 10;
    const monthlyAmount = parseFloat(contract.monthly_amount);

    if (!monthlyAmount || monthlyAmount <= 0) {
      throw new BadRequestException('Valor do plano invalido');
    }

    const safeMonths = Math.min(Math.max(months || 6, 1), 24);
    const startYmd = toDateOnlyString(contract.start_date || '');
    const prorateAfterDueDay =
      !activationDate && this.startedAfterLastDue(startYmd, todayYmd, dueDay);
    const activationBasis = prorateAfterDueDay ? this.dateAtNoon(startYmd) : today;

    const { firstDueDate, firstAmount, isProportional } = this.calculateProportional(
      activationBasis,
      dueDay,
      monthlyAmount,
      prorateAfterDueDay,
    );

    const parcelas = this.buildParcelas(
      firstDueDate,
      firstAmount,
      isProportional,
      monthlyAmount,
      safeMonths,
      dueDay,
    );

    const totalValue = parcelas.reduce((s, p) => s + p.amount, 0);
    const lastDueDate = parcelas[parcelas.length - 1]?.due_date;

    return {
      contract_id: contractId,
      client_id: contract.client_id,
      client_name: contract.client_name,
      client_document: contract.client_document,
      client_address: contract.client_address,
      client_number: contract.client_number,
      client_complement: contract.client_complement,
      client_neighborhood: contract.client_neighborhood,
      client_city: contract.client_city,
      client_state: contract.client_state,
      client_zip: contract.client_zip,
      plan_name: contract.plan_name,
      monthly_amount: monthlyAmount,
      due_day: dueDay,
      months: safeMonths,
      parcelas,
      total_value: Math.round(totalValue * 100) / 100,
      is_proportional: isProportional,
      first_due_date: this.formatDateISO(firstDueDate),
      last_due_date: lastDueDate,
      activation_date: this.formatDateISO(activationBasis),
    };
  }

  private buildProviderAddress(company: {
    boleto_address?: string | null;
    street?: string | null;
    number?: string | null;
    neighborhood?: string | null;
    city?: string | null;
    state?: string | null;
    zip_code?: string | null;
  }): string {
    if (company.boleto_address) return String(company.boleto_address).trim();
    const line = [
      [company.street, company.number].filter(Boolean).join(', '),
      company.neighborhood,
      company.city && company.state
        ? `${company.city} - ${company.state}`
        : company.city || company.state,
      company.zip_code ? `CEP ${company.zip_code}` : '',
    ]
      .map((part) => String(part || '').trim())
      .filter(Boolean);
    return line.join(' · ');
  }

  private async buildCoverData(slug: string, preview: Awaited<ReturnType<CarneService['previewCarne']>>) {
    const company = await this.ispCompanyService.getSettings(slug);
    return {
      ...preview,
      provider_name: company.company_name,
      provider_trade_name: company.trade_name,
      provider_cnpj: company.cnpj,
      provider_phone: company.phone,
      provider_email: company.email,
      provider_website: company.website,
      provider_address: this.buildProviderAddress(company),
      provider_logo: company.logo_print_url || company.logo_url,
    };
  }

  private async listEmptyEfiInvoices(slug: string, contractId: number) {
    return this.dataSource.query(
      `
      SELECT id, due_date, amount, total, reference_month
      FROM \`provix_isp_${slug}\`.invoices
      WHERE contract_id = ?
        AND status IN ('pending', 'overdue')
        AND gateway = 'efi'
        AND (gateway_charge_id IS NULL OR gateway_charge_id = '')
        AND (boleto_pdf IS NULL OR boleto_pdf = '')
      ORDER BY due_date ASC, id ASC
    `,
      [contractId],
    );
  }

  private pickEmptyInvoicesForEfiCarne(
    existing: Array<{ id: number; due_date: string | Date; amount: number; total: number }>,
    parcelas: CarneParcela[],
  ) {
    if (!existing.length) return [];
    const byDue = new Map<string, (typeof existing)[number]>();
    for (const row of existing) {
      const key = this.formatDueDate(row.due_date);
      if (!byDue.has(key)) byDue.set(key, row);
    }
    const matched = parcelas
      .map((p) => byDue.get(p.due_date))
      .filter((row): row is (typeof existing)[number] => Boolean(row));
    if (matched.length === parcelas.length) return matched;
    if (existing.length === parcelas.length) return existing;
    if (existing.length > 0 && existing.length <= 24) return existing;
    return existing.slice(0, parcelas.length);
  }

  private async applyEfiCarnetCharge(
    slug: string,
    invoiceId: number,
    accountId: number,
    charge: {
      charge_id: string;
      barcode?: string;
      url?: string;
      pdf?: string | null;
      pix_qrcode?: string | null;
      pix_qrcode_image?: string | null;
    },
  ) {
    await this.dataSource.query(
      `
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
    `,
      [
        accountId,
        charge.charge_id,
        charge.barcode || null,
        charge.url || null,
        charge.pdf || null,
        charge.pix_qrcode || null,
        charge.pix_qrcode_image || null,
        invoiceId,
      ],
    );
  }

  private invoiceHasPrintCharge(inv: {
    boleto_pdf?: string;
    pix_qrcode?: string;
    gateway_charge_id?: string;
    boleto_link?: string;
    boleto_barcode?: string;
  }) {
    return Boolean(
      String(inv.boleto_pdf || '').trim() ||
        String(inv.pix_qrcode || '').trim() ||
        String(inv.gateway_charge_id || '').trim() ||
        String(inv.boleto_link || '').trim() ||
        String(inv.boleto_barcode || '').trim(),
    );
  }

  private invoiceHasPrintableMedia(inv: { boleto_pdf?: string; pix_qrcode?: string }) {
    return Boolean(String(inv.boleto_pdf || '').trim() || String(inv.pix_qrcode || '').trim());
  }

  private async hydrateLytexPrintPdfs(
    slug: string,
    invoices: Array<{
      id: number;
      gateway?: string;
      boleto_pdf?: string | null;
      pix_qrcode?: string | null;
      pix_qrcode_image?: string | null;
    }>,
  ) {
    for (const inv of invoices) {
      if (String(inv.gateway || '').toLowerCase() !== 'lytex') continue;
      try {
        const pdf = await this.lytexService.ensureBoletoPdf(slug, inv.id);
        if (pdf) inv.boleto_pdf = pdf;
        if (!String(inv.pix_qrcode || '').trim()) {
          const pix = await this.lytexService.ensureBoletoPix(slug, inv.id);
          if (pix.pix_qrcode) inv.pix_qrcode = pix.pix_qrcode;
          if (pix.pix_qrcode_image) inv.pix_qrcode_image = pix.pix_qrcode_image;
        }
      } catch (err: any) {
        this.logger.warn(
          `Carne: midia Lytex nao hidratada fatura=#${inv.id}: ${err?.message || err}`,
        );
      }
    }
  }

  private async hydrateSicrediPrintPdfs(
    slug: string,
    invoices: Array<{ id: number; gateway?: string; boleto_pdf?: string | null }>,
  ) {
    for (const inv of invoices) {
      if (String(inv.gateway || '').toLowerCase() !== 'sicredi') continue;
      if (String(inv.boleto_pdf || '').trim()) continue;
      try {
        const [row] = await this.dataSource.query(
          `
          SELECT payment_account_id, boleto_barcode
          FROM \`provix_isp_${slug}\`.invoices
          WHERE id = ?
          LIMIT 1
        `,
          [inv.id],
        );
        const linha = String(row?.boleto_barcode || '').replace(/\D/g, '');
        if (!row?.payment_account_id || linha.length !== 47) continue;
        const pdf = await this.sicrediService.obterPdf(slug, String(inv.id), Number(row.payment_account_id));
        if (pdf) inv.boleto_pdf = pdf;
      } catch (err) {
        this.logger.warn(`Carne: PDF Sicredi nao hidratado fatura=#${inv.id} ${err instanceof Error ? err.name : 'erro'}`);
      }
    }
  }

  async emitEfiCarnetOnExistingInvoices(
    slug: string,
    invoices: Array<{
      id: number;
      contract_id: number;
      due_date: string | Date;
      amount?: number;
      total?: number;
      payment_account_id?: number | null;
    }>,
  ) {
    if (!invoices.length) return;

    const byContract = new Map<number, typeof invoices>();
    for (const inv of invoices) {
      const cid = Number(inv.contract_id);
      const list = byContract.get(cid) || [];
      list.push(inv);
      byContract.set(cid, list);
    }

    for (const [contractId, group] of byContract) {
      const contract = await this.getContractData(slug, contractId);
      const account = await this.resolveContractAccount(slug, contract);
      if (account.gateway !== 'efi') {
        throw new BadRequestException(
          `Titulo(s) sem cobranca no contrato ${contractId} nao sao Efi. Gere o boleto antes de imprimir.`,
        );
      }

      const sorted = [...group].sort((a, b) => {
        const da = this.formatDueDate(a.due_date);
        const db = this.formatDueDate(b.due_date);
        if (da !== db) return da.localeCompare(db);
        return Number(a.id) - Number(b.id);
      });
      const amounts = sorted.map((row) => parseFloat(String(row.total ?? row.amount)) || 0);
      const allEqual = amounts.every((value) => Math.abs(value - amounts[0]) < 0.01);
      if (!allEqual) {
        for (const row of sorted) {
          await this.efiService.generateBoleto(slug, String(row.id), account.accountId);
        }
        continue;
      }
      const carneAmount = amounts[0];

      const carnet = await this.efiService.generateCarnet(slug, {
        accountId: account.accountId,
        expireAt: this.formatDueDate(sorted[0].due_date),
        repeats: sorted.length,
        amount: carneAmount,
        planName: contract.plan_name,
        contractId,
        client: {
          name: contract.client_name,
          document: contract.client_document,
          email: contract.client_email,
          phone: contract.client_phone,
          whatsapp: contract.client_whatsapp,
          address: contract.client_address,
          number: contract.client_number,
          complement: contract.client_complement,
          neighborhood: contract.client_neighborhood,
          city: contract.client_city,
          state: contract.client_state,
          zip: contract.client_zip,
        },
      });

      if (carnet.charges.length !== sorted.length) {
        throw new BadRequestException(
          `Carne Efi gerado com ${carnet.charges.length} parcelas, esperado ${sorted.length}`,
        );
      }

      for (let i = 0; i < carnet.charges.length; i++) {
        await this.applyEfiCarnetCharge(
          slug,
          Number(sorted[i].id),
          account.accountId,
          carnet.charges[i],
        );
      }
    }
  }

  private async generateEfiNativeCarne(
    slug: string,
    contractId: number,
    preview: Awaited<ReturnType<CarneService['previewCarne']>>,
    contract: Awaited<ReturnType<CarneService['getContractData']>>,
    account: ResolvedPaymentAccount,
  ) {
    const existing = await this.listEmptyEfiInvoices(slug, contractId);
    const reuse = this.pickEmptyInvoicesForEfiCarne(existing, preview.parcelas);
    const rows =
      reuse.length > 0
        ? reuse.map((row, idx) => ({
            id: Number(row.id),
            due_date: this.formatDueDate(row.due_date),
            amount: parseFloat(String(row.total ?? row.amount)),
            reference_month:
              String((row as { reference_month?: string }).reference_month || '') ||
              this.referenceMonth(new Date(this.formatDueDate(row.due_date) + 'T12:00:00')),
            preview: preview.parcelas[idx] || preview.parcelas[preview.parcelas.length - 1],
          }))
        : preview.parcelas.map((parcela) => ({
            id: 0,
            due_date: parcela.due_date,
            amount: parcela.amount,
            reference_month: this.referenceMonth(new Date(parcela.due_date + 'T12:00:00')),
            preview: parcela,
          }));

    const amounts = rows.map((row) => Math.round(row.amount * 100) / 100);
    const allEqual = amounts.every((value) => Math.abs(value - amounts[0]) < 0.01);
    if (!allEqual) {
      return this.generateEfiMixedCarne(slug, contractId, preview, contract, account, rows);
    }
    const carneAmount = amounts[0];
    const expireAt = rows[0].due_date;
    const repeats = rows.length;

    const carnet = await this.efiService.generateCarnet(slug, {
      accountId: account.accountId,
      expireAt,
      repeats,
      amount: carneAmount,
      planName: contract.plan_name,
      contractId,
      client: {
        name: contract.client_name,
        document: contract.client_document,
        email: contract.client_email,
        phone: contract.client_phone,
        whatsapp: contract.client_whatsapp,
        address: contract.client_address,
        number: contract.client_number,
        complement: contract.client_complement,
        neighborhood: contract.client_neighborhood,
        city: contract.client_city,
        state: contract.client_state,
        zip: contract.client_zip,
      },
    });

    if (carnet.charges.length !== rows.length) {
      throw new BadRequestException(
        `Carne Efi gerado com ${carnet.charges.length} parcelas, esperado ${rows.length}`,
      );
    }

    const invoiceIds: number[] = [];
    for (let i = 0; i < carnet.charges.length; i++) {
      const charge = carnet.charges[i];
      const row = rows[i];
      const dueDate = charge.expire_at || row.due_date;
      const amount = Math.round((charge.value / 100) * 100) / 100;
      let invoiceId = row.id;

      if (!invoiceId) {
        const result = await this.dataSource.query(
          `
          INSERT INTO \`provix_isp_${slug}\`.invoices
            (contract_id, client_id, reference_month, amount, discount, fine, interest,
             total, status, due_date, gateway, payment_account_id, payment_method)
          VALUES (?, ?, ?, ?, 0, 0, 0, ?, 'pending', ?, 'efi', ?, 'boleto')
        `,
          [
            contractId,
            contract.client_id,
            this.referenceMonth(new Date(dueDate + 'T12:00:00')),
            amount,
            amount,
            dueDate,
            account.accountId,
          ],
        );
        invoiceId = result.insertId;
      }

      await this.applyEfiCarnetCharge(slug, invoiceId, account.accountId, charge);
      invoiceIds.push(invoiceId);
    }

    const cover = await this.buildCoverData(slug, preview);
    const parcelasComPix = [];
    for (let i = 0; i < invoiceIds.length; i++) {
      const invoiceId = invoiceIds[i];
      const parcela = rows[i].preview;
      const dueDate = new Date((carnet.charges[i].expire_at || parcela.due_date) + 'T12:00:00');
      const [inv] = await this.dataSource.query(
        `SELECT pix_qrcode, pix_qrcode_image, boleto_pdf, boleto_barcode
         FROM \`provix_isp_${slug}\`.invoices WHERE id = ?`,
        [invoiceId],
      );
      parcelasComPix.push({
        ...parcela,
        numero: i + 1,
        invoice_id: invoiceId,
        pix_qrcode: inv?.pix_qrcode,
        pix_qrcode_image: inv?.pix_qrcode_image,
        boleto_pdf: inv?.boleto_pdf,
        boleto_barcode: inv?.boleto_barcode,
        description: `Mensalidade referente a ${this.formatReferenceMonthLabel(this.referenceMonth(dueDate))}`,
      });
    }

    const fineConfig = await this.resolveCarneFineConfig(slug, account.accountId);

    return {
      message: `Carne Efi gerado — ${repeats} parcelas (carnê ${carnet.carnet_id})`,
      invoice_ids: invoiceIds,
      carnet_id: carnet.carnet_id,
      total_value: preview.total_value,
      is_proportional: preview.is_proportional,
      cover: {
        ...cover,
        fine_percent: fineConfig.fine_percent,
        daily_interest_percent: fineConfig.daily_interest_percent,
      },
      parcelas: parcelasComPix,
    };
  }

  private async ensureEfiInvoice(
    slug: string,
    contractId: number,
    clientId: number,
    accountId: number,
    row: { id: number; due_date: string; amount: number },
  ): Promise<number> {
    const amount = Math.round(row.amount * 100) / 100;
    if (row.id) {
      await this.dataSource.query(
        `
        UPDATE \`provix_isp_${slug}\`.invoices SET
          amount = ?,
          total = ?,
          due_date = ?,
          gateway = 'efi',
          payment_account_id = ?,
          payment_method = 'boleto',
          updated_at = NOW()
        WHERE id = ?
          AND status IN ('pending', 'overdue')
          AND (gateway_charge_id IS NULL OR gateway_charge_id = '')
      `,
        [amount, amount, row.due_date, accountId, row.id],
      );
      return row.id;
    }

    const result = await this.dataSource.query(
      `
      INSERT INTO \`provix_isp_${slug}\`.invoices
        (contract_id, client_id, reference_month, amount, discount, fine, interest,
         total, status, due_date, gateway, payment_account_id, payment_method)
      VALUES (?, ?, ?, ?, 0, 0, 0, ?, 'pending', ?, 'efi', ?, 'boleto')
    `,
      [
        contractId,
        clientId,
        this.referenceMonth(new Date(row.due_date + 'T12:00:00')),
        amount,
        amount,
        row.due_date,
        accountId,
      ],
    );
    return result.insertId;
  }

  /**
   * Carnê nativo da Efí aceita um único valor. A primeira parcela proporcional
   * sai como boleto avulso; as demais, iguais, seguem no carnê.
   */
  private async generateEfiMixedCarne(
    slug: string,
    contractId: number,
    preview: Awaited<ReturnType<CarneService['previewCarne']>>,
    contract: Awaited<ReturnType<CarneService['getContractData']>>,
    account: ResolvedPaymentAccount,
    rows: Array<{
      id: number;
      due_date: string;
      amount: number;
      reference_month: string;
      preview: CarneParcela;
    }>,
  ) {
    const normalized = rows.map((row) => ({
      ...row,
      amount: Math.round(Number(row.amount) * 100) / 100,
    }));
    const tailAmount = normalized[normalized.length - 1].amount;
    const splitAt = normalized.findIndex((row) => Math.abs(row.amount - tailAmount) < 0.01);
    const head = splitAt > 0 ? normalized.slice(0, splitAt) : normalized;
    const tail = splitAt > 0 ? normalized.slice(splitAt) : [];
    const tailUniform =
      tail.length >= 2 && tail.every((row) => Math.abs(row.amount - tailAmount) < 0.01);
    const singleRows = tailUniform ? head : normalized;
    const carnetRows = tailUniform ? tail : [];

    const invoiceIds: number[] = [];
    const issued: Array<{ row: (typeof normalized)[number]; invoiceId: number; dueDate: string }> = [];

    for (const row of singleRows) {
      const open = row.id
        ? null
        : await this.findOpenInvoiceByDueDate(slug, contractId, row.due_date);
      if (open?.gateway_charge_id) {
        invoiceIds.push(open.id);
        issued.push({ row, invoiceId: open.id, dueDate: row.due_date });
        continue;
      }
      const invoiceId = await this.ensureEfiInvoice(
        slug,
        contractId,
        contract.client_id,
        account.accountId,
        open ? { ...row, id: open.id } : row,
      );
      await this.efiService.generateBoleto(slug, String(invoiceId), account.accountId);
      invoiceIds.push(invoiceId);
      issued.push({ row, invoiceId, dueDate: row.due_date });
    }

    let carnetId: number | null = null;
    if (carnetRows.length) {
      const carnet = await this.efiService.generateCarnet(slug, {
        accountId: account.accountId,
        expireAt: carnetRows[0].due_date,
        repeats: carnetRows.length,
        amount: tailAmount,
        planName: contract.plan_name,
        contractId,
        client: {
          name: contract.client_name,
          document: contract.client_document,
          email: contract.client_email,
          phone: contract.client_phone,
          whatsapp: contract.client_whatsapp,
          address: contract.client_address,
          number: contract.client_number,
          complement: contract.client_complement,
          neighborhood: contract.client_neighborhood,
          city: contract.client_city,
          state: contract.client_state,
          zip: contract.client_zip,
        },
      });
      if (carnet.charges.length !== carnetRows.length) {
        throw new BadRequestException(
          `Carne Efi gerado com ${carnet.charges.length} parcelas, esperado ${carnetRows.length}`,
        );
      }
      carnetId = carnet.carnet_id;
      for (let i = 0; i < carnet.charges.length; i++) {
        const charge = carnet.charges[i];
        const row = carnetRows[i];
        const dueDate = charge.expire_at || row.due_date;
        const amount = Math.round((charge.value / 100) * 100) / 100;
        let invoiceId = row.id;
        if (!invoiceId) {
          const result = await this.dataSource.query(
            `
            INSERT INTO \`provix_isp_${slug}\`.invoices
              (contract_id, client_id, reference_month, amount, discount, fine, interest,
               total, status, due_date, gateway, payment_account_id, payment_method)
            VALUES (?, ?, ?, ?, 0, 0, 0, ?, 'pending', ?, 'efi', ?, 'boleto')
          `,
            [
              contractId,
              contract.client_id,
              this.referenceMonth(new Date(dueDate + 'T12:00:00')),
              amount,
              amount,
              dueDate,
              account.accountId,
            ],
          );
          invoiceId = result.insertId;
        }
        await this.applyEfiCarnetCharge(slug, invoiceId, account.accountId, charge);
        invoiceIds.push(invoiceId);
        issued.push({ row, invoiceId, dueDate });
      }
    }

    const cover = await this.buildCoverData(slug, preview);
    const parcelasComPix = [];
    for (let i = 0; i < issued.length; i++) {
      const item = issued[i];
      const dueDate = new Date(item.dueDate + 'T12:00:00');
      const [inv] = await this.dataSource.query(
        `SELECT pix_qrcode, pix_qrcode_image, boleto_pdf, boleto_barcode
         FROM \`provix_isp_${slug}\`.invoices WHERE id = ?`,
        [item.invoiceId],
      );
      parcelasComPix.push({
        ...item.row.preview,
        numero: i + 1,
        invoice_id: item.invoiceId,
        pix_qrcode: inv?.pix_qrcode,
        pix_qrcode_image: inv?.pix_qrcode_image,
        boleto_pdf: inv?.boleto_pdf,
        boleto_barcode: inv?.boleto_barcode,
        description: `Mensalidade referente a ${this.formatReferenceMonthLabel(this.referenceMonth(dueDate))}`,
      });
    }

    const fineConfig = await this.resolveCarneFineConfig(slug, account.accountId);
    const message = carnetId
      ? `Carne Efi gerado — ${singleRows.length} parcela proporcional e carnê ${carnetId} com ${carnetRows.length} parcelas`
      : `Carne Efi gerado — ${invoiceIds.length} boletos`;

    return {
      message,
      invoice_ids: invoiceIds,
      carnet_id: carnetId,
      total_value: preview.total_value,
      is_proportional: preview.is_proportional,
      cover: {
        ...cover,
        fine_percent: fineConfig.fine_percent,
        daily_interest_percent: fineConfig.daily_interest_percent,
      },
      parcelas: parcelasComPix,
    };
  }

  private carneLockKey(slug: string, contractId: number): string {
    return `${slug}:${contractId}`;
  }

  private async findOpenInvoiceByDueDate(
    slug: string,
    contractId: number,
    dueDate: string,
  ): Promise<{
    id: number;
    amount: number | string;
    total: number | string;
    gateway: string | null;
    gateway_charge_id: string | null;
    payment_account_id: number | null;
    payment_method: string | null;
    boleto_barcode: string | null;
    pix_qrcode: string | null;
  } | null> {
    const [row] = await this.dataSource.query(
      `
      SELECT id, amount, total, gateway, gateway_charge_id, payment_account_id,
             payment_method, boleto_barcode, pix_qrcode
      FROM \`provix_isp_${slug}\`.invoices
      WHERE contract_id = ?
        AND status IN ('pending', 'overdue')
        AND due_date = ?
      ORDER BY id ASC
      LIMIT 1
    `,
      [contractId, dueDate],
    );
    return row || null;
  }

  private async cancelOpenCarneCharge(
    slug: string,
    invoice: {
      id: number;
      gateway: string | null;
      gateway_charge_id: string | null;
      payment_account_id: number | null;
      payment_method: string | null;
      boleto_barcode: string | null;
      pix_qrcode: string | null;
    },
  ): Promise<void> {
    const chargeId = String(invoice.gateway_charge_id || '').trim();
    if (!chargeId) return;

    const gateway = String(invoice.gateway || '').toLowerCase();
    const accountId =
      invoice.payment_account_id != null ? Number(invoice.payment_account_id) : undefined;

    if (gateway === 'lytex') {
      await this.lytexService.cancelarFatura(slug, chargeId, accountId);
      return;
    }
    if (gateway === 'sicredi') {
      const falha = 'Nao foi possivel baixar o boleto no Sicredi; a fatura continua ativa. Tente novamente.';
      if (accountId == null || !Number.isInteger(accountId) || accountId <= 0) {
        throw new BadRequestException(falha);
      }
      try {
        const baixa = await this.sicrediService.baixarBoleto(slug, accountId, chargeId);
        if (baixa.statusComando !== 'MOVIMENTO_ENVIADO') throw new BadRequestException(falha);
      } catch (err) {
        if (err instanceof BadRequestException) throw err;
        throw new BadRequestException(falha);
      }
      return;
    }
    if (gateway === 'efi') {
      await this.efiService.cancelarTituloGateway(slug, invoice);
      return;
    }
    if (gateway === 'sicoob') {
      await this.sicoobService.cancelarTituloGateway(slug, invoice);
      return;
    }
    if (gateway === 'internal') return;

    throw new BadRequestException(
      `Nao foi possivel atualizar o titulo #${invoice.id}: cancele a cobranca ${gateway || 'do portador'} antes de gerar o carne com o valor unificado.`,
    );
  }

  private async replaceOpenInvoiceAmount(
    slug: string,
    invoice: {
      id: number;
      gateway: string | null;
      gateway_charge_id: string | null;
      payment_account_id: number | null;
      payment_method: string | null;
      boleto_barcode: string | null;
      pix_qrcode: string | null;
    },
    amount: number,
    account: ResolvedPaymentAccount,
    notes: string | null,
  ): Promise<void> {
    await this.cancelOpenCarneCharge(slug, invoice);
    const paymentMethod = account.gateway === 'internal' ? 'pix' : 'boleto';
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        amount = ?,
        discount = 0,
        fine = 0,
        interest = 0,
        total = ?,
        notes = ?,
        gateway = ?,
        payment_account_id = ?,
        payment_method = ?,
        gateway_charge_id = NULL,
        boleto_barcode = NULL,
        boleto_link = NULL,
        boleto_pdf = NULL,
        pix_qrcode = NULL,
        pix_qrcode_image = NULL,
        updated_at = NOW()
      WHERE id = ?
        AND status IN ('pending', 'overdue')
    `,
      [
        amount,
        amount,
        notes,
        account.gateway,
        account.accountId,
        paymentMethod,
        invoice.id,
      ],
    );
  }

  private async discardFailedCarneInvoice(slug: string, invoiceId: number): Promise<void> {
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices
      SET status = 'cancelled',
          cancelled_at = NOW(),
          cancellation_reason = 'Falha na emissao do carne — titulo descartado para nao duplicar boleto'
      WHERE id = ?
        AND status = 'pending'
        AND (gateway_charge_id IS NULL OR gateway_charge_id = '')
    `,
      [invoiceId],
    );
  }

  async generateCarne(
    slug: string,
    contractId: number,
    months: number,
    activationDate?: Date,
  ) {
    const lockKey = this.carneLockKey(slug, contractId);
    if (this.carneLocks.has(lockKey)) {
      throw new BadRequestException(
        'Ja existe uma geracao de carne em andamento para este contrato. Aguarde terminar para nao duplicar boletos.',
      );
    }
    this.carneLocks.add(lockKey);
    try {
      return await this.generateCarneLocked(slug, contractId, months, activationDate);
    } finally {
      this.carneLocks.delete(lockKey);
    }
  }

  private async generateCarneLocked(
    slug: string,
    contractId: number,
    months: number,
    activationDate?: Date,
  ) {
    const preview = await this.previewCarne(slug, contractId, months, activationDate);
    const contract = await this.getContractData(slug, contractId);
    const account = await this.resolveContractAccount(slug, contract);

    if (account.gateway === 'efi') {
      const efiBlocked: string[] = [];
      for (const parcela of preview.parcelas) {
        const existing = await this.findOpenInvoiceByDueDate(slug, contractId, parcela.due_date);
        if (existing?.gateway_charge_id) efiBlocked.push(parcela.due_date);
      }
      if (efiBlocked.length === preview.parcelas.length) {
        throw new BadRequestException(
          'Este contrato ja tem titulos em aberto nestes vencimentos. Nao foi gerado um novo carne para evitar boletos duplicados.',
        );
      }
      return this.generateEfiNativeCarne(slug, contractId, preview, contract, account);
    }

    const paymentMethod = account.gateway === 'internal' ? 'pix' : 'boleto';
    const invoiceIds: Array<number | undefined> = new Array(preview.parcelas.length);
    const chargeErrors: string[] = [];
    const skippedDueDates: string[] = [];
    let createdCount = 0;
    let updatedCount = 0;
    let sisbrRefusal = '';
    const unifiedNotes = contract.unified_parent ? String(contract.plan_name || '') : null;

    const emitParcela = async (parcela: CarneParcela, index: number) => {
      if (sisbrRefusal) return;
      const dueDate = new Date(parcela.due_date + 'T12:00:00');
      const refMonth = this.referenceMonth(dueDate);
      const existing = await this.findOpenInvoiceByDueDate(slug, contractId, parcela.due_date);
      if (sisbrRefusal) return;
      if (existing) {
        const existingAmount =
          Math.round(parseFloat(String(existing.amount ?? existing.total)) * 100) / 100;
        const target = Math.round(Number(parcela.amount) * 100) / 100;
        const hasCharge = Boolean(
          String(existing.gateway_charge_id || '').trim() ||
            String(existing.boleto_barcode || '').trim() ||
            String(existing.pix_qrcode || '').trim(),
        );
        const needsUnifiedAmount =
          Boolean(contract.unified_parent) && Math.abs(existingAmount - target) >= 0.01;
        const needsCharge =
          (!hasCharge && account.gateway === 'sicoob') ||
          (Boolean(contract.unified_parent) && !hasCharge && !needsUnifiedAmount);

        if (!needsUnifiedAmount && !needsCharge) {
          skippedDueDates.push(parcela.due_date);
          invoiceIds[index] = Number(existing.id);
          this.logger.warn(
            `Carne: parcela ${parcela.due_date} do contrato #${contractId} ja tem titulo #${existing.id} — nao gerou outro`,
          );
          return;
        }

        const invoiceId = Number(existing.id);
        try {
          if (needsUnifiedAmount) {
            await this.replaceOpenInvoiceAmount(slug, existing, target, account, unifiedNotes);
          }
          await this.generateCarneCharge(slug, invoiceId, account, target);
          invoiceIds[index] = invoiceId;
          createdCount += 1;
          if (needsUnifiedAmount) updatedCount += 1;
        } catch (error) {
          const msg = this.chargeErrorMessage(error);
          chargeErrors.push(msg);
          this.logger.warn(
            `Carne: falha ao atualizar titulo #${invoiceId} para o valor unificado: ${msg}`,
          );
          if (this.isSicoobSisbrRefusal(msg)) {
            sisbrRefusal = msg;
          }
        }
        return;
      }

      const result = await this.dataSource.query(
        `
        INSERT INTO \`provix_isp_${slug}\`.invoices
          (contract_id, client_id, reference_month, amount, discount, fine, interest,
           total, status, due_date, gateway, payment_account_id, payment_method)
        VALUES (?, ?, ?, ?, 0, 0, 0, ?, 'pending', ?, ?, ?, ?)
      `,
        [
          contractId,
          contract.client_id,
          refMonth,
          parcela.amount,
          parcela.amount,
          parcela.due_date,
          account.gateway,
          account.accountId,
          paymentMethod,
        ],
      );

      const invoiceId = Number(result.insertId);
      invoiceIds[index] = invoiceId;
      createdCount += 1;

      try {
        await this.generateCarneCharge(slug, invoiceId, account, parcela.amount);
      } catch (error) {
        const msg = this.chargeErrorMessage(error);
        chargeErrors.push(msg);
        this.logger.warn(`Carne: falha ao gerar cobranca da fatura #${invoiceId}: ${msg}`);
        if (this.isSicoobSlowResponse(msg)) {
          this.logger.warn(
            `Carne: titulo #${invoiceId} ficou em aberto. O Sicoob pode ter reservado o nosso numero; nao foi criado outro.`,
          );
        } else {
          await this.discardFailedCarneInvoice(slug, invoiceId);
        }
        if (this.isSicoobSisbrRefusal(msg)) {
          sisbrRefusal = msg;
        }
      }
    };

    for (let i = 0; i < preview.parcelas.length; i++) {
      await emitParcela(preview.parcelas[i], i);
    }

    if (sisbrRefusal) {
      throw new BadRequestException(
        `Sicoob recusou a emissao (${sisbrRefusal.includes('0004') ? '0004' : '5001'}). Nenhum titulo ficou aberto. Aguarde alguns minutos e gere o carne de novo — o Sisbr estava instavel.`,
      );
    }

    if (createdCount === 0 && chargeErrors.length) {
      throw new BadRequestException(
        `Nenhum boleto/PIX foi atualizado para o valor unificado. ${chargeErrors[0]}`,
      );
    }

    if (createdCount === 0 && skippedDueDates.length) {
      throw new BadRequestException(
        'Este contrato ja tem titulos em aberto nestes vencimentos. Nao foi gerado um novo carne para evitar boletos duplicados.',
      );
    }

    if (createdCount && chargeErrors.length === createdCount) {
      throw new BadRequestException(
        `Nenhum boleto/PIX foi gerado no gateway. ${chargeErrors[0]}`,
      );
    }

    const cover = await this.buildCoverData(slug, preview);

    const parcelasComPix: Array<CarneParcela & {
      invoice_id: number;
      pix_qrcode?: string;
      pix_qrcode_image?: string;
      boleto_pdf?: string;
      boleto_barcode?: string;
      description?: string;
    }> = [];

    for (let i = 0; i < preview.parcelas.length; i++) {
      const parcela = preview.parcelas[i];
      const invoiceId = invoiceIds[i];
      if (invoiceId == null) continue;
      const dueDate = new Date(parcela.due_date + 'T12:00:00');
      const [inv] = await this.dataSource.query(
        `SELECT pix_qrcode, pix_qrcode_image, boleto_pdf, boleto_barcode
         FROM \`provix_isp_${slug}\`.invoices WHERE id = ?`,
        [invoiceId],
      );
      parcelasComPix.push({
        ...parcela,
        invoice_id: invoiceId,
        pix_qrcode: inv?.pix_qrcode,
        pix_qrcode_image: inv?.pix_qrcode_image,
        boleto_pdf: inv?.boleto_pdf,
        boleto_barcode: inv?.boleto_barcode,
        description: `Mensalidade referente a ${this.formatReferenceMonthLabel(this.referenceMonth(dueDate))}`,
      });
    }

    const fineConfig = await this.resolveCarneFineConfig(
      slug,
      contract.payment_account_id != null ? Number(contract.payment_account_id) : null,
    );

    const messageParts: string[] = [];
    if (updatedCount) {
      messageParts.push(
        `${updatedCount} parcela(s) atualizada(s) para o valor unificado de R$ ${Number(preview.monthly_amount).toFixed(2)}`,
      );
    }
    const newCount = createdCount - updatedCount;
    if (newCount > 0) messageParts.push(`${newCount} parcela(s) nova(s)`);
    if (skippedDueDates.length) {
      messageParts.push(`${skippedDueDates.length} vencimento(s) ja estavam com o valor correto`);
    }
    const slowErrors = chargeErrors.filter((msg) => this.isSicoobSlowResponse(msg));
    const otherErrors = chargeErrors.filter((msg) => !this.isSicoobSlowResponse(msg));
    if (slowErrors.length) {
      messageParts.push(
        `${slowErrors.length} parcela(s) ficaram sem boleto porque o Sicoob nao respondeu a tempo. O titulo ficou em aberto; abra a fatura e gere o boleto de novo, sem emitir outro carne`,
      );
    }
    if (otherErrors.length) messageParts.push(`Falhas: ${otherErrors[0]}`);

    return {
      message: messageParts.length
        ? `Carne gerado — ${messageParts.join('. ')}`
        : `Carne gerado com sucesso — ${preview.months} parcelas`,
      invoice_ids: invoiceIds.filter((id): id is number => id != null),
      total_value: preview.total_value,
      is_proportional: preview.is_proportional,
      cover: {
        ...cover,
        fine_percent: fineConfig.fine_percent,
        daily_interest_percent: fineConfig.daily_interest_percent,
      },
      parcelas: parcelasComPix,
    };
  }

  private formatDueDate(value: string | Date): string {
    const iso = toDateOnlyString(value);
    if (iso) return iso;
    if (value instanceof Date) return this.formatDateISO(value);
    const raw = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return this.formatDateISO(d);
  }

  async getCarnePrintData(slug: string, contractId: number) {
    const contract = await this.getContractData(slug, contractId);
    const monthlyAmount = parseFloat(contract.monthly_amount);

    const invoices = await this.dataSource.query(
      `
      SELECT id, contract_id, total, amount, due_date, status, reference_month, gateway,
             payment_account_id, gateway_charge_id,
             pix_qrcode, pix_qrcode_image, boleto_pdf, boleto_link, boleto_barcode
      FROM \`provix_isp_${slug}\`.invoices
      WHERE contract_id = ?
        AND status IN ('pending', 'overdue')
      ORDER BY due_date ASC
    `,
      [contractId],
    );

    if (!invoices.length) {
      throw new BadRequestException(
        'Nenhuma fatura de carne em aberto para este contrato. Gere o carne primeiro.',
      );
    }

    await this.hydrateLytexPrintPdfs(slug, invoices);
    await this.hydrateSicrediPrintPdfs(slug, invoices);

    const missing = invoices.filter(
      (inv: { boleto_pdf?: string; pix_qrcode?: string; gateway_charge_id?: string; boleto_link?: string }) =>
        !this.invoiceHasPrintCharge(inv),
    );
    if (missing.length) {
      const efiMissing = missing.filter(
        (inv: { gateway?: string }) => String(inv.gateway || '').toLowerCase() === 'efi',
      );
      if (efiMissing.length) {
        await this.emitEfiCarnetOnExistingInvoices(slug, efiMissing);
      }
    }

    const charged = await this.dataSource.query(
      `
      SELECT id, total, amount, due_date, status, reference_month, gateway,
             pix_qrcode, pix_qrcode_image, boleto_pdf, boleto_link, boleto_barcode
      FROM \`provix_isp_${slug}\`.invoices
      WHERE contract_id = ?
        AND status IN ('pending', 'overdue')
      ORDER BY due_date ASC
    `,
      [contractId],
    );
    await this.hydrateLytexPrintPdfs(slug, charged);
    await this.hydrateSicrediPrintPdfs(slug, charged);
    const withCharge = charged.filter((inv: { pix_qrcode?: string; boleto_pdf?: string }) =>
      this.invoiceHasPrintableMedia(inv),
    );
    if (!withCharge.length) {
      throw new BadRequestException(
        'Nenhum titulo deste carne tem boleto ou PIX para imprimir.',
      );
    }

    const parcelas = withCharge.map((inv: any, idx: number) => {
      const amount = parseFloat(inv.total ?? inv.amount);
      return {
        numero: idx + 1,
        invoice_id: inv.id,
        due_date: this.formatDueDate(inv.due_date),
        amount,
        is_proportional: idx === 0 && amount < monthlyAmount - 0.01,
        gateway: inv.gateway,
        pix_qrcode: inv.pix_qrcode,
        pix_qrcode_image: inv.pix_qrcode_image,
        boleto_pdf: inv.boleto_pdf,
        boleto_link: inv.boleto_link,
        boleto_barcode: inv.boleto_barcode,
        description: inv.reference_month
          ? `Mensalidade referente a ${this.formatReferenceMonthLabel(inv.reference_month)}`
          : undefined,
      };
    });

    const totalValue = parcelas.reduce((sum, p) => sum + p.amount, 0);
    const coverData = {
      contract_id: contractId,
      client_id: contract.client_id,
      client_name: contract.client_name,
      client_document: contract.client_document,
      client_address: contract.client_address,
      client_number: contract.client_number,
      client_complement: contract.client_complement,
      client_neighborhood: contract.client_neighborhood,
      client_city: contract.client_city,
      client_state: contract.client_state,
      client_zip: contract.client_zip,
      plan_name: contract.plan_name,
      monthly_amount: monthlyAmount,
      due_day: contract.due_day || 10,
      months: parcelas.length,
      parcelas,
      total_value: Math.round(totalValue * 100) / 100,
      is_proportional: parcelas[0]?.is_proportional || false,
      first_due_date: parcelas[0].due_date,
      last_due_date: parcelas[parcelas.length - 1].due_date,
      activation_date: parcelas[0].due_date,
    };

    const cover = await this.buildCoverData(slug, coverData);
    const fineConfig = await this.resolveCarneFineConfig(
      slug,
      contract.payment_account_id != null ? Number(contract.payment_account_id) : null,
    );

    return {
      cover: {
        ...cover,
        fine_percent: fineConfig.fine_percent,
        daily_interest_percent: fineConfig.daily_interest_percent,
      },
      parcelas,
      invoice_ids: invoices.map((inv: any) => inv.id),
      include_cover: true,
    };
  }

  async getInvoicesPrintData(slug: string, clientId: number, invoiceIds: number[]) {
    const ids = [...new Set(invoiceIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
    if (!ids.length) {
      throw new BadRequestException('Selecione ao menos um titulo para imprimir');
    }

    const placeholders = ids.map(() => '?').join(', ');
    let invoices = await this.dataSource.query(
      `
      SELECT
        i.id, i.contract_id, i.total, i.amount, i.due_date, i.status, i.reference_month, i.gateway,
        i.payment_account_id, i.gateway_charge_id, i.pix_qrcode, i.pix_qrcode_image, i.boleto_pdf, i.boleto_link, i.boleto_barcode,
        ct.due_day, sp.price AS monthly_amount, sp.name AS plan_name,
        cl.id AS client_id, cl.name AS client_name, cl.cpf_cnpj AS client_document,
        cl.address_street AS client_address, cl.address_number AS client_number,
        cl.address_complement AS client_complement,
        cl.address_neighborhood AS client_neighborhood, cl.address_city AS client_city,
        cl.address_state AS client_state, cl.address_zip AS client_zip
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = i.client_id
      WHERE i.client_id = ?
        AND i.id IN (${placeholders})
        AND i.status IN ('pending', 'overdue', 'open')
      ORDER BY i.due_date ASC, i.id ASC
    `,
      [clientId, ...ids],
    );

    if (!invoices.length) {
      throw new BadRequestException(
        'Nenhum titulo em aberto com cobranca encontrada para impressao',
      );
    }

    await this.hydrateLytexPrintPdfs(slug, invoices);
    await this.hydrateSicrediPrintPdfs(slug, invoices);

    const withoutCharge = invoices.filter(
      (inv: { boleto_pdf?: string; pix_qrcode?: string; gateway?: string }) =>
        !this.invoiceHasPrintableMedia(inv),
    );
    if (withoutCharge.length) {
      const efiMissing = withoutCharge.filter(
        (inv: { gateway?: string }) => String(inv.gateway || '').toLowerCase() === 'efi',
      );
      if (efiMissing.length) {
        await this.emitEfiCarnetOnExistingInvoices(slug, efiMissing);
        const refreshed = await this.dataSource.query(
          `
        SELECT
          i.id, i.contract_id, i.total, i.amount, i.due_date, i.status, i.reference_month, i.gateway,
          i.payment_account_id, i.gateway_charge_id, i.pix_qrcode, i.pix_qrcode_image, i.boleto_pdf, i.boleto_link, i.boleto_barcode,
          ct.due_day, sp.price AS monthly_amount, sp.name AS plan_name,
          cl.id AS client_id, cl.name AS client_name, cl.cpf_cnpj AS client_document,
          cl.address_street AS client_address, cl.address_number AS client_number,
          cl.address_complement AS client_complement,
          cl.address_neighborhood AS client_neighborhood, cl.address_city AS client_city,
          cl.address_state AS client_state, cl.address_zip AS client_zip
        FROM \`provix_isp_${slug}\`.invoices i
        JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
        JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
        JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = i.client_id
        WHERE i.client_id = ?
          AND i.id IN (${placeholders})
          AND i.status IN ('pending', 'overdue', 'open')
        ORDER BY i.due_date ASC, i.id ASC
      `,
          [clientId, ...ids],
        );
        invoices = refreshed;
        await this.hydrateLytexPrintPdfs(slug, invoices);
    await this.hydrateSicrediPrintPdfs(slug, invoices);
      }
    }

    invoices = invoices.filter((inv: { boleto_pdf?: string; pix_qrcode?: string }) =>
      this.invoiceHasPrintableMedia(inv),
    );
    if (!invoices.length) {
      throw new BadRequestException(
        'Nenhum dos titulos selecionados tem boleto ou PIX para imprimir.',
      );
    }
    const found = new Set(invoices.map((inv: { id: number }) => Number(inv.id)));

    const first = invoices[0];
    const monthlyAmount = parseFloat(first.monthly_amount);
    const planNames = [...new Set(invoices.map((inv: { plan_name?: string }) => inv.plan_name).filter(Boolean))];
    const unifiedPlanName = await resolveUnifiedPlanLabel(
      this.dataSource,
      slug,
      first.contract_id,
      planNames.join(' / ') || first.plan_name,
    );
    const parcelas = invoices.map((inv: any, idx: number) => {
      const amount = parseFloat(inv.total ?? inv.amount);
      return {
        numero: idx + 1,
        invoice_id: inv.id,
        due_date: this.formatDueDate(inv.due_date),
        amount,
        is_proportional: idx === 0 && amount < monthlyAmount - 0.01,
        gateway: inv.gateway,
        pix_qrcode: inv.pix_qrcode,
        pix_qrcode_image: inv.pix_qrcode_image,
        boleto_pdf: inv.boleto_pdf,
        boleto_link: inv.boleto_link,
        boleto_barcode: inv.boleto_barcode,
        description: inv.reference_month
          ? `Mensalidade referente a ${this.formatReferenceMonthLabel(inv.reference_month)}`
          : undefined,
      };
    });

    const totalValue = parcelas.reduce((sum, p) => sum + p.amount, 0);
    const coverData = {
      contract_id: first.contract_id,
      client_id: first.client_id,
      client_name: first.client_name,
      client_document: first.client_document,
      client_address: first.client_address,
      client_number: first.client_number,
      client_complement: first.client_complement,
      client_neighborhood: first.client_neighborhood,
      client_city: first.client_city,
      client_state: first.client_state,
      client_zip: first.client_zip,
      plan_name: unifiedPlanName,
      monthly_amount: monthlyAmount,
      due_day: first.due_day || 10,
      months: parcelas.length,
      parcelas,
      total_value: Math.round(totalValue * 100) / 100,
      is_proportional: parcelas[0]?.is_proportional || false,
      first_due_date: parcelas[0].due_date,
      last_due_date: parcelas[parcelas.length - 1].due_date,
      activation_date: parcelas[0].due_date,
    };

    const cover = await this.buildCoverData(slug, coverData);
    const fineConfig = await this.resolveCarneFineConfig(
      slug,
      first.payment_account_id != null ? Number(first.payment_account_id) : null,
    );

    const contractIds = [...new Set(invoices.map((inv: { contract_id: number }) => Number(inv.contract_id)))];
    let includeCover = false;
    if (contractIds.length === 1) {
      const openOfContract = await this.dataSource.query(
        `
        SELECT id
        FROM \`provix_isp_${slug}\`.invoices
        WHERE contract_id = ?
          AND status IN ('pending', 'overdue', 'open')
          AND (
            (pix_qrcode IS NOT NULL AND pix_qrcode != '')
            OR (boleto_pdf IS NOT NULL AND boleto_pdf != '')
          )
        ORDER BY id ASC
      `,
        [contractIds[0]],
      );
      const openIds = openOfContract.map((row: { id: number }) => Number(row.id)).sort((a: number, b: number) => a - b);
      const selectedSorted = [...found].map(Number).sort((a, b) => a - b);
      includeCover =
        openIds.length > 0 &&
        openIds.length === selectedSorted.length &&
        openIds.every((id: number, idx: number) => id === selectedSorted[idx]);
    }

    return {
      cover: {
        ...cover,
        fine_percent: fineConfig.fine_percent,
        daily_interest_percent: fineConfig.daily_interest_percent,
      },
      parcelas,
      invoice_ids: invoices.map((inv: { id: number }) => inv.id),
      include_cover: includeCover,
    };
  }
}
