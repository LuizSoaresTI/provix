import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ClientsService } from '../clients/clients.service';
import { CommitEfiImportLineDto } from './dto/commit-efi-import.dto';
import {
  mapEfiStatus,
  normalizeDocument,
  parseDateTimeValue,
  parseDateValue,
  parseMoney,
  parseWorkbookRows,
  referenceMonthFromDueDate,
} from './efi-import-column.util';

@Injectable()
export class EfiImportService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private clientsService: ClientsService,
  ) {}

  assertFinancialRole(role?: string) {
    if (!role || !['admin', 'financial'].includes(role)) {
      throw new ForbiddenException('Apenas financeiro ou admin podem importar boletos Efi');
    }
  }

  async preview(providerSlug: string, fileBuffer: Buffer) {
    const { headers, rows } = parseWorkbookRows(fileBuffer);
    const previewRows = [];

    for (const row of rows) {
      const rowIndex = Number(row.__row_index) || 0;
      const raw = (row.__raw as Record<string, unknown>) || {};
      const documentNormalized = normalizeDocument(row.documento);
      const { status: statusMapped, status_raw: statusRaw } = mapEfiStatus(row.status);
      const dueDate = parseDateValue(row.due_date);
      const emissionDate = parseDateValue(row.emission_date);
      const amount = parseMoney(row.valor_total);
      const valorPago = parseMoney(row.valor_pago);
      const discount = parseMoney(row.desconto) ?? 0;
      const fine = parseMoney(row.multa) ?? 0;
      const interest = parseMoney(row.juros) ?? 0;
      const paidAt = parseDateTimeValue(row.paid_at);
      const gatewayChargeId = String(row.charge_id ?? '').trim();
      const barcode = String(row.barcode ?? '').replace(/\D/g, '') || null;
      const referenceMonth = referenceMonthFromDueDate(dueDate, emissionDate);

      let client: { id: number; name: string; cpf_cnpj: string } | null = null;
      let contract: { id: number; status: string | null } | null = null;
      const warnings: string[] = [];

      if (!documentNormalized || documentNormalized.length < 11) {
        warnings.push('Documento invalido ou ausente');
      } else {
        const match = await this.clientsService.checkCpf(providerSlug, documentNormalized);
        if (match.exists) {
          client = {
            id: match.client_id,
            name: match.client_name,
            cpf_cnpj: match.cpf_cnpj,
          };
          if (match.contract_id) {
            contract = { id: match.contract_id, status: match.contract_status || null };
          } else {
            warnings.push('Cliente encontrado, mas sem contrato cadastrado');
          }
        } else {
          warnings.push('Cliente nao encontrado para este documento');
        }
      }

      if (!gatewayChargeId) warnings.push('Nº Cobranca ausente');
      if (!dueDate) warnings.push('Data de vencimento invalida ou ausente');
      if (!referenceMonth) warnings.push('Nao foi possivel calcular reference_month');
      if (amount == null) warnings.push('Valor Total invalido ou ausente');
      if (statusMapped === 'revisar') warnings.push(`Status Efi nao reconhecido: "${statusRaw || '(vazio)'}"`);

      const finalStatus = statusMapped === 'revisar' ? 'revisar' : statusMapped;
      const total = finalStatus === 'paid' && valorPago != null ? valorPago : amount;

      const proposed = {
        client_id: client?.id ?? null,
        contract_id: contract?.id ?? null,
        reference_month: referenceMonth,
        amount,
        total,
        discount,
        fine,
        interest,
        status: finalStatus,
        due_date: dueDate,
        gateway: 'efi' as const,
        gateway_charge_id: gatewayChargeId || null,
        boleto_barcode: barcode,
        paid_at: finalStatus === 'paid' ? paidAt : null,
        payment_method: 'boleto' as const,
        notes: `Importado de relatorio Efi/Gerencianet em ${new Date().toISOString().slice(0, 10)}`,
      };

      previewRows.push({
        row_index: rowIndex,
        raw,
        nome: row.nome ?? null,
        documento: row.documento ?? null,
        document_normalized: documentNormalized || null,
        client,
        contract,
        status_raw: statusRaw,
        status_mapped: finalStatus,
        warnings,
        proposed,
        can_import:
          !!client?.id &&
          !!contract?.id &&
          finalStatus !== 'revisar' &&
          !!gatewayChargeId &&
          !!dueDate &&
          !!referenceMonth &&
          amount != null,
      });
    }

    return {
      headers,
      total_rows: previewRows.length,
      importable_rows: previewRows.filter((r) => r.can_import).length,
      rows: previewRows,
    };
  }

  async commit(
    providerSlug: string,
    lines: CommitEfiImportLineDto[],
    logContext?: { userId?: string; userName?: string },
  ) {
    const schema = `provix_isp_${providerSlug}`;
    const imported: Array<{ row_index?: number; invoice_id: number; gateway_charge_id: string }> = [];
    const skipped: Array<{ row_index?: number; gateway_charge_id: string; reason: string }> = [];
    const errors: Array<{ row_index?: number; gateway_charge_id?: string; reason: string }> = [];
    const notes = `Importado de relatorio Efi/Gerencianet em ${new Date().toISOString().slice(0, 10)}`;

    for (const line of lines) {
      const chargeId = String(line.gateway_charge_id || '').trim();
      try {
        if (!chargeId) {
          errors.push({ row_index: line.row_index, reason: 'Nº Cobranca ausente' });
          continue;
        }
        if (!line.client_id || !line.contract_id) {
          errors.push({ row_index: line.row_index, gateway_charge_id: chargeId, reason: 'client_id e contract_id sao obrigatorios' });
          continue;
        }

        const [contract] = await this.dataSource.query(
          `SELECT id, client_id FROM \`${schema}\`.\`contracts\` WHERE id = ? LIMIT 1`,
          [line.contract_id],
        );
        if (!contract) {
          errors.push({ row_index: line.row_index, gateway_charge_id: chargeId, reason: 'Contrato nao encontrado' });
          continue;
        }
        if (Number(contract.client_id) !== Number(line.client_id)) {
          errors.push({
            row_index: line.row_index,
            gateway_charge_id: chargeId,
            reason: 'Contrato nao pertence ao cliente informado',
          });
          continue;
        }

        const [client] = await this.dataSource.query(
          `SELECT id FROM \`${schema}\`.\`clients\` WHERE id = ? AND status != 'cancelled' LIMIT 1`,
          [line.client_id],
        );
        if (!client) {
          errors.push({ row_index: line.row_index, gateway_charge_id: chargeId, reason: 'Cliente nao encontrado ou cancelado' });
          continue;
        }

        const [duplicate] = await this.dataSource.query(
          `SELECT id FROM \`${schema}\`.\`invoices\` WHERE gateway = 'efi' AND gateway_charge_id = ? LIMIT 1`,
          [chargeId],
        );
        if (duplicate) {
          skipped.push({ row_index: line.row_index, gateway_charge_id: chargeId, reason: 'Cobranca Efi ja importada' });
          continue;
        }

        const paidAt = line.status === 'paid' ? line.paid_at || null : null;
        const gatewayPaidAt = line.status === 'paid' ? paidAt : null;

        const result = await this.dataSource.query(
          `INSERT INTO \`${schema}\`.\`invoices\`
            (contract_id, client_id, reference_month, amount, discount, fine, interest, total, status, due_date,
             paid_at, payment_method, gateway, gateway_charge_id, boleto_barcode, gateway_paid_at, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'boleto', 'efi', ?, ?, ?, ?)`,
          [
            line.contract_id,
            line.client_id,
            line.reference_month,
            line.amount,
            line.discount,
            line.fine,
            line.interest,
            line.total,
            line.status,
            line.due_date,
            paidAt,
            chargeId,
            line.boleto_barcode || null,
            gatewayPaidAt,
            notes,
          ],
        );

        imported.push({
          row_index: line.row_index,
          invoice_id: result.insertId,
          gateway_charge_id: chargeId,
        });
      } catch (e: any) {
        errors.push({
          row_index: line.row_index,
          gateway_charge_id: chargeId || undefined,
          reason: e?.message || 'Erro ao importar linha',
        });
      }
    }

    return {
      imported_count: imported.length,
      skipped_count: skipped.length,
      error_count: errors.length,
      imported,
      skipped,
      errors,
      imported_by: logContext?.userName || null,
    };
  }
}
