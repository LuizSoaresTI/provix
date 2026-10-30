import { Injectable, BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { SaveEfiConfigDto } from './dto/save-efi-config.dto';
import { SaveAsaasConfigDto } from './dto/save-asaas-config.dto';
import { SaveSicoobConfigDto } from './dto/save-sicoob-config.dto';
import { EfiService } from './efi/efi.service';
import { AsaasService } from './asaas/asaas.service';
import { SicoobService } from './sicoob/sicoob.service';
import { LytexService } from './lytex/lytex.service';
import { SicrediService } from './sicredi/sicredi.service';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import { InternalBillingService } from './internal/internal-billing.service';
import { encrypt } from '../../common/utils/crypto.util';
import { verifyPfxPassword } from '../../common/utils/verify-pfx.util';
import { saveGatewayCertFile } from '../../common/utils/cert-storage.util';
import {
  assertPaymentAccountActive,
  assertSingleActiveAccountOrThrow,
  resolvePaymentAccount,
} from './gateway-billing.util';

@Injectable()
export class GatewaysService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private efiService: EfiService,
    private asaasService: AsaasService,
    private sicoobService: SicoobService,
    private lytexService: LytexService,
    private sicrediService: SicrediService,
    private activityLogsService: ActivityLogsService,
    private internalBillingService: InternalBillingService,
  ) {}

  private verifySicoobPfx(certPath: string, password: string): void {
    verifyPfxPassword(certPath, password);
  }

  private billingColumns(
    dto: SaveEfiConfigDto | SaveAsaasConfigDto | SaveSicoobConfigDto,
  ): { sql: string[]; params: any[] } {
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
    const [existing] = await this.dataSource.query(
      `SELECT id, pix_cert_path FROM \`provix_isp_${slug}\`.gateway_configs WHERE gateway = 'efi' LIMIT 1`,
    );

    const billing = this.billingColumns(dto);

    if (existing) {
      let certPath: string | null = null;
      if (certFile) {
        certPath = saveGatewayCertFile(slug, existing.id, 'efi', certFile.buffer);
      }
      const updates: string[] = ['sandbox = ?', 'client_id = ?', 'client_secret = ?', 'updated_at = NOW()'];
      const params: any[] = [dto.sandbox ? 1 : 0, dto.client_id, dto.client_secret];
      if (dto.pix_key) {
        updates.push('pix_key = ?');
        params.push(dto.pix_key);
      }
      if (certPath) {
        updates.push('pix_cert_path = ?');
        params.push(certPath);
      }
      updates.push(...billing.sql);
      params.push(...billing.params);
      params.push(existing.id);
      await this.dataSource.query(
        `UPDATE \`provix_isp_${slug}\`.gateway_configs SET ${updates.join(', ')} WHERE id = ?`,
        params,
      );
    } else {
      const result = await this.dataSource.query(
        `INSERT INTO \`provix_isp_${slug}\`.gateway_configs
          (gateway, sandbox, client_id, client_secret, pix_key, pix_cert_path,
           auto_boleto, auto_boleto_months, block_days_after_due)
         VALUES ('efi', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          dto.sandbox ? 1 : 0,
          dto.client_id,
          dto.client_secret,
          dto.pix_key || null,
          null,
          dto.auto_boleto ? 1 : 0,
          dto.auto_boleto_months === 12 ? 12 : 6,
          dto.block_days_after_due ?? 1,
        ],
      );
      const accountId = result.insertId as number;
      if (certFile) {
        const certPath = saveGatewayCertFile(slug, accountId, 'efi', certFile.buffer);
        await this.dataSource.query(
          `UPDATE \`provix_isp_${slug}\`.gateway_configs SET pix_cert_path = ?, updated_at = NOW() WHERE id = ?`,
          [certPath, accountId],
        );
      }
    }

    return { message: 'Configuracao Efi salva com sucesso' };
  }

  async getEfiConfig(slug: string) {
    const [config] = await this.dataSource.query(
      `SELECT id, sandbox, client_id, pix_key, pix_cert_path, active, updated_at,
              auto_boleto, auto_boleto_months, block_days_after_due
       FROM \`provix_isp_${slug}\`.gateway_configs WHERE gateway = 'efi' LIMIT 1`,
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

  async saveSicoobConfig(slug: string, dto: SaveSicoobConfigDto, certFile?: Express.Multer.File) {
    const [existing] = await this.dataSource.query(
      `SELECT id, sicoob_cert_path, sicoob_cert_password FROM \`provix_isp_${slug}\`.gateway_configs WHERE gateway = 'sicoob' LIMIT 1`,
    );

    if (!existing && !certFile) {
      throw new BadRequestException('Certificado Sicoob (.pfx) obrigatorio na primeira configuracao');
    }
    if (!existing?.sicoob_cert_password && !dto.cert_password) {
      throw new BadRequestException('Senha do certificado Sicoob obrigatoria');
    }

    let certPath: string | null = null;
    if (certFile && existing) {
      certPath = saveGatewayCertFile(slug, existing.id, 'sicoob', certFile.buffer);
    }
    if (certPath && !dto.cert_password) {
      throw new BadRequestException('Informe a senha do certificado ao enviar um novo arquivo .pfx');
    }
    if (certPath && dto.cert_password) {
      this.verifySicoobPfx(certPath, dto.cert_password);
    } else if (!certPath && dto.cert_password && existing?.sicoob_cert_path) {
      this.verifySicoobPfx(existing.sicoob_cert_path, dto.cert_password);
    }

    const billing = this.billingColumns(dto);
    const extraSql: string[] = [];
    const extraParams: any[] = [];

    if (dto.fine_percent !== undefined) {
      extraSql.push('fine_percent = ?');
      extraParams.push(dto.fine_percent);
    }
    if (dto.daily_interest_percent !== undefined) {
      extraSql.push('daily_interest_percent = ?');
      extraParams.push(dto.daily_interest_percent);
    }

    const certPasswordEncrypted = dto.cert_password ? encrypt(dto.cert_password) : null;

    if (existing) {
      const updates = [
        'sandbox = ?',
        'client_id = ?',
        'sicoob_numero_cooperativa = ?',
        'sicoob_numero_conta = ?',
        'sicoob_conta_cedente = ?',
        'sicoob_numero_contrato_cobranca = ?',
        'sicoob_pix_key = ?',
        'updated_at = NOW()',
        ...billing.sql,
        ...extraSql,
      ];
      const params = [
        dto.sandbox ? 1 : 0,
        dto.client_id,
        dto.numero_cooperativa,
        dto.numero_conta,
        dto.sicoob_conta_cedente,
        dto.sicoob_numero_contrato_cobranca?.trim() || null,
        dto.pix_key,
        ...billing.params,
        ...extraParams,
      ];

      if (certPath) {
        updates.push('sicoob_cert_path = ?');
        params.push(certPath);
      }
      if (certPasswordEncrypted) {
        updates.push('sicoob_cert_password = ?');
        params.push(certPasswordEncrypted);
      }

      params.push(existing.id);
      await this.dataSource.query(
        `UPDATE \`provix_isp_${slug}\`.gateway_configs SET ${updates.join(', ')} WHERE id = ?`,
        params,
      );
    } else {
      const result = await this.dataSource.query(
        `
        INSERT INTO \`provix_isp_${slug}\`.gateway_configs
          (gateway, sandbox, client_id, client_secret,
           sicoob_cert_path, sicoob_cert_password,
           sicoob_numero_cooperativa, sicoob_numero_conta, sicoob_conta_cedente,
           sicoob_numero_contrato_cobranca, sicoob_pix_key,
           auto_boleto, auto_boleto_months, block_days_after_due,
           fine_percent, daily_interest_percent)
        VALUES ('sicoob', ?, ?, 'sicoob', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        [
          dto.sandbox ? 1 : 0,
          dto.client_id,
          null,
          certPasswordEncrypted,
          dto.numero_cooperativa,
          dto.numero_conta,
          dto.sicoob_conta_cedente,
          dto.sicoob_numero_contrato_cobranca?.trim() || null,
          dto.pix_key,
          dto.auto_boleto ? 1 : 0,
          dto.auto_boleto_months === 12 ? 12 : 6,
          dto.block_days_after_due ?? 1,
          dto.fine_percent ?? 2.0,
          dto.daily_interest_percent ?? 0.033,
        ],
      );
      const accountId = result.insertId as number;
      if (certFile) {
        certPath = saveGatewayCertFile(slug, accountId, 'sicoob', certFile.buffer);
        if (!dto.cert_password) {
          throw new BadRequestException('Informe a senha do certificado ao enviar um novo arquivo .pfx');
        }
        this.verifySicoobPfx(certPath, dto.cert_password);
        await this.dataSource.query(
          `UPDATE \`provix_isp_${slug}\`.gateway_configs SET sicoob_cert_path = ?, updated_at = NOW() WHERE id = ?`,
          [certPath, accountId],
        );
      }
    }

    return { message: 'Configuracao Sicoob salva com sucesso' };
  }

  async getSicoobConfig(slug: string) {
    const [config] = await this.dataSource.query(
      `
      SELECT id, sandbox, client_id, active, updated_at,
             sicoob_numero_cooperativa, sicoob_numero_conta, sicoob_conta_cedente,
             sicoob_numero_contrato_cobranca, sicoob_pix_key,
             sicoob_cert_path,
             auto_boleto, auto_boleto_months, block_days_after_due,
             fine_percent, daily_interest_percent,
             (sicoob_cert_path IS NOT NULL AND sicoob_cert_path != '') AS cert_configured
      FROM \`provix_isp_${slug}\`.gateway_configs WHERE gateway = 'sicoob' LIMIT 1
    `,
    );
    return config || null;
  }

  async registerSicoobWebhook(slug: string) {
    const result = await this.sicoobService.registrarWebhook(slug);
    return { message: 'Webhook Sicoob registrado com sucesso', result };
  }

  async registerSicoobWebhookBoleto(slug: string) {
    const result = await this.sicoobService.registrarWebhookBoleto(slug);
    return { message: 'Webhook de boleto Sicoob registrado com sucesso', result };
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

    const [sicoob] = await this.dataSource.query(
      `SELECT id, gateway, sandbox FROM \`${schema}\`.gateway_configs
       WHERE gateway = 'sicoob' AND active = 1 LIMIT 1`,
    );
    if (sicoob) {
      gateways.push({ value: 'sicoob', label: 'Sicoob', sandbox: sicoob.sandbox });
    }

    const [lytex] = await this.dataSource.query(
      `SELECT id, gateway, sandbox FROM \`${schema}\`.gateway_configs
       WHERE gateway = 'lytex' AND active = 1 LIMIT 1`,
    );
    if (lytex) {
      gateways.push({ value: 'lytex', label: 'Lytex', sandbox: lytex.sandbox });
    }

    const [sicredi] = await this.dataSource.query(
      `SELECT id, gateway, sandbox FROM \`${schema}\`.gateway_configs
       WHERE gateway = 'sicredi' AND active = 1 LIMIT 1`,
    );
    if (sicredi) {
      gateways.push({ value: 'sicredi', label: 'Sicredi', sandbox: sicredi.sandbox });
    }

    const [internalGateway] = await this.dataSource.query(
      `SELECT id FROM \`${schema}\`.gateway_configs
       WHERE gateway = 'internal' AND active = 1 LIMIT 1`,
    );
    const [internalLegacy] = await this.dataSource.query(
      `SELECT id FROM \`${schema}\`.internal_billing_config WHERE active = 1 LIMIT 1`,
    );
    if (internalGateway || internalLegacy) {
      gateways.push({ value: 'internal', label: 'Cobranca Interna' });
    }

    return gateways;
  }

  async getAccountsByType(slug: string) {
    const schema = `provix_isp_${slug}`;
    const accountRows = await this.dataSource.query(
      `
      SELECT id, gateway, apelido, is_default
      FROM \`${schema}\`.gateway_configs
      WHERE active = 1
      ORDER BY gateway ASC, is_default DESC, id ASC
    `,
    );

    const accountsByType: Record<
      string,
      { id: number; apelido: string | null; is_default: boolean }[]
    > = {};

    for (const row of accountRows) {
      const key = row.gateway as string;
      if (!accountsByType[key]) {
        accountsByType[key] = [];
      }
      accountsByType[key].push({
        id: row.id,
        apelido: row.apelido,
        is_default: !!row.is_default,
      });
    }

    return accountsByType;
  }

  async generateCharge(
    slug: string,
    invoiceId: string,
    method: 'pix' | 'boleto',
    gateway: 'efi' | 'asaas' | 'internal' | 'sicoob' | 'lytex' | 'sicredi',
  ) {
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
    if (!row) {
      throw new BadRequestException('Fatura nao encontrada');
    }

    const gatewayType =
      String(row.contract_gateway || '').trim() || String(gateway || '').trim();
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

    if (resolved.gateway !== gateway) {
      throw new BadRequestException(
        `O contrato esta vinculado ao portador ${resolved.gateway} (conta #${resolved.accountId}). Selecione o gateway correto ou altere o portador do contrato.`,
      );
    }

    const accountId = resolved.accountId;
    if (gateway === 'internal') {
      if (method !== 'pix') {
        throw new BadRequestException('Cobranca Interna suporta apenas PIX');
      }
      return this.internalBillingService.generatePix(slug, invoiceId, undefined, accountId);
    }
    if (gateway === 'efi') {
      if (method === 'pix') return this.efiService.generatePix(slug, invoiceId, accountId);
      if (method === 'boleto') return this.efiService.generateBoleto(slug, invoiceId, accountId);
    }
    if (gateway === 'asaas') {
      if (method === 'pix') return this.asaasService.generatePix(slug, invoiceId, accountId);
      if (method === 'boleto') return this.asaasService.generateBoleto(slug, invoiceId, accountId);
    }
    if (gateway === 'sicoob') {
      if (method === 'pix') return this.sicoobService.generatePix(slug, invoiceId, accountId);
      if (method === 'boleto') return this.sicoobService.generateBoleto(slug, invoiceId, accountId);
    }
    if (gateway === 'lytex') {
      if (method === 'pix') return this.lytexService.generatePix(slug, invoiceId, accountId);
      if (method === 'boleto') return this.lytexService.generateBoleto(slug, invoiceId, accountId);
    }
    if (gateway === 'sicredi') {
      if (method === 'pix') {
        const [fatura] = await this.dataSource.query(
          `
          SELECT i.id, i.contract_id, ct.client_id
          FROM \`provix_isp_${slug}\`.invoices i
          JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = i.contract_id
          WHERE i.id = ?
          LIMIT 1
        `,
          [invoiceId],
        );
        if (fatura) {
          try {
            await this.activityLogsService.log(slug, {
              clientId: fatura.client_id,
              contractId: fatura.contract_id,
              userName: 'Sicredi',
              relatedObject: `Fatura #${fatura.id}`,
              action: 'Pedido de PIX em conta Sicredi: a API de Cobranca nao emite Pix avulso. Foi gerado o boleto, que no modo HIBRIDO ja inclui o QR Pix.',
            });
          } catch {
            /* a emissao do boleto segue */
          }
        }
      }
      return this.sicrediService.emitirBoleto(slug, invoiceId, accountId);
    }
    throw new BadRequestException('Gateway ou metodo invalido');
  }
}
