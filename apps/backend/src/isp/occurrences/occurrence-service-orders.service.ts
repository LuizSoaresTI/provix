import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateOccurrenceServiceOrderDto } from './dto/create-occurrence-service-order.dto';
import { UpdateOccurrenceServiceOrderDto } from './dto/update-occurrence-service-order.dto';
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
export class OccurrenceServiceOrdersService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private activityLogsService: ActivityLogsService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private isValidCompletionCoord(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
  }

  private parseJsonField(value: any) {
    if (!value) return null;
    if (typeof value === 'object') return value;
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }

  private mapRow(row: any) {
    if (!row) return row;
    return {
      ...row,
      services_done: this.parseJsonField(row.services_done),
      equipment: this.parseJsonField(row.equipment),
    };
  }

  private async nextOsNumber(slug: string): Promise<string> {
    const s = this.schema(slug);
    const [row] = await this.dataSource.query(
      `SELECT COALESCE(MAX(CAST(\`number\` AS UNSIGNED)), 100000) + 1 AS next_number
       FROM \`${s}\`.\`occurrence_service_orders\``,
    );
    return String(row.next_number);
  }

  private assertOsAssigned(so: { technician_id?: number | string | null }, techId: number | null) {
    if (techId == null) return;
    if (Number(so.technician_id) !== techId) {
      throw new ForbiddenException('Esta ordem de servico nao esta atribuida a voce');
    }
  }

  async findByOccurrence(slug: string, occurrenceId: number, user?: RequestUserLike) {
    const s = this.schema(slug);
    const techId = technicianScopeUserId(user);
    const params: Array<string | number> = [occurrenceId];
    let assigned = '';
    if (techId != null) {
      assigned = ' AND oso.technician_id = ?';
      params.push(techId);
    }
    const rows = await this.dataSource.query(
      `SELECT oso.*, t.name AS technician_name
       FROM \`${s}\`.occurrence_service_orders oso
       LEFT JOIN \`${s}\`.isp_users t ON t.id = oso.technician_id
       WHERE oso.occurrence_id = ?${assigned}
       ORDER BY oso.created_at DESC`,
      params,
    );
    return rows.map((r) => this.mapRow(r));
  }

  async findOne(slug: string, id: number, user?: RequestUserLike) {
    const s = this.schema(slug);
    const [so] = await this.dataSource.query(
      `SELECT oso.*, t.name AS technician_name
       FROM \`${s}\`.occurrence_service_orders oso
       LEFT JOIN \`${s}\`.isp_users t ON t.id = oso.technician_id
       WHERE oso.id = ?`,
      [id],
    );
    if (!so) throw new NotFoundException('Ordem de Serviço não encontrada');
    this.assertOsAssigned(so, technicianScopeUserId(user));
    return this.mapRow(so);
  }

  async create(
    slug: string,
    occurrenceId: number,
    dto: CreateOccurrenceServiceOrderDto,
    userId?: string,
    ipAddress?: string,
    user?: RequestUserLike,
  ) {
    const s = this.schema(slug);
    const number = await this.nextOsNumber(slug);

    const [occ] = await this.dataSource.query(
      `SELECT o.contract_id, ct.client_id FROM \`${s}\`.occurrences o
       JOIN \`${s}\`.contracts ct ON ct.id = o.contract_id
       WHERE o.id = ?`,
      [occurrenceId],
    );

    const equipmentJson =
      dto.equipment !== undefined ? JSON.stringify(dto.equipment) : null;

    const techId = technicianScopeUserId(user);
    const assignedTechnicianId = techId ?? dto.technicianId ?? null;

    const result = await this.dataSource.query(
      `INSERT INTO \`${s}\`.occurrence_service_orders
        (occurrence_id, contract_id, number, reason, complaint,
         technician_id, scheduled_at, vehicle, vehicle_km, equipment, opened_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        occurrenceId,
        dto.contractId,
        number,
        dto.reason,
        dto.complaint || null,
        assignedTechnicianId,
        dto.scheduledAt || null,
        dto.vehicle || null,
        dto.vehicleKm || null,
        equipmentJson,
        userId || null,
      ],
    );

    if (occ) {
      await this.activityLogsService.log(slug, {
        clientId: occ.client_id,
        contractId: dto.contractId,
        application: 'provix',
        userId,
        relatedObject: `OS #${number}`,
        action: `OS #${number} aberta — Motivo: ${dto.reason}`,
        ipAddress,
      });
    }

    return {
      id: result.insertId,
      number,
      message: 'OS criada com sucesso',
    };
  }

  async update(slug: string, id: number, dto: UpdateOccurrenceServiceOrderDto, user?: RequestUserLike) {
    const s = this.schema(slug);
    await this.findOne(slug, id, user);
    const techId = technicianScopeUserId(user);
    if (techId != null) {
      dto = { ...dto, technicianId: String(techId) };
    }

    const sets: string[] = ['updated_at = NOW()'];
    const params: any[] = [];

    const fieldMap: Record<string, string> = {
      reason: 'reason',
      complaint: 'complaint',
      technicianId: 'technician_id',
      scheduledAt: 'scheduled_at',
      vehicle: 'vehicle',
      vehicleKm: 'vehicle_km',
      entryTime: 'entry_time',
      exitTime: 'exit_time',
      techObservation: 'tech_observation',
      clientObservation: 'client_observation',
      status: 'status',
    };

    for (const [dtoKey, col] of Object.entries(fieldMap)) {
      if ((dto as any)[dtoKey] !== undefined) {
        sets.push(`${col} = ?`);
        params.push((dto as any)[dtoKey]);
      }
    }

    if (dto.servicesDone !== undefined) {
      sets.push('services_done = ?');
      params.push(JSON.stringify(dto.servicesDone));
    }
    if (dto.equipment !== undefined) {
      sets.push('equipment = ?');
      params.push(JSON.stringify(dto.equipment));
    }
    if (dto.status === 'closed') {
      sets.push('closed_at = NOW()');
      if (
        this.isValidCompletionCoord(dto.completionLatitude) &&
        this.isValidCompletionCoord(dto.completionLongitude) &&
        dto.completionLatitude >= -90 &&
        dto.completionLatitude <= 90 &&
        dto.completionLongitude >= -180 &&
        dto.completionLongitude <= 180
      ) {
        sets.push('completion_latitude = ?');
        sets.push('completion_longitude = ?');
        params.push(dto.completionLatitude, dto.completionLongitude);
      }
    }

    params.push(id);
    await this.dataSource.query(
      `UPDATE \`${s}\`.occurrence_service_orders SET ${sets.join(', ')} WHERE id = ?`,
      params,
    );

    const occurrenceClosed = dto.status === 'closed'
      ? await this.closeOccurrenceAlongWithServiceOrder(slug, id, user)
      : false;

    return {
      message: occurrenceClosed
        ? 'OS encerrada e a ocorrencia foi encerrada junto'
        : 'OS atualizada',
      occurrenceClosed,
    };
  }

  /** Encerra a ocorrencia quando nao resta OS aberta nela. */
  private async closeOccurrenceAlongWithServiceOrder(
    slug: string,
    serviceOrderId: number,
    user?: RequestUserLike,
  ): Promise<boolean> {
    const s = this.schema(slug);
    const [current] = await this.dataSource.query(
      `SELECT occurrence_id FROM \`${s}\`.occurrence_service_orders WHERE id = ? LIMIT 1`,
      [serviceOrderId],
    );
    const occurrenceId = current?.occurrence_id;
    if (!occurrenceId) return false;

    const [openRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS cnt
       FROM \`${s}\`.occurrence_service_orders
       WHERE occurrence_id = ? AND status <> 'closed'`,
      [occurrenceId],
    );
    if (Number(openRow?.cnt || 0) > 0) return false;

    const [occ] = await this.dataSource.query(
      `SELECT o.id, o.number, o.status, o.contract_id, ct.client_id
       FROM \`${s}\`.occurrences o
       JOIN \`${s}\`.contracts ct ON ct.id = o.contract_id
       WHERE o.id = ?
       LIMIT 1`,
      [occurrenceId],
    );
    if (!occ || occ.status === 'closed') return false;

    await this.dataSource.query(
      `UPDATE \`${s}\`.occurrences
       SET status = 'closed', closed_at = NOW(), closed_by = ?, updated_at = NOW()
       WHERE id = ? AND status <> 'closed'`,
      [user?.id || null, occ.id],
    );

    try {
      await this.activityLogsService.log(slug, {
        clientId: occ.client_id,
        contractId: occ.contract_id,
        application: 'provix',
        userId: user?.id != null ? String(user.id) : undefined,
        relatedObject: `Ocorrencia #${occ.number}`,
        action: `Ocorrencia #${occ.number} encerrada junto com a OS`,
      });
    } catch {
      /* log nao desfaz o encerramento */
    }

    return true;
  }

  async getOsDataForPdf(slug: string, soId: number, user?: RequestUserLike) {
    const s = this.schema(slug);
    const [so] = await this.dataSource.query(
      `SELECT
        oso.*,
        t.name AS technician_name,
        o.number AS occurrence_number,
        o.description AS occurrence_description,
        o.opened_at AS occurrence_opened_at,
        ct.id AS contract_id,
        ct.pppoe_username,
        ct.pppoe_password,
        ct.status AS contract_status,
        ct.type AS contract_type,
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
        cl.id AS client_id,
        cl.name AS client_name,
        cl.cpf_cnpj,
        cl.phone,
        cl.whatsapp,
        cl.address_street,
        cl.address_number,
        cl.address_complement,
        cl.address_neighborhood,
        cl.address_city,
        cl.address_state,
        cl.address_zip,
        cl.address_ibge_code,
        cl.address_zone,
        cl.address_lat,
        cl.address_lng,
        cl.notes AS reference_point,
        n.name AS nas_name,
        n.host AS nas_host,
        p.company_name AS provider_name,
        p.trade_name AS provider_trade_name,
        p.cnpj AS provider_cnpj,
        p.phone AS provider_phone,
        p.whatsapp AS provider_whatsapp,
        p.email AS provider_email,
        p.logo_url AS provider_logo_url
      FROM \`${s}\`.occurrence_service_orders oso
      JOIN \`${s}\`.occurrences o ON o.id = oso.occurrence_id
      JOIN \`${s}\`.contracts ct ON ct.id = oso.contract_id
      JOIN \`${s}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${s}\`.isp_users t ON t.id = oso.technician_id
      LEFT JOIN \`${s}\`.nas n ON n.id = ct.nas_id
      JOIN provix_core.providers p ON p.slug = ?
      WHERE oso.id = ?`,
      [slug, soId],
    );
    if (!so) throw new NotFoundException('OS não encontrada');
    this.assertOsAssigned(so, technicianScopeUserId(user));
    const mapped = this.mapRow(so);
    const resolved = resolveContractInstallationAddress(mapped, mapped);
    return {
      ...mapped,
      resolved_installation: resolved,
      resolved_installation_formatted: formatResolvedAddress(resolved),
      resolved_installation_source: resolved.source,
    };
  }

  async getBoardCounts(slug: string, user?: RequestUserLike) {
    const s = this.schema(slug);
    const techId = technicianScopeUserId(user);
    const assigned = techId == null
      ? ''
      : ` WHERE EXISTS (
            SELECT 1 FROM \`${s}\`.\`occurrence_service_orders\` oso
            WHERE oso.occurrence_id = o.id AND oso.technician_id = ?
          )`;
    const params = techId == null ? [] : [techId];
    const [row] = await this.dataSource.query(
      `
      SELECT
        SUM(o.status = 'open') AS open_count,
        SUM(o.status = 'in_progress') AS in_progress_count,
        SUM(o.status = 'closed') AS closed_count
      FROM \`${s}\`.\`occurrences\` o
      ${assigned}
      `,
      params,
    );
    return {
      open: Number(row?.open_count || 0),
      in_progress: Number(row?.in_progress_count || 0),
      closed: Number(row?.closed_count || 0),
    };
  }

  async listClientsByStatus(slug: string, status: string, user?: RequestUserLike) {
    if (!['open', 'in_progress', 'closed'].includes(status)) {
      throw new BadRequestException('Status de OS invalido');
    }
    const s = this.schema(slug);
    const techId = technicianScopeUserId(user);
    const params: Array<string | number> = [status];
    let assignedWhere = '';
    if (techId != null) {
      assignedWhere = ' AND oso.technician_id = ?';
      params.push(techId);
    }
    return this.dataSource.query(
      `
      SELECT
        o.id AS occurrence_id,
        cl.id AS client_id,
        cl.name AS client_name,
        p.id AS pop_id,
        p.name AS pop_name,
        oso.id AS os_id,
        oso.number AS os_number,
        oso.reason AS os_reason
      FROM \`${s}\`.\`occurrences\` o
      LEFT JOIN \`${s}\`.\`occurrence_service_orders\` oso ON oso.occurrence_id = o.id
      JOIN \`${s}\`.\`contracts\` ct ON ct.id = o.contract_id
      JOIN \`${s}\`.\`clients\` cl ON cl.id = ct.client_id
      LEFT JOIN \`${s}\`.\`pops\` p ON p.id = ct.pop_id
      WHERE o.status = ?${assignedWhere}
      ORDER BY p.name IS NULL, p.name ASC, cl.name ASC, oso.number ASC
      `,
      params,
    );
  }

  private publicSelect() {
    return `
      oso.id, oso.number, oso.occurrence_id, oso.contract_id, oso.reason, oso.complaint,
      oso.status, oso.technician_id, t.name AS technician_name, oso.scheduled_at,
      oso.created_at, oso.updated_at,
      o.number AS occurrence_number, o.title AS occurrence_title,
      o.status AS occurrence_status, o.type AS occurrence_type,
      ct.client_id, c.name AS client_name
    `;
  }

  async findAllPublic(
    slug: string,
    filters: {
      clientId?: number;
      contractId?: number;
      occurrenceId?: number;
      status?: string;
      page: number;
      limit: number;
    },
  ) {
    const s = this.schema(slug);
    const offset = (filters.page - 1) * filters.limit;
    let where = 'WHERE 1=1';
    const params: Array<string | number> = [];
    if (filters.clientId) {
      where += ' AND ct.client_id = ?';
      params.push(filters.clientId);
    }
    if (filters.contractId) {
      where += ' AND oso.contract_id = ?';
      params.push(filters.contractId);
    }
    if (filters.occurrenceId) {
      where += ' AND oso.occurrence_id = ?';
      params.push(filters.occurrenceId);
    }
    if (filters.status) {
      where += ' AND oso.status = ?';
      params.push(filters.status);
    }
    const from = `
      FROM \`${s}\`.\`occurrence_service_orders\` oso
      JOIN \`${s}\`.\`occurrences\` o ON o.id = oso.occurrence_id
      JOIN \`${s}\`.\`contracts\` ct ON ct.id = oso.contract_id
      JOIN \`${s}\`.\`clients\` c ON c.id = ct.client_id
      LEFT JOIN \`${s}\`.\`isp_users\` t ON t.id = oso.technician_id
      ${where}
    `;
    const [countRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS total ${from}`,
      params,
    );
    const data = await this.dataSource.query(
      `SELECT ${this.publicSelect()} ${from} ORDER BY oso.created_at DESC, oso.id DESC LIMIT ? OFFSET ?`,
      [...params, filters.limit, offset],
    );
    const total = Number(countRow?.total || 0);
    return {
      data,
      total,
      page: filters.page,
      limit: filters.limit,
      total_pages: Math.ceil(total / filters.limit) || 0,
    };
  }

  async findOnePublic(slug: string, id: number) {
    const s = this.schema(slug);
    const [row] = await this.dataSource.query(
      `
      SELECT ${this.publicSelect()}
      FROM \`${s}\`.\`occurrence_service_orders\` oso
      JOIN \`${s}\`.\`occurrences\` o ON o.id = oso.occurrence_id
      JOIN \`${s}\`.\`contracts\` ct ON ct.id = oso.contract_id
      JOIN \`${s}\`.\`clients\` c ON c.id = ct.client_id
      LEFT JOIN \`${s}\`.\`isp_users\` t ON t.id = oso.technician_id
      WHERE oso.id = ?
      LIMIT 1
    `,
      [id],
    );
    if (!row) throw new NotFoundException('OS nao encontrada');
    return row;
  }
}
