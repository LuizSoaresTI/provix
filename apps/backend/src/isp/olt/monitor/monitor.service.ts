import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isValidProviderSlugFormat } from '../../../common/provider-slug';
import { CollectedOnu, OnuRunState } from './monitor-decode';
import { collectOlt, OltPollTarget, PollSnapshot } from './monitor-collect';

type AlarmType = 'olt_unreachable' | 'pon_down' | 'onu_los' | 'onu_power_off' | 'onu_offline';

type AlarmProblem = {
  key: string;
  type: AlarmType;
  serial: string | null;
  slot: number | null;
  port: number | null;
  onuId: number | null;
  message: string;
};

const ONU_ALARM: Partial<Record<OnuRunState, AlarmType>> = {
  los: 'onu_los',
  power_off: 'onu_power_off',
  offline: 'onu_offline',
};

@Injectable()
export class MonitorService {
  private readonly logger = new Logger(MonitorService.name);
  private running = false;

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  isRunning() {
    return this.running;
  }

  async summary(slug: string) {
    const schema = this.schema(slug);
    const olts = await this.dataSource.query(
      `
      SELECT o.id, o.name, o.vendor, o.model, o.ip_address, o.active,
             o.monitor_enabled, o.snmp_port, o.snmp_version, o.pon_standard,
             CASE WHEN o.snmp_community IS NULL OR o.snmp_community = '' THEN 0 ELSE 1 END AS snmp_configured,
             m.reachable, m.driver, m.sys_name, m.onu_total, m.onu_online,
             m.last_error, DATE_FORMAT(m.last_polled_at, '%Y-%m-%dT%H:%i:%s+00:00') AS last_polled_at, m.duration_ms
      FROM \`${schema}\`.\`olts\` o
      LEFT JOIN \`${schema}\`.\`olt_monitor_olts\` m ON m.olt_id = o.id
      WHERE o.active = 1
      ORDER BY o.name ASC
    `,
    );
    const alarms = await this.dataSource.query(
      `
      SELECT a.id, a.olt_id, o.name AS olt_name, a.alarm_type, a.serial_number,
             a.slot, a.port, a.onu_id, a.message,
             DATE_FORMAT(a.raised_at, '%Y-%m-%dT%H:%i:%s+00:00') AS raised_at
      FROM \`${schema}\`.\`olt_alarms\` a
      JOIN \`${schema}\`.\`olts\` o ON o.id = a.olt_id
      WHERE a.status = 'open'
      ORDER BY a.raised_at DESC
      LIMIT 200
    `,
    );
    const [counts] = await this.dataSource.query(
      `
      SELECT
        SUM(CASE WHEN run_state = 'online' THEN 1 ELSE 0 END) AS online,
        SUM(CASE WHEN run_state = 'los' THEN 1 ELSE 0 END) AS los,
        SUM(CASE WHEN run_state = 'power_off' THEN 1 ELSE 0 END) AS power_off,
        SUM(CASE WHEN run_state = 'offline' THEN 1 ELSE 0 END) AS offline,
        COUNT(*) AS total,
        (SELECT COUNT(*) FROM \`${schema}\`.olt_alarms WHERE status = 'open') AS active_alarms
      FROM \`${schema}\`.\`olt_monitor_onus\`
    `,
    );
    const boards = await this.optionalRows(
      schema,
      `SELECT olt_id, frame_id, slot, board_name, work_mode, oper_status FROM \`${schema}\`.\`olt_monitor_boards\` ORDER BY olt_id, slot`,
    );
    const pons = await this.optionalRows(
      schema,
      `SELECT olt_id, slot, port, link_status, oper_status, tx_dbm FROM \`${schema}\`.\`olt_monitor_pons\` ORDER BY olt_id, slot, port`,
    );
    return { olts, alarms, counts: counts || { online: 0, los: 0, power_off: 0, offline: 0, total: 0 }, boards, pons };
  }

  private async optionalRows(schema: string, sql: string) {
    try {
      return await this.dataSource.query(sql);
    } catch (err) {
      this.logger.warn(`${schema}: ${(err as Error).message || err}`);
      return [];
    }
  }

