import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { contractNasNameExpr } from '../common/contract-nas-name.sql';

@Injectable()
export class ReportsService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private async saveReport(
    slug: string,
    type: string,
    title: string,
    filters: Record<string, unknown>,
    totalRecords: number,
    userId?: number | string,
  ) {
    const uid = userId != null ? Number(userId) || null : null;
    await this.dataSource.query(
      `
      INSERT INTO \`${this.schema(slug)}\`.saved_reports
        (type, title, filters, total_records, generated_by)
      VALUES (?, ?, ?, ?, ?)
    `,
      [type, title, JSON.stringify(filters), totalRecords, uid],
    );
  }

  async boletosRecebidos(slug: string, startDate: string, endDate: string, userId?: number | string) {
    const rows = await this.dataSource.query(
      `
      SELECT
        i.id,
        COALESCE(i.total, i.amount) AS amount,
        i.paid_at, i.gateway, i.payment_method,
        cl.name AS client_name, cl.cpf_cnpj,
        sp.name AS plan_name,
        ct.pppoe_username
      FROM \`${this.schema(slug)}\`.invoices i
      JOIN \`${this.schema(slug)}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${this.schema(slug)}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE i.status = 'paid'
        AND i.payment_method = 'boleto'
        AND DATE(i.paid_at) BETWEEN ? AND ?
      ORDER BY i.paid_at DESC
    `,
      [startDate, endDate],
    );

    await this.saveReport(
      slug,
      'financeiro_boletos_recebidos',
      `Boletos Recebidos — ${startDate} a ${endDate}`,
      { startDate, endDate },
      rows.length,
      userId,
    );

    return {
      rows,
      total: rows.length,
      total_value: rows.reduce((s: number, r: { amount: string | number }) => s + parseFloat(String(r.amount)), 0),
    };
  }

  async boletosCancelados(slug: string, startDate: string, endDate: string, userId?: number | string) {
    const rows = await this.dataSource.query(
      `
      SELECT
        i.id,
        COALESCE(i.total, i.amount) AS amount,
        i.due_date,
        i.updated_at AS cancelled_at,
        i.gateway,
        cl.name AS client_name,
        cl.cpf_cnpj,
        sp.name AS plan_name
      FROM \`${this.schema(slug)}\`.invoices i
      JOIN \`${this.schema(slug)}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${this.schema(slug)}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE i.status = 'cancelled'
        AND i.payment_method = 'boleto'
        AND DATE(i.updated_at) BETWEEN ? AND ?
      ORDER BY i.updated_at DESC
    `,
      [startDate, endDate],
    );

    await this.saveReport(
      slug,
      'financeiro_boletos_cancelados',
      `Boletos Cancelados — ${startDate} a ${endDate}`,
      { startDate, endDate },
      rows.length,
      userId,
    );

    return { rows, total: rows.length };
  }

  async boletosBaixados(slug: string, startDate: string, endDate: string, userId?: number | string) {
    const rows = await this.dataSource.query(
      `
      SELECT
        i.id,
        COALESCE(i.total, i.amount) AS amount,
        i.paid_at,
        i.paid_by,
        i.gateway,
        cl.name AS client_name,
        cl.cpf_cnpj,
        sp.name AS plan_name
      FROM \`${this.schema(slug)}\`.invoices i
      JOIN \`${this.schema(slug)}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${this.schema(slug)}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE i.status = 'paid'
        AND i.paid_by IS NOT NULL
        AND DATE(i.paid_at) BETWEEN ? AND ?
      ORDER BY i.paid_at DESC
    `,
      [startDate, endDate],
    );

    await this.saveReport(
      slug,
      'financeiro_boletos_baixados',
      `Boletos Baixados Manualmente — ${startDate} a ${endDate}`,
      { startDate, endDate },
      rows.length,
      userId,
    );

    return { rows, total: rows.length };
  }

  async contratoAtivacoes(slug: string, startDate: string, endDate: string, userId?: number | string) {
    const s = this.schema(slug);
    const nasName = contractNasNameExpr(s, 'ct');
    const rows = await this.dataSource.query(
      `
      SELECT
        ct.id,
        ct.start_date,
        ct.pppoe_username,
        cl.name AS client_name,
        cl.cpf_cnpj,
        cl.phone,
        sp.name AS plan_name,
        sp.price,
        ${nasName} AS nas_name
      FROM \`${s}\`.contracts ct
      JOIN \`${s}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${s}\`.nas n ON n.id = ct.nas_id
      WHERE ct.status = 'active'
        AND DATE(ct.start_date) BETWEEN ? AND ?
      ORDER BY ct.start_date DESC
    `,
      [startDate, endDate],
    );

    await this.saveReport(
      slug,
      'contratos_ativacoes',
      `Ativacoes de Contratos — ${startDate} a ${endDate}`,
      { startDate, endDate },
      rows.length,
      userId,
    );

    return { rows, total: rows.length };
  }

  async contratoCancelamentos(slug: string, startDate: string, endDate: string, userId?: number | string) {
    const rows = await this.dataSource.query(
      `
      SELECT
        ct.id,
        ct.updated_at AS cancelled_at,
        ct.pppoe_username,
        cl.name AS client_name,
        cl.cpf_cnpj,
        sp.name AS plan_name
      FROM \`${this.schema(slug)}\`.contracts ct
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${this.schema(slug)}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE ct.status = 'cancelled'
        AND DATE(ct.updated_at) BETWEEN ? AND ?
      ORDER BY ct.updated_at DESC
    `,
      [startDate, endDate],
    );

    await this.saveReport(
      slug,
      'contratos_cancelamentos',
      `Cancelamentos de Contratos — ${startDate} a ${endDate}`,
      { startDate, endDate },
      rows.length,
      userId,
    );

    return { rows, total: rows.length };
  }

  async ocorrencias(slug: string, startDate: string, endDate: string, userId?: number | string) {
    const rows = await this.dataSource.query(
      `
      SELECT
        o.id,
        o.number,
        o.title,
        o.type,
        o.status,
        o.opened_at,
        o.closed_at,
        u.name AS opened_by_name,
        cl.name AS client_name,
        cl.phone,
        sp.name AS plan_name
      FROM \`${this.schema(slug)}\`.occurrences o
      JOIN \`${this.schema(slug)}\`.contracts ct ON ct.id = o.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${this.schema(slug)}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${this.schema(slug)}\`.isp_users u ON u.id = o.opened_by
      WHERE DATE(o.opened_at) BETWEEN ? AND ?
      ORDER BY o.opened_at DESC
    `,
      [startDate, endDate],
    );

    await this.saveReport(
      slug,
      'atendimento_ocorrencias',
      `Ocorrencias — ${startDate} a ${endDate}`,
      { startDate, endDate },
      rows.length,
      userId,
    );

    return { rows, total: rows.length };
  }

  async ordensServico(slug: string, startDate: string, endDate: string, userId?: number | string) {
    const rows = await this.dataSource.query(
      `
      SELECT
        os.id,
        os.number,
        os.reason,
        os.status,
        os.scheduled_at,
        os.closed_at,
        t.name AS technician_name,
        cl.name AS client_name,
        cl.phone,
        sp.name AS plan_name
      FROM \`${this.schema(slug)}\`.occurrence_service_orders os
      JOIN \`${this.schema(slug)}\`.contracts ct ON ct.id = os.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${this.schema(slug)}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${this.schema(slug)}\`.isp_users t ON t.id = os.technician_id
      WHERE DATE(os.created_at) BETWEEN ? AND ?
      ORDER BY os.created_at DESC
    `,
      [startDate, endDate],
    );

    await this.saveReport(
      slug,
      'atendimento_os',
      `Ordens de Servico — ${startDate} a ${endDate}`,
      { startDate, endDate },
      rows.length,
      userId,
    );

    return { rows, total: rows.length };
  }

  async logsAutenticacao(
    slug: string,
    startDate: string,
    endDate: string,
    nasId?: number,
    userId?: number | string,
  ) {
    const s = this.schema(slug);
    const whereNas = nasId ? 'AND pal.nas_id = ?' : '';
    const params: (string | number)[] = [startDate, endDate];
    if (nasId) params.push(nasId);

    let rows = await this.dataSource.query(
      `
      SELECT
        pal.id,
        pal.username,
        pal.client_name,
        pal.event_type,
        pal.ip_address,
        pal.caller_id,
        pal.failure_reason,
        pal.duration_seconds,
        pal.bytes_in,
        pal.bytes_out,
        pal.nas_name,
        pal.event_at
      FROM \`${s}\`.pppoe_auth_logs pal
      WHERE DATE(pal.event_at) BETWEEN ? AND ?
        ${whereNas}
      ORDER BY pal.event_at DESC
    `,
      params,
    );

    let source = 'pppoe_auth_logs';

    if (rows.length === 0) {
      const sessionNas = nasId ? 'AND ps.nas_id = ?' : '';
      const sessionParams: (string | number)[] = [startDate, endDate, startDate, endDate];
      if (nasId) sessionParams.push(nasId);

      rows = await this.dataSource.query(
        `
        SELECT
          ps.id,
          ps.pppoe_username AS username,
          cl.name AS client_name,
          IF(ps.disconnected_at IS NULL, 'login', 'logout') AS event_type,
          ps.ip_address,
          ps.interface AS caller_id,
          NULL AS failure_reason,
          ps.duration_seconds,
          ps.bytes_in,
          ps.bytes_out,
          n.name AS nas_name,
          COALESCE(ps.disconnected_at, ps.connected_at) AS event_at
        FROM \`${s}\`.pppoe_sessions ps
        JOIN \`${s}\`.contracts ct ON ct.id = ps.contract_id
        JOIN \`${s}\`.clients cl ON cl.id = ct.client_id
        LEFT JOIN \`${s}\`.nas n ON n.id = ps.nas_id
        WHERE (
          DATE(ps.connected_at) BETWEEN ? AND ?
          OR DATE(ps.disconnected_at) BETWEEN ? AND ?
        )
        ${sessionNas}
        ORDER BY event_at DESC
      `,
        sessionParams,
      );
      source = 'pppoe_sessions';
    }

    await this.saveReport(
      slug,
      'tecnico_logs_autenticacao',
      `Logs de Autenticacao PPPoE — ${startDate} a ${endDate}`,
      { startDate, endDate, nasId },
      rows.length,
      userId,
    );

    return { rows, total: rows.length, source };
  }

  async clientesConectadosPorNas(slug: string, nasId?: number) {
    const whereNas = nasId ? 'AND n.id = ?' : '';
    const params: number[] = [];
    if (nasId) params.push(nasId);

    const rows = await this.dataSource.query(
      `
      SELECT
        ps.pppoe_username,
        ps.ip_address,
        ps.connected_at,
        ps.bytes_in,
        ps.bytes_out,
        n.name AS nas_name,
        cl.name AS client_name,
        cl.phone,
        sp.name AS plan_name
      FROM \`${this.schema(slug)}\`.pppoe_sessions ps
      JOIN \`${this.schema(slug)}\`.contracts ct ON ct.id = ps.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${this.schema(slug)}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${this.schema(slug)}\`.nas n ON n.id = ps.nas_id
      WHERE ps.disconnected_at IS NULL
        ${whereNas}
      ORDER BY n.name, ps.connected_at DESC
    `,
      params,
    );

    return { rows, total: rows.length };
  }

  async clientesIpFixo(slug: string) {
    const s = this.schema(slug);
    const nasName = contractNasNameExpr(s, 'ct');
    const rows = await this.dataSource.query(
      `
      SELECT
        ct.pppoe_username,
        ct.ip_address,
        cl.name AS client_name,
        cl.phone,
        sp.name AS plan_name,
        ${nasName} AS nas_name
      FROM \`${s}\`.contracts ct
      JOIN \`${s}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${s}\`.nas n ON n.id = ct.nas_id
      WHERE ct.status = 'active'
        AND ct.ip_address IS NOT NULL
        AND ct.ip_address != ''
      ORDER BY cl.name ASC
    `,
    );

    return { rows, total: rows.length };
  }

  async onuReport(slug: string, oltId?: number) {
    const whereOlt = oltId ? 'AND co.olt_id = ?' : '';
    const params: number[] = [];
    if (oltId) params.push(oltId);

    const rows = await this.dataSource.query(
      `
      SELECT
        co.serial_number AS sn_onu,
        co.slot,
        co.port,
        co.ont_id,
        co.vlan,
        co.status,
        co.last_signal,
        co.last_check,
        co.lineprofile,
        co.srvprofile,
        o.name AS olt_name,
        cl.name AS client_name,
        cl.phone,
        sp.name AS plan_name,
        ct.pppoe_username
      FROM \`${this.schema(slug)}\`.contract_onus co
      JOIN \`${this.schema(slug)}\`.olts o ON o.id = co.olt_id
      JOIN \`${this.schema(slug)}\`.contracts ct ON ct.id = co.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${this.schema(slug)}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE 1=1 ${whereOlt}
      ORDER BY o.name, co.slot, co.port
    `,
      params,
    );

    return { rows, total: rows.length };
  }

  async onuSinalReport(slug: string, oltId?: number) {
    const whereOlt = oltId ? 'AND co.olt_id = ?' : '';
    const params: number[] = [];
    if (oltId) params.push(oltId);

    const rows = await this.dataSource.query(
      `
      SELECT
        co.serial_number AS sn_onu,
        co.last_signal,
        co.last_check,
        co.slot,
        co.port,
        o.name AS olt_name,
        cl.name AS client_name,
        CASE
          WHEN co.last_signal >= -20 THEN 'Otimo'
          WHEN co.last_signal >= -25 THEN 'Bom'
          WHEN co.last_signal >= -27 THEN 'Regular'
          ELSE 'Ruim'
        END AS signal_quality
      FROM \`${this.schema(slug)}\`.contract_onus co
      JOIN \`${this.schema(slug)}\`.olts o ON o.id = co.olt_id
      JOIN \`${this.schema(slug)}\`.contracts ct ON ct.id = co.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = ct.client_id
      WHERE co.last_signal IS NOT NULL
        ${whereOlt}
      ORDER BY co.last_signal ASC
    `,
      params,
    );

    return { rows, total: rows.length };
  }

  async getSavedReports(slug: string, type?: string) {
    const where = type ? 'WHERE r.type = ?' : '';
    const params = type ? [type] : [];
    return this.dataSource.query(
      `
      SELECT r.*, u.name AS generated_by_name
      FROM \`${this.schema(slug)}\`.saved_reports r
      LEFT JOIN \`${this.schema(slug)}\`.isp_users u ON u.id = r.generated_by
      ${where}
      ORDER BY r.generated_at DESC
      LIMIT 50
    `,
      params,
    );
  }
}
