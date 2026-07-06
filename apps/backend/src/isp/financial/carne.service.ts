import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InternalBillingService } from '../gateways/internal/internal-billing.service';
import { SicoobService } from '../gateways/sicoob/sicoob.service';
import { EfiService } from '../gateways/efi/efi.service';
import { AsaasService } from '../gateways/asaas/asaas.service';
import { IspCompanyService } from '../company/isp-company.service';
import {
  assertPaymentAccountActive,
  assertSingleActiveAccountOrThrow,
  resolvePaymentAccount,
  ResolvedPaymentAccount,
} from '../gateways/gateway-billing.util';

export type CarneParcela = {
  numero: number;
  due_date: string;
  amount: number;
  is_proportional: boolean;
};

@Injectable()
export class CarneService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private internalBillingService: InternalBillingService,
    private sicoobService: SicoobService,
    private efiService: EfiService,
    private asaasService: AsaasService,
    private ispCompanyService: IspCompanyService,
  ) {}

  private buildDueDate(year: number, month: number, dueDay: number): Date {
    const lastDay = new Date(year, month + 1, 0).getDate();
    return new Date(year, month, Math.min(dueDay, lastDay));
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
  ): { firstDueDate: Date; firstAmount: number; isProportional: boolean } {
    const activationDay = activationDate.getDate();
    const activationMonth = activationDate.getMonth();
    const activationYear = activationDate.getFullYear();

    const daysInMonth = new Date(activationYear, activationMonth + 1, 0).getDate();

    let firstDueDate: Date;
    let firstAmount: number;
    let isProportional = false;

    const daysUntilDue = dueDay - activationDay;

    const skipProportional =
      activationDay === dueDay ||
      activationDay > dueDay ||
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

  private async getContractData(slug: string, contractId: number) {
    const [contract] = await this.dataSource.query(
      `
      SELECT
        ct.id, ct.client_id, ct.due_day, ct.gateway, ct.payment_account_id, ct.pppoe_username,
        sp.price AS monthly_amount, sp.name AS plan_name,
        cl.name AS client_name, cl.cpf_cnpj AS client_document,
        cl.address_street AS client_address,
        cl.address_number AS client_number,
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
    return contract;
  }

  private buildParcelas(
    firstDueDate: Date,
    firstAmount: number,
    isProportional: boolean,
    monthlyAmount: number,
    months: number,
  ): CarneParcela[] {
    const parcelas: CarneParcela[] = [];

    parcelas.push({
      numero: 1,
      due_date: this.formatDateISO(firstDueDate),
      amount: firstAmount,
      is_proportional: isProportional,
    });

    for (let i = 1; i < months; i++) {
      const dueDate = new Date(firstDueDate);
      dueDate.setMonth(dueDate.getMonth() + i);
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
    await assertSingleActiveAccountOrThrow(this.dataSource, slug, resolved.gateway);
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
    await this.internalBillingService.generatePix(slug, id, amount, accountId);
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

    const today = activationDate || new Date();
    const dueDay = contract.due_day || 10;
    const monthlyAmount = parseFloat(contract.monthly_amount);

    if (!monthlyAmount || monthlyAmount <= 0) {
      throw new BadRequestException('Valor do plano invalido');
    }

    const safeMonths = Math.min(Math.max(months || 6, 1), 24);

    const { firstDueDate, firstAmount, isProportional } =
      this.calculateProportional(today, dueDay, monthlyAmount);

    const parcelas = this.buildParcelas(
      firstDueDate,
      firstAmount,
      isProportional,
      monthlyAmount,
      safeMonths,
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
      activation_date: this.formatDateISO(today),
    };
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
      provider_logo: company.logo_print_url || company.logo_url,
    };
  }

  async generateCarne(
    slug: string,
    contractId: number,
    months: number,
    activationDate?: Date,
  ) {
    const preview = await this.previewCarne(slug, contractId, months, activationDate);
    const contract = await this.getContractData(slug, contractId);
    const account = await this.resolveContractAccount(slug, contract);
    const paymentMethod = account.gateway === 'internal' ? 'pix' : 'boleto';
    const invoiceIds: number[] = [];

    for (const parcela of preview.parcelas) {
      const dueDate = new Date(parcela.due_date + 'T12:00:00');
      const refMonth = this.referenceMonth(dueDate);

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

      const invoiceId = result.insertId;
      invoiceIds.push(invoiceId);

      try {
        await this.generateCarneCharge(slug, invoiceId, account, parcela.amount);
      } catch {
        // Erro em uma parcela nao interrompe as demais
      }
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

    return {
      message: `Carne gerado com sucesso — ${preview.months} parcelas`,
      invoice_ids: invoiceIds,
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
      SELECT id, total, amount, due_date, status, reference_month, pix_qrcode, pix_qrcode_image, boleto_pdf, boleto_barcode
      FROM \`provix_isp_${slug}\`.invoices
      WHERE contract_id = ?
        AND status IN ('pending', 'overdue')
        AND (
          (pix_qrcode IS NOT NULL AND pix_qrcode != '')
          OR (boleto_pdf IS NOT NULL AND boleto_pdf != '')
        )
      ORDER BY due_date ASC
    `,
      [contractId],
    );

    if (!invoices.length) {
      throw new BadRequestException(
        'Nenhuma fatura de carne com cobranca gerada para este contrato. Gere o carne primeiro.',
      );
    }

    const parcelas = invoices.map((inv: any, idx: number) => {
      const amount = parseFloat(inv.total ?? inv.amount);
      return {
        numero: idx + 1,
        invoice_id: inv.id,
        due_date: this.formatDueDate(inv.due_date),
        amount,
        is_proportional: idx === 0 && amount < monthlyAmount - 0.01,
        pix_qrcode: inv.pix_qrcode,
        pix_qrcode_image: inv.pix_qrcode_image,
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
    };
  }
}