  async listOnus(slug: string, oltId?: number, state?: string) {
    const schema = this.schema(slug);
    const where = ['1 = 1'];
    const params: unknown[] = [];
    if (oltId) {
      where.push('m.olt_id = ?');
      params.push(oltId);
    }
    if (state && ['online', 'los', 'power_off', 'offline', 'unknown'].includes(state)) {
      where.push('m.run_state = ?');
      params.push(state);
    }
    return this.dataSource.query(
      `
      SELECT m.id, m.olt_id, o.name AS olt_name, o.vendor, m.slot, m.port, m.onu_id,
             m.serial_number, m.name, m.run_state, m.rx_dbm, m.down_cause,
             DATE_FORMAT(m.last_polled_at, '%Y-%m-%dT%H:%i:%s+00:00') AS last_polled_at,
             (
               SELECT cl.name
               FROM \`${schema}\`.\`contract_onus\` co
               JOIN \`${schema}\`.\`contracts\` ct ON ct.id = co.contract_id AND ct.deleted_at IS NULL
               JOIN \`${schema}\`.\`clients\` cl ON cl.id = ct.client_id
               WHERE co.olt_id = m.olt_id
                 AND m.serial_number <> ''
                 AND co.serial_number COLLATE utf8mb4_unicode_ci = m.serial_number COLLATE utf8mb4_unicode_ci
               ORDER BY co.id DESC
               LIMIT 1
             ) AS client_name
      FROM \`${schema}\`.\`olt_monitor_onus\` m
      JOIN \`${schema}\`.\`olts\` o ON o.id = m.olt_id
      WHERE ${where.join(' AND ')}
      ORDER BY o.name ASC, m.slot ASC, m.port ASC, m.onu_id ASC
      LIMIT 2000
    `,
      params,
    );
  }

  async history(slug: string, monitorOnuId: number) {
    const schema = this.schema(slug);
    const [onu] = await this.dataSource.query(
      `
      SELECT m.id, m.olt_id, o.name AS olt_name, m.slot, m.port, m.onu_id,
             m.serial_number, m.name, m.run_state, m.rx_dbm
      FROM \`${schema}\`.\`olt_monitor_onus\` m
      JOIN \`${schema}\`.\`olts\` o ON o.id = m.olt_id
      WHERE m.id = ?
      LIMIT 1
    `,
      [monitorOnuId],
    );
    if (!onu) throw new NotFoundException('ONU nao encontrada no monitoramento');
    const samples = await this.dataSource.query(
      `
      SELECT rx_dbm, DATE_FORMAT(sampled_at, '%Y-%m-%dT%H:%i:%s+00:00') AS sampled_at
      FROM \`${schema}\`.\`olt_rx_samples\`
      WHERE monitor_onu_id = ?
      ORDER BY sampled_at DESC
      LIMIT 48
    `,
      [monitorOnuId],
    );
    const hourly = await this.dataSource.query(
      `
      SELECT DATE_FORMAT(hour_start, '%Y-%m-%dT%H:%i:%s+00:00') AS hour_start, rx_min, rx_max,
             ROUND(rx_sum / samples, 2) AS rx_avg, samples
      FROM \`${schema}\`.\`olt_rx_hourly\`
      WHERE monitor_onu_id = ?
        AND hour_start >= DATE_SUB(NOW(), INTERVAL 30 DAY)
      ORDER BY hour_start DESC
      LIMIT 168
    `,
      [monitorOnuId],
    );
    return {
      onu,
      samples: samples.reverse(),
      hourly: hourly.reverse(),
    };
  }

  async pollAllProviders(): Promise<void> {
    if (this.running) {
      this.logger.warn('Leitura de monitoramento ainda em execucao — ciclo ignorado');
      return;
    }
    this.running = true;
    try {
      const providers = await this.dataSource.query(
        `SELECT slug FROM provix_core.providers WHERE status IN ('active', 'trial')`,
      );
      for (const provider of providers) {
        try {
          await this.pollProvider(String(provider.slug));
        } catch (err) {
          this.logger.error(
            `Monitoramento ${provider.slug} falhou — ${(err as Error).message || err}`,
          );
        }
      }
    } finally {
      this.running = false;
    }
  }

  async pollProviderNow(slug: string) {
    if (this.running) {
      return { ok: false, olts: 0, errors: 0, message: 'Ja existe uma leitura de monitoramento em andamento.' };
    }
    this.running = true;
    try {
      const result = await this.pollProvider(slug);
      return {
        ok: result.errors === 0,
        message:
          result.errors === 0
            ? `Leitura concluida em ${result.olts} OLT(s).`
            : `Leitura concluida com falha em ${result.errors} de ${result.olts} OLT(s).`,
        ...result,
      };
    } finally {
      this.running = false;
    }
  }

