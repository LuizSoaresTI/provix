import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateMessagingAlertRuleDto } from './dto/create-messaging-alert-rule.dto';
import { UpdateMessagingAlertRuleDto } from './dto/update-messaging-alert-rule.dto';

const RULE_COLUMNS = `mar.id, mar.messaging_config_id, mar.description, mar.days_offset,
             mar.message_template, mar.contract_statuses, mar.weekdays, mar.pop_ids,
             mar.attach_boleto, mar.active, mar.created_at, mar.updated_at,
             mc.apelido AS config_apelido, mc.driver AS config_driver, mc.active AS config_active`;

export type MessagingAlertRuleRow = {
  id: number;
  messaging_config_id: number;
  description: string;
  days_offset: number;
  message_template: string;
  contract_statuses: string;
  weekdays: string | null;
  pop_ids: string | null;
  attach_boleto: number;
  active: number;
  created_at: Date;
  updated_at: Date;
  config_apelido?: string | null;
  config_driver?: string;
  config_active?: number;
};

@Injectable()
export class MessagingAlertRulesService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string): string {
    return `provix_isp_${slug}`;
  }

  private mapRow(row: MessagingAlertRuleRow) {
    return {
      id: row.id,
      messaging_config_id: row.messaging_config_id,
      description: row.description,
      days_offset: Number(row.days_offset),
      message_template: row.message_template,
      contract_statuses: row.contract_statuses,
      weekdays: row.weekdays,
      pop_ids: row.pop_ids,
      attach_boleto: !!row.attach_boleto,
      active: !!row.active,
      created_at: row.created_at,
      updated_at: row.updated_at,
      config: row.config_apelido
        ? {
            apelido: row.config_apelido,
            driver: row.config_driver,
            active: !!row.config_active,
          }
        : undefined,
    };
  }

  private async assertConfigExists(slug: string, configId: number): Promise<void> {
    const [row] = await this.dataSource.query(
      `
      SELECT id FROM \`${this.schema(slug)}\`.messaging_configs
      WHERE id = ? AND deleted_at IS NULL
      LIMIT 1
    `,
      [configId],
    );
    if (!row) {
      throw new BadRequestException('Configuracao de mensageria nao encontrada');
    }
  }

  private async findRuleRow(slug: string, id: number): Promise<MessagingAlertRuleRow> {
    const [row] = await this.dataSource.query(
      `
      SELECT ${RULE_COLUMNS}
      FROM \`${this.schema(slug)}\`.messaging_alert_rules mar
      JOIN \`${this.schema(slug)}\`.messaging_configs mc ON mc.id = mar.messaging_config_id
      WHERE mar.id = ?
      LIMIT 1
    `,
      [id],
    );
    if (!row) {
      throw new NotFoundException('Regra de aviso automatico nao encontrada');
    }
    return row;
  }

  async listRules(slug: string, activeOnly?: boolean) {
    const params: any[] = [];
    let filter = '';
    if (activeOnly) {
      filter = ' AND mar.active = 1';
    }

    const rows: MessagingAlertRuleRow[] = await this.dataSource.query(
      `
      SELECT ${RULE_COLUMNS}
      FROM \`${this.schema(slug)}\`.messaging_alert_rules mar
      JOIN \`${this.schema(slug)}\`.messaging_configs mc ON mc.id = mar.messaging_config_id
      WHERE mc.deleted_at IS NULL${filter}
      ORDER BY mar.active DESC, mar.days_offset ASC, mar.id ASC
    `,
      params,
    );

    return rows.map((row) => this.mapRow(row));
  }

  async getRule(slug: string, id: number) {
    const row = await this.findRuleRow(slug, id);
    return this.mapRow(row);
  }

  async createRule(slug: string, dto: CreateMessagingAlertRuleDto) {
    await this.assertConfigExists(slug, dto.messaging_config_id);

    const result = await this.dataSource.query(
      `
      INSERT INTO \`${this.schema(slug)}\`.messaging_alert_rules
        (messaging_config_id, description, days_offset, message_template,
         contract_statuses, weekdays, pop_ids, attach_boleto, active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        dto.messaging_config_id,
        dto.description.trim(),
        dto.days_offset,
        dto.message_template,
        dto.contract_statuses?.trim() || 'active',
        dto.weekdays?.trim() || null,
        dto.pop_ids?.trim() || null,
        dto.attach_boleto ? 1 : 0,
        dto.active === undefined ? 1 : dto.active ? 1 : 0,
      ],
    );

    return this.getRule(slug, Number(result.insertId));
  }

  async updateRule(slug: string, id: number, dto: UpdateMessagingAlertRuleDto) {
    await this.findRuleRow(slug, id);

    if (dto.messaging_config_id !== undefined) {
      await this.assertConfigExists(slug, dto.messaging_config_id);
    }

    const updates: string[] = ['updated_at = NOW()'];
    const params: any[] = [];

    if (dto.messaging_config_id !== undefined) {
      updates.push('messaging_config_id = ?');
      params.push(dto.messaging_config_id);
    }
    if (dto.description !== undefined) {
      updates.push('description = ?');
      params.push(dto.description.trim());
    }
    if (dto.days_offset !== undefined) {
      updates.push('days_offset = ?');
      params.push(dto.days_offset);
    }
    if (dto.message_template !== undefined) {
      updates.push('message_template = ?');
      params.push(dto.message_template);
    }
    if (dto.contract_statuses !== undefined) {
      updates.push('contract_statuses = ?');
      params.push(dto.contract_statuses.trim() || 'active');
    }
    if (dto.weekdays !== undefined) {
      updates.push('weekdays = ?');
      params.push(dto.weekdays.trim() || null);
    }
    if (dto.pop_ids !== undefined) {
      updates.push('pop_ids = ?');
      params.push(dto.pop_ids.trim() || null);
    }
    if (dto.attach_boleto !== undefined) {
      updates.push('attach_boleto = ?');
      params.push(dto.attach_boleto ? 1 : 0);
    }
    if (dto.active !== undefined) {
      updates.push('active = ?');
      params.push(dto.active ? 1 : 0);
    }

    if (updates.length === 1) {
      throw new BadRequestException('Nenhum campo para atualizar');
    }

    params.push(id);
    await this.dataSource.query(
      `UPDATE \`${this.schema(slug)}\`.messaging_alert_rules SET ${updates.join(', ')} WHERE id = ?`,
      params,
    );

    return this.getRule(slug, id);
  }

  async deleteRule(slug: string, id: number) {
    const rule = await this.findRuleRow(slug, id);
    await this.dataSource.query(
      `DELETE FROM \`${this.schema(slug)}\`.messaging_alert_rules WHERE id = ?`,
      [id],
    );
    return {
      id: rule.id,
      description: rule.description,
      deleted: true,
    };
  }
}
