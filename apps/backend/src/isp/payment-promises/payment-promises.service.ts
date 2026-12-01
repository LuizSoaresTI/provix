import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreatePaymentPromiseDto } from './dto/create-payment-promise.dto';
import { ContractsService } from '../contracts/contracts.service';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';

export interface PaymentPromiseUser {
  id?: number | string;
  name?: string;
  email?: string;
}

export interface ProviderPromiseSettings {
  promise_max_days: number;
  promise_max_per_month: number;
  /** Mesma tolerancia do bloqueio automatico: primeira conta portadora ativa. */
  block_days_after_due: number;
}

/** Fatura vencida ha 30 dias ou mais nao recebe promessa, em qualquer provedor. */
const PROMISE_MAX_OVERDUE_DAYS = 30;

@Injectable()
export class PaymentPromisesService {
  private readonly logger = new Logger(PaymentPromisesService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private contractsService: ContractsService,
    private activityLogsService: ActivityLogsService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private formatLocalDate(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private dateOnly(value: unknown): string {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return this.formatLocalDate(value);
    }
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value || ''));
    return match ? match[1] : '';
  }

  private addDays(iso: string, days: number): string {
    const [year, month, day] = iso.split('-').map(Number);
    const date = new Date(year, (month || 1) - 1, day || 1);
    date.setDate(date.getDate() + days);
    return this.formatLocalDate(date);
  }

  private daysAfter(fromIso: string, toIso: string): number {
    const [y1, m1, d1] = fromIso.split('-').map(Number);
    const [y2, m2, d2] = toIso.split('-').map(Number);
    const from = Date.UTC(y1, m1 - 1, d1);
    const to = Date.UTC(y2, m2 - 1, d2);
    return Math.round((to - from) / 86400000);
  }

  private formatBrDate(iso: string): string {
    const [year, month, day] = iso.split('-');
    return `${day}/${month}/${year}`;
  }

  private monthLabel(referenceMonth: unknown, dueIso: string): string {
    const months = [
      'janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho',
      'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
    ];
    const source = String(referenceMonth || dueIso || '');
    const match = /^(\d{4})-(\d{2})/.exec(source);
    if (!match) return dueIso || 'sem vencimento';
    const name = months[Number(match[2]) - 1] || match[2];
    return `${name}/${match[1]}`;
  }

  private formatBrl(value: unknown): string {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
      Number(value) || 0,
    );
  }

  private async resolveUserName(slug: string, user?: PaymentPromiseUser): Promise<string | null> {
    if (user?.name) return user.name;
    if (!user?.id) return null;
    try {
      const [row] = await this.dataSource.query(
        `SELECT name FROM \`${this.schema(slug)}\`.isp_users WHERE id = ? LIMIT 1`,
        [user.id],
      );
      return row?.name || user.email || null;
    } catch {
      return user.email || null;
    }
  }

  async getSettings(providerSlug: string): Promise<ProviderPromiseSettings> {
    const block_days_after_due = await this.blockToleranceDays(providerSlug);
    try {
      const [row] = await this.dataSource.query(
        `
        SELECT id, promise_max_days, promise_max_per_month
        FROM \`${this.schema(providerSlug)}\`.provider_settings
        LIMIT 1
      `,
      );
      if (!row) {
        return { promise_max_days: 5, promise_max_per_month: 2, block_days_after_due };
      }
      return {
        promise_max_days: Number(row.promise_max_days) || 5,
        promise_max_per_month: Number(row.promise_max_per_month) || 2,
        block_days_after_due,
      };
    } catch {
      return { promise_max_days: 5, promise_max_per_month: 2, block_days_after_due };
    }
  }

  private toleranceDays(settings: ProviderPromiseSettings): number {
    const days = Number(settings.block_days_after_due);
    if (!Number.isFinite(days) || days < 0) return 1;
    return Math.trunc(days);
  }

  /**
   * Tolerancia usada pelo bloqueio automatico: a primeira conta portadora ativa.
   * 0 e valido. Sem conta, o scheduler tambem usa 1.
   */
  private async blockToleranceDays(providerSlug: string): Promise<number> {
    try {
      const [row] = await this.dataSource.query(
        `
        SELECT block_days_after_due
        FROM \`${this.schema(providerSlug)}\`.gateway_configs
        WHERE active = 1
        ORDER BY id
        LIMIT 1
      `,
      );
      if (row?.block_days_after_due === null || row?.block_days_after_due === undefined) return 1;
      const days = Number(row.block_days_after_due);
      if (!Number.isFinite(days) || days < 0) return 1;
      return Math.trunc(days);
    } catch {
      return 1;
    }
  }

  async updateSettings(
    providerSlug: string,
    input: { promise_max_days: number; promise_max_per_month: number },
  ): Promise<ProviderPromiseSettings> {
    const days = Math.trunc(Number(input.promise_max_days));
    const quantity = Math.trunc(Number(input.promise_max_per_month));
    if (!Number.isFinite(days) || days < 1 || days > PROMISE_MAX_OVERDUE_DAYS) {
      throw new BadRequestException('Dias totais da promessa devem ficar entre 1 e 30');
    }
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 12) {
      throw new BadRequestException('Quantidade de promessas deve ficar entre 1 e 12');
    }

    const schema = this.schema(providerSlug);
    const [row] = await this.dataSource.query(
      `SELECT id FROM \`${schema}\`.provider_settings LIMIT 1`,
    );
    if (!row) {
      await this.dataSource.query(
        `
        INSERT INTO \`${schema}\`.provider_settings
          (promise_max_days, promise_max_per_month)
        VALUES (?, ?)
      `,
        [days, quantity],
      );
    } else {
      await this.dataSource.query(
        `
        UPDATE \`${schema}\`.provider_settings
        SET promise_max_days = ?, promise_max_per_month = ?
        WHERE id = ?
      `,
        [days, quantity, row.id],
      );
    }
    return this.getSettings(providerSlug);
  }

  /**
   * Regras da promessa, iguais no painel e na API publica.
   * A tolerancia de bloqueio e a espera do banco, com o cliente ainda conectado.
   * Os dias da promessa comecam depois dessa espera. As promessas da mesma
   * fatura compartilham essa data limite e a quantidade configurada no provedor.
   */
  private async assertPromiseRules(
    schema: string,
    invoice: { id: number; client_id: number | null; contract_id: number; due_date: unknown },
    promisedDate: string,
    settings: ProviderPromiseSettings,
  ) {
    const today = this.formatLocalDate(new Date());
    const due = this.dateOnly(invoice.due_date);
    if (!due) throw new BadRequestException('Fatura sem data de vencimento');

    const ownerClause = invoice.client_id ? 'client_id = ?' : 'contract_id = ?';
    const ownerId = invoice.client_id || invoice.contract_id;
    const openRows = await this.dataSource.query(
      `
      SELECT id, reference_month, due_date, COALESCE(total, amount) AS total
      FROM \`${schema}\`.invoices
      WHERE ${ownerClause}
        AND status IN ('pending', 'overdue')
      ORDER BY due_date ASC, id ASC
    `,
      [ownerId],
    );

    const overdue = (openRows as Array<Record<string, unknown>>)
      .map((row) => {
        const rowDue = this.dateOnly(row.due_date);
        return {
          days: rowDue ? this.daysAfter(rowDue, today) : 0,
          label: `${this.monthLabel(row.reference_month, rowDue)} — ${this.formatBrl(row.total)}`,
        };
      })
      .filter((row) => row.days >= 1);

    const tooOld = overdue.some((row) => row.days >= PROMISE_MAX_OVERDUE_DAYS);
    if (tooOld || overdue.length > 1) {
      const listed = overdue.map((row) => row.label).join('; ');
      if (overdue.length > 1) {
        throw new BadRequestException(
          `O cliente possui mais de uma fatura em aberto: ${listed}.`,
        );
      }
      throw new BadRequestException(`O cliente possui fatura em atraso: ${listed}.`);
    }

    const tolerance = this.toleranceDays(settings);
    const limit = this.addDays(due, tolerance + settings.promise_max_days);
    if (today > limit) {
      throw new BadRequestException(
        `O prazo para conceder promessa de pagamento encerrou em ${this.formatBrDate(limit)} (${settings.promise_max_days} dias de promessa depois de ${tolerance} dias de tolerancia).`,
      );
    }
    if (promisedDate > limit) {
      throw new BadRequestException(
        `A data prometida nao pode passar de ${this.formatBrDate(limit)}. Esta fatura aceita promessa por ${settings.promise_max_days} dias depois da tolerancia de bloqueio de ${tolerance} dias.`,
      );
    }
    if (promisedDate < today) {
      throw new BadRequestException('A data prometida nao pode ser anterior a hoje');
    }

    const [countRow] = await this.dataSource.query(
      `
      SELECT COUNT(*) AS cnt
      FROM \`${schema}\`.payment_promises
      WHERE invoice_id = ?
        AND status <> 'cancelled'
    `,
      [invoice.id],
    );
    if (Number(countRow?.cnt || 0) >= settings.promise_max_per_month) {
      throw new BadRequestException('O cliente excedeu a quantidade de promessa de pagamento.');
    }
  }

  private async findOneById(providerSlug: string, id: number) {
    const [row] = await this.dataSource.query(
      `
      SELECT
        pp.id,
        pp.contract_id,
        pp.invoice_id,
        pp.promised_date,
        pp.status,
        pp.created_by_id,
        pp.created_by_name,
        pp.created_at,
        pp.fulfilled_at,
        pp.expired_at,
        pp.cancelled_at,
        pp.cancelled_by_id,
        pp.cancelled_by_name
      FROM \`${this.schema(providerSlug)}\`.payment_promises pp
      WHERE pp.id = ?
      LIMIT 1
    `,
      [id],
    );
    if (!row) throw new NotFoundException('Promessa de pagamento nao encontrada');
    return row;
  }

  private exceptionMessage(err: BadRequestException | ConflictException): string {
    const response = err.getResponse();
    if (typeof response === 'string') return response;
    const message = (response as { message?: string | string[] }).message;
    if (Array.isArray(message)) return message.filter(Boolean).join(' ');
    return message || err.message;
  }

  private async logPromiseDenied(
    providerSlug: string,
    invoice: { id: number; client_id: number | null; contract_id: number },
    reason: string,
    user?: PaymentPromiseUser,
  ) {
    if (!invoice.client_id) return;
    try {
      const userName = await this.resolveUserName(providerSlug, user);
      await this.activityLogsService.log(providerSlug, {
        clientId: invoice.client_id,
        contractId: invoice.contract_id,
        application: 'provix',
        userId: user?.id != null ? String(user.id) : undefined,
        userName: userName || user?.email || undefined,
        relatedObject: `Fatura #${invoice.id}`,
        action: `Promessa de pagamento recusada — fatura #${invoice.id} — ${reason}`,
      });
    } catch (err: any) {
      this.logger.error(
        `Falha ao registrar recusa de promessa no historico (${providerSlug}, fatura ${invoice.id}): ${err?.message || err}`,
      );
    }
  }

  async create(providerSlug: string, dto: CreatePaymentPromiseDto, user?: PaymentPromiseUser) {
    let invoice: {
      id: number;
      contract_id: number;
      client_id: number | null;
      status: string;
      due_date: unknown;
    } | null = null;
    try {
      const schema = this.schema(providerSlug);
      const settings = await this.getSettings(providerSlug);

      const [loadedInvoice] = await this.dataSource.query(
        `
        SELECT id, contract_id, client_id, status, due_date
        FROM \`${schema}\`.invoices
        WHERE id = ?
        LIMIT 1
      `,
        [dto.invoice_id],
      );
      invoice = loadedInvoice || null;
      if (!invoice) throw new NotFoundException('Fatura nao encontrada');
      if (!['pending', 'overdue', 'open'].includes(invoice.status)) {
        throw new BadRequestException('Fatura nao esta em aberto');
      }

      const promisedDate = this.dateOnly(dto.promised_date);
      if (!promisedDate) throw new BadRequestException('Data prometida invalida');
      await this.assertPromiseRules(schema, invoice, promisedDate, settings);

      const [active] = await this.dataSource.query(
        `
        SELECT id
        FROM \`${schema}\`.payment_promises
        WHERE invoice_id = ? AND status = 'active'
        LIMIT 1
      `,
        [dto.invoice_id],
      );
      if (active) {
        throw new ConflictException('Ja existe promessa ativa para esta fatura');
      }

      const createdByName = await this.resolveUserName(providerSlug, user);
      const createdById = user?.id != null ? Number(user.id) || null : null;

      const result = await this.dataSource.query(
        `
        INSERT INTO \`${schema}\`.payment_promises
          (contract_id, invoice_id, client_id, promised_date, status, created_by_id, created_by_name, created_at)
        VALUES (?, ?, ?, ?, 'active', ?, ?, NOW())
      `,
        [
          invoice.contract_id,
          dto.invoice_id,
          invoice.client_id,
          promisedDate,
          createdById,
          createdByName,
        ],
      );

      const promise = await this.findOneById(providerSlug, result.insertId);
      const release = await this.releaseContractIfSuspended(
        providerSlug,
        invoice.contract_id,
        {
          userId: user?.id != null ? String(user.id) : undefined,
          userName: createdByName || undefined,
        },
        `Liberacao por promessa de pagamento ate ${promisedDate}`,
      );

      return {
        ...promise,
        ...(release.released
          ? {
              contract_released: true,
              mikrotikWarning: release.mikrotikWarning,
            }
          : { contract_released: false }),
      };
    } catch (err) {
      if (
        invoice &&
        (err instanceof BadRequestException || err instanceof ConflictException)
      ) {
        await this.logPromiseDenied(providerSlug, invoice, this.exceptionMessage(err), user);
      }
      if (
        err instanceof NotFoundException ||
        err instanceof BadRequestException ||
        err instanceof ConflictException
      ) {
        throw err;
      }
      throw new BadRequestException('Erro ao criar promessa de pagamento');
    }
  }

  /**
   * Promessa ativa libera contrato suspenso (reativa PPPoE no Mikrotik).
   * Usado na criacao da promessa e na remediacao de casos antigos.
   */
  async releaseContractIfSuspended(
    providerSlug: string,
    contractId: number | string,
    logContext?: { userId?: string; userName?: string; ipAddress?: string },
    actionNote?: string,
  ): Promise<{ released: boolean; mikrotikWarning?: string }> {
    const schema = this.schema(providerSlug);
    const [contract] = await this.dataSource.query(
      `SELECT id, status FROM \`${schema}\`.contracts WHERE id = ? LIMIT 1`,
      [contractId],
    );
    if (!contract || contract.status !== 'suspended') {
      return { released: false };
    }

    try {
      const result = await this.contractsService.reactivateContract(providerSlug, contractId, {
        ...logContext,
        action:
          actionNote ||
          'Contrato reativado por promessa de pagamento — perfil PPPoE restaurado no Mikrotik',
      });
      this.logger.log(
        `${providerSlug}: contrato ${contractId} liberado por promessa${
          result?.mikrotikWarning ? ` (aviso: ${result.mikrotikWarning})` : ''
        }`,
      );
      return {
        released: true,
        mikrotikWarning: result?.mikrotikWarning,
      };
    } catch (e: any) {
      this.logger.error(
        `Erro ao liberar contrato ${contractId} por promessa (${providerSlug}): ${e.message}`,
      );
      return { released: false, mikrotikWarning: e.message };
    }
  }

  /** Remedia contratos suspensos que ja possuem promessa ativa. */
  async releaseAllSuspendedWithActivePromises(providerSlug: string) {
    const rows = await this.dataSource.query(
      `
      SELECT DISTINCT pp.contract_id
      FROM \`${this.schema(providerSlug)}\`.payment_promises pp
      JOIN \`${this.schema(providerSlug)}\`.contracts ct ON ct.id = pp.contract_id
      WHERE pp.status = 'active'
        AND pp.promised_date >= CURDATE()
        AND ct.status = 'suspended'
    `,
    );
    const results: Array<{
      contract_id: number;
      released: boolean;
      mikrotikWarning?: string;
    }> = [];
    for (const row of rows) {
      const release = await this.releaseContractIfSuspended(
        providerSlug,
        row.contract_id,
        { userName: 'Sistema' },
        'Liberacao retroativa — contrato suspenso com promessa de pagamento ativa',
      );
      results.push({
        contract_id: Number(row.contract_id),
        released: release.released,
        mikrotikWarning: release.mikrotikWarning,
      });
    }
    return { count: results.length, results };
  }

  async findByContract(providerSlug: string, contractId: number | string) {
    try {
      return await this.dataSource.query(
        `
        SELECT
          pp.id,
          pp.contract_id,
          pp.invoice_id,
          pp.promised_date,
          pp.status,
          pp.created_by_id,
          pp.created_by_name,
          pp.created_at,
          pp.fulfilled_at,
          pp.expired_at,
          pp.cancelled_at,
          pp.cancelled_by_id,
          pp.cancelled_by_name,
          i.due_date AS invoice_due_date,
          COALESCE(i.total, i.amount) AS invoice_amount,
          i.status AS invoice_status
        FROM \`${this.schema(providerSlug)}\`.payment_promises pp
        JOIN \`${this.schema(providerSlug)}\`.invoices i ON i.id = pp.invoice_id
        WHERE pp.contract_id = ?
        ORDER BY pp.created_at DESC
      `,
        [contractId],
      );
    } catch {
      throw new BadRequestException('Erro ao listar promessas do contrato');
    }
  }

  async findActive(providerSlug: string) {
    try {
      return await this.dataSource.query(
        `
        SELECT
          pp.id,
          pp.contract_id,
          pp.invoice_id,
          pp.promised_date,
          pp.status,
          pp.created_by_id,
          pp.created_by_name,
          pp.created_at,
          cl.name AS client_name,
          cl.cpf_cnpj,
          COALESCE(i.total, i.amount) AS invoice_amount,
          i.due_date AS invoice_due_date
        FROM \`${this.schema(providerSlug)}\`.payment_promises pp
        JOIN \`${this.schema(providerSlug)}\`.clients cl ON cl.id = pp.client_id
        JOIN \`${this.schema(providerSlug)}\`.invoices i ON i.id = pp.invoice_id
        WHERE pp.status = 'active'
        ORDER BY pp.promised_date ASC, pp.created_at DESC
      `,
      );
    } catch {
      throw new BadRequestException('Erro ao listar promessas ativas');
    }
  }

  async cancel(providerSlug: string, id: number, user?: PaymentPromiseUser) {
    try {
      const promise = await this.findOneById(providerSlug, id);
      if (promise.status !== 'active') {
        throw new BadRequestException('Apenas promessas ativas podem ser canceladas');
      }

      const cancelledByName = await this.resolveUserName(providerSlug, user);
      const cancelledById = user?.id != null ? Number(user.id) || null : null;

      await this.dataSource.query(
        `
        UPDATE \`${this.schema(providerSlug)}\`.payment_promises
        SET status = 'cancelled',
            cancelled_at = NOW(),
            cancelled_by_id = ?,
            cancelled_by_name = ?
        WHERE id = ?
      `,
        [cancelledById, cancelledByName, id],
      );

      const reblock = await this.reblockContractIfStillOverdue(
        providerSlug,
        promise.contract_id,
        {
          userId: user?.id != null ? String(user.id) : undefined,
          userName: cancelledByName || undefined,
        },
        'Bloqueio apos cancelamento da promessa de pagamento',
        promise.invoice_id,
      );

      const updated = await this.findOneById(providerSlug, id);
      return {
        ...updated,
        contract_reblocked: reblock.reblocked,
        mikrotikWarning: reblock.mikrotikWarning,
      };
    } catch (err) {
      if (err instanceof NotFoundException || err instanceof BadRequestException) throw err;
      throw new BadRequestException('Erro ao cancelar promessa de pagamento');
    }
  }

  /**
   * Ao encerrar promessa (cancelar/expirar): se a fatura da promessa (ou outra
   * em aberto vencida) ainda nao foi paga, suspende na hora.
   * Nao usa block_days_after_due — a promessa JA era a tolerancia temporaria.
   */
  async reblockContractIfStillOverdue(
    providerSlug: string,
    contractId: number | string,
    logContext?: { userId?: string; userName?: string; ipAddress?: string },
    actionNote?: string,
    invoiceId?: number | string,
  ): Promise<{ reblocked: boolean; mikrotikWarning?: string }> {
    const schema = this.schema(providerSlug);
    const [skipSetting] = await this.dataSource.query(
      `SELECT \`value\` FROM \`${schema}\`.\`isp_settings\`
       WHERE \`key\` = 'skip_weekend_blocking' LIMIT 1`,
    );
    const skipWeekendBlocking =
      skipSetting?.value === '1' || skipSetting?.value === 'true';
    const today = new Date();
    const dayOfWeek = today.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    if (isWeekend && skipWeekendBlocking) {
      this.logger.log(
        `${providerSlug}: rebloqueio automatico pulado (fim de semana, skip_weekend_blocking ativo)`,
      );
      return { reblocked: false };
    }

    if (await this.hasActivePromise(providerSlug, contractId)) {
      return { reblocked: false };
    }
    const [contract] = await this.dataSource.query(
      `SELECT id, status, pppoe_username, skip_auto_billing FROM \`${schema}\`.contracts WHERE id = ? LIMIT 1`,
      [contractId],
    );
    if (!contract || !contract.pppoe_username) {
      return { reblocked: false };
    }
    if (contract.status !== 'active' && contract.status !== 'suspended') {
      return { reblocked: false };
    }
    if (contract.skip_auto_billing) {
      this.logger.log(
        `${providerSlug}: contrato ${contractId} skip_auto_billing ativo — rebloqueio ignorado`,
      );
      return { reblocked: false };
    }

    let unpaid = false;
    if (invoiceId != null) {
      const [inv] = await this.dataSource.query(
        `
        SELECT id
        FROM \`${schema}\`.invoices
        WHERE id = ?
          AND contract_id = ?
          AND status IN ('pending', 'overdue', 'open')
          AND (status = 'overdue' OR due_date < CURDATE())
        LIMIT 1
      `,
        [invoiceId, contractId],
      );
      unpaid = !!inv;
    }

    if (!unpaid) {
      const [overdue] = await this.dataSource.query(
        `
        SELECT COUNT(*) AS cnt
        FROM \`${schema}\`.invoices
        WHERE contract_id = ?
          AND status IN ('pending', 'overdue', 'open')
          AND (status = 'overdue' OR due_date < CURDATE())
      `,
        [contractId],
      );
      unpaid = Number(overdue?.cnt || 0) > 0;
    }

    if (!unpaid) {
      this.logger.log(
        `${providerSlug}: contrato ${contractId} sem fatura em atraso apos fim da promessa — nao rebloqueado`,
      );
      return { reblocked: false };
    }

    try {
      if (contract.status === 'suspended') {
        const result = await this.contractsService.enforceMikrotikSuspension(providerSlug, contractId, {
          ...logContext,
          action:
            actionNote ||
            'Bloqueio reaplicado no Mikrotik — promessa expirada com contrato ja suspenso',
        });
        this.logger.log(
          `${providerSlug}: contrato ${contractId} ja suspenso — Mikrotik reaplicado${
            result?.mikrotikWarning ? ` (aviso: ${result.mikrotikWarning})` : ''
          }`,
        );
        return result;
      }

      const result = await this.contractsService.suspendContract(providerSlug, contractId, {
        ...logContext,
        action:
          actionNote ||
          'Contrato suspenso — promessa de pagamento encerrada com fatura ainda em atraso',
      }, { cascadeUnified: true });
      this.logger.log(
        `${providerSlug}: contrato ${contractId} rebloqueado apos fim da promessa${
          result?.mikrotikWarning ? ` (aviso: ${result.mikrotikWarning})` : ''
        }`,
      );
      return {
        reblocked: true,
        mikrotikWarning: result?.mikrotikWarning,
      };
    } catch (e: any) {
      this.logger.error(
        `Erro ao rebloquear contrato ${contractId} apos promessa (${providerSlug}): ${e.message}`,
      );
      return { reblocked: false, mikrotikWarning: e.message };
    }
  }

  async fulfillByInvoice(providerSlug: string, invoiceId: number | string) {
    try {
      await this.dataSource.query(
        `
        UPDATE \`${this.schema(providerSlug)}\`.payment_promises
        SET status = 'fulfilled', fulfilled_at = NOW()
        WHERE invoice_id = ? AND status = 'active'
      `,
        [invoiceId],
      );
    } catch {
      // Falha no encerramento da promessa nao deve propagar
    }
  }

  async expireOverdue(providerSlug: string) {
    try {
      const toExpire = await this.dataSource.query(
        `
        SELECT id, contract_id, invoice_id
        FROM \`${this.schema(providerSlug)}\`.payment_promises
        WHERE status = 'active' AND promised_date < CURDATE()
      `,
      );

      const result = await this.dataSource.query(
        `
        UPDATE \`${this.schema(providerSlug)}\`.payment_promises
        SET status = 'expired', expired_at = NOW()
        WHERE status = 'active' AND promised_date < CURDATE()
      `,
      );

      for (const row of toExpire) {
        await this.reblockContractIfStillOverdue(
          providerSlug,
          row.contract_id,
          { userName: 'Sistema' },
          'Bloqueio automatico — promessa de pagamento expirada',
          row.invoice_id,
        );
      }

      return { expired: result.affectedRows ?? toExpire.length };
    } catch {
      return { expired: 0 };
    }
  }

  async findAllPublic(
    providerSlug: string,
    filters: {
      clientId?: number;
      contractId?: number;
      invoiceId?: number;
      status?: string;
      page: number;
      limit: number;
    },
  ) {
    const schema = this.schema(providerSlug);
    const where: string[] = [];
    const params: Array<number | string> = [];

    if (filters.clientId) {
      where.push('pp.client_id = ?');
      params.push(filters.clientId);
    }
    if (filters.contractId) {
      where.push('pp.contract_id = ?');
      params.push(filters.contractId);
    }
    if (filters.invoiceId) {
      where.push('pp.invoice_id = ?');
      params.push(filters.invoiceId);
    }
    if (filters.status) {
      where.push('pp.status = ?');
      params.push(filters.status);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [countRow] = await this.dataSource.query(
      `
      SELECT COUNT(*) AS cnt
      FROM \`${schema}\`.payment_promises pp
      ${whereSql}
    `,
      params,
    );
    const total = Number(countRow?.cnt || 0);
    const offset = (filters.page - 1) * filters.limit;
    const data = await this.dataSource.query(
      `
      SELECT
        pp.id,
        pp.contract_id,
        pp.invoice_id,
        pp.client_id,
        cl.name AS client_name,
        cl.cpf_cnpj,
        pp.promised_date,
        pp.status,
        COALESCE(i.total, i.amount) AS invoice_amount,
        i.due_date AS invoice_due_date,
        i.status AS invoice_status,
        pp.created_by_name,
        pp.created_at,
        pp.fulfilled_at,
        pp.expired_at,
        pp.cancelled_at,
        pp.cancelled_by_name
      FROM \`${schema}\`.payment_promises pp
      JOIN \`${schema}\`.clients cl ON cl.id = pp.client_id
      JOIN \`${schema}\`.invoices i ON i.id = pp.invoice_id
      ${whereSql}
      ORDER BY pp.created_at DESC
      LIMIT ? OFFSET ?
    `,
      [...params, filters.limit, offset],
    );

    return {
      data,
      total,
      page: filters.page,
      limit: filters.limit,
      total_pages: total === 0 ? 0 : Math.ceil(total / filters.limit),
    };
  }

  async findOnePublic(providerSlug: string, id: number) {
    const schema = this.schema(providerSlug);
    const [row] = await this.dataSource.query(
      `
      SELECT
        pp.id,
        pp.contract_id,
        pp.invoice_id,
        pp.client_id,
        cl.name AS client_name,
        cl.cpf_cnpj,
        pp.promised_date,
        pp.status,
        COALESCE(i.total, i.amount) AS invoice_amount,
        i.due_date AS invoice_due_date,
        i.status AS invoice_status,
        pp.created_by_name,
        pp.created_at,
        pp.fulfilled_at,
        pp.expired_at,
        pp.cancelled_at,
        pp.cancelled_by_name
      FROM \`${schema}\`.payment_promises pp
      JOIN \`${schema}\`.clients cl ON cl.id = pp.client_id
      JOIN \`${schema}\`.invoices i ON i.id = pp.invoice_id
      WHERE pp.id = ?
      LIMIT 1
    `,
      [id],
    );
    if (!row) throw new NotFoundException('Promessa de pagamento nao encontrada');
    return row;
  }

  async hasActivePromise(providerSlug: string, contractId: number | string): Promise<boolean> {
    try {
      const [row] = await this.dataSource.query(
        `
        SELECT id
        FROM \`${this.schema(providerSlug)}\`.payment_promises
        WHERE contract_id = ?
          AND status = 'active'
          AND promised_date >= CURDATE()
        LIMIT 1
      `,
        [contractId],
      );
      return !!row;
    } catch {
      return false;
    }
  }
}
