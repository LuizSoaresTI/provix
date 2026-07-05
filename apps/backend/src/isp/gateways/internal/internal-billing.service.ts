import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as QRCode from 'qrcode';
import { SaveInternalConfigDto } from '../dto/save-internal-config.dto';
import {
  buildInvoiceTxId,
  detectPixKeyType,
  generatePixPayload,
  normalizeEmvText,
  resolvePixKeyType,
} from './pix-emv.util';

@Injectable()
export class InternalBillingService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  async getConfig(slug: string) {
    const [config] = await this.dataSource.query(
      `SELECT id, pix_key, pix_key_type, merchant_name, merchant_city,
              fine_percent, daily_interest_percent, active, updated_at
       FROM \`provix_isp_${slug}\`.internal_billing_config
       WHERE active = 1
       ORDER BY id DESC
       LIMIT 1`,
    );
    return config || null;
  }

  async getConfigById(slug: string, accountId: number) {
    const [config] = await this.dataSource.query(
      `
      SELECT gc.id, gc.gateway, gc.pix_key, gc.apelido, gc.active,
             p.city AS provider_city
      FROM \`provix_isp_${slug}\`.gateway_configs gc
      JOIN provix_core.providers p ON p.slug = ?
      WHERE gc.id = ?
      LIMIT 1
    `,
      [slug, accountId],
    );
    if (!config) {
      throw new BadRequestException('Conta portadora Internal nao encontrada para este provedor');
    }
    if (config.gateway !== 'internal') {
      throw new BadRequestException('Conta portadora informada nao e do tipo Internal');
    }
    return {
      id: config.id,
      pix_key: config.pix_key,
      pix_key_type: null,
      merchant_name: config.apelido || 'PROVIX ISP',
      merchant_city: normalizeEmvText(config.provider_city || 'BRASIL', 15) || 'BRASIL',
      active: config.active,
    };
  }

  private async resolveConfig(slug: string, accountId?: number) {
    if (accountId != null) {
      return this.getConfigById(slug, accountId);
    }
    return this.getConfig(slug);
  }

  async saveConfig(slug: string, dto: SaveInternalConfigDto) {
    const pixKeyType = resolvePixKeyType(dto.pix_key, dto.pix_key_type);
    const merchantName = normalizeEmvText(dto.merchant_name, 25);
    const merchantCity = normalizeEmvText(dto.merchant_city, 15);

    if (!merchantName || !merchantCity) {
      throw new BadRequestException('Nome do favorecido e cidade sao obrigatorios (padrao EMV)');
    }

    const [existing] = await this.dataSource.query(
      `SELECT id FROM \`provix_isp_${slug}\`.internal_billing_config ORDER BY id DESC LIMIT 1`,
    );

    const finePercent = dto.fine_percent ?? 2;
    const dailyInterest = dto.daily_interest_percent ?? 0.033;

    if (existing) {
      await this.dataSource.query(
        `UPDATE \`provix_isp_${slug}\`.internal_billing_config SET
          pix_key = ?, pix_key_type = ?, merchant_name = ?, merchant_city = ?,
          fine_percent = ?, daily_interest_percent = ?,
          active = 1, updated_at = NOW()
         WHERE id = ?`,
        [dto.pix_key.trim(), pixKeyType, merchantName, merchantCity, finePercent, dailyInterest, existing.id],
      );
    } else {
      await this.dataSource.query(
        `INSERT INTO \`provix_isp_${slug}\`.internal_billing_config
          (pix_key, pix_key_type, merchant_name, merchant_city, fine_percent, daily_interest_percent, active)
         VALUES (?, ?, ?, ?, ?, ?, 1)`,
        [dto.pix_key.trim(), pixKeyType, merchantName, merchantCity, finePercent, dailyInterest],
      );
    }

    return { message: 'Configuracao de Cobranca Interna salva com sucesso' };
  }

  private async getInvoice(slug: string, invoiceId: string) {
    const [invoice] = await this.dataSource.query(
      `
      SELECT i.id, i.amount, i.total, i.status, i.due_date, sp.name AS plan_name
      FROM \`provix_isp_${slug}\`.invoices i
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE i.id = ?
    `,
      [invoiceId],
    );
    if (!invoice) throw new BadRequestException('Fatura nao encontrada');
    if (invoice.status === 'paid') throw new BadRequestException('Fatura ja esta paga');
    return invoice;
  }

  async generatePix(slug: string, invoiceId: string, chargeAmount?: number, accountId?: number) {
    const config = await this.resolveConfig(slug, accountId);
    if (!config) {
      throw new BadRequestException('Cobranca Interna nao configurada para este provedor');
    }

    const invoice = await this.getInvoice(slug, invoiceId);
    const amount = chargeAmount ?? parseFloat(invoice.total ?? invoice.amount);
    if (!amount || amount <= 0) {
      throw new BadRequestException('Valor da fatura invalido');
    }

    const pixKeyType = resolvePixKeyType(config.pix_key, config.pix_key_type);
    const txId = buildInvoiceTxId(invoiceId);
    const payload = generatePixPayload(
      config.pix_key,
      pixKeyType,
      config.merchant_name,
      config.merchant_city,
      amount,
      txId,
    );

    const qrDataUrl = await QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 256,
    });

    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.invoices SET
        gateway = 'internal',
        payment_account_id = ?,
        gateway_charge_id = ?,
        payment_method = 'pix',
        pix_qrcode = ?,
        pix_qrcode_image = ?,
        updated_at = NOW()
      WHERE id = ?
    `,
      [config.id || accountId || null, txId, payload, qrDataUrl, invoiceId],
    );

    return {
      qrcode: payload,
      qrcode_image: qrDataUrl,
      tx_id: txId,
      pix_key: config.pix_key,
      merchant_name: config.merchant_name,
      merchant_city: config.merchant_city,
      valor: amount.toFixed(2),
      manual_settlement: true,
    };
  }
}
