import { Injectable, Logger, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { GenerateInvoiceDto } from './dto/generate-invoice.dto';
import { CreateAgreementDto } from './dto/create-agreement.dto';
import { GenerateBatchDto } from './dto/generate-batch.dto';
import { PayInvoiceDto } from './dto/pay-invoice.dto';
import { SaveBillingSettingsDto } from './dto/save-billing-settings.dto';
import { billingTodayString, calculateLateCharges } from './invoice-late-charges.util';
import { InvoiceChargesService } from './invoice-charges.service';
import { ServicePlansService } from '../service-plans/service-plans.service';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import { ClientBillingService } from '../clients/client-billing.service';
import { PaymentPromisesService } from '../payment-promises/payment-promises.service';
import { ContractsService } from '../contracts/contracts.service';
import { getUnifiedBillingGroup } from '../contracts/unified-billing.util';
import { BoletoPdfResolver } from '../../common/storage/boleto-pdf-resolver';

interface LogContext {
  userId?: string;
  userName?: string;
  userRole?: string;
  ipAddress?: string;
}

/** Colunas que findAll/findOne podem devolver. Nunca inclui boleto_pdf. */
export const INVOICE_DESIRED_COLUMNS = [
  'id',
  'contract_id',
  'client_id',
  'reference_month',
  'amount',
  'discount',
  'fine',
  'interest',
  'total',
  'status',
  'due_date',
  'paid_at',
  'paid_by',
  'paid_by_id',
  'payment_method',
  'gateway',
  'payment_account_id',
  'gateway_charge_id',
  'pix_qrcode',
  'pix_qrcode_image',
  'pix_txid',
  'boleto_barcode',
  'boleto_link',
  'gateway_paid_at',
  'cancelled_at',
  'cancelled_by',
  'cancelled_by_id',
  'cancellation_reason',
  'agreement_at',
  'agreement_invoice_id',
  'notes',
  'created_at',
  'updated_at',
] as const;

/**
 * Intersecao presente nos 8 schemas de producao em 2026-10-29.
 * Fora dela: pix_txid (ausente em derynet), agreement_at e
 * agreement_invoice_id (so bflink e derynet). boleto_pdf existe
 * em todos, mas nao entra na lista.
 */
export const INVOICE_SAFE_COLUMNS = [
  'id',
  'contract_id',
  'client_id',
  'reference_month',
  'amount',
  'discount',
  'fine',
  'interest',
  'total',
  'status',
  'due_date',
  'paid_at',
  'paid_by',
  'paid_by_id',
  'payment_method',
  'gateway',
  'payment_account_id',
  'gateway_charge_id',
  'pix_qrcode',
  'pix_qrcode_image',
  'boleto_barcode',
  'boleto_link',
  'gateway_paid_at',
  'cancelled_at',
  'cancelled_by',
  'cancelled_by_id',
  'cancellation_reason',
  'notes',
  'created_at',
  'updated_at',
] as const;

export const INVOICE_COLUMN_CACHE_TTL_MS = 10 * 60 * 1000;

export function resolveInvoiceColumns(existing: ReadonlySet<string> | null): {
  columns: string[];
  hasBoletoPdf: boolean;
} {
  if (!existing) {
    return {
      columns: [...INVOICE_SAFE_COLUMNS],
      hasBoletoPdf: true,
    };
  }
  return {
    columns: INVOICE_DESIRED_COLUMNS.filter((column) => existing.has(column)),
    hasBoletoPdf: existing.has('boleto_pdf'),
  };
}

export function invoiceColumnSql(columns: readonly string[], alias = 'i'): string {
  return columns.map((column) => `${alias}.\`${column}\``).join(', ');
}

export function hasBoletoPdfSql(hasBoletoPdf: boolean, alias = 'i', hasStorage = false): string {
  const parts: string[] = [];
  if (hasBoletoPdf) parts.push(`(${alias}.\`boleto_pdf\` IS NOT NULL AND ${alias}.\`boleto_pdf\` != '')`);
  if (hasStorage) parts.push(`(${alias}.\`storage_key\` IS NOT NULL AND ${alias}.\`storage_key\` != '')`);
  if (!parts.length) return '0 AS has_boleto_pdf';
  return `(${parts.join(' OR ')}) AS has_boleto_pdf`;
}

function invoiceFromSql(schema: string): string {
  return `FROM \`${schema}\`.\`invoices\` i JOIN \`${schema}\`.\`clients\` c ON c.id = i.client_id JOIN \`${schema}\`.\`contracts\` ct ON ct.id = i.contract_id JOIN \`${schema}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id`;
}

export function buildFindAllInvoiceSql(
  schema: string,
  existing: ReadonlySet<string> | null,
  where = 'WHERE 1=1',
): string {
  const resolved = resolveInvoiceColumns(existing);
  const hasStorage = Boolean(existing?.has('storage_key'));
  return `SELECT ${invoiceColumnSql(resolved.columns)}, ${hasBoletoPdfSql(resolved.hasBoletoPdf, 'i', hasStorage)}, c.name as client_name, c.cpf_cnpj as client_cpf_cnpj, ct.pppoe_username, sp.name as service_plan_name ${invoiceFromSql(schema)} ${where} ORDER BY i.due_date ASC, i.id ASC`;
}

export function buildFindOneInvoiceSql(schema: string, existing: ReadonlySet<string> | null): string {
  const resolved = resolveInvoiceColumns(existing);
  const hasStorage = Boolean(existing?.has('storage_key'));
  return `SELECT ${invoiceColumnSql(resolved.columns)}, ${hasBoletoPdfSql(resolved.hasBoletoPdf, 'i', hasStorage)}, c.name as client_name, c.cpf_cnpj as client_cpf_cnpj, ct.pppoe_username, ct.gateway AS contract_gateway, sp.name as service_plan_name ${invoiceFromSql(schema)} WHERE i.id = ?`;
}

@Injectable()
export class InvoicesService {
  private readonly logger = new Logger(InvoicesService.name);
  private readonly invoiceColumnsCache = new Map<string, { names: Set<string>; expiresAt: number }>();

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private servicePlansService: ServicePlansService,
    private activityLogsService: ActivityLogsService,
    private clientBillingService: ClientBillingService,
    private paymentPromisesService: PaymentPromisesService,
    private moduleRef: ModuleRef,
    private invoiceChargesService: InvoiceChargesService,
    private boletoPdfResolver: BoletoPdfResolver,
  ) {}

  private async columnExists(schema: string, table: string, column: string) {
    const rows = await this.dataSource.query(
      `SELECT 1 AS ok FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
      [schema, table, column],
    );
    return rows.length > 0;
  }

  private async getSettings(schema: string) {
    const rows = await this.dataSource.query(`SELECT \`key\`, value FROM \`${schema}\`.\`isp_settings\``);
    const settings: Record<string, string> = {};
    rows.forEach((r: any) => { settings[r.key] = r.value; });
    return settings;
  }

  async getBillingSettings(providerSlug: string) {
    const settings = await this.getSettings(`provix_isp_${providerSlug}`);
    return {
      fine_percentage: +(settings.fine_percentage || '2'),
      interest_daily: +(settings.interest_daily || '0.033'),
      skip_weekend_blocking:
        settings.skip_weekend_blocking === '1' ||
        settings.skip_weekend_blocking === 'true',
    };
  }

  async saveBillingSettings(providerSlug: string, dto: SaveBillingSettingsDto) {
    const schema = `provix_isp_${providerSlug}`;
    const fineStr = (+dto.fine_percentage).toFixed(2);
    const interestStr = (+dto.interest_daily).toFixed(3);

    const upsert = async (key: string, value: string, description: string) => {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`isp_settings\` (\`key\`, \`value\`, \`type\`, \`description\`)
         VALUES (?, ?, 'number', ?)
         ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`), \`updated_at\` = NOW()`,
        [key, value, description],
      );
    };

    await upsert('fine_percentage', fineStr, 'Percentual de multa por atraso');
    await upsert('interest_daily', interestStr, 'Juros diario por atraso (%)');

    if (dto.skip_weekend_blocking !== undefined) {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`isp_settings\` (\`key\`, \`value\`, \`type\`, \`description\`)
         VALUES (?, ?, 'boolean', ?)
         ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`), \`type\` = 'boolean', \`updated_at\` = NOW()`,
        [
          'skip_weekend_blocking',
          dto.skip_weekend_blocking ? '1' : '0',
          'Se 1, nao suspende contratos em sabado/domingo',
        ],
      );
    }

    const hasFine = await this.gatewayColumnExists(schema, 'fine_percent');
    const hasDaily = await this.gatewayColumnExists(schema, 'daily_interest_percent');
    if (hasFine || hasDaily) {
      const updates: string[] = [];
      const params: number[] = [];
      if (hasFine) {
        updates.push('fine_percent = ?');
        params.push(+fineStr);
      }
      if (hasDaily) {
        updates.push('daily_interest_percent = ?');
        params.push(+interestStr);
      }
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`gateway_configs\` SET ${updates.join(', ')}, updated_at = NOW()`,
        params,
      );
    }

    const hasLegacyFine = await this.gatewayColumnExists(schema, 'fine_percent', 'internal_billing_config');
    const hasLegacyDaily = await this.gatewayColumnExists(schema, 'daily_interest_percent', 'internal_billing_config');
    if (hasLegacyFine || hasLegacyDaily) {
      const updates: string[] = [];
      const params: number[] = [];
      if (hasLegacyFine) {
        updates.push('fine_percent = ?');
        params.push(+fineStr);
      }
      if (hasLegacyDaily) {
        updates.push('daily_interest_percent = ?');
        params.push(+interestStr);
      }
      await this.dataSource.query(
        `UPDATE \`${schema}\`.\`internal_billing_config\` SET ${updates.join(', ')}, updated_at = NOW()`,
        params,
      );
    }

    return this.getBillingSettings(providerSlug);
  }

  private async gatewayColumnExists(
    schema: string,
    column: string,
    table = 'gateway_configs',
  ): Promise<boolean> {
    const rows = await this.dataSource.query(
      `SELECT 1 FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?
       LIMIT 1`,
      [schema, table, column],
    );
    return rows.length > 0;
  }

  private async loadInvoiceColumns(schema: string): Promise<Set<string> | null> {
    const cached = this.invoiceColumnsCache.get(schema);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.names;
    }
    try {
      const rows: Array<{ column_name?: string }> = await this.dataSource.query(
        `SELECT \`COLUMN_NAME\` AS column_name
         FROM \`information_schema\`.\`COLUMNS\`
         WHERE \`TABLE_SCHEMA\` = ? AND \`TABLE_NAME\` = ?`,
        [schema, 'invoices'],
      );
      const names = new Set(
        rows
          .map((row) => String(row.column_name || (row as { COLUMN_NAME?: string }).COLUMN_NAME || ''))
          .filter((name) => name.length > 0),
      );
      if (names.size === 0) {
        this.logger.error(
          `information_schema nao retornou colunas de invoices no schema ${schema}; usando a lista minima segura`,
        );
        return null;
      }
      this.invoiceColumnsCache.set(schema, {
        names,
        expiresAt: Date.now() + INVOICE_COLUMN_CACHE_TTL_MS,
      });
      return names;
    } catch (err) {
      this.logger.error(
        `Falha ao consultar colunas de invoices no schema ${schema}; usando a lista minima segura`,
        err instanceof Error ? err.stack : undefined,
      );
      return null;
    }
  }

  private async invoiceColumnList(schema: string, alias = 'i'): Promise<{
    columnList: string;
    hasBoletoPdfSql: string;
    existing: Set<string> | null;
  }> {
    const existing = await this.loadInvoiceColumns(schema);
    const resolved = resolveInvoiceColumns(existing);
    return {
      columnList: invoiceColumnSql(resolved.columns, alias),
      hasBoletoPdfSql: hasBoletoPdfSql(resolved.hasBoletoPdf, alias, Boolean(existing?.has('storage_key'))),
      existing,
    };
  }

  private withHasBoletoPdf<T extends { has_boleto_pdf?: unknown }>(row: T): T {
    return {
      ...row,
      has_boleto_pdf: Boolean(Number(row.has_boleto_pdf)),
    };
  }

  async findAll(providerSlug: string, filters?: { status?: string; clientId?: string; referenceMonth?: string; page?: number; limit?: number }) {
    const schema = `provix_isp_${providerSlug}`;
    const page = filters?.page || 1;
    const limit = filters?.limit || 15;
    const offset = (page - 1) * limit;
    let where = 'WHERE 1=1';
    const params: any[] = [];
    if (filters?.status) { where += ' AND i.status = ?'; params.push(filters.status); }
    if (filters?.clientId) { where += ' AND i.client_id = ?'; params.push(filters.clientId); }
    if (filters?.referenceMonth) { where += ' AND i.reference_month = ?'; params.push(filters.referenceMonth); }
    const [cnt] = await this.dataSource.query(`SELECT COUNT(*) as total FROM \`${schema}\`.\`invoices\` i ${where}`, params);
    const projection = await this.invoiceColumnList(schema, 'i');
    const data = await this.dataSource.query(
      `${buildFindAllInvoiceSql(schema, projection.existing, where)} LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    return {
      data: data.map((row: { has_boleto_pdf?: unknown }) => this.withHasBoletoPdf(row)),
      total: +cnt.total,
      page,
      limit,
      totalPages: Math.ceil(+cnt.total / limit),
    };
  }

  async findOne(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const projection = await this.invoiceColumnList(schema, 'i');
    const [inv] = await this.dataSource.query(
      buildFindOneInvoiceSql(schema, projection.existing), [id]
    );
    if (!inv) throw new NotFoundException('Fatura não encontrada');
    return this.withHasBoletoPdf(inv);
  }

  async findBoletoPdf(providerSlug: string, id: number) {
    const schema = `provix_isp_${providerSlug}`;
    try {
      const [row] = await this.dataSource.query(
        `SELECT i.\`id\`, i.\`boleto_pdf\` FROM \`${schema}\`.\`invoices\` i WHERE i.\`id\` = ? LIMIT 1`,
        [id],
      );
      if (!row) throw new NotFoundException('Fatura não encontrada');
      const raw = row.boleto_pdf;
      const atual = Buffer.isBuffer(raw) ? raw.toString('utf8') : raw == null ? '' : String(raw);
      await this.boletoPdfResolver.prepararCopia(providerSlug, id, atual);
      const pdf = await this.boletoPdfResolver.origem(providerSlug, id, atual);
      if (!String(pdf || '').trim()) throw new NotFoundException('PDF do boleto não encontrado');
      return { boleto_pdf: pdf };
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(
        `Falha ao buscar PDF do boleto id=${id} provider=${providerSlug}`,
        err instanceof Error ? err.stack : undefined,
      );
      throw err;
    }
  }

  async getMonthlyStats(providerSlug: string) {
    const schema = `provix_isp_${providerSlug}`;
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const [r] = await this.dataSource.query(
      `SELECT COALESCE(SUM(total),0) as totalInvoiced, COALESCE(SUM(CASE WHEN status='paid' THEN total ELSE 0 END),0) as totalPaid, COALESCE(SUM(CASE WHEN status='pending' THEN total ELSE 0 END),0) as totalPending, COALESCE(SUM(CASE WHEN status='overdue' THEN total ELSE 0 END),0) as totalOverdue, SUM(status='paid') as countPaid, SUM(status='pending') as countPending, SUM(status='overdue') as countOverdue, SUM(status='cancelled') as countCancelled FROM \`${schema}\`.\`invoices\` WHERE reference_month = ?`, [currentMonth]
    );
    return { currentMonth, totalInvoiced: +r.totalInvoiced, totalPaid: +r.totalPaid, totalPending: +r.totalPending, totalOverdue: +r.totalOverdue, countPaid: +r.countPaid || 0, countPending: +r.countPending || 0, countOverdue: +r.countOverdue || 0, countCancelled: +r.countCancelled || 0 };
  }

  async generateInvoice(providerSlug: string, dto: GenerateInvoiceDto, logContext?: LogContext) {
    const schema = `provix_isp_${providerSlug}`;
    const [contract] = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`contracts\` WHERE id = ? AND status != 'cancelled'`, [dto.contractId]);
    if (!contract) throw new NotFoundException('Contrato não encontrado ou cancelado');
    if (contract.skip_auto_billing) {
      throw new BadRequestException(
        'Este contrato esta marcado como Nao cobrar / Nao suspender. Nao e possivel gerar fatura.',
      );
    }

    const unifiedGroup = await getUnifiedBillingGroup(this.dataSource, providerSlug, contract.id);
    if (unifiedGroup?.isChild) {
      throw new BadRequestException(
        `Este contrato esta na cobranca unificada do contrato #${unifiedGroup.parentId}. Gere a fatura no contrato principal.`,
      );
    }

    const manualAmount = dto.amount !== undefined && dto.amount !== null;
    const manualDueDate = dto.dueDate !== undefined && dto.dueDate !== null && dto.dueDate !== '';
    // Boleto avulso (valor + vencimento manuais): permite multiplas cobrancas no mesmo mes
    const isManualAvulso = manualAmount && manualDueDate;

    if (!isManualAvulso) {
      const [existing] = await this.dataSource.query(
        `SELECT id FROM \`${schema}\`.\`invoices\` WHERE contract_id = ? AND reference_month = ? AND status != 'cancelled'`,
        [dto.contractId, dto.referenceMonth],
      );
      if (existing) throw new ConflictException('Fatura já gerada para este mês');
    }

    let amount: number;
    if (manualAmount) {
      amount = dto.amount!;
    } else if (unifiedGroup?.isParent) {
      amount = 0;
      for (const member of unifiedGroup.members) {
        const plans = await this.dataSource.query(
          `SELECT * FROM \`${schema}\`.\`service_plans\` WHERE id = (SELECT service_plan_id FROM \`${schema}\`.\`contracts\` WHERE id = ?) LIMIT 1`,
          [member.id],
        );
        if (!plans.length) throw new NotFoundException(`Plano de servico nao encontrado no contrato #${member.id}.`);
        amount += this.servicePlansService.getPriceForMonth(
          plans[0],
          new Date(member.start_date),
          dto.referenceMonth,
        );
      }
    } else {
      const plans = await this.dataSource.query(`SELECT * FROM \`${schema}\`.\`service_plans\` WHERE id = ? LIMIT 1`, [contract.service_plan_id]);
      if (!plans.length) throw new NotFoundException('Plano de serviço não encontrado.');
      amount = this.servicePlansService.getPriceForMonth(plans[0], new Date(contract.start_date), dto.referenceMonth);
    }

    let dueDate: string;
    if (manualDueDate) {
      dueDate = dto.dueDate!.slice(0, 10);
    } else {
      const dueDay = contract.due_day;
      const [year, month] = dto.referenceMonth.split('-').map(Number);
      const lastDay = new Date(year, month, 0).getDate();
      const day = Math.min(dueDay, lastDay);
      dueDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }

    const discount = dto.discount || 0;
    const settings = await this.getSettings(schema);
    const charges = calculateLateCharges(amount, discount, dueDate, new Date(), settings);
    const fine = charges.fine;
    const interest = charges.interest;
    const status = charges.status;
    const total = charges.total;

    const manualAuditNote = '[Boleto avulso — valor/vencimento definidos manualmente]';
    let invoiceNotes: string | null = dto.notes || null;
    if (manualAmount || manualDueDate) {
      invoiceNotes = invoiceNotes
        ? `${invoiceNotes}\n${manualAuditNote}`
        : manualAuditNote;
    } else if (unifiedGroup?.isParent && unifiedGroup.boletoMessage) {
      invoiceNotes = invoiceNotes
        ? `${invoiceNotes}\n${unifiedGroup.boletoMessage}`
        : unifiedGroup.boletoMessage;
    }

    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.\`invoices\` (contract_id, client_id, reference_month, amount, discount, fine, interest, total, status, due_date, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [dto.contractId, contract.client_id, dto.referenceMonth, amount, discount, +fine.toFixed(2), +interest.toFixed(2), +total.toFixed(2), status, dueDate, invoiceNotes]
    );
    const id = result.insertId;

    const manualSuffix = manualAmount || manualDueDate ? ' — valores manuais (boleto avulso)' : '';
    try {
      await this.activityLogsService.log(providerSlug, {
        clientId: contract.client_id,
        contractId: dto.contractId,
        application: 'provix',
        userId: logContext?.userId,
        userName: logContext?.userName,
        relatedObject: `Fatura #${String(id).slice(0, 8)}`,
        action: `Fatura gerada — Valor: R$ ${(+total).toFixed(2)} — Vencimento: ${dueDate}${manualSuffix}`,
        ipAddress: logContext?.ipAddress,
      });
    } catch (logError: any) {
      console.error('[ActivityLog] Falha ao registrar log de auditoria:', logError?.message);
    }

    return this.findOne(providerSlug, id);
  }

  async createAgreement(providerSlug: string, dto: CreateAgreementDto, logContext?: LogContext) {
    const schema = `provix_isp_${providerSlug}`;
    const ids = [...new Set(dto.invoiceIds.map((value) => Number(value)))].filter(
      (value) => Number.isInteger(value) && value > 0,
    );
    if (!ids.length) {
      throw new BadRequestException('Selecione ao menos um titulo atrasado');
    }

    const [contract] = await this.dataSource.query(
      `SELECT id, client_id, status FROM \`${schema}\`.\`contracts\` WHERE id = ? LIMIT 1`,
      [dto.contractId],
    );
    if (!contract) throw new NotFoundException('Contrato nao encontrado');

    const placeholders = ids.map(() => '?').join(', ');
    const rows = await this.dataSource.query(
      `
      SELECT id, contract_id, client_id, status, DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date
      FROM \`${schema}\`.\`invoices\`
      WHERE id IN (${placeholders})
    `,
      ids,
    );
    if (rows.length !== ids.length) {
      throw new BadRequestException('Um ou mais titulos nao foram encontrados');
    }

    const today = billingTodayString();
    for (const row of rows) {
      if (Number(row.contract_id) !== Number(dto.contractId)) {
        throw new BadRequestException('Os titulos do acordo precisam ser do mesmo contrato');
      }
      if (Number(row.client_id) !== Number(contract.client_id)) {
        throw new BadRequestException('Titulo nao pertence ao cliente do contrato');
      }
      if (row.status !== 'pending' && row.status !== 'overdue') {
        throw new BadRequestException(`Titulo #${row.id} nao esta em aberto`);
      }
      const late = row.status === 'overdue' || (row.due_date && row.due_date < today);
      if (!late) {
        throw new BadRequestException(`Titulo #${row.id} nao esta atrasado`);
      }
    }

    const dueDate = dto.dueDate.slice(0, 10);
    const amount = Number(dto.amount.toFixed(2));
    const referenceMonth = dueDate.slice(0, 7);
    const status = dueDate < today ? 'overdue' : 'pending';
    const autoNote = `[Acordo — substitui os titulos #${ids.join(', #')}]`;
    const notes = dto.notes?.trim() ? `${dto.notes.trim()}\n${autoNote}` : autoNote;

    const result = await this.dataSource.query(
      `
      INSERT INTO \`${schema}\`.\`invoices\`
        (contract_id, client_id, reference_month, amount, discount, fine, interest, total, status, due_date, notes, agreement_at)
      VALUES (?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?, NOW())
    `,
      [dto.contractId, contract.client_id, referenceMonth, amount, amount, status, dueDate, notes],
    );
    const newId = result.insertId;
    const reason = `Acordo — substituido pelo titulo #${newId}`.slice(0, 500);

    let cancelled = 0;
    try {
      for (const invoiceId of ids) {
        await this.clientBillingService.cancelTitulo(
          providerSlug,
          invoiceId,
          reason,
          logContext?.userRole,
          logContext?.userId,
          logContext?.ipAddress,
        );
        await this.dataSource.query(
          `UPDATE \`${schema}\`.\`invoices\` SET agreement_invoice_id = ? WHERE id = ?`,
          [newId, invoiceId],
        );
        cancelled += 1;
      }
    } catch (error) {
      if (cancelled === 0) {
        await this.dataSource.query(`DELETE FROM \`${schema}\`.\`invoices\` WHERE id = ?`, [newId]);
      }
      throw error;
    }

    try {
      await this.activityLogsService.log(providerSlug, {
        clientId: contract.client_id,
        contractId: dto.contractId,
        application: 'provix',
        userId: logContext?.userId,
        userName: logContext?.userName,
        relatedObject: `Fatura #${String(newId).slice(0, 8)}`,
        action: `Acordo gerado — Valor: R$ ${amount.toFixed(2)} — Vencimento: ${dueDate} — Substitui os titulos #${ids.join(', #')}`,
        ipAddress: logContext?.ipAddress,
      });
    } catch (logError: any) {
      console.error('[ActivityLog] Falha ao registrar log de auditoria:', logError?.message);
    }

    return this.findOne(providerSlug, newId);
  }

  async generateBatch(providerSlug: string, dto: GenerateBatchDto, logContext?: LogContext) {
    const schema = `provix_isp_${providerSlug}`;
    const contracts = await this.dataSource.query(
      `SELECT * FROM \`${schema}\`.\`contracts\` WHERE status = 'active' AND (skip_auto_billing = 0 OR skip_auto_billing IS NULL) AND unified_billing_parent_id IS NULL`,
    );
    let generated = 0, skipped = 0, errors = 0;
    for (const contract of contracts) {
      try {
        await this.generateInvoice(providerSlug, { contractId: contract.id, referenceMonth: dto.referenceMonth }, logContext);
        generated++;
      } catch (e: any) {
        if (e instanceof ConflictException) skipped++;
        else errors++;
      }
    }
    return { generated, skipped, errors };
  }

  async payInvoice(providerSlug: string, id: number, dto: PayInvoiceDto, logContext?: LogContext & { isAutomatic?: boolean }) {
    const schema = `provix_isp_${providerSlug}`;
    const inv = await this.findOne(providerSlug, id);
    if (inv.status === 'cancelled') throw new BadRequestException('Fatura cancelada não pode ser paga');
    if (inv.status === 'paid') throw new ConflictException('Fatura já está paga');
    const settings = await this.getSettings(schema);
    const charges = calculateLateCharges(
      +inv.amount,
      +inv.discount || 0,
      inv.due_date,
      dto.paidAt || new Date(),
      settings,
    );
    const fine = charges.fine;
    const interest = charges.interest;
    const total = charges.total;
    await this.dataSource.query(
      `UPDATE \`${schema}\`.\`invoices\` SET status = 'paid', paid_at = ?, payment_method = ?, fine = ?, interest = ?, total = ?, notes = COALESCE(?, notes) WHERE id = ?`,
      [dto.paidAt, dto.paymentMethod, +fine.toFixed(2), +interest.toFixed(2), +total.toFixed(2), dto.notes || null, id]
    );

    const isAutomatic = logContext?.isAutomatic;
    const userLabel = logContext?.userName || 'Sistema';
    try {
      await this.activityLogsService.log(providerSlug, {
        clientId: inv.client_id,
        contractId: inv.contract_id,
        application: 'provix',
        userId: logContext?.userId,
        userName: userLabel,
        relatedObject: `Fatura #${String(id).slice(0, 8)}`,
        action: isAutomatic
          ? `Fatura baixada — Baixa automatica via gateway`
          : `Fatura baixada — Baixa manual por ${userLabel}`,
        ipAddress: logContext?.ipAddress,
      });
    } catch (logError: any) {
      console.error('[ActivityLog] Falha ao registrar log de auditoria:', logError?.message);
    }

    try {
      await this.paymentPromisesService.fulfillByInvoice(providerSlug, id);
    } catch {
      // Falha no encerramento da promessa nao bloqueia o pagamento
    }

    try {
      const contracts = this.moduleRef.get(ContractsService, { strict: false });
      await contracts.reactivateIfNoOverdueDebt(providerSlug, inv.contract_id, {
        userId: logContext?.userId,
        userName: logContext?.userName,
        ipAddress: logContext?.ipAddress,
        action: `Contrato reativado apos pagamento da fatura #${String(id).slice(0, 8)}`,
      });
    } catch {
      // Falha no desbloqueio nao reverte o pagamento
    }

    return this.findOne(providerSlug, id);
  }

  async cancelInvoice(
    providerSlug: string,
    id: number,
    reason: string,
    logContext?: LogContext & { userRole?: string },
  ) {
    return this.clientBillingService.cancelTitulo(
      providerSlug,
      id,
      reason,
      logContext?.userRole,
      logContext?.userId,
      logContext?.ipAddress,
    );
  }

  async updateOverdueInvoices(providerSlug: string) {
    return this.invoiceChargesService.refreshOverdueForProvider(providerSlug);
  }

  /**
   * API Publica v1 — allow-list de colunas de fatura (lista e detalhe base).
   * Revisao: 2026-07-05 — pix_qrcode_image/gateway_charge_id apenas em fluxo PIX interno.
   * Expostos: id, contract_id, client_id, reference_month, amount, discount, fine,
   * interest, total, status, due_date, paid_at, payment_method, gateway, created_at, pix_qrcode
   */
  private invoicePublicSelect() {
    return `
      i.id, i.contract_id, i.client_id, i.reference_month, i.amount, i.discount,
      i.fine, i.interest, i.total, i.status, DATE_FORMAT(i.due_date, '%Y-%m-%d') AS due_date, i.paid_at,
      i.payment_method, i.gateway, i.created_at, i.pix_qrcode
    `;
  }

  async findAllPublicByClient(
    providerSlug: string,
    clientId: string,
    filters?: { status?: string; page?: number; limit?: number },
  ) {
    const schema = `provix_isp_${providerSlug}`;
    const page = filters?.page || 1;
    const limit = filters?.limit || 20;
    const offset = (page - 1) * limit;

    let where = 'WHERE i.client_id = ?';
    const params: any[] = [clientId];

    if (filters?.status) {
      where += ' AND i.status = ?';
      params.push(filters.status);
    }

    const data = await this.dataSource.query(
      `
      SELECT ${this.invoicePublicSelect()}
      FROM \`${schema}\`.\`invoices\` i
      ${where}
      ORDER BY i.due_date ASC, i.id ASC
      LIMIT ? OFFSET ?
    `,
      [...params, limit, offset],
    );

    return data;
  }

  async findPublicReport(
    providerSlug: string,
    filters: {
      id?: number;
      clientId?: number;
      contractId?: number;
      cpfCnpj?: string;
      status?: string;
      gateway?: string;
      dueFrom?: string;
      dueTo?: string;
      paidFrom?: string;
      paidTo?: string;
      cancelledFrom?: string;
      cancelledTo?: string;
      agreementFrom?: string;
      agreementTo?: string;
      page: number;
      limit: number;
      sort: 'due_date' | 'paid_at' | 'created_at' | 'cancelled_at' | 'agreement_at' | 'total' | 'id';
      order: 'ASC' | 'DESC';
    },
  ) {
    const schema = `provix_isp_${providerSlug}`;
    const offset = (filters.page - 1) * filters.limit;
    let where = 'WHERE 1=1';
    const params: Array<string | number> = [];

    if (filters.id) {
      where += ' AND i.id = ?';
      params.push(filters.id);
    }
    if (filters.clientId) {
      where += ' AND i.client_id = ?';
      params.push(filters.clientId);
    }
    if (filters.contractId) {
      where += ' AND i.contract_id = ?';
      params.push(filters.contractId);
    }
    if (filters.cpfCnpj) {
      where += ` AND REPLACE(REPLACE(REPLACE(REPLACE(c.cpf_cnpj, '.', ''), '-', ''), '/', ''), ' ', '') = ?`;
      params.push(filters.cpfCnpj);
    }
    if (filters.status === 'open') {
      where += ` AND i.status IN ('pending', 'overdue')`;
    } else if (filters.status) {
      where += ' AND i.status = ?';
      params.push(filters.status);
    }
    if (filters.gateway) {
      where += ' AND i.gateway = ?';
      params.push(filters.gateway);
    }
    if (filters.dueFrom && filters.dueTo) {
      where += ' AND i.due_date BETWEEN ? AND ?';
      params.push(filters.dueFrom, filters.dueTo);
    }
    if (filters.paidFrom && filters.paidTo) {
      where += ' AND DATE(i.paid_at) BETWEEN ? AND ?';
      params.push(filters.paidFrom, filters.paidTo);
    }
    if (filters.cancelledFrom && filters.cancelledTo) {
      where += ` AND i.status = 'cancelled' AND DATE(COALESCE(i.cancelled_at, i.updated_at)) BETWEEN ? AND ?`;
      params.push(filters.cancelledFrom, filters.cancelledTo);
    }
    const hasAgreement = await this.columnExists(schema, 'invoices', 'agreement_at');
    if (hasAgreement && filters.agreementFrom && filters.agreementTo) {
      where += ' AND i.agreement_at IS NOT NULL AND DATE(i.agreement_at) BETWEEN ? AND ?';
      params.push(filters.agreementFrom, filters.agreementTo);
    }

    const sortColumn: Record<typeof filters.sort, string> = {
      due_date: 'i.due_date',
      paid_at: 'i.paid_at',
      created_at: 'i.created_at',
      cancelled_at: 'i.cancelled_at',
      agreement_at: 'i.agreement_at',
      total: 'i.total',
      id: 'i.id',
    };
    const orderColumn = !hasAgreement && filters.sort === 'agreement_at' ? 'i.id' : sortColumn[filters.sort];
    const orderBy = `${orderColumn} ${filters.order}, i.id ${filters.order}`;

    const [countRow] = await this.dataSource.query(
      `
      SELECT COUNT(*) AS total
      FROM \`${schema}\`.\`invoices\` i
      JOIN \`${schema}\`.\`clients\` c ON c.id = i.client_id
      ${where}
    `,
      params,
    );

    const data = await this.dataSource.query(
      `
      SELECT
        i.id, i.contract_id, i.client_id, i.reference_month, i.amount, i.discount,
        i.fine, i.interest, i.total, i.status,
        DATE_FORMAT(i.due_date, '%Y-%m-%d') AS due_date,
        i.paid_at, i.payment_method, i.gateway, i.created_at, i.cancelled_at,
        ${hasAgreement ? 'i.agreement_at' : 'NULL AS agreement_at'},
        i.notes, i.pix_qrcode, i.boleto_barcode, i.boleto_link,
        c.name AS client_name, c.cpf_cnpj
      FROM \`${schema}\`.\`invoices\` i
      JOIN \`${schema}\`.\`clients\` c ON c.id = i.client_id
      ${where}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?
    `,
      [...params, filters.limit, offset],
    );

    const total = Number(countRow?.total || 0);
    return {
      data,
      total,
      page: filters.page,
      limit: filters.limit,
      total_pages: Math.ceil(total / filters.limit) || 0,
    };
  }

  async findOnePublic(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const [inv] = await this.dataSource.query(
      `
      SELECT ${this.invoicePublicSelect()}
      FROM \`${schema}\`.\`invoices\` i
      WHERE i.id = ?
      LIMIT 1
    `,
      [id],
    );
    if (!inv) throw new NotFoundException('Fatura não encontrada');
    return inv;
  }

  async findOnePublicWithPixImage(providerSlug: string, id: number | string) {
    const schema = `provix_isp_${providerSlug}`;
    const [inv] = await this.dataSource.query(
      `
      SELECT
        ${this.invoicePublicSelect()},
        i.pix_qrcode_image,
        i.gateway_charge_id
      FROM \`${schema}\`.\`invoices\` i
      WHERE i.id = ?
      LIMIT 1
    `,
      [id],
    );
    if (!inv) throw new NotFoundException('Fatura não encontrada');
    return inv;
  }

  async findPublicTitulos(
    providerSlug: string,
    filters: {
      offset: number;
      limit: number;
      id?: number;
      clientId?: number;
      contractId?: number;
      cpfCnpj?: string[];
      personType?: 'pf' | 'pj';
      status?: 'open' | 'paid' | 'cancelled';
      portadorId?: number;
      dueFrom?: string;
      dueTo?: string;
      paidFrom?: string;
      paidTo?: string;
      cancelledFrom?: string;
      cancelledTo?: string;
      agreementFrom?: string;
      agreementTo?: string;
      sort: 'created_at' | 'due_date' | 'paid_at';
      order: 'ASC' | 'DESC';
      companyCnpj?: string[];
    },
  ) {
    const schema = `provix_isp_${providerSlug}`;
    if (filters.companyCnpj?.length) {
      const [provider] = await this.dataSource.query(
        `SELECT cnpj FROM \`provix_core\`.\`providers\` WHERE slug = ? LIMIT 1`,
        [providerSlug],
      );
      const providerCnpj = String(provider?.cnpj || '').replace(/\D/g, '');
      if (!providerCnpj || !filters.companyCnpj.includes(providerCnpj)) {
        return {
          total: 0,
          offset: filters.offset,
          limit: filters.limit,
          rows: [],
          acordados: new Map<number, number[]>(),
          settings: { fine_percentage: '2', interest_daily: '0.033' },
        };
      }
    }
    let where = 'WHERE 1=1';
    const params: Array<string | number> = [];

    if (filters.id) {
      where += ' AND i.id = ?';
      params.push(filters.id);
    }
    if (filters.clientId) {
      where += ' AND i.client_id = ?';
      params.push(filters.clientId);
    }
    if (filters.contractId) {
      where += ' AND i.contract_id = ?';
      params.push(filters.contractId);
    }
    if (filters.cpfCnpj?.length) {
      const marks = filters.cpfCnpj.map(() => '?').join(',');
      where += ` AND REPLACE(REPLACE(REPLACE(REPLACE(c.cpf_cnpj, '.', ''), '-', ''), '/', ''), ' ', '') IN (${marks})`;
      params.push(...filters.cpfCnpj);
    }
    if (filters.personType) {
      where += ' AND c.person_type = ?';
      params.push(filters.personType);
    }
    if (filters.status === 'open') {
      where += ` AND i.status IN ('pending', 'overdue')`;
    } else if (filters.status === 'paid') {
      where += ` AND i.status = 'paid'`;
    } else if (filters.status === 'cancelled') {
      where += ` AND i.status = 'cancelled'`;
    }
    if (filters.portadorId) {
      where += ' AND i.payment_account_id = ?';
      params.push(filters.portadorId);
    }
    if (filters.dueFrom && filters.dueTo) {
      where += ' AND i.due_date BETWEEN ? AND ?';
      params.push(filters.dueFrom, filters.dueTo);
    }
    if (filters.paidFrom && filters.paidTo) {
      where += ' AND DATE(i.paid_at) BETWEEN ? AND ?';
      params.push(filters.paidFrom, filters.paidTo);
    }
    if (filters.cancelledFrom && filters.cancelledTo) {
      where += ` AND i.status = 'cancelled' AND DATE(i.cancelled_at) BETWEEN ? AND ?`;
      params.push(filters.cancelledFrom, filters.cancelledTo);
    }
    const hasAgreement = await this.columnExists(schema, 'invoices', 'agreement_invoice_id');
    if (
      filters.agreementFrom &&
      filters.agreementTo &&
      await this.columnExists(schema, 'invoices', 'agreement_at')
    ) {
      where += ' AND i.agreement_at IS NOT NULL AND DATE(i.agreement_at) BETWEEN ? AND ?';
      params.push(filters.agreementFrom, filters.agreementTo);
    }

    const sortColumn = {
      created_at: 'i.created_at',
      due_date: 'i.due_date',
      paid_at: 'i.paid_at',
    }[filters.sort];
    const orderBy = `${sortColumn} ${filters.order}, i.id ${filters.order}`;
    const from = `
      FROM \`${schema}\`.\`invoices\` i
      JOIN \`${schema}\`.\`clients\` c ON c.id = i.client_id
      LEFT JOIN \`${schema}\`.\`gateway_configs\` gc ON gc.id = i.payment_account_id
      ${where}
    `;

    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS total ${from}`,
      params,
    );
    const rows = await this.dataSource.query(
      `
      SELECT
        i.id, i.contract_id, i.amount, i.discount, i.total, i.status,
        DATE_FORMAT(i.due_date, '%Y-%m-%d') AS due_date,
        DATE_FORMAT(i.paid_at, '%Y-%m-%d') AS paid_on,
        DATE_FORMAT(i.cancelled_at, '%Y-%m-%d') AS cancelled_on,
        DATE_FORMAT(i.created_at, '%Y-%m-%d') AS issued_on,
        i.paid_by, i.pix_qrcode, i.boleto_barcode, i.boleto_link, i.notes,
        ${hasAgreement ? 'i.agreement_invoice_id' : 'NULL AS agreement_invoice_id'},
        c.name AS client_name, c.cpf_cnpj,
        COALESCE(gc.apelido, i.gateway, '') AS portador
      ${from}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?
      `,
      [...params, filters.limit, filters.offset],
    );

    const ids = rows.map((row: { id: number }) => Number(row.id)).filter((id: number) => id > 0);
    const acordados = new Map<number, number[]>();
    if (hasAgreement && ids.length) {
      const marks = ids.map(() => '?').join(',');
      const related = await this.dataSource.query(
        `SELECT id, agreement_invoice_id
         FROM \`${schema}\`.\`invoices\`
         WHERE agreement_invoice_id IN (${marks})`,
        ids,
      );
      for (const relatedRow of related) {
        const agreementId = Number(relatedRow.agreement_invoice_id);
        const list = acordados.get(agreementId) || [];
        list.push(Number(relatedRow.id));
        acordados.set(agreementId, list);
      }
    }

    let settings = { fine_percentage: '2', interest_daily: '0.033' };
    try {
      const stored = await this.getBillingSettings(providerSlug);
      settings = {
        fine_percentage: String(stored.fine_percentage),
        interest_daily: String(stored.interest_daily),
      };
    } catch {
      settings = { fine_percentage: '2', interest_daily: '0.033' };
    }

    return {
      total: Number(countRow?.total || 0),
      offset: filters.offset,
      limit: filters.limit,
      rows,
      acordados,
      settings,
    };
  }
}
