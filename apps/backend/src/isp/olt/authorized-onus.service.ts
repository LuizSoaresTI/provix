import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export type RegisterAuthorizedOnuData = {
  olt_id: number;
  contract_id: number;
  sn_onu: string;
  onu_type?: string;
  vlan?: number;
  slot?: number;
  port?: number;
  ont_id?: number;
  lineprofile?: string;
  srvprofile?: string;
  template_id?: number;
  template_name?: string;
};

export type UpdateAuthorizedOnuData = {
  vlan?: number;
  slot?: number;
  port?: number;
  ont_id?: number;
  lineprofile?: string;
  srvprofile?: string;
};

@Injectable()
export class AuthorizedOnusService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  async findAll(slug: string, oltId?: number) {
    const whereParts = ["ao.status = 'active'"];
    const params: number[] = [];
    if (oltId) {
      whereParts.push('ao.olt_id = ?');
      params.push(oltId);
    }

    return this.dataSource.query(
      `
      SELECT
        ao.*,
        o.name          AS olt_name,
        o.model         AS olt_model,
        ct.id           AS contract_id,
        ct.pppoe_username,
        ct.status       AS contract_status,
        cl.name         AS client_name,
        cl.phone        AS client_phone,
        sp.name         AS plan_name
      FROM \`provix_isp_${slug}\`.authorized_onus ao
      JOIN \`provix_isp_${slug}\`.olts o ON o.id = ao.olt_id
      LEFT JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = ao.contract_id
      LEFT JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = ct.client_id
      LEFT JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE ${whereParts.join(' AND ')}
      ORDER BY ao.provisioned_at DESC
    `,
      params,
    );
  }

  async findOne(slug: string, id: number) {
    const [onu] = await this.dataSource.query(
      `
      SELECT
        ao.*,
        o.name          AS olt_name,
        o.model         AS olt_model,
        ct.id           AS contract_id,
        ct.pppoe_username,
        ct.status       AS contract_status,
        cl.name         AS client_name,
        cl.phone        AS client_phone,
        cl.cpf_cnpj     AS client_document,
        sp.name         AS plan_name,
        sp.download_mbps AS download_speed,
        sp.upload_mbps   AS upload_speed
      FROM \`provix_isp_${slug}\`.authorized_onus ao
      JOIN \`provix_isp_${slug}\`.olts o ON o.id = ao.olt_id
      LEFT JOIN \`provix_isp_${slug}\`.contracts ct ON ct.id = ao.contract_id
      LEFT JOIN \`provix_isp_${slug}\`.clients cl ON cl.id = ct.client_id
      LEFT JOIN \`provix_isp_${slug}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE ao.id = ?
    `,
      [id],
    );

    if (!onu) throw new NotFoundException('ONU nao encontrada');
    return onu;
  }

  async register(slug: string, data: RegisterAuthorizedOnuData) {
    const [existing] = await this.dataSource.query(
      `
      SELECT id FROM \`provix_isp_${slug}\`.authorized_onus
      WHERE sn_onu = ? AND olt_id = ? AND status = 'active'
      LIMIT 1
    `,
      [data.sn_onu, data.olt_id],
    );

    if (existing) {
      await this.dataSource.query(
        `
        UPDATE \`provix_isp_${slug}\`.authorized_onus SET
          contract_id = ?,
          onu_type = ?,
          vlan = ?,
          slot = ?,
          port = ?,
          ont_id = ?,
          lineprofile = ?,
          srvprofile = ?,
          template_id = ?,
          template_name = ?,
          provisioned_at = NOW(),
          status = 'active',
          removed_at = NULL,
          updated_at = NOW()
        WHERE id = ?
      `,
        [
          data.contract_id,
          data.onu_type ?? null,
          data.vlan ?? null,
          data.slot ?? null,
          data.port ?? null,
          data.ont_id ?? null,
          data.lineprofile ?? null,
          data.srvprofile ?? null,
          data.template_id ?? null,
          data.template_name ?? null,
          existing.id,
        ],
      );
      return { id: existing.id, updated: true };
    }

    const result = await this.dataSource.query(
      `
      INSERT INTO \`provix_isp_${slug}\`.authorized_onus
        (olt_id, contract_id, sn_onu, onu_type, vlan, slot, port, ont_id,
         lineprofile, srvprofile, template_id, template_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        data.olt_id,
        data.contract_id,
        data.sn_onu,
        data.onu_type ?? null,
        data.vlan ?? null,
        data.slot ?? null,
        data.port ?? null,
        data.ont_id ?? null,
        data.lineprofile ?? null,
        data.srvprofile ?? null,
        data.template_id ?? null,
        data.template_name ?? null,
      ],
    );

    return { id: result.insertId, updated: false };
  }

  async update(slug: string, id: number, data: UpdateAuthorizedOnuData) {
    await this.findOne(slug, id);

    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];

    const fields: (keyof UpdateAuthorizedOnuData)[] = [
      'vlan',
      'slot',
      'port',
      'ont_id',
      'lineprofile',
      'srvprofile',
    ];
    for (const field of fields) {
      if (data[field] !== undefined) {
        sets.push(`${field} = ?`);
        params.push(data[field]);
      }
    }

    params.push(id);
    await this.dataSource.query(
      `UPDATE \`provix_isp_${slug}\`.authorized_onus SET ${sets.join(', ')} WHERE id = ?`,
      params,
    );

    return { message: 'ONU autorizada atualizada' };
  }

  async remove(slug: string, id: number) {
    await this.findOne(slug, id);
    await this.dataSource.query(
      `
      UPDATE \`provix_isp_${slug}\`.authorized_onus SET
        status = 'removed',
        removed_at = NOW(),
        updated_at = NOW()
      WHERE id = ?
    `,
      [id],
    );
    return { message: 'ONU removida das autorizadas' };
  }

  async getReport(slug: string, id: number) {
    const onu = await this.findOne(slug, id);

    const logs = await this.dataSource.query(
      `
      SELECT action, user_name,
        CONCAT(DATE_FORMAT(CONVERT_TZ(created_at, '+00:00', '-03:00'), '%Y-%m-%dT%H:%i:%s'), '-03:00') AS created_at
      FROM \`provix_isp_${slug}\`.activity_logs
      WHERE related_object LIKE ?
      ORDER BY created_at DESC
      LIMIT 20
    `,
      [`%${onu.sn_onu}%`],
    );

    let sessions: Record<string, unknown>[] = [];
    if (onu.contract_id) {
      sessions = await this.dataSource.query(
        `
        SELECT
          ip_address, connected_at, disconnected_at,
          duration_seconds, bytes_in, bytes_out, disconnect_reason
        FROM \`provix_isp_${slug}\`.pppoe_sessions
        WHERE contract_id = ?
        ORDER BY connected_at DESC
        LIMIT 10
      `,
        [onu.contract_id],
      );
    }

    return { onu, logs, sessions };
  }
}