  async pollProvider(slug: string) {
    const schema = this.schema(slug);
    const olts = await this.loadTargets(schema);
    let errors = 0;
    for (const olt of olts) {
      try {
        await this.pollLoaded(schema, olt);
      } catch (err) {
        errors += 1;
        this.logger.error(
          `${slug} OLT ${olt.id} ${olt.name}: ${(err as Error).message || err}`,
        );
      }
    }
    return { olts: olts.length, errors };
  }

  async pollOlt(slug: string, oltId: number) {
    if (this.running) {
      return { ok: false, message: 'Ja existe uma leitura de monitoramento em andamento.' };
    }
    this.running = true;
    try {
      const schema = this.schema(slug);
      const olts = await this.loadTargets(schema, oltId);
      if (!olts.length) throw new NotFoundException('OLT nao encontrada ou inativa');
      await this.pollLoaded(schema, olts[0]);
      return { ok: true, message: `Leitura da OLT ${olts[0].name} concluida.` };
    } finally {
      this.running = false;
    }
  }

  async purgeOldSamples(): Promise<void> {
    const providers = await this.dataSource.query(
      `SELECT slug FROM provix_core.providers WHERE status IN ('active', 'trial')`,
    );
    for (const provider of providers) {
      try {
        const schema = this.schema(String(provider.slug));
        await this.dataSource.query(
          `DELETE FROM \`${schema}\`.\`olt_rx_samples\` WHERE sampled_at < DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
        );
        await this.dataSource.query(
          `DELETE FROM \`${schema}\`.\`olt_rx_hourly\` WHERE hour_start < DATE_SUB(NOW(), INTERVAL 30 DAY)`,
        );
        await this.dataSource.query(
          `DELETE FROM \`${schema}\`.\`olt_monitor_onus\` WHERE missed_polls >= 12`,
        );
      } catch (err) {
        this.logger.error(
          `Retencao de monitoramento ${provider.slug} falhou — ${(err as Error).message || err}`,
        );
      }
    }
  }

  private async loadTargets(schema: string, oltId?: number) {
    const params: unknown[] = [];
    let idSql = '';
    if (oltId) {
      idSql = ' AND o.id = ?';
      params.push(oltId);
    }
    return this.dataSource.query(
      `
      SELECT o.id, o.name, o.vendor, o.model, o.ip_address, o.ssh_port,
             o.snmp_community, o.snmp_port, o.snmp_version, o.pon_standard
      FROM \`${schema}\`.\`olts\` o
      WHERE o.active = 1 AND o.monitor_enabled = 1${idSql}
      ORDER BY o.id ASC
    `,
      params,
    );
  }

  private async pollLoaded(schema: string, olt: Record<string, unknown>) {
    const started = Date.now();
    const target: OltPollTarget = {
      ip_address: String(olt.ip_address),
      ssh_port: Number(olt.ssh_port) || 23,
      vendor: String(olt.vendor || 'huawei'),
      model: String(olt.model || ''),
      snmp_community: olt.snmp_community ? String(olt.snmp_community) : null,
      snmp_port: Number(olt.snmp_port) || 161,
      snmp_version: olt.snmp_version === '1' ? '1' : '2c',
      pon_standard: olt.pon_standard === 'epon' ? 'epon' : 'gpon',
    };
    const snapshot = await collectOlt(target);
    if (snapshot.onus) snapshot.onus = dedupeOnus(snapshot.onus);
    const kept = await this.persistInventory(schema, Number(olt.id), snapshot);
    await this.persistBoards(schema, Number(olt.id), snapshot);
    await this.persistPons(schema, Number(olt.id), snapshot);
    await this.persistStatus(schema, Number(olt.id), snapshot, kept, Date.now() - started);
    await this.reconcileAlarms(schema, Number(olt.id), String(olt.name || ''), snapshot, kept);
  }

