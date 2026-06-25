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
        AND DATE(i.paid_at) BETWEEN ? AND ?
      ORDER BY i.paid_at DESC
    `,
      [startDate, endDate],
    );

    await this.saveReport(
      slug,
      'financeiro_boletos_recebidos',
      `Titulos Recebidos — ${startDate} a ${endDate}`,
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
        COALESCE(i.cancelled_at, i.updated_at) AS cancelled_at,
        i.cancelled_by,
        i.cancellation_reason,
        i.gateway,
        cl.name AS client_name,
        cl.cpf_cnpj,
        sp.name AS plan_name
      FROM \`${this.schema(slug)}\`.invoices i
      JOIN \`${this.schema(slug)}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${this.schema(slug)}\`.service_plans sp ON sp.id = ct.service_plan_id
      WHERE i.status = 'cancelled'
        AND DATE(COALESCE(i.cancelled_at, i.updated_at)) BETWEEN ? AND ?
      ORDER BY COALESCE(i.cancelled_at, i.updated_at) DESC
    `,
      [startDate, endDate],
    );

    await this.saveReport(
      slug,
      'financeiro_boletos_cancelados',
      `Titulos Cancelados — ${startDate} a ${endDate}`,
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

  async clientesConectadosPorNas(
    slug: string,
    nasId?: number,
    connectionStatus: 'online' | 'offline' | 'todos' = 'online',
  ) {
    const s = this.schema(slug);
    const whereNas = nasId ? 'AND n.id = ?' : '';
    const params: (number | string)[] = [];
    if (nasId) params.push(nasId);

    if (connectionStatus === 'online') {
      const rows = await this.dataSource.query(
        `
        SELECT
          ps.pppoe_username,
          ps.ip_address,
          ps.connected_at,
          ps.interface_name,
          n.name AS nas_name,
          cl.name AS client_name,
          cl.phone,
          sp.name AS plan_name,
          'Online' AS connection_status
        FROM \`${s}\`.\`pppoe_sessions\` ps
        JOIN \`${s}\`.\`contracts\` ct ON ct.id = ps.contract_id
        JOIN \`${s}\`.\`clients\` cl ON cl.id = ct.client_id
        JOIN \`${s}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
        LEFT JOIN \`${s}\`.\`nas\` n ON n.id = ps.nas_id
        WHERE ps.disconnected_at IS NULL
          AND ct.status = 'active'
          ${whereNas}
        ORDER BY n.name, ps.connected_at DESC
      `,
        params,
      );
      return { rows, total: rows.length, filter: connectionStatus };
    }

    if (connectionStatus === 'offline') {
      const rows = await this.dataSource.query(
        `
        SELECT
          ct.pppoe_username,
          NULL AS ip_address,
          NULL AS connected_at,
          NULL AS interface_name,
          n.name AS nas_name,
          cl.name AS client_name,
          cl.phone,
          sp.name AS plan_name,
          'Offline' AS connection_status
        FROM \`${s}\`.\`contracts\` ct
        JOIN \`${s}\`.\`clients\` cl ON cl.id = ct.client_id
        JOIN \`${s}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
        JOIN \`${s}\`.\`nas\` n ON n.id = ct.nas_id
        LEFT JOIN \`${s}\`.\`pppoe_sessions\` ps
          ON ps.contract_id = ct.id AND ps.disconnected_at IS NULL
        WHERE ct.status = 'active'
          AND ct.pppoe_username IS NOT NULL
          AND TRIM(ct.pppoe_username) != ''
          AND ps.id IS NULL
          ${whereNas}
        ORDER BY n.name, cl.name ASC
      `,
        params,
      );
      return { rows, total: rows.length, filter: connectionStatus };
    }

    const rows = await this.dataSource.query(
      `
      SELECT
        ct.pppoe_username,
        ps.ip_address,
        ps.connected_at,
        ps.interface_name,
        n.name AS nas_name,
        cl.name AS client_name,
        cl.phone,
        sp.name AS plan_name,
        CASE WHEN ps.id IS NOT NULL THEN 'Online' ELSE 'Offline' END AS connection_status
      FROM \`${s}\`.\`contracts\` ct
      JOIN \`${s}\`.\`clients\` cl ON cl.id = ct.client_id
      JOIN \`${s}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
      JOIN \`${s}\`.\`nas\` n ON n.id = ct.nas_id
      LEFT JOIN \`${s}\`.\`pppoe_sessions\` ps
        ON ps.contract_id = ct.id AND ps.disconnected_at IS NULL
      WHERE ct.status = 'active'
        AND ct.pppoe_username IS NOT NULL
        AND TRIM(ct.pppoe_username) != ''
        ${whereNas}
      ORDER BY connection_status DESC, n.name, cl.name ASC
    `,
      params,
    );
    return { rows, total: rows.length, filter: connectionStatus };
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

  async promessasPagamento(
    slug: string,
    dateFrom: string,
    dateTo: string,
    status?: string,
    userId?: number | string,
  ) {
    const allowedStatus = ['active', 'fulfilled', 'expired', 'cancelled'];
    const statusFilter =
      status && allowedStatus.includes(status) ? status : undefined;

    const params: (string | undefined)[] = [dateFrom, dateTo];
    let statusClause = '';
    if (statusFilter) {
      statusClause = 'AND pp.status = ?';
      params.push(statusFilter);
    }

    const rows = await this.dataSource.query(
      `
      SELECT
        cl.name AS client_name,
        cl.cpf_cnpj,
        ct.id AS contract_number,
        COALESCE(i.total, i.amount) AS invoice_amount,
        i.due_date AS invoice_due_date,
        pp.promised_date,
        pp.status,
        CASE pp.status
          WHEN 'active' THEN 'Ativa'
          WHEN 'fulfilled' THEN 'Cumprida'
          WHEN 'expired' THEN 'Expirada'
          WHEN 'cancelled' THEN 'Cancelada'
          ELSE pp.status
        END AS status_label,
        COALESCE(pp.created_by_name, u.name) AS created_by,
        pp.created_at
      FROM \`${this.schema(slug)}\`.payment_promises pp
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = pp.client_id
      JOIN \`${this.schema(slug)}\`.contracts ct ON ct.id = pp.contract_id
      JOIN \`${this.schema(slug)}\`.invoices i ON i.id = pp.invoice_id
      LEFT JOIN \`${this.schema(slug)}\`.isp_users u ON u.id = pp.created_by_id
      WHERE DATE(pp.promised_date) BETWEEN ? AND ?
        ${statusClause}
      ORDER BY pp.promised_date DESC, pp.created_at DESC
    `,
      params,
    );

    const filters: Record<string, unknown> = { dateFrom, dateTo };
    if (statusFilter) filters.status = statusFilter;

    await this.saveReport(
      slug,
      'financeiro_promessas_pagamento',
      `Promessas de Pagamento — ${dateFrom} a ${dateTo}`,
      filters,
      rows.length,
      userId,
    );

    return { rows, total: rows.length };
  }

  async nfcomAutorizadas(
    slug: string,
    start: string,
    end: string,
    ambiente?: string,
    userId?: number | string,
  ) {
    const allowedAmbiente = ['homologacao', 'producao'];
    const ambienteFilter =
      ambiente && allowedAmbiente.includes(ambiente) ? ambiente : undefined;

    let where = `n.status = 'autorizada' AND DATE(n.emitida_at) BETWEEN ? AND ?`;
    const params: (string | number)[] = [start, end];
    if (ambienteFilter) {
      where += ' AND n.ambiente = ?';
      params.push(ambienteFilter);
    }

    const rows = await this.dataSource.query(
      `
      SELECT
        n.id, n.numero, n.serie, n.competencia, n.chave_acesso, n.protocolo,
        n.valor, n.ambiente, n.emitida_at,
        c.name AS client_name, c.cpf_cnpj,
        i.reference_month
      FROM \`${this.schema(slug)}\`.nfcoms n
      LEFT JOIN \`${this.schema(slug)}\`.clients c ON c.id = n.client_id
      LEFT JOIN \`${this.schema(slug)}\`.invoices i ON i.id = n.invoice_id
      WHERE ${where}
      ORDER BY n.emitida_at DESC
    `,
      params,
    );

    const filters: Record<string, unknown> = { start, end };
    if (ambienteFilter) filters.ambiente = ambienteFilter;

    await this.saveReport(
      slug,
      'fiscal_nfcom_autorizadas',
      `NFComs Autorizadas — ${start} a ${end}`,
      filters,
      rows.length,
      userId,
    );

    return {
      rows,
      total: rows.length,
      total_value: rows.reduce(
        (sum: number, r: { valor: string | number }) => sum + parseFloat(String(r.valor || 0)),
        0,
      ),
    };
  }

  async nfcomRejeitadas(
    slug: string,
    start: string,
    end: string,
    userId?: number | string,
  ) {
    const rows = await this.dataSource.query(
      `
      SELECT
        n.id, n.numero, n.serie, n.competencia, n.valor, n.ambiente,
        n.erro_codigo, n.erro_mensagem, n.created_at,
        c.name AS client_name, c.cpf_cnpj,
        i.reference_month
      FROM \`${this.schema(slug)}\`.nfcoms n
      LEFT JOIN \`${this.schema(slug)}\`.clients c ON c.id = n.client_id
      LEFT JOIN \`${this.schema(slug)}\`.invoices i ON i.id = n.invoice_id
      WHERE n.status = 'rejeitada' AND DATE(n.created_at) BETWEEN ? AND ?
      ORDER BY n.created_at DESC
    `,
      [start, end],
    );

    await this.saveReport(
      slug,
      'fiscal_nfcom_rejeitadas',
      `NFComs Rejeitadas — ${start} a ${end}`,
      { start, end },
      rows.length,
      userId,
    );

    return { rows, total: rows.length };
  }

  async nfcomCanceladas(
    slug: string,
    start: string,
    end: string,
    userId?: number | string,
  ) {
    const rows = await this.dataSource.query(
      `
      SELECT
        n.id, n.numero, n.serie, n.competencia, n.chave_acesso, n.protocolo,
        n.valor, n.ambiente, n.motivo_cancelamento, n.cancelada_at,
        c.name AS client_name, c.cpf_cnpj
      FROM \`${this.schema(slug)}\`.nfcoms n
      LEFT JOIN \`${this.schema(slug)}\`.clients c ON c.id = n.client_id
      WHERE n.status = 'cancelada' AND DATE(n.cancelada_at) BETWEEN ? AND ?
      ORDER BY n.cancelada_at DESC
    `,
      [start, end],
    );

    await this.saveReport(
      slug,
      'fiscal_nfcom_canceladas',
      `NFComs Canceladas — ${start} a ${end}`,
      { start, end },
      rows.length,
      userId,
    );

    return { rows, total: rows.length };
  }

  async nfcomResumoCompetencia(
    slug: string,
    competencia?: string,
    userId?: number | string,
  ) {
    let where = '1=1';
    const params: string[] = [];
    if (competencia?.trim()) {
      where = 'n.competencia = ?';
      params.push(competencia.trim());
    }

    const rows = await this.dataSource.query(
      `
      SELECT
        n.competencia,
        n.status,
        COUNT(*) AS quantidade,
        SUM(n.valor) AS valor_total
      FROM \`${this.schema(slug)}\`.nfcoms n
      WHERE ${where}
      GROUP BY n.competencia, n.status
      ORDER BY n.competencia DESC, n.status
    `,
      params,
    );

    const filters: Record<string, unknown> = {};
    if (competencia?.trim()) filters.competencia = competencia.trim();

    await this.saveReport(
      slug,
      'fiscal_nfcom_resumo_competencia',
      competencia?.trim()
        ? `Resumo NFCom por Competencia — ${competencia.trim()}`
        : 'Resumo NFCom por Competencia',
      filters,
      rows.length,
      userId,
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
