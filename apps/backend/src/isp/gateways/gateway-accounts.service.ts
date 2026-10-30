import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { saveGatewayCertFile } from '../../common/utils/cert-storage.util';
import { encrypt } from '../../common/utils/crypto.util';
import { verifyPfxPassword } from '../../common/utils/verify-pfx.util';
import { randomBytes } from 'crypto';
import { LytexService } from './lytex/lytex.service';
import { SicrediService } from './sicredi/sicredi.service';
import {
  CreateGatewayAccountDto,
  GatewayAccountType,
} from './dto/create-gateway-account.dto';
import { UpdateGatewayAccountDto } from './dto/update-gateway-account.dto';
import { buildAccountWebhookUrls } from './gateway-webhook.util';

type GatewayAccountRow = {
  id: number;
  gateway: GatewayAccountType;
  apelido: string | null;
  sandbox: number;
  active: number;
  is_default: number;
  client_id: string;
  client_secret: string;
  pix_key: string | null;
  pix_holder_name: string | null;
  pix_cert_path: string | null;
  sicoob_cert_path: string | null;
  sicoob_cert_password: string | null;
  sicoob_numero_cooperativa: string | null;
  sicoob_numero_conta: string | null;
  sicoob_conta_cedente: string | null;
  sicoob_numero_contrato_cobranca: string | null;
  sicoob_pix_key: string | null;
  auto_boleto: number;
  auto_boleto_months: number;
  block_days_after_due: number;
  fine_percent?: number;
  daily_interest_percent?: number;
  sicredi_cooperativa?: string | null;
  sicredi_posto?: string | null;
  sicredi_codigo_beneficiario?: string | null;
  sicredi_tipo_cobranca?: string | null;
  qr_validade_apos_vencimento_dias?: number | null;
  reabrir_fatura_estorno?: number | null;
  migracao_boletos_habilitada?: number | null;
  sicredi_webhook_token?: string | null;
  created_at: Date;
  updated_at: Date;
};

