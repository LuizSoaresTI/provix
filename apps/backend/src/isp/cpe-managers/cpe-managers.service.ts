import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { decrypt, encrypt } from '../../common/utils/crypto.util';
import { CpeManagerDto } from './dto/cpe-manager.dto';

type ManagerRow = {
  id: number;
  vendor: string;
  description: string;
  url: string;
  token_encrypted: string | null;
  username_paths: string | string[];
  debug: number;
  show_wifi_password: number;
  portal_enabled: number;
  portal_wifi: number;
  portal_dns: number;
  portal_ping: number;
  portal_speedtest: number;
  filter_by_pop: number;
  is_active: number;
  created_at: string;
  updated_at: string | null;
};

@Injectable()
export class CpeManagersService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private pathsOf(value: string | string[]) {
    if (Array.isArray(value)) return value;
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }

  private present(row: ManagerRow, popIds: number[]) {
    return {
      id: row.id,
      vendor: row.vendor,
      description: row.description,
      url: row.url,
      token_set: Boolean(row.token_encrypted),
      username_paths: this.pathsOf(row.username_paths),
      debug: row.debug === 1,
      show_wifi_password: row.show_wifi_password === 1,
      portal_enabled: row.portal_enabled === 1,
      portal_wifi: row.portal_wifi === 1,
      portal_dns: row.portal_dns === 1,
      portal_ping: row.portal_ping === 1,
      portal_speedtest: row.portal_speedtest === 1,
      filter_by_pop: row.filter_by_pop === 1,
      is_active: row.is_active === 1,
      pop_ids: popIds,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  private nbiBase(raw: string) {
    let parsed: URL;
    try {
      parsed = new URL(raw.trim());
    } catch {
      throw new BadRequestException('URL do GenieACS invalida');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestException('A URL do GenieACS precisa usar HTTP ou HTTPS');
    }
    if (parsed.username || parsed.password) {
      throw new BadRequestException('Informe o token no campo proprio, nao na URL');
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  }

  private async assertPops(slug: string, popIds: number[]) {
    const unique = [...new Set(popIds)];
    if (!unique.length) return unique;
    const schema = this.schema(slug);
    const marks = unique.map(() => '?').join(', ');
    const rows = await this.dataSource.query(
      `SELECT id FROM \`${schema}\`.\`pops\` WHERE id IN (${marks})`,
      unique,
    );
    if (rows.length !== unique.length) {
      throw new BadRequestException('Um ou mais POPs nao existem');
    }
    return unique;
  }

  private async popsByManager(slug: string, ids: number[]) {
    const map = new Map<number, number[]>();
    if (!ids.length) return map;
    const schema = this.schema(slug);
    const marks = ids.map(() => '?').join(', ');
    const rows = await this.dataSource.query(
      `
      SELECT cpe_manager_id, pop_id
      FROM \`${schema}\`.\`cpe_manager_pops\`
      WHERE cpe_manager_id IN (${marks})
      ORDER BY pop_id ASC
    `,
      ids,
    );
    for (const row of rows) {
      const list = map.get(Number(row.cpe_manager_id)) || [];
      list.push(Number(row.pop_id));
      map.set(Number(row.cpe_manager_id), list);
    }
    return map;
  }

  async findAll(slug: string) {
    const schema = this.schema(slug);
    const rows: ManagerRow[] = await this.dataSource.query(
      `
      SELECT
        id, vendor, description, url, token_encrypted, username_paths,
        debug, show_wifi_password, portal_enabled, portal_wifi, portal_dns,
        portal_ping, portal_speedtest, filter_by_pop, is_active, created_at, updated_at
      FROM \`${schema}\`.\`cpe_managers\`
      WHERE deleted_at IS NULL
      ORDER BY description ASC, id ASC
    `,
    );
    const pops = await this.popsByManager(slug, rows.map((row) => Number(row.id)));
    return rows.map((row) => this.present(row, pops.get(Number(row.id)) || []));
  }

  async findOne(slug: string, id: number) {
    const schema = this.schema(slug);
    const [row] = await this.dataSource.query(
      `
      SELECT
        id, vendor, description, url, token_encrypted, username_paths,
        debug, show_wifi_password, portal_enabled, portal_wifi, portal_dns,
        portal_ping, portal_speedtest, filter_by_pop, is_active, created_at, updated_at
      FROM \`${schema}\`.\`cpe_managers\`
      WHERE id = ? AND deleted_at IS NULL
      LIMIT 1
    `,
      [id],
    );
    if (!row) throw new NotFoundException('Integracao TR-069 nao encontrada');
    const pops = await this.popsByManager(slug, [id]);
    return { row: row as ManagerRow, view: this.present(row, pops.get(id) || []) };
  }

  private async replacePops(slug: string, id: number, popIds: number[]) {
    const schema = this.schema(slug);
    await this.dataSource.query(
      `DELETE FROM \`${schema}\`.\`cpe_manager_pops\` WHERE cpe_manager_id = ?`,
      [id],
    );
    for (const popId of popIds) {
      await this.dataSource.query(
        `INSERT INTO \`${schema}\`.\`cpe_manager_pops\` (cpe_manager_id, pop_id) VALUES (?, ?)`,
        [id, popId],
      );
    }
  }

  private validated(dto: CpeManagerDto, popIds: number[]) {
    const url = this.nbiBase(dto.url);
    const paths = [...new Set(dto.username_paths.map((item) => item.trim()).filter(Boolean))];
    if (!paths.length) {
      throw new BadRequestException('Informe ao menos um caminho do login PPPoE');
    }
    if (dto.filter_by_pop && !popIds.length) {
      throw new BadRequestException('Selecione ao menos um POP');
    }
    return { url, paths, popIds: dto.filter_by_pop ? popIds : [] };
  }

  async create(slug: string, dto: CpeManagerDto) {
    const popIds = await this.assertPops(slug, dto.pop_ids || []);
    const clean = this.validated(dto, popIds);
    const schema = this.schema(slug);
    const result = await this.dataSource.query(
      `
      INSERT INTO \`${schema}\`.\`cpe_managers\` (
        vendor, description, url, token_encrypted, username_paths,
        debug, show_wifi_password, portal_enabled, portal_wifi, portal_dns,
        portal_ping, portal_speedtest, filter_by_pop, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        dto.vendor,
        dto.description.trim(),
        clean.url,
        dto.token?.trim() ? encrypt(dto.token.trim()) : null,
        JSON.stringify(clean.paths),
        dto.debug ? 1 : 0,
        dto.show_wifi_password ? 1 : 0,
        dto.portal_enabled ? 1 : 0,
        dto.portal_wifi ? 1 : 0,
        dto.portal_dns ? 1 : 0,
        dto.portal_ping ? 1 : 0,
        dto.portal_speedtest ? 1 : 0,
        dto.filter_by_pop ? 1 : 0,
        dto.is_active ? 1 : 0,
      ],
    );
    await this.replacePops(slug, Number(result.insertId), clean.popIds);
    return (await this.findOne(slug, Number(result.insertId))).view;
  }

  async update(slug: string, id: number, dto: CpeManagerDto) {
    const current = await this.findOne(slug, id);
    const popIds = await this.assertPops(slug, dto.pop_ids || []);
    const clean = this.validated(dto, popIds);
    const token = dto.token?.trim()
      ? encrypt(dto.token.trim())
      : current.row.token_encrypted;
    const schema = this.schema(slug);
    await this.dataSource.query(
      `
      UPDATE \`${schema}\`.\`cpe_managers\`
      SET vendor = ?, description = ?, url = ?, token_encrypted = ?, username_paths = ?,
          debug = ?, show_wifi_password = ?, portal_enabled = ?, portal_wifi = ?,
          portal_dns = ?, portal_ping = ?, portal_speedtest = ?, filter_by_pop = ?,
          is_active = ?
      WHERE id = ? AND deleted_at IS NULL
    `,
      [
        dto.vendor,
        dto.description.trim(),
        clean.url,
        token,
        JSON.stringify(clean.paths),
        dto.debug ? 1 : 0,
        dto.show_wifi_password ? 1 : 0,
        dto.portal_enabled ? 1 : 0,
        dto.portal_wifi ? 1 : 0,
        dto.portal_dns ? 1 : 0,
        dto.portal_ping ? 1 : 0,
        dto.portal_speedtest ? 1 : 0,
        dto.filter_by_pop ? 1 : 0,
        dto.is_active ? 1 : 0,
        id,
      ],
    );
    await this.replacePops(slug, id, clean.popIds);
    return (await this.findOne(slug, id)).view;
  }

  async remove(slug: string, id: number) {
    await this.findOne(slug, id);
    const schema = this.schema(slug);
    await this.dataSource.query(
      `
      UPDATE \`${schema}\`.\`cpe_managers\`
      SET deleted_at = NOW(), is_active = 0
      WHERE id = ? AND deleted_at IS NULL
    `,
      [id],
    );
    return { message: 'Integracao TR-069 removida' };
  }

  async testConnection(url: string, token: string | undefined, debug: boolean) {
    const base = this.nbiBase(url);
    const target = `${base}/devices/?limit=1&projection=_id,_lastInform`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (token?.trim()) headers.Authorization = `Bearer ${token.trim()}`;
      const response = await fetch(target, {
        headers,
        signal: controller.signal,
        redirect: 'manual',
      });
      if (response.status >= 300 && response.status < 400) {
        return { ok: false, message: 'O GenieACS redirecionou a chamada. Confira a URL.' };
      }
      if (response.status === 401 || response.status === 403) {
        return { ok: false, message: 'O GenieACS recusou o token.' };
      }
      if (!response.ok) {
        return {
          ok: false,
          message: debug
            ? `O GenieACS respondeu HTTP ${response.status}.`
            : 'O GenieACS nao confirmou a conexao.',
        };
      }
      const text = await response.text();
      let sample = 0;
      try {
        const data = JSON.parse(text);
        sample = Array.isArray(data) ? data.length : 0;
      } catch {
        return { ok: false, message: 'A URL nao respondeu o JSON da NBI do GenieACS.' };
      }
      return {
        ok: true,
        message: 'Conexao com o GenieACS confirmada.',
        devices_in_sample: sample,
      };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return { ok: false, message: 'O GenieACS nao respondeu em 8 segundos.' };
      }
      return { ok: false, message: 'Nao foi possivel conectar no GenieACS.' };
    } finally {
      clearTimeout(timer);
    }
  }

  async testSaved(slug: string, id: number, token?: string) {
    const current = await this.findOne(slug, id);
    const stored = current.row.token_encrypted ? decrypt(current.row.token_encrypted) : undefined;
    return this.testConnection(
      current.row.url,
      token?.trim() || stored,
      current.row.debug === 1,
    );
  }
}
