import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateMessagingConfigDto } from './dto/create-messaging-config.dto';
import { UpdateMessagingConfigDto } from './dto/update-messaging-config.dto';
import { DriverRegistryService } from './drivers/driver-registry.service';
import {
  MessagingChannel,
  MessagingConfigDetail,
  MessagingConfigRow,
} from './messaging-config.entity';

const CONFIG_COLUMNS = `id, channel, driver, apelido, config, interval_seconds,
             active, is_default, is_default_fallback,
             purpose_billing, purpose_occurrence, purpose_password_recovery,
             normalize_message, created_at, updated_at, deleted_at`;

const LIST_COLUMNS = `id, channel, driver, apelido, interval_seconds,
             active, is_default, is_default_fallback,
             purpose_billing, purpose_occurrence, purpose_password_recovery,
             normalize_message, created_at, updated_at`;

@Injectable()
export class MessagingConfigsService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private driverRegistry: DriverRegistryService,
  ) {}

  private schema(slug: string): string {
    return `provix_isp_${slug}`;
  }

  /** Valida os campos obrigatorios da config JSON conforme o driver escolhido. */
  private validateDriverConfig(driver: string, config: Record<string, any>): void {
    switch (driver) {
      case 'http_generic': {
        const url = String(config?.url ?? '').trim();
        if (!url) {
          throw new BadRequestException('config.url e obrigatoria para o driver http_generic');
        }
        if (!/^https?:\/\//i.test(url)) {
          throw new BadRequestException('config.url deve comecar com http:// ou https://');
        }
        const method = String(config?.method ?? 'POST').trim().toUpperCase();
        if (!['GET', 'POST', 'PUT'].includes(method)) {
          throw new BadRequestException('config.method deve ser GET, POST ou PUT');
        }
        if (config?.headers !== undefined && config?.headers !== null) {
          if (typeof config.headers !== 'object' || Array.isArray(config.headers)) {
            throw new BadRequestException('config.headers deve ser um objeto');
          }
        }
        break;
      }
      case 'rd_nexus': {
        const url = String(config?.url ?? '').trim();
        if (!url) {
          throw new BadRequestException('config.url e obrigatoria para o Chat RD-Nexus');
        }
        if (!/^https:\/\//i.test(url)) {
          throw new BadRequestException(
            'config.url do Chat RD-Nexus deve comecar com https://',
          );
        }
        break;
      }
      default:
        throw new BadRequestException(
          `Driver de mensageria nao suportado: ${driver}. Disponiveis: ${this.driverRegistry
            .listDrivers()
            .join(', ')}`,
        );
    }
  }

  private parseConfig(raw: string): Record<string, any> {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private mapDetail(row: MessagingConfigRow): MessagingConfigDetail {
    return {
      id: row.id,
      channel: row.channel,
      driver: row.driver,
      apelido: row.apelido,
      config: this.parseConfig(row.config),
      interval_seconds: Number(row.interval_seconds),
      active: !!row.active,
      is_default: !!row.is_default,
      is_default_fallback: !!row.is_default_fallback,
      purpose_billing: !!row.purpose_billing,
      purpose_occurrence: !!row.purpose_occurrence,
      purpose_password_recovery: !!row.purpose_password_recovery,
      normalize_message: !!row.normalize_message,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  private async findConfigRow(slug: string, id: number): Promise<MessagingConfigRow> {
    const [row] = await this.dataSource.query(
      `
      SELECT ${CONFIG_COLUMNS}
      FROM \`${this.schema(slug)}\`.messaging_configs
      WHERE id = ?
      LIMIT 1
    `,
      [id],
    );

    if (!row || row.deleted_at) {
      throw new NotFoundException('Configuracao de mensageria nao encontrada');
    }
    return row;
  }

  async listConfigs(slug: string, channel?: string) {
    const params: string[] = [];
    let channelFilter = '';

    if (channel) {
      if (channel !== 'sms' && channel !== 'whatsapp') {
        throw new BadRequestException('Filtro channel invalido');
      }
      channelFilter = ' AND channel = ?';
      params.push(channel);
    }

    const rows: MessagingConfigRow[] = await this.dataSource.query(
      `
      SELECT ${LIST_COLUMNS}
      FROM \`${this.schema(slug)}\`.messaging_configs
      WHERE deleted_at IS NULL${channelFilter}
      ORDER BY channel ASC, is_default DESC, id ASC
    `,
      params,
    );

    return rows.map((row) => ({
      id: row.id,
      channel: row.channel,
      driver: row.driver,
      apelido: row.apelido,
      interval_seconds: Number(row.interval_seconds),
      active: !!row.active,
      is_default: !!row.is_default,
      is_default_fallback: !!row.is_default_fallback,
      purpose_billing: !!row.purpose_billing,
      purpose_occurrence: !!row.purpose_occurrence,
      purpose_password_recovery: !!row.purpose_password_recovery,
      normalize_message: !!row.normalize_message,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
  }

  async getConfig(slug: string, id: number): Promise<MessagingConfigDetail> {
    const row = await this.findConfigRow(slug, id);
    return this.mapDetail(row);
  }

  async createConfig(slug: string, dto: CreateMessagingConfigDto) {
    const driver = dto.driver.trim();
    this.validateDriverConfig(driver, dto.config);

    const schema = this.schema(slug);
    const channel: MessagingChannel = dto.channel ?? 'sms';
    if (driver === 'rd_nexus' && channel !== 'whatsapp') {
      throw new BadRequestException(
        'Chat RD-Nexus so pode ser usado no canal WhatsApp',
      );
    }
    const active = dto.active === undefined ? 1 : dto.active ? 1 : 0;

    // Primeira config do canal ja entra como padrao e fallback do disparo automatico.
    const [countRow] = await this.dataSource.query(
      `
      SELECT COUNT(*) AS total
      FROM \`${schema}\`.messaging_configs
      WHERE channel = ? AND deleted_at IS NULL
    `,
      [channel],
    );
    const isFirst = Number(countRow?.total ?? 0) === 0 ? 1 : 0;

    const result = await this.dataSource.query(
      `
      INSERT INTO \`${schema}\`.messaging_configs
        (channel, driver, apelido, config, interval_seconds, active,
         is_default, is_default_fallback,
         purpose_billing, purpose_occurrence, purpose_password_recovery,
         normalize_message)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        channel,
        driver,
        dto.apelido?.trim() || null,
        JSON.stringify(dto.config),
        dto.interval_seconds === undefined ? 5 : dto.interval_seconds,
        active,
        isFirst,
        isFirst,
        dto.purpose_billing === undefined ? 1 : dto.purpose_billing ? 1 : 0,
        dto.purpose_occurrence ? 1 : 0,
        dto.purpose_password_recovery ? 1 : 0,
        driver === 'rd_nexus'
          ? 0
          : dto.normalize_message === undefined
            ? channel === 'whatsapp'
              ? 0
              : 1
            : dto.normalize_message
              ? 1
              : 0,
      ],
    );

    return this.getConfig(slug, Number(result.insertId));
  }

  async updateConfig(slug: string, id: number, dto: UpdateMessagingConfigDto) {
    const existing = await this.findConfigRow(slug, id);
    const schema = this.schema(slug);

    const updates: string[] = ['updated_at = NOW()'];
    const params: any[] = [];

    if (dto.apelido !== undefined) {
      updates.push('apelido = ?');
      params.push(dto.apelido.trim() || null);
    }
    if (dto.config !== undefined) {
      this.validateDriverConfig(existing.driver, dto.config);
      updates.push('config = ?');
      params.push(JSON.stringify(dto.config));
    }
    if (dto.interval_seconds !== undefined) {
      updates.push('interval_seconds = ?');
      params.push(dto.interval_seconds);
    }
    if (dto.active !== undefined) {
      updates.push('active = ?');
      params.push(dto.active ? 1 : 0);
    }
    if (dto.purpose_billing !== undefined) {
      updates.push('purpose_billing = ?');
      params.push(dto.purpose_billing ? 1 : 0);
    }
    if (dto.purpose_occurrence !== undefined) {
      updates.push('purpose_occurrence = ?');
      params.push(dto.purpose_occurrence ? 1 : 0);
    }
    if (dto.purpose_password_recovery !== undefined) {
      updates.push('purpose_password_recovery = ?');
      params.push(dto.purpose_password_recovery ? 1 : 0);
    }
    if (existing.driver === 'rd_nexus') {
      updates.push('normalize_message = ?');
      params.push(0);
    } else if (dto.normalize_message !== undefined) {
      updates.push('normalize_message = ?');
      params.push(dto.normalize_message ? 1 : 0);
    }

    if (updates.length === 1) {
      throw new BadRequestException('Nenhum campo para atualizar');
    }

    params.push(id);
    await this.dataSource.query(
      `UPDATE \`${schema}\`.messaging_configs SET ${updates.join(', ')} WHERE id = ?`,
      params,
    );

    return this.getConfig(slug, id);
  }

  async toggleActive(slug: string, id: number) {
    const config = await this.findConfigRow(slug, id);
    const newActive = config.active ? 0 : 1;

    await this.dataSource.query(
      `
      UPDATE \`${this.schema(slug)}\`.messaging_configs
      SET active = ?, updated_at = NOW()
      WHERE id = ?
    `,
      [newActive, id],
    );

    return this.getConfig(slug, id);
  }

  private async setDefaultFlag(
    slug: string,
    id: number,
    column: 'is_default' | 'is_default_fallback',
  ) {
    const config = await this.findConfigRow(slug, id);
    if (!config.active) {
      throw new BadRequestException(
        'Nao e possivel definir como padrao uma configuracao inativa',
      );
    }

    const schema = this.schema(slug);
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await queryRunner.query(
        `
        UPDATE \`${schema}\`.messaging_configs
        SET ${column} = 0, updated_at = NOW()
        WHERE channel = ? AND id != ?
      `,
        [config.channel, id],
      );
      await queryRunner.query(
        `
        UPDATE \`${schema}\`.messaging_configs
        SET ${column} = 1, updated_at = NOW()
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

    return this.getConfig(slug, id);
  }

  async setDefault(slug: string, id: number) {
    return this.setDefaultFlag(slug, id, 'is_default');
  }

  async setDefaultFallback(slug: string, id: number) {
    return this.setDefaultFlag(slug, id, 'is_default_fallback');
  }

  async deleteConfig(slug: string, id: number) {
    const config = await this.findConfigRow(slug, id);
    const schema = this.schema(slug);

    const [rulesRow] = await this.dataSource.query(
      `
      SELECT COUNT(*) AS total
      FROM \`${schema}\`.messaging_alert_rules
      WHERE messaging_config_id = ? AND active = 1
    `,
      [id],
    );
    const activeRules = Number(rulesRow?.total ?? 0);

    await this.dataSource.query(
      `
      UPDATE \`${schema}\`.messaging_configs
      SET deleted_at = NOW(), active = 0, is_default = 0, is_default_fallback = 0,
          updated_at = NOW()
      WHERE id = ? AND deleted_at IS NULL
    `,
      [id],
    );

    return {
      id: config.id,
      channel: config.channel,
      driver: config.driver,
      apelido: config.apelido,
      deleted: true,
      warning: activeRules
        ? `${activeRules} regra(s) de aviso automatico usavam esta configuracao e nao serao mais disparadas.`
        : null,
    };
  }
}
