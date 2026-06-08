import { Injectable, BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { SaveEfiConfigDto } from './dto/save-efi-config.dto';
import { SaveAsaasConfigDto } from './dto/save-asaas-config.dto';
import { EfiService } from './efi/efi.service';
import { AsaasService } from './asaas/asaas.service';
import { InternalBillingService } from './internal/internal-billing.service';
import * as fs from 'fs';
import * as path from 'path';
import { getCertsDir } from '../../common/paths';

@Injectable()
export class GatewaysService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private efiService: EfiService,
    private asaasService: AsaasService,
    private internalBillingService: InternalBillingService,
  ) {}

  private billingColumns(dto: SaveEfiConfigDto | SaveAsaasConfigDto): { sql: string[]; params: any[] } {
    const sql: string[] = [];
    const params: any[] = [];
    if (dto.auto_boleto !== undefined) {
      sql.push('auto_boleto = ?');
      params.push(dto.auto_boleto ? 1 : 0);
    }
    if (dto.auto_boleto_months !== undefined) {
      sql.push('auto_boleto_months = ?');
      params.push(dto.auto_boleto_months === 12 ? 12 : 6);
    }
    if (dto.block_days_after_due !== undefined) {
      sql.push('block_days_after_due = ?');
      params.push(dto.block_days_after_due);
    }
    return { sql, params };
  }

  async saveEfiConfig(slug: string, dto: SaveEfiConfigDto, certFile?: Express.Multer.File) {
    let certPath: string | null = null;
    if (certFile) {
      const certDir = getCertsDir(slug);
      certPath = path.join(certDir, `efi_cert_${Date.now()}.p12`);
      fs.writeFileSync(certPath, certFile.buffer);
    }

    const [existing] = await this.dataSource.query(
      `SELECT id, pix_cert_path FROM \`provix_isp_${slug}\`.gateway_configs WHERE gateway = 'efi' LIMIT 1`
    );

    const billing = this.billingColumns(dto);

    if (existing) {
      const updates: string[] = ['sandbox = ?', 'client_id = ?', 'client_secret = ?', 'updated_at = NOW()'];
      const params: any[] = [dto.sandbox ? 1 : 0, dto.client_id, dto.client_secret];
      if (dto.pix_key) { updates.push('pix_key = ?'); params.push(dto.pix_key); }
      if (certPath) { updates.push('pix_cert_path = ?'); params.push(certPath); }
      updates.push(...billing.sql);
      params.push(...billing.params);
      params.push(existing.id);
      await this.dataSource.query(
        `UPDATE \`provix_isp_${slug}\`.gateway_configs SET ${updates.join(', ')} WHERE id = ?`, params
      );
    } else {
      await this.dataSource.query(
        `INSERT INTO \`provix_isp_${slug}\`.gateway_configs
          (gateway, sandbox, client_id, client_secret, pix_key, pix_cert_path,
           auto_boleto, auto_boleto_months, block_days_after_due)
         VALUES ('efi', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          dto.sandbox ? 1 : 0,
          dto.client_id,
          dto.client_secret,
          dto.pix_key || null,
          certPath,
          dto.auto_boleto ? 1 : 0,
          dto.auto_boleto_months === 12 ? 12 : 6,
          dto.block_days_after_due ?? 1,
        ],
      );
    }

    return { message: 'Configuração Efí salva com sucesso' };
  }

  async getEfiConfig(slug: string) {
    const [config] = await this.dataSource.query(
      `SELECT id, sandbox, client_id, pix_key, pix_cert_path, active, updated_at,
              auto_boleto, auto_boleto_months, block_days_after_due
       FROM \`provix_isp_${slug}\`.gateway_configs WHERE gateway = 'efi' LIMIT 1`
    );
    return config || null;
  }

  async saveAsaasConfig(slug: string, dto: SaveAsaasConfigDto) {
    const [existing] = await this.dataSource.query(
      `SELECT id FROM \`provix_isp_${slug}\`.gateway_configs WHERE gateway = 'asaas' LIMIT 1`,
    );

    const billing = this.billingColumns(dto);

    if (existing) {
      const updates = ['sandbox = ?', 'client_secret = ?', 'updated_at = NOW()', ...billing.sql];
      const params = [dto.sandbox ? 1 : 0, dto.api_key, ...billing.params, existing.id];
      await this.dataSource.query(
        `UPDATE \`provix_isp_${slug}\`.gateway_configs SET ${updates.join(', ')} WHERE id = ?`,
        params,
      );
    } else {
      await this.dataSource.query(
        `
        INSERT INTO \`provix_isp_${slug}\`.gateway_configs
          (gateway, sandbox, client_id, client_secret,
           auto_boleto, auto_boleto_months, block_days_after_due)
        VALUES ('asaas', ?, 'asaas', ?, ?, ?, ?)
      `,
        [
          dto.sandbox ? 1 : 0,
          dto.api_key,
          dto.auto_boleto ? 1 : 0,
          dto.auto_boleto_months === 12 ? 12 : 6,
          dto.block_days_after_due ?? 1,
        ],
      );
    }

    return { message: 'Configuracao Asaas salva com sucesso' };
  }

  async getAsaasConfig(slug: string) {
    const [config] = await this.dataSource.query(
      `SELECT id, sandbox, active, updated_at,
              auto_boleto, auto_boleto_months, block_days_after_due,
              CONCAT(LEFT(client_secret, 8), '...') AS api_key_preview
       FROM \`provix_isp_${slug}\`.gateway_configs WHERE gateway = 'asaas' LIMIT 1`,
    );
    return config || null;
  }

  async getConfigured(slug: string) {
    const gateways: { value: string; label: string; sandbox?: number }[] = [];
    const schema = `provix_isp_${slug}`;

    const [efi] = await this.dataSource.query(
      `SELECT id, gateway, sandbox FROM \`${schema}\`.gateway_configs
       WHERE gateway = 'efi' AND active = 1 LIMIT 1`,
    );
    if (efi) {
      gateways.push({ value: 'efi', label: 'Gerencianet Efi', sandbox: efi.sandbox });
    }

    const [asaas] = await this.dataSource.query(
      `SELECT id, gateway, sandbox FROM \`${schema}\`.gateway_configs
       WHERE gateway = 'asaas' AND active = 1 LIMIT 1`,
    );
    if (asaas) {
      gateways.push({ value: 'asaas', label: 'Asaas', sandbox: asaas.sandbox });
    }

    const [internal] = await this.dataSource.query(
      `SELECT id FROM \`${schema}\`.internal_billing_config WHERE active = 1 LIMIT 1`,
    );
    if (internal) {
      gateways.push({ value: 'internal', label: 'Cobranca Interna' });
    }

    return gateways;
  }

  async generateCharge(
    slug: string,
    invoiceId: string,
    method: 'pix' | 'boleto',
    gateway: 'efi' | 'asaas' | 'internal',
  ) {
    if (gateway === 'internal') {
      if (method !== 'pix') {
        throw new BadRequestException('Cobranca Interna suporta apenas PIX');
      }
      return this.internalBillingService.generatePix(slug, invoiceId);
    }
    if (gateway === 'efi') {
      if (method === 'pix') return this.efiService.generatePix(slug, invoiceId);
      if (method === 'boleto') return this.efiService.generateBoleto(slug, invoiceId);
    }
    if (gateway === 'asaas') {
      if (method === 'pix') return this.asaasService.generatePix(slug, invoiceId);
      if (method === 'boleto') return this.asaasService.generateBoleto(slug, invoiceId);
    }
    throw new BadRequestException('Gateway ou metodo invalido');
  }
}
