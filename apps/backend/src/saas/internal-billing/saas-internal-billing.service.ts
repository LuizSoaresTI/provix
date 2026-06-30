import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as QRCode from 'qrcode';
import {
  buildInvoiceTxId,
  generatePixPayload,
  normalizeEmvText,
  resolvePixKeyType,
} from '../../isp/gateways/internal/pix-emv.util';
import { SaasInvoicesService } from '../saas-invoices/saas-invoices.service';
import { SaveSaasBillingConfigDto } from './dto/save-saas-billing-config.dto';

@Injectable()
export class SaasInternalBillingService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private saasInvoicesService: SaasInvoicesService,
  ) {}

  private mapPixKeyTypeForEmv(
    storedType: string,
  ): 'cpf' | 'cnpj' | 'email' | 'phone' | 'evp' {
    if (storedType === 'telefone') return 'phone';
    if (storedType === 'aleatoria') return 'evp';
    return storedType as 'cpf' | 'cnpj' | 'email';
  }

  async getConfig() {
    const [config] = await this.dataSource.query(
      `SELECT id, pix_key, pix_key_type, merchant_name, merchant_city, merchant_address, created_at, updated_at
       FROM \`provix_core\`.\`saas_internal_billing_config\`
       ORDER BY id ASC
       LIMIT 1`,
    );
    return config || null;
  }

  async saveConfig(dto: SaveSaasBillingConfigDto) {
    const emvType = this.mapPixKeyTypeForEmv(dto.pix_key_type);
    const pixKeyType = resolvePixKeyType(dto.pix_key, emvType);
    const merchantName = normalizeEmvText(dto.merchant_name, 25);
    const merchantCity = normalizeEmvText(dto.merchant_city, 15);
    const merchantAddress = dto.merchant_address?.trim() || null;

    if (!merchantName || !merchantCity) {
      throw new BadRequestException(
        'Nome do recebedor e cidade sao obrigatorios (padrao EMV)',
      );
    }

    const [existing] = await this.dataSource.query(
      `SELECT id FROM \`provix_core\`.\`saas_internal_billing_config\` ORDER BY id ASC LIMIT 1`,
    );

    if (existing) {
      await this.dataSource.query(
        `UPDATE \`provix_core\`.\`saas_internal_billing_config\` SET
          pix_key = ?, pix_key_type = ?, merchant_name = ?, merchant_city = ?,
          merchant_address = ?, updated_at = NOW()
         WHERE id = ?`,
        [
          dto.pix_key.trim(),
          dto.pix_key_type,
          merchantName,
          merchantCity,
          merchantAddress,
          existing.id,
        ],
      );
    } else {
      await this.dataSource.query(
        `INSERT INTO \`provix_core\`.\`saas_internal_billing_config\`
          (pix_key, pix_key_type, merchant_name, merchant_city, merchant_address)
         VALUES (?, ?, ?, ?, ?)`,
        [
          dto.pix_key.trim(),
          dto.pix_key_type,
          merchantName,
          merchantCity,
          merchantAddress,
        ],
      );
    }

    return { message: 'Configuracao do Gateway Interno salva com sucesso' };
  }

  async preparePixCharge(invoiceId: string) {
    const config = await this.getConfig();
    if (!config) {
      throw new BadRequestException(
        'Gateway Interno do NOC ainda nao foi configurado',
      );
    }

    const invoice = await this.saasInvoicesService.findOne(invoiceId);
    if (invoice.status === 'paid') {
      throw new BadRequestException('Fatura ja esta paga');
    }
    if (invoice.status === 'cancelled') {
      throw new BadRequestException('Fatura cancelada');
    }

    const amount = parseFloat(String(invoice.amount));
    if (!amount || amount <= 0) {
      throw new BadRequestException('Valor da fatura invalido');
    }

    const emvType = this.mapPixKeyTypeForEmv(config.pix_key_type);
    const pixKeyType = resolvePixKeyType(config.pix_key, emvType);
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

    return {
      invoice,
      amount,
      qrcode: payload,
      qrcode_image: qrDataUrl,
      tx_id: txId,
      merchant_name: config.merchant_name,
      merchant_city: config.merchant_city,
      merchant_address: config.merchant_address || null,
      pix_key: config.pix_key,
      pix_key_type: config.pix_key_type,
    };
  }

  async generatePix(invoiceId: string) {
    const charge = await this.preparePixCharge(invoiceId);
    return {
      qrcode: charge.qrcode,
      qrcode_image: charge.qrcode_image,
      tx_id: charge.tx_id,
    };
  }
}
