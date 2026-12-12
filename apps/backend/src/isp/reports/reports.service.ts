import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { contractNasNameExpr } from '../common/contract-nas-name.sql';
import { nasLinkedToPopExpr } from '../nas/nas-pop.util';
import { RADIUS_ACCT_NOT_STALE_SQL } from '../radius/huawei-vsa.util';

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(@InjectDataSource() private dataSource: DataSource) {}

  /** Evita ERROR 1267 quando uma tabela veio com collation do MariaDB 11.8. */
  private usernameEq(left: string, right: string): string {
    return `${left} COLLATE utf8mb4_unicode_ci = ${right} COLLATE utf8mb4_unicode_ci`;
  }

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
        COALESCE(p.amount, i.total, i.amount) AS amount,
        i.paid_at, i.gateway,
        COALESCE(p.payment_method, i.payment_method) AS payment_method,
        cl.id AS client_id, cl.name AS client_name, cl.cpf_cnpj,
        sp.name AS plan_name,
        ct.pppoe_username
      FROM \`${this.schema(slug)}\`.invoices i
      JOIN \`${this.schema(slug)}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${this.schema(slug)}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${this.schema(slug)}\`.invoice_manual_payment_parts p ON p.invoice_id = i.id
      WHERE i.status = 'paid'
        AND DATE(i.paid_at) BETWEEN ? AND ?
      ORDER BY i.paid_at DESC, p.id ASC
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
        cl.id AS client_id, cl.name AS client_name,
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
        COALESCE(p.amount, i.total, i.amount) AS amount,
        i.paid_at,
        i.paid_by,
        i.gateway,
        COALESCE(p.payment_method, i.payment_method) AS payment_method,
        cl.id AS client_id, cl.name AS client_name,
        cl.cpf_cnpj,
        sp.name AS plan_name
      FROM \`${this.schema(slug)}\`.invoices i
      JOIN \`${this.schema(slug)}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`${this.schema(slug)}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${this.schema(slug)}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${this.schema(slug)}\`.invoice_manual_payment_parts p ON p.invoice_id = i.id
      WHERE i.status = 'paid'
        AND i.paid_by IS NOT NULL
        AND DATE(i.paid_at) BETWEEN ? AND ?
      ORDER BY i.paid_at DESC, p.id ASC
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

  async baixasPorNas(
    slug: string,
    startDate: string,
    endDate: string,
    nasId?: number,
    paymentMethod?: string,
    userId?: number | string,
  ) {
    const s = this.schema(slug);
    const nasName = contractNasNameExpr(s, 'ct');
    const methodLabels: Record<string, string> = {
      pix: 'PIX',
      dinheiro: 'Dinheiro/Loja',
      cartao: 'Cartao',
      boleto: 'Boleto',
    };

    const params: unknown[] = [startDate, endDate];
    let whereExtra = '';

    if (nasId != null && !Number.isNaN(nasId)) {
      whereExtra += ` AND COALESCE(
        ct.nas_id,
        (SELECT n2.id FROM \`${s}\`.\`nas\` n2
          WHERE ${nasLinkedToPopExpr(s, 'n2', 'ct.pop_id')} AND n2.is_active = 1
          ORDER BY n2.id LIMIT 1)
      ) = ?`;
      params.push(nasId);
    }

    const method = String(paymentMethod || '')
      .trim()
      .toLowerCase();
    if (method) {
      whereExtra += ` AND (
        (p.id IS NULL AND LOWER(COALESCE(i.payment_method, '')) = ?)
        OR LOWER(COALESCE(p.payment_method, '')) = ?
      )`;
      params.push(method, method);
    }

    const rowsRaw = await this.dataSource.query(
      `
      SELECT
        i.id,
        COALESCE(p.amount, i.total, i.amount) AS amount,
        i.due_date,
        i.paid_at,
        COALESCE(p.payment_method, i.payment_method) AS payment_method,
        i.gateway,
        i.paid_by,
        cl.id AS client_id, cl.name AS client_name,
        cl.cpf_cnpj,
        sp.name AS plan_name,
        ct.pppoe_username,
        ct.nas_id,
        ${nasName} AS nas_name,
        CASE WHEN i.paid_by IS NOT NULL AND i.paid_by != '' THEN 'Manual' ELSE 'Gateway' END AS origin
      FROM \`${s}\`.invoices i
      JOIN \`${s}\`.contracts ct ON ct.id = i.contract_id
      JOIN \`${s}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${s}\`.nas n ON n.id = ct.nas_id
      LEFT JOIN \`${s}\`.invoice_manual_payment_parts p ON p.invoice_id = i.id
      WHERE i.status = 'paid'
        AND DATE(i.paid_at) BETWEEN ? AND ?
        ${whereExtra}
      ORDER BY COALESCE(${nasName}, 'Sem NAS'), i.paid_at DESC
    `,
      params,
    );

    const rows = rowsRaw.map((r: Record<string, unknown>) => {
      const pm = String(r.payment_method || '').toLowerCase();
      return {
        ...r,
        nas_name: r.nas_name || 'Sem NAS',
        payment_method_label: methodLabels[pm] || (r.payment_method ? String(r.payment_method) : '—'),
        gateway: r.gateway || '—',
        paid_by: r.paid_by || '—',
      };
    });

    const totalValue = rows.reduce(
      (sum: number, r: { amount: string | number }) => sum + parseFloat(String(r.amount)),
      0,
    );

    const byMethodMap = new Map<string, { method: string; label: string; count: number; total: number }>();
    const byNasMap = new Map<string, { nas_name: string; count: number; total: number }>();

    for (const r of rows) {
      const pm = String(r.payment_method || '').toLowerCase() || 'outro';
      const label = methodLabels[pm] || (r.payment_method ? String(r.payment_method) : 'Sem forma');
      const amount = parseFloat(String(r.amount));

      const m = byMethodMap.get(pm) || { method: pm, label, count: 0, total: 0 };
      m.count += 1;
      m.total += amount;
      byMethodMap.set(pm, m);

      const nasKey = String(r.nas_name || 'Sem NAS');
      const n = byNasMap.get(nasKey) || { nas_name: nasKey, count: 0, total: 0 };
      n.count += 1;
      n.total += amount;
      byNasMap.set(nasKey, n);
    }

    await this.saveReport(
      slug,
      'financeiro_baixas_por_nas',
      `Baixas/Recebimentos por NAS — ${startDate} a ${endDate}`,
      { startDate, endDate, nasId: nasId ?? null, paymentMethod: method || null },
      rows.length,
      userId,
    );

    return {
      rows,
      total: rows.length,
      total_value: totalValue,
      totals_by_method: Array.from(byMethodMap.values()),
      totals_by_nas: Array.from(byNasMap.values()),
    };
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
        cl.id AS client_id, cl.name AS client_name,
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
        cl.id AS client_id, cl.name AS client_name,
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
        cl.id AS client_id, cl.name AS client_name,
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
        cl.id AS client_id, cl.name AS client_name,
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

  private parseIpList(raw?: string): string[] {
    if (!raw?.trim()) return [];
    const values = new Set<string>();
    for (const part of raw.split(/[\s,;]+/)) {
      const value = part.trim();
      if (!value) continue;
      values.add(value);
      const ipv4 = value.match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?$/);
      if (ipv4) values.add(ipv4[1]);
    }
    return [...values];
  }

  private toSqlDateTime(value: string, endOfDay = false): string {
    const trimmed = String(value || '').trim();
    if (!trimmed) return trimmed;
    // datetime-local: 2026-08-05T12:00 ou 2026-08-05T12:00:00
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) {
      const normalized = trimmed.replace('T', ' ');
      return normalized.length === 16 ? `${normalized}:00` : normalized.slice(0, 19);
    }
    // so data: 2026-08-05
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return endOfDay ? `${trimmed} 23:59:59` : `${trimmed} 00:00:00`;
    }
    return trimmed;
  }

  private eventAtMs(value: unknown): number {
    if (!value) return 0;
    const t = new Date(value as string).getTime();
    return Number.isFinite(t) ? t : 0;
  }

  /**
   * Decide se o relatorio consulta Mikrotik, RADIUS ou ambos.
   * nas mikrotik_api: so Mikrotik (comportamento original).
   * nas radius_nas: so RADIUS.
   * sem nas_id: Mikrotik + RADIUS se o provedor tiver algum radius_nas.
   */
  private async resolveAuthLogSources(
    slug: string,
    nasId?: number,
  ): Promise<{
    includeMikrotik: boolean;
    includeRadius: boolean;
    radiusNasId?: number;
    radiusNasHosts: string[];
  }> {
    const s = this.schema(slug);
    if (nasId) {
      const [nas] = await this.dataSource.query(
        `SELECT id, type, host, radius_incoming_host
         FROM \`${s}\`.\`nas\` WHERE id = ? LIMIT 1`,
        [nasId],
      );
      if (nas?.type === 'radius_nas') {
        const hosts = [nas.host, nas.radius_incoming_host]
          .map((h: string) => String(h || '').trim())
          .filter(Boolean);
        return {
          includeMikrotik: false,
          includeRadius: true,
          radiusNasId: Number(nas.id),
          radiusNasHosts: hosts,
        };
      }
      return { includeMikrotik: true, includeRadius: false, radiusNasHosts: [] };
    }

    const [radiusNas] = await this.dataSource.query(
      `SELECT id FROM \`${s}\`.\`nas\`
       WHERE type = 'radius_nas' AND is_active = 1 LIMIT 1`,
    );
    return {
      includeMikrotik: true,
      includeRadius: !!radiusNas,
      radiusNasHosts: [],
    };
  }

  /**
   * radpostauth = tentativas (login/failed). radacct com acctstoptime = logout.
   * acctterminatecause e preenchido sempre que existir (inclusive User-Request):
   * o relatorio e forense; filtrar so "anormais" esconderia Idle-Timeout / Lost-Carrier.
   * radpostauth nao tem IP/IPv6 — omitido quando o filtro e so endereco.
   */
  private async queryRadiusAuthLogs(
    slug: string,
    opts: {
      startDate: string;
      endDate: string;
      ips: string[];
      ipv6Pd: string;
      ipv6Prefix: string;
      username: string;
      onlineOnly: boolean;
      radiusNasId?: number;
      radiusNasHosts: string[];
    },
  ): Promise<any[]> {
    const s = this.schema(slug);
    const radius = 'provix_radius';
    const rows: any[] = [];
    const canQueryPostauth =
      !opts.ips.length && !opts.ipv6Pd && !opts.ipv6Prefix;

    if (canQueryPostauth) {
      const postWhere = [
        'pa.provider_slug = ?',
        'pa.authdate >= ?',
        'pa.authdate <= ?',
      ];
      const postParams: (string | number)[] = [slug, opts.startDate, opts.endDate];
      if (opts.username) {
        postWhere.push('pa.username LIKE ?');
        postParams.push(`%${opts.username}%`);
      }
      if (opts.onlineOnly) {
        postWhere.push(`pa.reply LIKE '%Accept%'`);
      }
      if (opts.radiusNasId) {
        postWhere.push('ct.nas_id = ?');
        postParams.push(opts.radiusNasId);
      }

      const postRows = await this.dataSource.query(
        `
        SELECT
          pa.id,
          pa.username,
          cl.id AS client_id, cl.name AS client_name,
          CASE WHEN pa.reply LIKE '%Accept%' THEN 'login' ELSE 'failed' END AS event_type,
          NULL AS ip_address,
          NULL AS ipv6_prefix,
          NULL AS ipv6_pd,
          pa.callingstationid AS caller_id,
          CASE WHEN pa.reply LIKE '%Accept%' THEN NULL ELSE pa.reply END AS failure_reason,
          NULL AS duration_seconds,
          NULL AS bytes_in,
          NULL AS bytes_out,
          n.name AS nas_name,
          pa.authdate AS event_at
        FROM \`${radius}\`.\`radpostauth\` pa
        LEFT JOIN \`${s}\`.\`contracts\` ct ON ${this.usernameEq('ct.pppoe_username', 'pa.username')}
        LEFT JOIN \`${s}\`.\`clients\` cl ON cl.id = ct.client_id
        LEFT JOIN \`${s}\`.\`nas\` n ON n.id = ct.nas_id
        WHERE ${postWhere.join(' AND ')}
        ORDER BY pa.authdate DESC
        LIMIT 2000
      `,
        postParams,
      );
      rows.push(...postRows);
    }

    if (!opts.onlineOnly) {
      const acctWhere = [
        'ra.provider_slug = ?',
        'ra.acctstoptime IS NOT NULL',
        'ra.acctstoptime >= ?',
        'ra.acctstoptime <= ?',
      ];
      const acctParams: (string | number)[] = [slug, opts.startDate, opts.endDate];
      if (opts.username) {
        acctWhere.push('ra.username LIKE ?');
        acctParams.push(`%${opts.username}%`);
      }
      if (opts.ips.length) {
        acctWhere.push(`ra.framedipaddress IN (${opts.ips.map(() => '?').join(',')})`);
        acctParams.push(...opts.ips);
      }
      if (opts.ipv6Pd) {
        acctWhere.push('ra.delegatedipv6prefix LIKE ?');
        acctParams.push(`%${opts.ipv6Pd}%`);
      }
      if (opts.ipv6Prefix) {
        acctWhere.push('ra.framedipv6prefix LIKE ?');
        acctParams.push(`%${opts.ipv6Prefix}%`);
      }
      if (opts.radiusNasHosts.length) {
        acctWhere.push(
          `ra.nasipaddress IN (${opts.radiusNasHosts.map(() => '?').join(',')})`,
        );
        acctParams.push(...opts.radiusNasHosts);
      }

      const acctRows = await this.dataSource.query(
        `
        SELECT
          ra.radacctid AS id,
          ra.username,
          cl.id AS client_id, cl.name AS client_name,
          'logout' AS event_type,
          ra.framedipaddress AS ip_address,
          ra.framedipv6prefix AS ipv6_prefix,
          ra.delegatedipv6prefix AS ipv6_pd,
          ra.callingstationid AS caller_id,
          NULLIF(ra.acctterminatecause, '') AS failure_reason,
          ra.acctsessiontime AS duration_seconds,
          ra.acctinputoctets AS bytes_in,
          ra.acctoutputoctets AS bytes_out,
          COALESCE(n.name, ra.nasipaddress) AS nas_name,
          ra.acctstoptime AS event_at
        FROM \`${radius}\`.\`radacct\` ra
        LEFT JOIN \`${s}\`.\`contracts\` ct ON ${this.usernameEq('ct.pppoe_username', 'ra.username')}
        LEFT JOIN \`${s}\`.\`clients\` cl ON cl.id = ct.client_id
        LEFT JOIN \`${s}\`.\`nas\` n ON n.id = ct.nas_id
        WHERE ${acctWhere.join(' AND ')}
        ORDER BY ra.acctstoptime DESC
        LIMIT 2000
      `,
        acctParams,
      );
      rows.push(...acctRows);
    }

    return rows;
  }

  async logsAutenticacao(
    slug: string,
    filters: {
      startDate: string;
      endDate: string;
      nasId?: number;
      ip?: string;
      ipv6Pd?: string;
      ipv6Prefix?: string;
      username?: string;
      onlineOnly?: boolean;
      userDetail?: boolean;
      userId?: number | string;
    },
  ) {
    const startDate = this.toSqlDateTime(filters.startDate, false);
    const endDate = this.toSqlDateTime(filters.endDate, true);
    if (!startDate || !endDate) {
      throw new BadRequestException('Informe data/hora inicial e final');
    }

    const ips = this.parseIpList(filters.ip);
    const ipv6Pd = filters.ipv6Pd?.trim() || '';
    const ipv6Prefix = filters.ipv6Prefix?.trim() || '';
    const username = filters.username?.trim() || '';
    const hasSearchKey = ips.length > 0 || !!ipv6Pd || !!ipv6Prefix || !!username;

    if (!hasSearchKey) {
      throw new BadRequestException(
        'Informe ao menos um criterio de busca: Endereco IP, IPv6 PD, IPv6 Prefix ou Login PPPoE',
      );
    }

    const sources = await this.resolveAuthLogSources(slug, filters.nasId);
    const s = this.schema(slug);
    let rows: any[] = [];
    let source = 'pppoe_auth_logs';

    if (sources.includeMikrotik) {
      const authWhere: string[] = ['pal.event_at >= ?', 'pal.event_at <= ?'];
      const authParams: (string | number)[] = [startDate, endDate];

      if (filters.nasId) {
        authWhere.push('pal.nas_id = ?');
        authParams.push(filters.nasId);
      }
      if (ips.length) {
        authWhere.push(`pal.ip_address IN (${ips.map(() => '?').join(',')})`);
        authParams.push(...ips);
      }
      if (ipv6Pd) {
        authWhere.push('pal.ipv6_pd LIKE ?');
        authParams.push(`%${ipv6Pd}%`);
      }
      if (ipv6Prefix) {
        authWhere.push('pal.ipv6_prefix LIKE ?');
        authParams.push(`%${ipv6Prefix}%`);
      }
      if (username) {
        authWhere.push('pal.username LIKE ?');
        authParams.push(`%${username}%`);
      }
      if (filters.onlineOnly) {
        authWhere.push(`pal.event_type = 'login'`);
      }

      try {
        rows = await this.dataSource.query(
          `
        SELECT
          pal.id,
          pal.username,
          cl.id AS client_id,
          COALESCE(cl.name, pal.client_name) AS client_name,
          pal.event_type,
          pal.ip_address,
          pal.ipv6_prefix,
          pal.ipv6_pd,
          pal.caller_id,
          pal.failure_reason,
          pal.duration_seconds,
          pal.bytes_in,
          pal.bytes_out,
          pal.nas_name,
          pal.event_at
        FROM \`${s}\`.pppoe_auth_logs pal
        LEFT JOIN \`${s}\`.contracts ct ON ${this.usernameEq('ct.pppoe_username', 'pal.username')}
        LEFT JOIN \`${s}\`.clients cl ON cl.id = ct.client_id
        WHERE ${authWhere.join(' AND ')}
        ORDER BY pal.event_at DESC
        LIMIT 2000
      `,
          authParams,
        );
        source = 'pppoe_auth_logs';
      } catch (err: any) {
        this.logger.error(`logsAutenticacao pppoe_auth_logs slug=${slug}: ${err?.message}`);
        rows = [];
      }

      if (rows.length === 0) {
        const sessionWhere: string[] = [
          '((ps.connected_at >= ? AND ps.connected_at <= ?) OR (ps.disconnected_at IS NOT NULL AND ps.disconnected_at >= ? AND ps.disconnected_at <= ?))',
        ];
        const sessionParams: (string | number)[] = [startDate, endDate, startDate, endDate];

        if (filters.nasId) {
          sessionWhere.push('ps.nas_id = ?');
          sessionParams.push(filters.nasId);
        }
        if (ips.length) {
          sessionWhere.push(`ps.ip_address IN (${ips.map(() => '?').join(',')})`);
          sessionParams.push(...ips);
        }
        if (ipv6Pd) {
          sessionWhere.push('ps.ipv6_pd LIKE ?');
          sessionParams.push(`%${ipv6Pd}%`);
        }
        if (ipv6Prefix) {
          sessionWhere.push('ps.ipv6_prefix LIKE ?');
          sessionParams.push(`%${ipv6Prefix}%`);
        }
        if (username) {
          sessionWhere.push('ps.pppoe_username LIKE ?');
          sessionParams.push(`%${username}%`);
        }
        if (filters.onlineOnly) {
          sessionWhere.push('ps.disconnected_at IS NULL');
        }

        rows = await this.dataSource.query(
          `
          SELECT
            ps.id,
            ps.pppoe_username AS username,
            cl.id AS client_id, cl.name AS client_name,
            IF(ps.disconnected_at IS NULL, 'login', 'logout') AS event_type,
            ps.ip_address,
            ps.ipv6_prefix,
            ps.ipv6_pd,
            ps.\`interface\` AS caller_id,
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
          WHERE ${sessionWhere.join(' AND ')}
          ORDER BY event_at DESC
          LIMIT 2000
        `,
          sessionParams,
        );
        source = 'pppoe_sessions';
      }
    }

    if (sources.includeRadius) {
      let radiusRows: any[] = [];
      try {
        radiusRows = await this.queryRadiusAuthLogs(slug, {
          startDate,
          endDate,
          ips,
          ipv6Pd,
          ipv6Prefix,
          username,
          onlineOnly: !!filters.onlineOnly,
          radiusNasId: sources.radiusNasId,
          radiusNasHosts: sources.radiusNasHosts,
        });
      } catch (err: any) {
        this.logger.error(`logsAutenticacao radius slug=${slug}: ${err?.message}`);
      }
      if (!sources.includeMikrotik) {
        rows = radiusRows;
        source = 'radius';
      } else if (radiusRows.length) {
        const hadMikrotik = rows.length > 0;
        rows = [...rows, ...radiusRows];
        source = hadMikrotik ? `${source}+radius` : 'radius';
      }
    }

    rows.sort((a, b) => this.eventAtMs(b.event_at) - this.eventAtMs(a.event_at));
    if (rows.length > 2000) {
      rows = rows.slice(0, 2000);
    }

    await this.saveReport(
      slug,
      'tecnico_logs_autenticacao',
      `Logs de Autenticacao PPPoE — ${startDate} a ${endDate}`,
      {
        startDate,
        endDate,
        nasId: filters.nasId,
        ip: filters.ip,
        ipv6Pd,
        ipv6Prefix,
        username,
        onlineOnly: !!filters.onlineOnly,
      },
      rows.length,
      filters.userId,
    );

    return {
      rows,
      total: rows.length,
      source,
      user_detail: !!filters.userDetail,
    };
  }

  /**
   * Sessao RADIUS ainda aberta (radacct). O ? e o slug do provedor.
   * IP: Framed-IP-Address; se a NE20 nao mandou IPv4, cai no prefixo/PD IPv6.
   */
  private radiusLiveSessionJoin(contractAlias = 'ct'): string {
    return `
      LEFT JOIN (
        SELECT r.username,
          COALESCE(
            NULLIF(NULLIF(TRIM(r.framedipaddress), ''), '0.0.0.0'),
            NULLIF(TRIM(r.framedipv6prefix), ''),
            NULLIF(TRIM(r.delegatedipv6prefix), '')
          ) AS ip_address,
          r.acctstarttime AS connected_at,
          r.nasportid AS interface_name
        FROM \`provix_radius\`.\`radacct\` r
        INNER JOIN (
          SELECT username, MAX(radacctid) AS radacctid
          FROM \`provix_radius\`.\`radacct\`
          WHERE provider_slug = ?
            AND acctstoptime IS NULL
            AND ${RADIUS_ACCT_NOT_STALE_SQL}
          GROUP BY username
        ) live ON live.radacctid = r.radacctid
      ) ra ON ${this.usernameEq('ra.username', `TRIM(${contractAlias}.pppoe_username)`)}
    `;
  }

  private sessionAddressSql(): string {
    return `
      CASE WHEN n.type = 'radius_nas' THEN ra.ip_address ELSE ps.ip_address END AS ip_address,
      CASE WHEN n.type = 'radius_nas' THEN ra.connected_at ELSE ps.connected_at END AS connected_at,
      CASE WHEN n.type = 'radius_nas' THEN ra.interface_name ELSE ps.interface_name END AS interface_name
    `;
  }

  /** radius_nas lê radacct; mikrotik_api continua em pppoe_sessions. */
  private liveSessionPredicate(): string {
    return `(
      (n.type = 'radius_nas' AND ra.username IS NOT NULL)
      OR (IFNULL(n.type, '') <> 'radius_nas' AND ps.id IS NOT NULL)
    )`;
  }

  async clientesConectadosPorNas(
    slug: string,
    nasId?: number,
    connectionStatus:
      | 'online'
      | 'offline'
      | 'suspended'
      | 'cancelled'
      | 'todos' = 'online',
  ) {
    const s = this.schema(slug);
    const whereNas = nasId ? 'AND n.id = ?' : '';
    const nasParams: number[] = nasId ? [nasId] : [];
    const radiusJoin = this.radiusLiveSessionJoin('ct');
    const addressSql = this.sessionAddressSql();
    const live = this.liveSessionPredicate();
    const fromSql = `
      FROM \`${s}\`.\`contracts\` ct
      JOIN \`${s}\`.\`clients\` cl ON cl.id = ct.client_id
      JOIN \`${s}\`.\`service_plans\` sp ON sp.id = ct.service_plan_id
      JOIN \`${s}\`.\`nas\` n ON n.id = ct.nas_id
      LEFT JOIN \`${s}\`.\`pppoe_sessions\` ps
        ON ps.contract_id = ct.id AND ps.disconnected_at IS NULL
      ${radiusJoin}
    `;

    if (connectionStatus === 'online') {
      const rows = await this.dataSource.query(
        `
        SELECT
          ct.pppoe_username,
          ${addressSql},
          n.name AS nas_name,
          cl.id AS client_id, cl.name AS client_name,
          cl.phone,
          sp.name AS plan_name,
          'Online' AS connection_status
        ${fromSql}
        WHERE ct.status = 'active'
          AND ct.pppoe_username IS NOT NULL
          AND TRIM(ct.pppoe_username) != ''
          AND ${live}
          ${whereNas}
        ORDER BY n.name, cl.name ASC
      `,
        [slug, ...nasParams],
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
          cl.id AS client_id, cl.name AS client_name,
          cl.phone,
          sp.name AS plan_name,
          'Offline' AS connection_status
        ${fromSql}
        WHERE ct.status = 'active'
          AND ct.pppoe_username IS NOT NULL
          AND TRIM(ct.pppoe_username) != ''
          AND NOT ${live}
          ${whereNas}
        ORDER BY n.name, cl.name ASC
      `,
        [slug, ...nasParams],
      );
      return { rows, total: rows.length, filter: connectionStatus };
    }

    if (connectionStatus === 'suspended' || connectionStatus === 'cancelled') {
      const label = connectionStatus === 'suspended' ? 'Suspenso' : 'Cancelado';
      const rows = await this.dataSource.query(
        `
        SELECT
          ct.pppoe_username,
          ${addressSql},
          n.name AS nas_name,
          cl.id AS client_id, cl.name AS client_name,
          cl.phone,
          sp.name AS plan_name,
          ? AS connection_status
        ${fromSql}
        WHERE ct.status = ?
          ${whereNas}
        ORDER BY n.name, cl.name ASC
      `,
        [label, slug, connectionStatus, ...nasParams],
      );
      return { rows, total: rows.length, filter: connectionStatus };
    }

    const statusCase = `
      CASE
        WHEN ct.status = 'suspended' THEN 'Suspenso'
        WHEN ct.status = 'cancelled' THEN 'Cancelado'
        WHEN ${live} THEN 'Online'
        ELSE 'Offline'
      END
    `;
    const rows = await this.dataSource.query(
      `
      SELECT
        ct.pppoe_username,
        ${addressSql},
        n.name AS nas_name,
        cl.id AS client_id, cl.name AS client_name,
        cl.phone,
        sp.name AS plan_name,
        ${statusCase} AS connection_status
      ${fromSql}
      WHERE (
          (
            ct.status = 'active'
            AND ct.pppoe_username IS NOT NULL
            AND TRIM(ct.pppoe_username) != ''
          )
          OR ct.status IN ('suspended', 'cancelled')
        )
        ${whereNas}
      ORDER BY
        FIELD(${statusCase}, 'Online', 'Offline', 'Suspenso', 'Cancelado'),
        n.name,
        cl.name ASC
    `,
      [slug, ...nasParams],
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
        cl.id AS client_id, cl.name AS client_name,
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
        cl.id AS client_id, cl.name AS client_name,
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
        cl.id AS client_id, cl.name AS client_name,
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
        cl.id AS client_id, cl.name AS client_name,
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
        c.id AS client_id, c.name AS client_name, c.cpf_cnpj,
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
        c.id AS client_id, c.name AS client_name, c.cpf_cnpj,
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
        c.id AS client_id, c.name AS client_name, c.cpf_cnpj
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

  async faturamentoPorContaPortadora(
    slug: string,
    startDate: string,
    endDate: string,
    gateway?: string,
    userId?: number | string,
  ) {
    if (!startDate || !endDate) {
      throw new BadRequestException('Informe data inicio e fim');
    }

    const allowed = ['efi', 'asaas', 'sicoob', 'internal'];
    const gw = String(gateway || '').trim();
    if (gw && !allowed.includes(gw)) {
      throw new BadRequestException('Filtro de gateway invalido');
    }

    const schema = this.schema(slug);
    const chargeFilter = `
      (
        (i.boleto_pdf IS NOT NULL AND i.boleto_pdf != '')
        OR (i.storage_key IS NOT NULL AND i.storage_key != '')
        OR (i.pix_qrcode IS NOT NULL AND i.pix_qrcode != '')
        OR (i.gateway_charge_id IS NOT NULL AND i.gateway_charge_id != '')
      )
    `;
    const params: Array<string | number> = [startDate, endDate];
    let gwFilter = '';
    if (gw) {
      gwFilter = ' AND gc.gateway = ?';
      params.push(gw);
    }

    const rows = await this.dataSource.query(
      `
      SELECT
        gc.id AS account_id,
        COALESCE(NULLIF(gc.apelido, ''), CONCAT('Conta #', gc.id)) AS account_name,
        gc.gateway,
        CASE gc.gateway
          WHEN 'efi' THEN 'Gerencianet Efi'
          WHEN 'asaas' THEN 'Asaas'
          WHEN 'sicoob' THEN 'Sicoob'
          WHEN 'internal' THEN 'Cobranca Interna'
          ELSE gc.gateway
        END AS gateway_label,
        CASE WHEN gc.active = 1 THEN 'Ativa' ELSE 'Inativa' END AS account_status,
        COUNT(i.id) AS quantidade,
        COALESCE(SUM(COALESCE(i.total, i.amount)), 0) AS valor_total
      FROM \`${schema}\`.gateway_configs gc
      LEFT JOIN \`${schema}\`.invoices i
        ON i.payment_account_id = gc.id
        AND DATE(i.created_at) BETWEEN ? AND ?
        AND ${chargeFilter}
      WHERE 1=1${gwFilter}
      GROUP BY gc.id, gc.apelido, gc.gateway, gc.active, gc.is_default
      ORDER BY gc.gateway ASC, gc.is_default DESC, gc.id ASC
    `,
      params,
    );

    const mapped = rows.map((row: {
      account_id: number;
      account_name: string;
      gateway: string;
      gateway_label: string;
      account_status: string;
      quantidade: string | number;
      valor_total: string | number;
    }) => ({
      account_id: Number(row.account_id),
      account_name: row.account_name,
      gateway: row.gateway,
      gateway_label: row.gateway_label,
      account_status: row.account_status,
      quantidade: Number(row.quantidade) || 0,
      valor_total: parseFloat(String(row.valor_total)) || 0,
    }));

    const unassignedParams: string[] = [startDate, endDate];
    let unassignedGw = '';
    if (gw) {
      unassignedGw = ' AND i.gateway = ?';
      unassignedParams.push(gw);
    }
    const [orphan] = await this.dataSource.query(
      `
      SELECT
        COUNT(i.id) AS quantidade,
        COALESCE(SUM(COALESCE(i.total, i.amount)), 0) AS valor_total
      FROM \`${schema}\`.invoices i
      WHERE i.payment_account_id IS NULL
        AND DATE(i.created_at) BETWEEN ? AND ?
        AND ${chargeFilter}
        ${unassignedGw}
    `,
      unassignedParams,
    );
    const orphanQty = Number(orphan?.quantidade) || 0;
    const orphanValue = parseFloat(String(orphan?.valor_total ?? 0)) || 0;
    if (orphanQty > 0) {
      const gatewayLabels: Record<string, string> = {
        efi: 'Gerencianet Efi',
        asaas: 'Asaas',
        sicoob: 'Sicoob',
        internal: 'Cobranca Interna',
      };
      mapped.push({
        account_id: 0,
        account_name: 'Sem conta portadora',
        gateway: gw || '',
        gateway_label: gatewayLabels[gw] || '—',
        account_status: '—',
        quantidade: orphanQty,
        valor_total: orphanValue,
      });
    }

    const totalInvoices = mapped.reduce((sum, row) => sum + row.quantidade, 0);
    const totalValue = mapped.reduce((sum, row) => sum + row.valor_total, 0);

    await this.saveReport(
      slug,
      'financeiro_faturamento_conta_portadora',
      `Faturamento por Conta Portadora — ${startDate} a ${endDate}`,
      { startDate, endDate, gateway: gw || null },
      mapped.length,
      userId,
    );

    return {
      rows: mapped,
      total: mapped.length,
      total_invoices: totalInvoices,
      total_value: Math.round(totalValue * 100) / 100,
    };
  }

  /**
   * Contratos ativos (com cobranca) sem fatura util:
   * sem titulos, titulos em aberto sem boleto/PIX gerado, ou so titulos cancelados.
   */
  private clientesSemFaturaInvoiceJoin(schema: string) {
    return `
      LEFT JOIN (
        SELECT
          i.contract_id,
          COUNT(i.id) AS total_invoices,
          SUM(CASE
            WHEN i.status IN ('pending', 'overdue', 'open')
              AND (i.gateway_charge_id IS NULL OR i.gateway_charge_id = '')
              AND (i.boleto_pdf IS NULL OR i.boleto_pdf = '')
              AND (i.storage_key IS NULL OR i.storage_key = '')
              AND (i.pix_qrcode IS NULL OR i.pix_qrcode = '')
            THEN 1 ELSE 0 END) AS open_without_boleto,
          SUM(CASE
            WHEN i.status IN ('pending', 'overdue', 'open')
              AND (
                (i.gateway_charge_id IS NOT NULL AND i.gateway_charge_id != '')
                OR (i.boleto_pdf IS NOT NULL AND i.boleto_pdf != '')
                OR (i.storage_key IS NOT NULL AND i.storage_key != '')
                OR (i.pix_qrcode IS NOT NULL AND i.pix_qrcode != '')
              )
            THEN 1 ELSE 0 END) AS open_with_boleto,
          SUM(CASE WHEN i.status = 'paid' THEN 1 ELSE 0 END) AS paid_count,
          SUM(CASE
            WHEN i.status IN ('pending', 'overdue', 'open')
              AND (i.gateway_charge_id IS NULL OR i.gateway_charge_id = '')
              AND (i.boleto_pdf IS NULL OR i.boleto_pdf = '')
              AND (i.storage_key IS NULL OR i.storage_key = '')
              AND (i.pix_qrcode IS NULL OR i.pix_qrcode = '')
            THEN COALESCE(i.total, i.amount) ELSE 0 END) AS open_without_amount
        FROM \`${schema}\`.invoices i
        GROUP BY i.contract_id
      ) inv ON inv.contract_id = ct.id
    `;
  }

  private clientesSemFaturaBaseWhere(situation?: string) {
    const sit = String(situation || '').trim();
    if (sit === 'sem_titulo') {
      return 'inv.total_invoices IS NULL';
    }
    if (sit === 'sem_boleto') {
      return 'inv.open_without_boleto > 0';
    }
    if (sit === 'somente_cancelados') {
      return `inv.total_invoices IS NOT NULL
        AND COALESCE(inv.open_without_boleto, 0) = 0
        AND COALESCE(inv.open_with_boleto, 0) = 0
        AND COALESCE(inv.paid_count, 0) = 0`;
    }
    return `(
      inv.total_invoices IS NULL
      OR inv.open_without_boleto > 0
      OR (
        COALESCE(inv.open_with_boleto, 0) = 0
        AND COALESCE(inv.paid_count, 0) = 0
      )
    )`;
  }

  async clientesSemFaturaSummary(slug: string) {
    const schema = this.schema(slug);
    const rows = await this.dataSource.query(
      `
      SELECT
        p.id AS pop_id,
        COALESCE(p.name, 'Sem POP') AS pop_name,
        COUNT(DISTINCT ct.client_id) AS clients,
        COUNT(ct.id) AS contracts
      FROM \`${schema}\`.contracts ct
      ${this.clientesSemFaturaInvoiceJoin(schema)}
      LEFT JOIN \`${schema}\`.pops p ON p.id = ct.pop_id
      WHERE ct.status = 'active'
        AND (ct.skip_auto_billing = 0 OR ct.skip_auto_billing IS NULL)
        AND ct.unified_billing_parent_id IS NULL
        AND ${this.clientesSemFaturaBaseWhere()}
      GROUP BY p.id, p.name
      ORDER BY clients DESC, pop_name ASC
    `,
    );

    const byPop = rows.map((row: {
      pop_id: number | null;
      pop_name: string;
      clients: string | number;
      contracts: string | number;
    }) => ({
      pop_id: row.pop_id == null ? 0 : Number(row.pop_id),
      pop_name: row.pop_name,
      clients: Number(row.clients) || 0,
      contracts: Number(row.contracts) || 0,
    }));

    const [totals] = await this.dataSource.query(
      `
      SELECT
        COUNT(DISTINCT ct.client_id) AS clients,
        COUNT(ct.id) AS contracts
      FROM \`${schema}\`.contracts ct
      ${this.clientesSemFaturaInvoiceJoin(schema)}
      WHERE ct.status = 'active'
        AND (ct.skip_auto_billing = 0 OR ct.skip_auto_billing IS NULL)
        AND ct.unified_billing_parent_id IS NULL
        AND ${this.clientesSemFaturaBaseWhere()}
    `,
    );

    return {
      total_clients: Number(totals?.clients) || 0,
      total_contracts: Number(totals?.contracts) || 0,
      by_pop: byPop,
    };
  }

  async clientesSemFatura(
    slug: string,
    popId?: number,
    situation?: string,
    userId?: number | string,
  ) {
    const schema = this.schema(slug);
    const allowed = ['sem_titulo', 'sem_boleto', 'somente_cancelados'];
    const sit = String(situation || '').trim();
    if (sit && !allowed.includes(sit)) {
      throw new BadRequestException('Filtro de situacao invalido');
    }

    const params: number[] = [];
    let popFilter = '';
    if (popId != null && Number.isFinite(popId) && popId > 0) {
      popFilter = ' AND ct.pop_id = ?';
      params.push(popId);
    }

    const rows = await this.dataSource.query(
      `
      SELECT
        cl.id AS client_id,
        cl.name AS client_name,
        cl.cpf_cnpj,
        cl.phone,
        ct.id AS contract_id,
        p.id AS pop_id,
        COALESCE(p.name, 'Sem POP') AS pop_name,
        sp.name AS plan_name,
        COALESCE(NULLIF(gc.apelido, ''), ct.gateway, '—') AS account_name,
        CASE COALESCE(gc.gateway, ct.gateway)
          WHEN 'efi' THEN 'Gerencianet Efi'
          WHEN 'asaas' THEN 'Asaas'
          WHEN 'sicoob' THEN 'Sicoob'
          WHEN 'internal' THEN 'Cobranca Interna'
          WHEN 'lytex' THEN 'Lytex'
          WHEN 'sicredi' THEN 'Sicredi'
          ELSE COALESCE(gc.gateway, ct.gateway, '—')
        END AS gateway_label,
        CASE
          WHEN inv.total_invoices IS NULL THEN 'Sem titulos'
          WHEN inv.open_without_boleto > 0 THEN 'Titulos sem boleto'
          ELSE 'Somente cancelados'
        END AS situation,
        COALESCE(inv.open_without_boleto, 0) AS titulos_sem_boleto,
        COALESCE(inv.total_invoices, 0) AS total_titulos,
        COALESCE(inv.open_without_amount, 0) AS valor_sem_boleto
      FROM \`${schema}\`.contracts ct
      JOIN \`${schema}\`.clients cl ON cl.id = ct.client_id
      LEFT JOIN \`${schema}\`.pops p ON p.id = ct.pop_id
      LEFT JOIN \`${schema}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${schema}\`.gateway_configs gc ON gc.id = ct.payment_account_id
      ${this.clientesSemFaturaInvoiceJoin(schema)}
      WHERE ct.status = 'active'
        AND (ct.skip_auto_billing = 0 OR ct.skip_auto_billing IS NULL)
        AND ct.unified_billing_parent_id IS NULL
        AND ${this.clientesSemFaturaBaseWhere(sit)}
        ${popFilter}
      ORDER BY pop_name ASC, cl.name ASC, ct.id ASC
    `,
      params,
    );

    const mapped = rows.map((row: Record<string, unknown>) => ({
      ...row,
      client_id: Number(row.client_id),
      contract_id: Number(row.contract_id),
      pop_id: row.pop_id == null ? 0 : Number(row.pop_id),
      titulos_sem_boleto: Number(row.titulos_sem_boleto) || 0,
      total_titulos: Number(row.total_titulos) || 0,
      valor_sem_boleto: parseFloat(String(row.valor_sem_boleto ?? 0)) || 0,
    }));

    const clientIds = new Set(mapped.map((row) => row.client_id));
    const byPopMap = new Map<string, { pop_name: string; count: number }>();
    for (const row of mapped) {
      const key = String(row.pop_id);
      const current = byPopMap.get(key) || { pop_name: String(row.pop_name), count: 0 };
      current.count += 1;
      byPopMap.set(key, current);
    }

    await this.saveReport(
      slug,
      'financeiro_clientes_sem_fatura',
      'Clientes sem Fatura por POP',
      { popId: popId || null, situation: sit || null },
      mapped.length,
      userId,
    );

    return {
      rows: mapped,
      total: mapped.length,
      total_clients: clientIds.size,
      totals_by_pop: Array.from(byPopMap.values()).map((item) => ({
        pop_name: item.pop_name,
        count: item.count,
      })),
    };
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