  private async persistBoards(schema: string, oltId: number, snapshot: PollSnapshot) {
    if (!snapshot.boards || snapshot.boards.length === 0) return;
    const pollAt = new Date();
    pollAt.setMilliseconds(0);
    const placeholders = snapshot.boards.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ');
    const params: unknown[] = [];
    for (const board of snapshot.boards) {
      params.push(oltId, board.frame, board.slot, board.name.slice(0, 40), board.role, board.oper, pollAt);
    }
    await this.dataSource.query(
      `
      INSERT INTO \`${schema}\`.\`olt_monitor_boards\`
        (olt_id, frame_id, slot, board_name, work_mode, oper_status, last_polled_at)
      VALUES ${placeholders}
      ON DUPLICATE KEY UPDATE
        board_name = VALUES(board_name),
        work_mode = VALUES(work_mode),
        oper_status = VALUES(oper_status),
        last_polled_at = VALUES(last_polled_at)
    `,
      params,
    );
    await this.dataSource.query(
      `DELETE FROM \`${schema}\`.\`olt_monitor_boards\` WHERE olt_id = ? AND (last_polled_at IS NULL OR last_polled_at < ?)`,
      [oltId, pollAt],
    );
  }

  private async persistPons(schema: string, oltId: number, snapshot: PollSnapshot) {
    if (!snapshot.ports) return;
    const optical = snapshot.ports.filter((port) => port.link != null || port.txDbm !== undefined);
    if (!optical.length) return;
    const pollAt = new Date();
    pollAt.setMilliseconds(0);
    const placeholders = optical.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ');
    const params: unknown[] = [];
    for (const port of optical) {
      params.push(oltId, port.slot, port.port, port.link || 'unknown', port.oper, port.txDbm ?? null, pollAt);
    }
    await this.dataSource.query(
      `
      INSERT INTO \`${schema}\`.\`olt_monitor_pons\`
        (olt_id, slot, port, link_status, oper_status, tx_dbm, last_polled_at)
      VALUES ${placeholders}
      ON DUPLICATE KEY UPDATE
        link_status = VALUES(link_status),
        oper_status = VALUES(oper_status),
        tx_dbm = VALUES(tx_dbm),
        last_polled_at = VALUES(last_polled_at)
    `,
      params,
    );
    await this.dataSource.query(
      `DELETE FROM \`${schema}\`.\`olt_monitor_pons\` WHERE olt_id = ? AND (last_polled_at IS NULL OR last_polled_at < ?)`,
      [oltId, pollAt],
    );
  }