@Injectable()
export class GatewayAccountsService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private lytexService: LytexService,
    private sicrediService: SicrediService,
  ) {}

  private schema(slug: string): string {
    return `provix_isp_${slug}`;
  }

  private async columnExists(slug: string, column: string): Promise<boolean> {
    const schema = this.schema(slug);
    const rows = await this.dataSource.query(
      `
      SELECT 1 FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'gateway_configs' AND COLUMN_NAME = ?
      LIMIT 1
    `,
      [schema, column],
    );
    return rows.length > 0;
  }

  private billingValues(
    dto: CreateGatewayAccountDto | UpdateGatewayAccountDto,
    defaults?: GatewayAccountRow,
  ): { auto_boleto: number; auto_boleto_months: number; block_days_after_due: number } {
    return {
      auto_boleto:
        dto.auto_boleto !== undefined
          ? dto.auto_boleto
            ? 1
            : 0
          : defaults?.auto_boleto ?? 0,
      auto_boleto_months:
        dto.auto_boleto_months !== undefined
          ? dto.auto_boleto_months === 12
            ? 12
            : 6
          : defaults?.auto_boleto_months ?? 6,
      block_days_after_due:
        dto.block_days_after_due !== undefined
          ? dto.block_days_after_due
          : defaults?.block_days_after_due ?? 1,
    };
  }

  private assertSicrediCodigos(
    dto: {
      sicredi_cooperativa?: string;
      sicredi_posto?: string;
      sicredi_codigo_beneficiario?: string;
    },
    obrigatorio: boolean,
  ): void {
    this.assertCodigoSicredi(dto.sicredi_cooperativa, 4, 'Cooperativa', obrigatorio);
    this.assertCodigoSicredi(dto.sicredi_posto, 2, 'Posto', obrigatorio);
    this.assertCodigoSicredi(dto.sicredi_codigo_beneficiario, 5, 'Codigo do beneficiario', obrigatorio);
  }

  private assertCodigoSicredi(valor: string | undefined, tamanho: number, nome: string, obrigatorio: boolean): void {
    if (valor === undefined || valor === '') {
      if (obrigatorio) throw new BadRequestException(`${nome} Sicredi e obrigatorio`);
      return;
    }
    if (!new RegExp(`^\\d{${tamanho}}$`).test(valor)) {
      throw new BadRequestException(`${nome} Sicredi deve ter ${tamanho} digitos`);
    }
  }

  private async assertSicrediColumns(slug: string): Promise<void> {
    const colunas = [
      'sicredi_cooperativa',
      'sicredi_posto',
      'sicredi_codigo_beneficiario',
      'sicredi_tipo_cobranca',
      'qr_validade_apos_vencimento_dias',
      'reabrir_fatura_estorno',
      'migracao_boletos_habilitada',
      'sicredi_webhook_token',
    ];
    for (const coluna of colunas) {
      if (!(await this.columnExists(slug, coluna))) {
        throw new BadRequestException(`Coluna ${coluna} ausente. Aplique a migration v091 neste provedor.`);
      }
    }
  }

  async testarConexaoSicredi(slug: string, accountId: number) {
    return this.sicrediService.testarConexao(slug, accountId);
  }

  private assertEfiCredentialFormat(clientId?: string, clientSecret?: string): void {
    if (clientId?.trim() && !clientId.trim().startsWith('Client_Id_')) {
      throw new BadRequestException(
        'Client ID da Efí deve comecar com Client_Id_ (copie do painel Efí > API)',
      );
    }
    if (clientSecret?.trim() && !clientSecret.trim().startsWith('Client_Secret_')) {
      throw new BadRequestException(
        'Client Secret da Efí deve comecar com Client_Secret_ (nao use senha do certificado .p12)',
      );
    }
  }

  private validateCreateFields(dto: CreateGatewayAccountDto, hasCertFile: boolean): void {
    switch (dto.gateway) {
      case 'efi':
        if (!dto.client_id?.trim()) {
          throw new BadRequestException('client_id e obrigatorio para conta Efi');
        }
        if (!dto.client_secret?.trim()) {
          throw new BadRequestException('client_secret e obrigatorio para conta Efi');
        }
        this.assertEfiCredentialFormat(dto.client_id, dto.client_secret);
        break;
      case 'asaas':
        if (!dto.api_key?.trim()) {
          throw new BadRequestException('api_key e obrigatoria para conta Asaas');
        }
        break;
      case 'sicoob':
        if (!dto.client_id?.trim()) {
          throw new BadRequestException('client_id e obrigatorio para conta Sicoob');
        }
        if (!dto.numero_cooperativa?.trim()) {
          throw new BadRequestException('numero_cooperativa e obrigatorio para conta Sicoob');
        }
        if (!dto.numero_conta?.trim()) {
          throw new BadRequestException('numero_conta e obrigatorio para conta Sicoob');
        }
        if (!dto.sicoob_conta_cedente?.trim()) {
          throw new BadRequestException('sicoob_conta_cedente e obrigatorio para conta Sicoob');
        }
        if (!dto.pix_key?.trim()) {
          throw new BadRequestException('pix_key e obrigatoria para conta Sicoob');
        }
        if (!hasCertFile) {
          throw new BadRequestException('Certificado Sicoob (.pfx) obrigatorio na criacao da conta');
        }
        if (!dto.cert_password?.trim()) {
          throw new BadRequestException('Senha do certificado Sicoob e obrigatoria na criacao da conta');
        }
        break;
      case 'internal':
        if (!dto.pix_key?.trim()) {
          throw new BadRequestException('pix_key e obrigatoria para conta Internal');
        }
        if (!dto.pix_holder_name?.trim()) {
          throw new BadRequestException(
            'pix_holder_name e obrigatorio para conta Internal (nome do titular da chave Pix)',
          );
        }
        break;
      case 'lytex':
        if (!dto.client_id?.trim()) {
          throw new BadRequestException('client_id e obrigatorio para conta Lytex');
        }
        if (!dto.client_secret?.trim()) {
          throw new BadRequestException('client_secret e obrigatorio para conta Lytex');
        }
        break;
      case 'sicredi':
        if (!dto.x_api_key?.trim()) {
          throw new BadRequestException('x_api_key e obrigatoria para conta Sicredi');
        }
        if (!dto.codigo_acesso?.trim()) {
          throw new BadRequestException('codigo_acesso e obrigatorio para conta Sicredi');
        }
        this.assertSicrediCodigos(dto, true);
        break;
      default:
        throw new BadRequestException('Tipo de gateway invalido');
    }
  }

  private mapListRow(
    row: {
      id: number;
      gateway: string;
      apelido: string | null;
      pix_holder_name?: string | null;
      sandbox: number;
      active: number;
      is_default: number;
      created_at: Date;
      updated_at: Date;
    },
    hasPixHolderName: boolean,
  ) {
    const base = {
      id: row.id,
      gateway: row.gateway,
      apelido: row.apelido,
      sandbox: !!row.sandbox,
      active: !!row.active,
      is_default: !!row.is_default,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
    if (hasPixHolderName && row.gateway === 'internal') {
      return { ...base, pix_holder_name: row.pix_holder_name ?? null };
    }
    return base;
  }

  private mapDetailRow(row: GatewayAccountRow) {
    const base = {
      id: row.id,
      gateway: row.gateway,
      apelido: row.apelido,
      sandbox: !!row.sandbox,
      active: !!row.active,
      is_default: !!row.is_default,
      auto_boleto: !!row.auto_boleto,
      auto_boleto_months: row.auto_boleto_months,
      block_days_after_due: row.block_days_after_due,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };

    if (row.gateway === 'efi') {
      return {
        ...base,
        client_id: row.client_id,
        pix_key: row.pix_key,
        pix_cert_path: row.pix_cert_path,
        cert_configured: !!(row.pix_cert_path && row.pix_cert_path !== ''),
      };
    }

    if (row.gateway === 'asaas') {
      return {
        ...base,
        api_key_preview:
          row.client_secret && row.client_secret.length > 8
            ? `${row.client_secret.substring(0, 8)}...`
            : row.client_secret
              ? '********'
              : null,
      };
    }

    if (row.gateway === 'sicoob') {
      return {
        ...base,
        client_id: row.client_id,
        sicoob_numero_cooperativa: row.sicoob_numero_cooperativa,
        sicoob_numero_conta: row.sicoob_numero_conta,
        sicoob_conta_cedente: row.sicoob_conta_cedente,
        sicoob_numero_contrato_cobranca: row.sicoob_numero_contrato_cobranca,
        sicoob_pix_key: row.sicoob_pix_key,
        sicoob_cert_path: row.sicoob_cert_path,
        cert_configured: !!(row.sicoob_cert_path && row.sicoob_cert_path !== ''),
        fine_percent: row.fine_percent ?? null,
        daily_interest_percent: row.daily_interest_percent ?? null,
      };
    }

    if (row.gateway === 'lytex') {
      return {
        ...base,
        client_id: row.client_id,
        fine_percent: row.fine_percent ?? null,
        daily_interest_percent: row.daily_interest_percent ?? null,
      };
    }

    if (row.gateway === 'sicredi') {
      return {
        ...base,
        x_api_key_configurada: !!row.client_id,
        codigo_acesso_configurado: !!row.client_secret,
        webhook_token_configurado: !!row.sicredi_webhook_token,
        sicredi_cooperativa: row.sicredi_cooperativa ?? null,
        sicredi_posto: row.sicredi_posto ?? null,
        sicredi_codigo_beneficiario: row.sicredi_codigo_beneficiario ?? null,
        sicredi_tipo_cobranca: row.sicredi_tipo_cobranca || 'HIBRIDO',
        qr_validade_apos_vencimento_dias: row.qr_validade_apos_vencimento_dias ?? 30,
        reabrir_fatura_estorno: !!row.reabrir_fatura_estorno,
        migracao_boletos_habilitada: !!row.migracao_boletos_habilitada,
        fine_percent: row.fine_percent ?? null,
        daily_interest_percent: row.daily_interest_percent ?? null,
      };
    }

    return {
      ...base,
      pix_key: row.pix_key,
      pix_holder_name: row.pix_holder_name ?? null,
      fine_percent: row.fine_percent ?? null,
      daily_interest_percent: row.daily_interest_percent ?? null,
    };
  }

  private async findAccountRow(slug: string, id: number): Promise<GatewayAccountRow> {
    const schema = this.schema(slug);
    const hasFine = await this.columnExists(slug, 'fine_percent');
    const hasDaily = await this.columnExists(slug, 'daily_interest_percent');
    const hasPixHolderName = await this.columnExists(slug, 'pix_holder_name');

    const fineCols = hasFine ? ', fine_percent' : '';
    const dailyCols = hasDaily ? ', daily_interest_percent' : '';
    const pixHolderCols = hasPixHolderName ? ', pix_holder_name' : '';

    const hasDeletedAt = await this.columnExists(slug, 'deleted_at');
    const deletedCol = hasDeletedAt ? ', deleted_at' : '';
    const hasSicredi = await this.columnExists(slug, 'sicredi_cooperativa');
    const sicrediCols = hasSicredi
      ? `, sicredi_cooperativa, sicredi_posto, sicredi_codigo_beneficiario, sicredi_tipo_cobranca,
         qr_validade_apos_vencimento_dias, reabrir_fatura_estorno, migracao_boletos_habilitada,
         sicredi_webhook_token`
      : '';

    const [row] = await this.dataSource.query(
      `
      SELECT id, gateway, apelido, sandbox, active, is_default,
             client_id, client_secret, pix_key, pix_cert_path,
             sicoob_cert_path, sicoob_cert_password,
             sicoob_numero_cooperativa, sicoob_numero_conta, sicoob_conta_cedente,
             sicoob_numero_contrato_cobranca, sicoob_pix_key,
             auto_boleto, auto_boleto_months, block_days_after_due,
             created_at, updated_at
             ${fineCols}${dailyCols}${pixHolderCols}${deletedCol}${sicrediCols}
      FROM \`${schema}\`.gateway_configs
      WHERE id = ?
      LIMIT 1
    `,
      [id],
    );

    if (!row) {
      throw new NotFoundException('Conta portadora nao encontrada');
    }
    if (row.deleted_at) {
      throw new NotFoundException('Conta portadora nao encontrada');
    }

    return row;
  }

  async listAccounts(slug: string, type?: string) {
    const schema = this.schema(slug);
    const params: string[] = [];
    let typeFilter = '';
    const hasPixHolderName = await this.columnExists(slug, 'pix_holder_name');
    const pixHolderCol = hasPixHolderName ? ', pix_holder_name' : '';

    if (type) {
      if (!['efi', 'asaas', 'sicoob', 'internal', 'lytex', 'sicredi'].includes(type)) {
        throw new BadRequestException('Filtro type invalido');
      }
      typeFilter = ' AND gateway = ?';
      params.push(type);
    }

    const hasDeletedAt = await this.columnExists(slug, 'deleted_at');
    const deletedFilter = hasDeletedAt ? ' AND deleted_at IS NULL' : '';

    const rows = await this.dataSource.query(
      `
      SELECT id, gateway, apelido, sandbox, active, is_default, created_at, updated_at
             ${pixHolderCol}
      FROM \`${schema}\`.gateway_configs
      WHERE 1=1${typeFilter}${deletedFilter}
      ORDER BY gateway ASC, is_default DESC, id ASC
    `,
      params,
    );

    return rows.map((row: GatewayAccountRow) => this.mapListRow(row, hasPixHolderName));
  }

  async getAccount(slug: string, id: number) {
    const row = await this.findAccountRow(slug, id);
    const detail = this.mapDetailRow(row);
    const webhookUrls = buildAccountWebhookUrls(row.gateway, slug, row.id);
    if (!Object.keys(webhookUrls).length) {
      return detail;
    }
    return {
      ...detail,
      webhook_urls: webhookUrls,
    };
  }

  async createAccount(
    slug: string,
    dto: CreateGatewayAccountDto,
    certFile?: Express.Multer.File,
  ) {
    this.validateCreateFields(dto, !!certFile);

    const schema = this.schema(slug);
    const billing = this.billingValues(dto);
    const active = dto.active === undefined ? 1 : dto.active ? 1 : 0;

    const hasDeletedAt = await this.columnExists(slug, 'deleted_at');
    const deletedFilter = hasDeletedAt ? ' AND deleted_at IS NULL' : '';
    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM \`${schema}\`.gateway_configs WHERE gateway = ?${deletedFilter}`,
      [dto.gateway],
    );
    const isDefault = Number(countRow.total) === 0 ? 1 : 0;

    const hasFine = await this.columnExists(slug, 'fine_percent');
    const hasDaily = await this.columnExists(slug, 'daily_interest_percent');
    const hasPixHolderName = await this.columnExists(slug, 'pix_holder_name');

    if (dto.gateway === 'efi') {
      const cols = [
        'gateway',
        'apelido',
        'sandbox',
        'client_id',
        'client_secret',
        'pix_key',
        'pix_cert_path',
        'auto_boleto',
        'auto_boleto_months',
        'block_days_after_due',
        'active',
        'is_default',
      ];
      const vals = [
        'efi',
        dto.apelido.trim(),
        dto.sandbox ? 1 : 0,
        dto.client_id!.trim(),
        dto.client_secret!.trim(),
        dto.pix_key?.trim() || null,
        null,
        billing.auto_boleto,
        billing.auto_boleto_months,
        billing.block_days_after_due,
        active,
        isDefault,
      ];
      const result = await this.dataSource.query(
        `INSERT INTO \`${schema}\`.gateway_configs (${cols.map((c) => `\`${c}\``).join(', ')})
         VALUES (${cols.map(() => '?').join(', ')})`,
        vals,
      );
      const accountId = result.insertId as number;
      if (certFile) {
        const certPath = saveGatewayCertFile(slug, accountId, 'efi', certFile.buffer);
        await this.dataSource.query(
          `UPDATE \`${schema}\`.gateway_configs SET pix_cert_path = ?, updated_at = NOW() WHERE id = ?`,
          [certPath, accountId],
        );
      }
      return this.getAccount(slug, accountId);
    }

    if (dto.gateway === 'asaas') {
      const result = await this.dataSource.query(
        `
        INSERT INTO \`${schema}\`.gateway_configs
          (gateway, apelido, sandbox, client_id, client_secret,
           auto_boleto, auto_boleto_months, block_days_after_due, active, is_default)
        VALUES ('asaas', ?, ?, 'asaas', ?, ?, ?, ?, ?, ?)
      `,
        [
          dto.apelido.trim(),
          dto.sandbox ? 1 : 0,
          dto.api_key!.trim(),
          billing.auto_boleto,
          billing.auto_boleto_months,
          billing.block_days_after_due,
          active,
          isDefault,
        ],
      );
      return this.getAccount(slug, result.insertId);
    }

    if (dto.gateway === 'sicoob') {
      const certPasswordEncrypted = encrypt(dto.cert_password!.trim());
      const cols = [
        'gateway',
        'apelido',
        'sandbox',
        'client_id',
        'client_secret',
        'sicoob_cert_path',
        'sicoob_cert_password',
        'sicoob_numero_cooperativa',
        'sicoob_numero_conta',
        'sicoob_conta_cedente',
        'sicoob_numero_contrato_cobranca',
        'sicoob_pix_key',
        'auto_boleto',
        'auto_boleto_months',
        'block_days_after_due',
        'active',
        'is_default',
      ];
      const vals = [
        'sicoob',
        dto.apelido.trim(),
        dto.sandbox ? 1 : 0,
        dto.client_id!.trim(),
        'sicoob',
        null,
        certPasswordEncrypted,
        dto.numero_cooperativa!.trim(),
        dto.numero_conta!.trim(),
        dto.sicoob_conta_cedente!.trim(),
        dto.sicoob_numero_contrato_cobranca?.trim() || null,
        dto.pix_key!.trim(),
        billing.auto_boleto,
        billing.auto_boleto_months,
        billing.block_days_after_due,
        active,
        isDefault,
      ];
      if (hasFine) {
        cols.push('fine_percent');
        vals.push(dto.fine_percent ?? 2.0);
      }
      if (hasDaily) {
        cols.push('daily_interest_percent');
        vals.push(dto.daily_interest_percent ?? 0.033);
      }
      const result = await this.dataSource.query(
        `INSERT INTO \`${schema}\`.gateway_configs (${cols.map((c) => `\`${c}\``).join(', ')})
         VALUES (${cols.map(() => '?').join(', ')})`,
        vals,
      );
      const accountId = result.insertId as number;
      if (certFile) {
        const certPath = saveGatewayCertFile(slug, accountId, 'sicoob', certFile.buffer);
        verifyPfxPassword(certPath, dto.cert_password!);
        await this.dataSource.query(
          `UPDATE \`${schema}\`.gateway_configs SET sicoob_cert_path = ?, updated_at = NOW() WHERE id = ?`,
          [certPath, accountId],
        );
      }
      return this.getAccount(slug, accountId);
    }

    if (dto.gateway === 'lytex') {
      await this.lytexService.verifyCredentials(
        dto.client_id!.trim(),
        dto.client_secret!.trim(),
        !!dto.sandbox,
      );
      const cols = [
        'gateway',
        'apelido',
        'sandbox',
        'client_id',
        'client_secret',
        'auto_boleto',
        'auto_boleto_months',
        'block_days_after_due',
        'active',
        'is_default',
      ];
      const vals: unknown[] = [
        'lytex',
        dto.apelido.trim(),
        dto.sandbox ? 1 : 0,
        dto.client_id!.trim(),
        dto.client_secret!.trim(),
        billing.auto_boleto,
        billing.auto_boleto_months,
        billing.block_days_after_due,
        active,
        isDefault,
      ];
      if (hasFine) {
        cols.push('fine_percent');
        vals.push(dto.fine_percent ?? 2.0);
      }
      if (hasDaily) {
        cols.push('daily_interest_percent');
        vals.push(dto.daily_interest_percent ?? 0.033);
      }
      const result = await this.dataSource.query(
        `INSERT INTO \`${schema}\`.gateway_configs (${cols.map((c) => `\`${c}\``).join(', ')})
         VALUES (${cols.map(() => '?').join(', ')})`,
        vals,
      );
      return this.getAccount(slug, result.insertId);
    }

    if (dto.gateway === 'sicredi') {
      await this.assertSicrediColumns(slug);
      const cols = [
        'gateway',
        'apelido',
        'sandbox',
        'client_id',
        'client_secret',
        'sicredi_cooperativa',
        'sicredi_posto',
        'sicredi_codigo_beneficiario',
        'sicredi_tipo_cobranca',
        'qr_validade_apos_vencimento_dias',
        'reabrir_fatura_estorno',
        'migracao_boletos_habilitada',
        'sicredi_webhook_token',
        'auto_boleto',
        'auto_boleto_months',
        'block_days_after_due',
        'active',
        'is_default',
      ];
      const vals: unknown[] = [
        'sicredi',
        dto.apelido.trim(),
        dto.sandbox ? 1 : 0,
        encrypt(dto.x_api_key!.trim()),
        encrypt(dto.codigo_acesso!.trim()),
        dto.sicredi_cooperativa,
        dto.sicredi_posto,
        dto.sicredi_codigo_beneficiario,
        dto.sicredi_tipo_cobranca || 'HIBRIDO',
        dto.qr_validade_apos_vencimento_dias ?? 30,
        dto.reabrir_fatura_estorno ? 1 : 0,
        dto.migracao_boletos_habilitada ? 1 : 0,
        encrypt(randomBytes(32).toString('hex')),
        billing.auto_boleto,
        billing.auto_boleto_months,
        billing.block_days_after_due,
        active,
        isDefault,
      ];
      if (hasFine) {
        cols.push('fine_percent');
        vals.push(dto.fine_percent ?? 2.0);
      }
      if (hasDaily) {
        cols.push('daily_interest_percent');
        vals.push(dto.daily_interest_percent ?? 0.033);
      }
      const result = await this.dataSource.query(
        `INSERT INTO \`${schema}\`.gateway_configs (${cols.map((c) => `\`${c}\``).join(', ')})
         VALUES (${cols.map(() => '?').join(', ')})`,
        vals,
      );
      return this.getAccount(slug, result.insertId);
    }

    const cols = [
      'gateway',
      'apelido',
      'sandbox',
      'client_id',
      'client_secret',
      'pix_key',
      'auto_boleto',
      'auto_boleto_months',
      'block_days_after_due',
      'active',
      'is_default',
    ];
    const vals = [
      'internal',
      dto.apelido.trim(),
      dto.sandbox ? 1 : 0,
      'internal',
      'internal',
      dto.pix_key!.trim(),
      billing.auto_boleto,
      billing.auto_boleto_months,
      billing.block_days_after_due,
      active,
      isDefault,
    ];
    if (hasFine) {
      cols.push('fine_percent');
      vals.push(dto.fine_percent ?? 2.0);
    }
    if (hasDaily) {
      cols.push('daily_interest_percent');
      vals.push(dto.daily_interest_percent ?? 0.033);
    }
    if (hasPixHolderName) {
      cols.push('pix_holder_name');
      vals.push(dto.pix_holder_name!.trim());
    }
    const result = await this.dataSource.query(
      `INSERT INTO \`${schema}\`.gateway_configs (${cols.map((c) => `\`${c}\``).join(', ')})
       VALUES (${cols.map(() => '?').join(', ')})`,
      vals,
    );
    return this.getAccount(slug, result.insertId);
  }

  private resolveInternalPixHolderName(
    dto: UpdateGatewayAccountDto,
    existing: GatewayAccountRow,
  ): string | null | undefined {
    if (dto.pix_holder_name !== undefined) {
      const trimmed = dto.pix_holder_name.trim();
      if (!trimmed) {
        throw new BadRequestException(
          'pix_holder_name e obrigatorio para conta Internal (nome do titular da chave Pix)',
        );
      }
      return trimmed;
    }
    const current = existing.pix_holder_name?.trim();
    if (!current) {
      throw new BadRequestException(
        'pix_holder_name e obrigatorio para conta Internal (nome do titular da chave Pix)',
      );
    }
    return undefined;
  }

  async updateAccount(
    slug: string,
    id: number,
    dto: UpdateGatewayAccountDto,
    certFile?: Express.Multer.File,
  ) {
    const existing = await this.findAccountRow(slug, id);
    const schema = this.schema(slug);
    const billing = this.billingValues(dto, existing);

    let certPath: string | null = null;
    if (certFile) {
      if (existing.gateway === 'sicoob') {
        certPath = saveGatewayCertFile(slug, id, 'sicoob', certFile.buffer);
      } else if (existing.gateway === 'efi') {
        certPath = saveGatewayCertFile(slug, id, 'efi', certFile.buffer);
      } else {
        throw new BadRequestException('Upload de certificado nao suportado para este tipo de conta');
      }
    }

    if (existing.gateway === 'sicoob') {
      if (certPath && !dto.cert_password?.trim()) {
        throw new BadRequestException('Informe a senha do certificado ao enviar um novo arquivo .pfx');
      }
      if (certPath && dto.cert_password) {
        verifyPfxPassword(certPath, dto.cert_password);
      } else if (!certPath && dto.cert_password?.trim() && existing.sicoob_cert_path) {
        verifyPfxPassword(existing.sicoob_cert_path, dto.cert_password);
      }
    }

    const updates: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];

    if (dto.apelido !== undefined) {
      updates.push('apelido = ?');
      params.push(dto.apelido.trim());
    }
    if (dto.sandbox !== undefined) {
      updates.push('sandbox = ?');
      params.push(dto.sandbox ? 1 : 0);
    }
    if (dto.active !== undefined) {
      updates.push('active = ?');
      params.push(dto.active ? 1 : 0);
    }

    updates.push('auto_boleto = ?', 'auto_boleto_months = ?', 'block_days_after_due = ?');
    params.push(billing.auto_boleto, billing.auto_boleto_months, billing.block_days_after_due);

    if (existing.gateway === 'efi') {
      if (dto.client_id !== undefined) {
        updates.push('client_id = ?');
        params.push(dto.client_id.trim());
      }
      if (dto.client_secret?.trim()) {
        updates.push('client_secret = ?');
        params.push(dto.client_secret.trim());
      }
      this.assertEfiCredentialFormat(
        dto.client_id !== undefined ? dto.client_id : existing.client_id,
        dto.client_secret?.trim() ? dto.client_secret : undefined,
      );
      if (dto.pix_key !== undefined) {
        updates.push('pix_key = ?');
        params.push(dto.pix_key?.trim() || null);
      }
      if (certPath) {
        updates.push('pix_cert_path = ?');
        params.push(certPath);
      }
    } else if (existing.gateway === 'asaas') {
      if (dto.api_key?.trim()) {
        updates.push('client_secret = ?');
        params.push(dto.api_key.trim());
      }
    } else if (existing.gateway === 'lytex') {
      if (dto.client_id !== undefined) {
        updates.push('client_id = ?');
        params.push(dto.client_id.trim());
      }
      if (dto.client_secret?.trim()) {
        updates.push('client_secret = ?');
        params.push(dto.client_secret.trim());
      }
      await this.lytexService.verifyCredentials(
        dto.client_id !== undefined ? dto.client_id.trim() : existing.client_id,
        dto.client_secret?.trim() ? dto.client_secret.trim() : existing.client_secret,
        dto.sandbox !== undefined ? !!dto.sandbox : !!existing.sandbox,
      );
      if (dto.fine_percent !== undefined && (await this.columnExists(slug, 'fine_percent'))) {
        updates.push('fine_percent = ?');
        params.push(dto.fine_percent);
      }
      if (
        dto.daily_interest_percent !== undefined &&
        (await this.columnExists(slug, 'daily_interest_percent'))
      ) {
        updates.push('daily_interest_percent = ?');
        params.push(dto.daily_interest_percent);
      }
    } else if (existing.gateway === 'sicredi') {
      this.assertSicrediCodigos(dto, false);
      if (dto.x_api_key?.trim()) {
        updates.push('client_id = ?');
        params.push(encrypt(dto.x_api_key.trim()));
      }
      if (dto.codigo_acesso?.trim()) {
        updates.push('client_secret = ?');
        params.push(encrypt(dto.codigo_acesso.trim()));
      }
      if (dto.sicredi_cooperativa !== undefined) {
        updates.push('sicredi_cooperativa = ?');
        params.push(dto.sicredi_cooperativa);
      }
      if (dto.sicredi_posto !== undefined) {
        updates.push('sicredi_posto = ?');
        params.push(dto.sicredi_posto);
      }
      if (dto.sicredi_codigo_beneficiario !== undefined) {
        updates.push('sicredi_codigo_beneficiario = ?');
        params.push(dto.sicredi_codigo_beneficiario);
      }
      if (dto.sicredi_tipo_cobranca !== undefined) {
        updates.push('sicredi_tipo_cobranca = ?');
        params.push(dto.sicredi_tipo_cobranca);
      }
      if (dto.qr_validade_apos_vencimento_dias !== undefined) {
        updates.push('qr_validade_apos_vencimento_dias = ?');
        params.push(dto.qr_validade_apos_vencimento_dias);
      }
      if (dto.reabrir_fatura_estorno !== undefined) {
        updates.push('reabrir_fatura_estorno = ?');
        params.push(dto.reabrir_fatura_estorno ? 1 : 0);
      }
      if (dto.migracao_boletos_habilitada !== undefined) {
        updates.push('migracao_boletos_habilitada = ?');
        params.push(dto.migracao_boletos_habilitada ? 1 : 0);
      }
      if (dto.fine_percent !== undefined && (await this.columnExists(slug, 'fine_percent'))) {
        updates.push('fine_percent = ?');
        params.push(dto.fine_percent);
      }
      if (
        dto.daily_interest_percent !== undefined &&
        (await this.columnExists(slug, 'daily_interest_percent'))
      ) {
        updates.push('daily_interest_percent = ?');
        params.push(dto.daily_interest_percent);
      }
    } else if (existing.gateway === 'sicoob') {
      if (dto.client_id !== undefined) {
        updates.push('client_id = ?');
        params.push(dto.client_id.trim());
      }
      if (dto.numero_cooperativa !== undefined) {
        updates.push('sicoob_numero_cooperativa = ?');
        params.push(dto.numero_cooperativa.trim());
      }
      if (dto.numero_conta !== undefined) {
        updates.push('sicoob_numero_conta = ?');
        params.push(dto.numero_conta.trim());
      }
      if (dto.sicoob_conta_cedente !== undefined) {
        updates.push('sicoob_conta_cedente = ?');
        params.push(dto.sicoob_conta_cedente.trim());
      }
      if (dto.sicoob_numero_contrato_cobranca !== undefined) {
        updates.push('sicoob_numero_contrato_cobranca = ?');
        params.push(dto.sicoob_numero_contrato_cobranca?.trim() || null);
      }
      if (dto.pix_key !== undefined) {
        updates.push('sicoob_pix_key = ?');
        params.push(dto.pix_key.trim());
      }
      if (certPath) {
        updates.push('sicoob_cert_path = ?');
        params.push(certPath);
      }
      if (dto.cert_password?.trim()) {
        updates.push('sicoob_cert_password = ?');
        params.push(encrypt(dto.cert_password.trim()));
      }
      if (dto.fine_percent !== undefined && (await this.columnExists(slug, 'fine_percent'))) {
        updates.push('fine_percent = ?');
        params.push(dto.fine_percent);
      }
      if (
        dto.daily_interest_percent !== undefined &&
        (await this.columnExists(slug, 'daily_interest_percent'))
      ) {
        updates.push('daily_interest_percent = ?');
        params.push(dto.daily_interest_percent);
      }
    } else if (existing.gateway === 'internal') {
      const hasPixHolderName = await this.columnExists(slug, 'pix_holder_name');
      if (dto.pix_key !== undefined) {
        updates.push('pix_key = ?');
        params.push(dto.pix_key.trim());
      }
      if (hasPixHolderName) {
        const resolved = this.resolveInternalPixHolderName(dto, existing);
        if (resolved !== undefined) {
          updates.push('pix_holder_name = ?');
          params.push(resolved);
        }
      }
      if (dto.fine_percent !== undefined && (await this.columnExists(slug, 'fine_percent'))) {
        updates.push('fine_percent = ?');
        params.push(dto.fine_percent);
      }
      if (
        dto.daily_interest_percent !== undefined &&
        (await this.columnExists(slug, 'daily_interest_percent'))
      ) {
        updates.push('daily_interest_percent = ?');
        params.push(dto.daily_interest_percent);
      }
    }

    params.push(id);
    await this.dataSource.query(
      `UPDATE \`${schema}\`.gateway_configs SET ${updates.join(', ')} WHERE id = ?`,
      params,
    );

    return this.getAccount(slug, id);
  }

  async setDefault(slug: string, id: number) {
    const account = await this.findAccountRow(slug, id);
    if (!account.active) {
      throw new BadRequestException('Nao e possivel definir como padrao uma conta inativa');
    }

    const schema = this.schema(slug);
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await queryRunner.query(
        `
        UPDATE \`${schema}\`.gateway_configs
        SET is_default = 0, updated_at = NOW()
        WHERE gateway = ? AND id != ?
      `,
        [account.gateway, id],
      );
      await queryRunner.query(
        `
        UPDATE \`${schema}\`.gateway_configs
        SET is_default = 1, updated_at = NOW()
        WHERE id = ?
      `,
        [id],
      );
      await queryRunner.commitTransaction();
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }

    return this.getAccount(slug, id);
  }

  async toggleActive(slug: string, id: number) {
    const account = await this.findAccountRow(slug, id);
    const schema = this.schema(slug);
    const newActive = account.active ? 0 : 1;

    await this.dataSource.query(
      `
      UPDATE \`${schema}\`.gateway_configs
      SET active = ?, updated_at = NOW()
      WHERE id = ?
    `,
      [newActive, id],
    );

    let warning: string | null = null;
    if (account.active && account.is_default) {
      const [contractsResult, invoicesResult] = await Promise.all([
        this.dataSource.query(
          `SELECT COUNT(*) AS total FROM \`${schema}\`.contracts WHERE payment_account_id = ?`,
          [id],
        ),
        this.dataSource.query(
          `SELECT COUNT(*) AS total FROM \`${schema}\`.invoices WHERE payment_account_id = ?`,
          [id],
        ),
      ]);
      const contractsCount = Number(contractsResult[0]?.total ?? 0);
      const invoicesCount = Number(invoicesResult[0]?.total ?? 0);
      if (contractsCount > 0 || invoicesCount > 0) {
        warning =
          `Esta conta era padrao do tipo ${account.gateway} e possui ` +
          `${contractsCount} contrato(s) e ${invoicesCount} fatura(s) com payment_account_id apontando para ela.`;
      }
    }

    const updated = await this.getAccount(slug, id);
    return warning ? { ...updated, warning } : updated;
  }

  async deleteAccount(slug: string, id: number) {
    if (!(await this.columnExists(slug, 'deleted_at'))) {
      throw new BadRequestException(
        'Exclusao de conta portadora indisponivel neste provedor. Aplique a migration v067.',
      );
    }

    const account = await this.findAccountRow(slug, id);
    const schema = this.schema(slug);

    await this.dataSource.query(
      `
      UPDATE \`${schema}\`.gateway_configs
      SET deleted_at = NOW(), active = 0, is_default = 0, updated_at = NOW()
      WHERE id = ? AND deleted_at IS NULL
    `,
      [id],
    );

    const [contractsResult, invoicesResult] = await Promise.all([
      this.dataSource.query(
        `SELECT COUNT(*) AS total FROM \`${schema}\`.contracts WHERE payment_account_id = ?`,
        [id],
      ),
      this.dataSource.query(
        `SELECT COUNT(*) AS total FROM \`${schema}\`.invoices WHERE payment_account_id = ?`,
        [id],
      ),
    ]);
    const contractsCount = Number(contractsResult[0]?.total ?? 0);
    const invoicesCount = Number(invoicesResult[0]?.total ?? 0);

    if (contractsCount > 0) {
      await this.dataSource.query(
        `UPDATE \`${schema}\`.contracts SET payment_account_id = NULL, updated_at = NOW() WHERE payment_account_id = ?`,
        [id],
      );
    }

    let warning: string | null = null;
    if (contractsCount > 0 || invoicesCount > 0) {
      warning =
        `${contractsCount} contrato(s) deixaram de usar esta portadora. ` +
        `${invoicesCount} fatura(s) mantem o historico vinculado.`;
    }

    return {
      id: account.id,
      gateway: account.gateway,
      apelido: account.apelido,
      deleted: true,
      warning,
    };
  }
}
