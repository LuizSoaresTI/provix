import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateOccurrenceDto } from './dto/create-occurrence.dto';
import { UpdateOccurrenceDto } from './dto/update-occurrence.dto';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import {
  formatResolvedAddress,
  resolveContractInstallationAddress,
} from '../contracts/contract-installation-address.util';
import {
  RequestUserLike,
  technicianScopeUserId,
} from './technician-os-scope.util';

@Injectable()
export class OccurrencesService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private activityLogsService: ActivityLogsService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private generateNumber(): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return [
      String(now.getFullYear()).slice(2),
      pad(now.getMonth() + 1),
      pad(now.getDate()),
      pad(now.getHours()),
      pad(now.getMinutes()),
      pad(now.getSeconds()),
    ].join('');
  }

  async getContractData(slug: string, contractId: number | string) {
    const s = this.schema(slug);
    const [data] = await this.dataSource.query(
      `SELECT
        ct.id AS contract_id,
        ct.status AS contract_status,
        ct.type AS contract_type,
        ct.pppoe_username,
        ct.pppoe_password,
        ct.installation_address,
        ct.install_address_street,
        ct.install_address_number,
        ct.install_address_complement,
        ct.install_address_neighborhood,
        ct.install_address_city,
        ct.install_address_state,
        ct.install_address_ibge_code,
        ct.install_address_zone,
        ct.install_address_zip,
        ct.install_address_lat,
        ct.install_address_lng,
        ct.install_address_same_as_client,
        sp.name AS plan_name,
        sp.download_mbps AS download_speed,
        sp.upload_mbps AS upload_speed,
        sp.mikrotik_profile,
        cl.id AS client_id,
        cl.name AS client_name,
        cl.cpf_cnpj,
        cl.email,
        cl.phone,
        cl.whatsapp,
        cl.address_street,
        cl.address_street AS address,
        cl.address_number,
        cl.address_complement,
        cl.address_neighborhood,
        cl.address_neighborhood AS neighborhood,
        cl.address_city,
        cl.address_city AS city,
        cl.address_state,
        cl.address_state AS state,
        cl.address_zip,
        cl.address_zip AS zip_code,
        cl.address_ibge_code,
        cl.address_zone,
        cl.address_lat,
        cl.address_lng,
        cl.notes AS reference_point,
        n.name AS nas_name,
        n.host AS nas_ip
      FROM \`${s}\`.contracts ct
      JOIN \`${s}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${s}\`.nas n ON n.id = ct.nas_id
      WHERE ct.id = ?`,
      [contractId],
    );
    if (!data) throw new NotFoundException('Contrato não encontrado');
    const resolved = resolveContractInstallationAddress(data, data);
    return {
      ...data,
      resolved_installation: resolved,
      resolved_installation_formatted: formatResolvedAddress(resolved),
    };
  }

  private occurrenceAssignedSql(schema: string, techId: number | null) {
    if (techId == null) return { sql: '', params: [] as number[] };
    return {
      sql: ` AND (
        o.opened_by = ?
        OR EXISTS (
          SELECT 1 FROM \`${schema}\`.occurrence_service_orders oso
          WHERE oso.occurrence_id = o.id AND oso.technician_id = ?
        )
      )`,
      params: [techId, techId],
    };
  }

  private async assertOccurrenceAccess(slug: string, occurrenceId: number, techId: number | null) {
    if (techId == null) return;
    const s = this.schema(slug);
    const [assigned] = await this.dataSource.query(
      `SELECT oso.id FROM \`${s}\`.occurrence_service_orders oso
       WHERE oso.occurrence_id = ? AND oso.technician_id = ?
       LIMIT 1`,
      [occurrenceId, techId],
    );
    if (assigned) return;
    const [occ] = await this.dataSource.query(
      `SELECT o.opened_by FROM \`${s}\`.occurrences o WHERE o.id = ? LIMIT 1`,
      [occurrenceId],
    );
    if (occ && Number(occ.opened_by) === techId) return;
    throw new ForbiddenException('Esta ocorrencia nao possui OS atribuida a voce');
  }

  async findAll(slug: string, contractId: string, user?: RequestUserLike) {
    const s = this.schema(slug);
    const assigned = this.occurrenceAssignedSql(s, technicianScopeUserId(user));
    return this.dataSource.query(
      `SELECT
        o.*,
        u.name AS opened_by_name,
        uc.name AS closed_by_name,
        ur.name AS responsible_user_name,
        (SELECT COUNT(*) FROM \`${s}\`.occurrence_service_orders oso
         WHERE oso.occurrence_id = o.id) AS service_orders_count
      FROM \`${s}\`.occurrences o
      LEFT JOIN \`${s}\`.isp_users u ON u.id = o.opened_by
      LEFT JOIN \`${s}\`.isp_users uc ON uc.id = o.closed_by
      LEFT JOIN \`${s}\`.isp_users ur ON ur.id = o.responsible_user_id
      WHERE o.contract_id = ?${assigned.sql}
      ORDER BY o.created_at DESC`,
      [contractId, ...assigned.params],
    );
  }

  async findByClient(slug: string, clientId: string, user?: RequestUserLike) {
    const s = this.schema(slug);
    const assigned = this.occurrenceAssignedSql(s, technicianScopeUserId(user));
    return this.dataSource.query(
      `SELECT
        o.*,
        u.name          AS opened_by_name,
        uc.name         AS closed_by_name,
        ur.name         AS responsible_user_name,
        sp.name         AS plan_name,
        ct.status       AS contract_status,
        (SELECT COUNT(*) FROM \`${s}\`.occurrence_service_orders
         WHERE occurrence_id = o.id) AS service_orders_count
      FROM \`${s}\`.occurrences o
      JOIN \`${s}\`.contracts ct ON ct.id = o.contract_id
      JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${s}\`.isp_users u ON u.id = o.opened_by
      LEFT JOIN \`${s}\`.isp_users uc ON uc.id = o.closed_by
      LEFT JOIN \`${s}\`.isp_users ur ON ur.id = o.responsible_user_id
      WHERE ct.client_id = ?${assigned.sql}
      ORDER BY o.created_at DESC`,
      [clientId, ...assigned.params],
    );
  }

  async findOne(slug: string, id: number, user?: RequestUserLike) {
    const s = this.schema(slug);
    const [occ] = await this.dataSource.query(
      `SELECT o.*, u.name AS opened_by_name, uc.name AS closed_by_name, ur.name AS responsible_user_name
       FROM \`${s}\`.occurrences o
       LEFT JOIN \`${s}\`.isp_users u ON u.id = o.opened_by
       LEFT JOIN \`${s}\`.isp_users uc ON uc.id = o.closed_by
       LEFT JOIN \`${s}\`.isp_users ur ON ur.id = o.responsible_user_id
       WHERE o.id = ?`,
      [id],
    );
    if (!occ) throw new NotFoundException('Ocorrência não encontrada');
    await this.assertOccurrenceAccess(slug, id, technicianScopeUserId(user));
    return occ;
  }

  async create(slug: string, contractId: number | string, dto: CreateOccurrenceDto, userId?: string, ipAddress?: string) {
    const s = this.schema(slug);
    const number = this.generateNumber();
    const contractData = await this.getContractData(slug, contractId);
    const responsibleUserId = await this.assertResponsibleUser(s, dto.responsibleUserId);
    const result = await this.dataSource.query(
      `INSERT INTO \`${s}\`.occurrences
        (contract_id, number, type, occurrence_category, sector, responsible_user_id, title, description, status, opened_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      [
        contractId,
        number,
        dto.type,
        dto.category || null,
        dto.sector || null,
        responsibleUserId,
        dto.title,
        dto.description,
        userId || null,
      ],
    );

    await this.activityLogsService.log(slug, {
      clientId: contractData.client_id,
      contractId,
      application: 'provix',
      userId,
      relatedObject: `Ocorrencia #${number}`,
      action: `Ocorrencia #${number} cadastrada — ${dto.title}`,
      ipAddress,
    });

    return {
      id: result.insertId,
      number,
      message: 'Ocorrência cadastrada com sucesso',
    };
  }

  async registerClosedPublic(slug: string, contractId: number, description: string) {
    const created = await this.create(slug, contractId, {
      title: 'Atendimento registrado',
      description,
      type: 'remote',
    });
    await this.dataSource.query(
      `
      UPDATE \`${this.schema(slug)}\`.occurrences
      SET status = 'closed', closed_at = NOW(), resolution = ?
      WHERE id = ?
    `,
      [description, created.id],
    );
    return { id: created.id, number: created.number, status: 'closed' };
  }

  async update(slug: string, id: number, dto: UpdateOccurrenceDto, user?: RequestUserLike) {
    const s = this.schema(slug);
    const techId = technicianScopeUserId(user);
    await this.findOne(slug, id, user);

    const sets: string[] = ['updated_at = NOW()'];
    const params: any[] = [];

    if (dto.title) {
      sets.push('title = ?');
      params.push(dto.title);
    }
    if (dto.description) {
      sets.push('description = ?');
      params.push(dto.description);
    }

    let closeOccurrence = dto.status === 'closed';
    if (dto.status && dto.status !== 'closed') {
      sets.push('status = ?');
      params.push(dto.status);
    }
    if (closeOccurrence && techId != null) {
      const [openOthers] = await this.dataSource.query(
        `SELECT COUNT(*) AS cnt FROM \`${s}\`.occurrence_service_orders
         WHERE occurrence_id = ?
           AND status <> 'closed'
           AND (technician_id IS NULL OR technician_id <> ?)`,
        [id, techId],
      );
      if (Number(openOthers?.cnt || 0) > 0) {
        closeOccurrence = false;
      }
    }
    if (closeOccurrence) {
      sets.push('status = ?');
      params.push('closed');
      sets.push('closed_at = NOW()');
      sets.push('closed_by = ?');
      params.push(user?.id || null);
    }
    if (dto.resolution !== undefined) {
      sets.push('resolution = ?');
      params.push(dto.resolution);
    }

    params.push(id);
    await this.dataSource.query(
      `UPDATE \`${s}\`.occurrences SET ${sets.join(', ')} WHERE id = ?`,
      params,
    );

    if (dto.status === 'closed') {
      if (techId != null) {
        await this.dataSource.query(
          `
          UPDATE \`${s}\`.\`occurrence_service_orders\`
          SET status = 'closed',
              closed_at = COALESCE(closed_at, NOW()),
              updated_at = NOW()
          WHERE occurrence_id = ?
            AND technician_id = ?
            AND status <> 'closed'
          `,
          [id, techId],
        );
      } else {
        await this.dataSource.query(
          `
          UPDATE \`${s}\`.\`occurrence_service_orders\`
          SET status = 'closed',
              closed_at = COALESCE(closed_at, NOW()),
              updated_at = NOW()
          WHERE occurrence_id = ?
            AND status <> 'closed'
          `,
          [id],
        );
      }
    }

    if (closeOccurrence) {
      return { message: 'Ocorrencia encerrada. As ordens de servico abertas tambem foram encerradas.' };
    }
    if (dto.status === 'closed') {
      return { message: 'As ordens de servico atribuidas a voce foram encerradas. A ocorrencia continua aberta porque ha outra OS em aberto.' };
    }
    return { message: 'Ocorrencia atualizada' };
  }

  private async assertResponsibleUser(schema: string, userId?: number | null) {
    if (userId == null) return null;
    const id = Number(userId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new BadRequestException('Usuario responsavel invalido');
    }
    const [row] = await this.dataSource.query(
      `SELECT id FROM \`${schema}\`.\`isp_users\` WHERE id = ? AND COALESCE(active, is_active) = 1 LIMIT 1`,
      [id],
    );
    if (!row) throw new BadRequestException('Usuario responsavel invalido');
    return id;
  }

  async findAllPublic(
    slug: string,
    filters?: {
      contractId?: string;
      clientId?: string;
      status?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const s = this.schema(slug);
    const page = filters?.page || 1;
    const limit = filters?.limit || 20;
    const offset = (page - 1) * limit;

    /** API Publica v1 — allow-list (lista). Revisao: 2026-07-05 */
    const columns = `
      o.id, o.number, o.contract_id, o.type, o.occurrence_category, o.sector,
      o.responsible_user_id, o.title, o.description,
      o.status, o.opened_by, o.opened_at, o.closed_at, o.resolution,
      (
        SELECT MIN(oso.scheduled_at)
        FROM \`${s}\`.occurrence_service_orders oso
        WHERE oso.occurrence_id = o.id AND oso.status <> 'closed'
      ) AS scheduled_at
    `;

    let join = '';
    let where = 'WHERE 1=1';
    const params: any[] = [];

    if (filters?.clientId) {
      join = `INNER JOIN \`${s}\`.\`contracts\` ct ON ct.id = o.contract_id`;
      where += ' AND ct.client_id = ?';
      params.push(filters.clientId);
    }

    if (filters?.contractId) {
      where += ' AND o.contract_id = ?';
      params.push(filters.contractId);
    }

    if (filters?.status) {
      where += ' AND o.status = ?';
      params.push(filters.status);
    }

    const fromClause = `\`${s}\`.\`occurrences\` o ${join}`;

    return this.dataSource.query(
      `
      SELECT ${columns}
      FROM ${fromClause}
      ${where}
      ORDER BY o.opened_at DESC
      LIMIT ? OFFSET ?
    `,
      [...params, limit, offset],
    );
  }

  async findOnePublic(slug: string, id: number | string) {
    const s = this.schema(slug);
    // API Publica v1 — allow-list (detalhe). Revisao: 2026-07-05
    const [occ] = await this.dataSource.query(
      `
      SELECT
        o.id, o.number, o.contract_id, o.type, o.occurrence_category, o.sector,
        o.responsible_user_id, o.title, o.description,
        o.status, o.opened_by, o.opened_at, o.closed_at, o.resolution
      FROM \`${s}\`.\`occurrences\` o
      WHERE o.id = ?
      LIMIT 1
    `,
      [id],
    );
    if (!occ) throw new NotFoundException('Ocorrência não encontrada');
    return occ;
  }
}
