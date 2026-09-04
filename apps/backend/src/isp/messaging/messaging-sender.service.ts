import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { DriverRegistryService } from './drivers/driver-registry.service';
import { MessagingSendParams, MessagingSendResult } from './drivers/messaging-driver.interface';
import { MessagingConfigRow } from './messaging-config.entity';
import { MessagingLogStatus } from './messaging-log.entity';
import { normalizeMessage, normalizePhoneBr } from './messaging-template.util';

export type SendMessageParams = MessagingSendParams & {
  purpose: string;
  invoiceId?: number;
  clientId?: number;
  link?: string;
  pdf?: string;
  fileName?: string;
  mimetype?: string;
};

export type SendMessageResult = MessagingSendResult & {
  logId: number;
  status: MessagingLogStatus;
  message: string;
};

@Injectable()
export class MessagingSenderService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private driverRegistry: DriverRegistryService,
  ) {}

  private schema(slug: string): string {
    return `provix_isp_${slug}`;
  }

  private async findActiveConfig(
    slug: string,
    configId: number,
  ): Promise<MessagingConfigRow> {
    const [row] = await this.dataSource.query(
      `
      SELECT id, channel, driver, apelido, config, interval_seconds,
             active, is_default, is_default_fallback,
             purpose_billing, purpose_occurrence, purpose_password_recovery,
             normalize_message, created_at, updated_at, deleted_at
      FROM \`${this.schema(slug)}\`.messaging_configs
      WHERE id = ? AND active = 1 AND deleted_at IS NULL
      LIMIT 1
    `,
      [configId],
    );

    if (!row) {
      throw new NotFoundException(
        'Configuracao de mensageria nao encontrada ou inativa',
      );
    }
    return row;
  }

  private parseDriverConfig(raw: string): Record<string, any> {
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('JSON invalido');
      }
      return parsed;
    } catch {
      throw new BadRequestException('Configuracao de mensageria com JSON invalido');
    }
  }

  private async insertLog(
    slug: string,
    data: {
      messagingConfigId: number;
      purpose: string;
      contractId?: number;
      invoiceId?: number;
      clientId?: number;
      destination: string;
      message: string;
      status: MessagingLogStatus;
      providerResponse: string;
    },
  ): Promise<number> {
    const result = await this.dataSource.query(
      `
      INSERT INTO \`${this.schema(slug)}\`.messaging_logs
        (messaging_config_id, purpose, contract_id, invoice_id, client_id,
         destination, message, status, provider_response)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        data.messagingConfigId,
        data.purpose,
        data.contractId ?? null,
        data.invoiceId ?? null,
        data.clientId ?? null,
        data.destination,
        data.message,
        data.status,
        data.providerResponse,
      ],
    );
    return Number(result.insertId);
  }

  async sendMessage(
    slug: string,
    configId: number,
    params: SendMessageParams,
  ): Promise<SendMessageResult> {
    const config = await this.findActiveConfig(slug, configId);
    const destination = normalizePhoneBr(String(params.to ?? '').trim());
    if (!destination) {
      throw new BadRequestException('Destino (to) e obrigatorio');
    }

    const rawMessage = String(params.message ?? '').trim();
    if (!rawMessage) {
      throw new BadRequestException('Mensagem e obrigatoria');
    }

    const finalMessage = config.normalize_message
      ? normalizeMessage(rawMessage)
      : rawMessage;

    const driverConfig = this.parseDriverConfig(config.config);
    const driver = this.driverRegistry.getDriver(config.driver);

    let result: MessagingSendResult;
    try {
      result = await driver.send(driverConfig, {
        to: destination,
        message: finalMessage,
        contractId: params.contractId,
        invoiceId: params.invoiceId,
        link: params.link,
        pdf: params.pdf,
        fileName: params.fileName,
        mimetype: params.mimetype,
      });
    } catch (err: any) {
      result = {
        success: false,
        providerResponse: err?.message ?? 'Erro inesperado ao enviar mensagem',
      };
    }

    const status: MessagingLogStatus = result.success ? 'sent' : 'failed';
    const logId = await this.insertLog(slug, {
      messagingConfigId: config.id,
      purpose: params.purpose,
      contractId: params.contractId,
      invoiceId: params.invoiceId,
      clientId: params.clientId,
      destination,
      message: finalMessage,
      status,
      providerResponse: result.providerResponse,
    });

    return {
      success: result.success,
      providerResponse: result.providerResponse,
      logId,
      status,
      message: finalMessage,
    };
  }
}