  private async persistInventory(schema: string, oltId: number, snapshot: PollSnapshot): Promise<boolean> {
    if (!snapshot.onus) return false;
    const [previous] = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM \`${schema}\`.\`olt_monitor_onus\` WHERE olt_id = ?`,
      [oltId],
    );
    if (snapshot.onus.length === 0 && Number(previous?.total || 0) > 0) {
      snapshot.error = snapshot.error || 'A leitura SNMP voltou sem ONU. O inventario anterior foi mantido.';
      return false;
    }
    const pollAt = new Date();
    for (const group of chunk(snapshot.onus, 80)) {
      const placeholders = group.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)').join(', ');
      const params: unknown[] = [];
      for (const onu of group) {
        params.push(
          oltId,
          onu.slot,
          onu.port,
          onu.onuId,
          onu.serial.slice(0, 64),
          onu.name.slice(0, 120),
          onu.runState,
          onu.rxDbm,
          onu.downCause.slice(0, 40),
          pollAt,
        );
      }
      await this.dataSource.query(
        `
        INSERT INTO \`${schema}\`.\`olt_monitor_onus\`
          (olt_id, slot, port, onu_id, serial_number, name, run_state, rx_dbm, down_cause, missed_polls, last_polled_at)
        VALUES ${placeholders}
        ON DUPLICATE KEY UPDATE
          serial_number = VALUES(serial_number),
          name = VALUES(name),
          run_state = VALUES(run_state),
          rx_dbm = VALUES(rx_dbm),
          down_cause = VALUES(down_cause),
          missed_polls = 0,
          last_polled_at = VALUES(last_polled_at)
      `,
        params,
      );
    }
    await this.dataSource.query(
      `
      UPDATE \`${schema}\`.\`olt_monitor_onus\`
      SET missed_polls = missed_polls + 1
      WHERE olt_id = ? AND (last_polled_at IS NULL OR last_polled_at < ?)
    `,
      [oltId, pollAt],
    );
    await this.storeRx(schema, oltId, snapshot.onus);
    return true;
  }

  private async storeRx(schema: string, oltId: number, onus: CollectedOnu[]) {
    const rows = await this.dataSource.query(
      `SELECT id, slot, port, onu_id FROM \`${schema}\`.\`olt_monitor_onus\` WHERE olt_id = ?`,
      [oltId],
    );
    const ids = new Map<string, number>();
    for (const row of rows) ids.set(`${row.slot}/${row.port}/${row.onu_id}`, Number(row.id));
    const withRx = onus.filter((onu) => onu.rxDbm != null && ids.has(this.onuKey(onu)));
    for (const group of chunk(withRx, 80)) {
      const placeholders = group.map(() => '(?, ?, ?, NOW())').join(', ');
      const params: unknown[] = [];
      for (const onu of group) {
        params.push(ids.get(this.onuKey(onu)), oltId, onu.rxDbm);
      }
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`olt_rx_samples\` (monitor_onu_id, olt_id, rx_dbm, sampled_at) VALUES ${placeholders}`,
        params,
      );
      const hourPlaceholders = group.map(() => '(?, DATE_FORMAT(NOW(), \'%Y-%m-%d %H:00:00\'), ?, ?, ?, 1)').join(', ');
      const hourParams: unknown[] = [];
      for (const onu of group) {
        hourParams.push(ids.get(this.onuKey(onu)), onu.rxDbm, onu.rxDbm, onu.rxDbm);
      }
      await this.dataSource.query(
        `
        INSERT INTO \`${schema}\`.\`olt_rx_hourly\`
          (monitor_onu_id, hour_start, rx_min, rx_max, rx_sum, samples)
        VALUES ${hourPlaceholders}
        ON DUPLICATE KEY UPDATE
          rx_min = LEAST(rx_min, VALUES(rx_min)),
          rx_max = GREATEST(rx_max, VALUES(rx_max)),
          rx_sum = rx_sum + VALUES(rx_sum),
          samples = samples + 1
      `,
        hourParams,
      );
    }
  }

  private async persistStatus(
    schema: string,
    oltId: number,
    snapshot: PollSnapshot,
    inventoryUpdated: boolean,
    durationMs: number,
  ) {
    const onuTotal = inventoryUpdated && snapshot.onus ? snapshot.onus.length : null;
    const onuOnline =
      inventoryUpdated && snapshot.onus
        ? snapshot.onus.filter((onu) => onu.runState === 'online').length
        : null;
    await this.dataSource.query(
      `
      INSERT INTO \`${schema}\`.\`olt_monitor_olts\`
        (olt_id, reachable, driver, sys_name, onu_total, onu_online, last_error, last_polled_at, duration_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?)
      ON DUPLICATE KEY UPDATE
        reachable = VALUES(reachable),
        driver = VALUES(driver),
        sys_name = VALUES(sys_name),
        onu_total = IF(VALUES(onu_total) IS NULL, onu_total, VALUES(onu_total)),
        onu_online = IF(VALUES(onu_online) IS NULL, onu_online, VALUES(onu_online)),
        last_error = VALUES(last_error),
        last_polled_at = NOW(),
        duration_ms = VALUES(duration_ms)
    `,
      [
        oltId,
        snapshot.reachable ? 1 : 0,
        snapshot.driver.slice(0, 40),
        snapshot.sysName.slice(0, 120),
        onuTotal,
        onuOnline,
        snapshot.error ? snapshot.error.slice(0, 255) : null,
        durationMs,
      ],
    );
  }

  private async reconcileAlarms(
    schema: string,
    oltId: number,
    oltName: string,
    snapshot: PollSnapshot,
    inventoryUpdated: boolean,
  ) {
    const problems: AlarmProblem[] = [];
    if (!snapshot.reachable) {
      problems.push({
        key: 'olt',
        type: 'olt_unreachable',
        serial: null,
        slot: null,
        port: null,
        onuId: null,
        message: `OLT ${oltName} inalcancavel`,
      });
    }
    const types: AlarmType[] = ['olt_unreachable'];
    if (inventoryUpdated && snapshot.onus && snapshot.ports) {
      types.push('pon_down', 'onu_los', 'onu_power_off', 'onu_offline');
      for (const port of snapshot.ports) {
        if (port.oper !== 'down') continue;
        problems.push({
          key: `pon:${port.slot}/${port.port}`,
          type: 'pon_down',
          serial: null,
          slot: port.slot,
          port: port.port,
          onuId: null,
          message: `Porta PON ${port.slot}/${port.port} da OLT ${oltName} caiu`,
        });
      }
      for (const onu of snapshot.onus) {
        const type = ONU_ALARM[onu.runState];
        if (!type) continue;
        problems.push(this.onuProblem(oltName, onu, type));
      }
    }
    await this.applyProblems(schema, oltId, problems, types);
  }

  private onuProblem(oltName: string, onu: CollectedOnu, type: AlarmType): AlarmProblem {
    const where = `${onu.slot}/${onu.port}:${onu.onuId}`;
    const who = onu.name || onu.serial || where;
    const label =
      type === 'onu_los' ? 'LOS' : type === 'onu_power_off' ? 'dying gasp' : 'offline';
    return {
      key: `onu:${where}:${type}`,
      type,
      serial: onu.serial || null,
      slot: onu.slot,
      port: onu.port,
      onuId: onu.onuId,
      message: `ONU ${who} em ${where} na OLT ${oltName}: ${label}`,
    };
  }

  private async applyProblems(schema: string, oltId: number, problems: AlarmProblem[], types: AlarmType[]) {
    if (!types.length) return;
    const existing = await this.dataSource.query(
      `
      SELECT id, alarm_key, status, seen_count, clear_count
      FROM \`${schema}\`.\`olt_alarms\`
      WHERE olt_id = ? AND status IN ('pending', 'open') AND alarm_type IN (${types.map(() => '?').join(', ')})
    `,
      [oltId, ...types],
    );
    const byKey = new Map<string, { id: number; status: string; seen_count: number; clear_count: number }>();
    for (const row of existing) byKey.set(String(row.alarm_key), row);
    const seen = new Set<string>();
    for (const problem of problems) {
      seen.add(problem.key);
      const current = byKey.get(problem.key);
      if (!current) {
        await this.dataSource.query(
          `
          INSERT INTO \`${schema}\`.\`olt_alarms\`
            (olt_id, alarm_key, alarm_type, serial_number, slot, port, onu_id, message, status, seen_count, clear_count)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, 0)
        `,
          [
            oltId,
            problem.key,
            problem.type,
            problem.serial,
            problem.slot,
            problem.port,
            problem.onuId,
            problem.message,
          ],
        );
        continue;
      }
      if (current.status === 'pending') {
        const seenCount = Number(current.seen_count) + 1;
        if (seenCount >= 2) {
          await this.dataSource.query(
            `
            UPDATE \`${schema}\`.\`olt_alarms\`
            SET status = 'open', seen_count = ?, clear_count = 0, raised_at = NOW(), message = ?
            WHERE id = ?
          `,
            [seenCount, problem.message, current.id],
          );
        } else {
          await this.dataSource.query(
            `UPDATE \`${schema}\`.\`olt_alarms\` SET seen_count = ?, clear_count = 0, message = ? WHERE id = ?`,
            [seenCount, problem.message, current.id],
          );
        }
      } else {
        await this.dataSource.query(
          `UPDATE \`${schema}\`.\`olt_alarms\` SET clear_count = 0, message = ? WHERE id = ?`,
          [problem.message, current.id],
        );
      }
    }
    for (const row of existing) {
      if (seen.has(String(row.alarm_key))) continue;
      if (row.status === 'pending') {
        await this.dataSource.query(`DELETE FROM \`${schema}\`.\`olt_alarms\` WHERE id = ? AND status = 'pending'`, [
          row.id,
        ]);
        continue;
      }
      const clearCount = Number(row.clear_count) + 1;
      if (clearCount >= 2) {
        await this.dataSource.query(
          `
          UPDATE \`${schema}\`.\`olt_alarms\`
          SET status = 'cleared', clear_count = ?, cleared_at = NOW()
          WHERE id = ?
        `,
          [clearCount, row.id],
        );
      } else {
        await this.dataSource.query(
          `UPDATE \`${schema}\`.\`olt_alarms\` SET clear_count = ? WHERE id = ?`,
          [clearCount, row.id],
        );
      }
    }
  }

  private onuKey(onu: CollectedOnu) {
    return `${onu.slot}/${onu.port}/${onu.onuId}`;
  }

  private schema(slug: string) {
    if (!isValidProviderSlugFormat(slug)) {
      throw new NotFoundException('Provedor invalido');
    }
    return `provix_isp_${slug}`;
  }
}

function chunk<T>(items: T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) groups.push(items.slice(index, index + size));
  return groups;
}

function dedupeOnus(onus: CollectedOnu[]): CollectedOnu[] {
  const unique = new Map<string, CollectedOnu>();
  for (const onu of onus) unique.set(`${onu.slot}/${onu.port}/${onu.onuId}`, onu);
  return [...unique.values()];
}
