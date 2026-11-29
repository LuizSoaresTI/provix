import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ActivityLogsService } from '../clients/activity-logs/activity-logs.service';
import { decrypt } from '../../common/utils/crypto.util';
import { genieacsBase, genieacsRequest } from './genieacs-nbi';

type ManagerRow = {
  id: number;
  url: string;
  token_encrypted: string | null;
  username_paths: string | string[];
  debug: number;
  show_wifi_password: number;
};

type WifiNetwork = {
  band: '2.4' | '5' | 'unknown';
  ssid: string;
  password: string | null;
  ssid_path: string;
  password_path: string | null;
  enabled: boolean | null;
};

const WIFI_PROJECTION = [
  '_id',
  '_lastInform',
  '_deviceId',
  'InternetGatewayDevice.DeviceInfo.Manufacturer',
  'InternetGatewayDevice.DeviceInfo.ModelName',
  'InternetGatewayDevice.DeviceInfo.SerialNumber',
  'InternetGatewayDevice.LANDevice.1.WLANConfiguration',
  'InternetGatewayDevice.LANDevice.1.Hosts',
  'Device.Hosts',
  'Device.DeviceInfo.Manufacturer',
  'Device.DeviceInfo.ModelName',
  'Device.DeviceInfo.SerialNumber',
  'Device.WiFi',
  'Device.WiFi.Radio',
  'Device.WiFi.SSID',
  'Device.PPP',
  'Device.DNS.Client',
  'Device.NAT.InterfaceSetting',
  'Device.Optical.Interface',
  'Device.Ethernet.VLANTermination',
  'Device.Ethernet.Link',
  'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection',
].join(',');

const ONLINE_WINDOW_MS = 15 * 60 * 1000;
const REPORT_CACHE_MS = 45 * 1000;

type ReportRow = {
  contract_id: number;
  client_id: number;
  client_name: string;
  login: string;
  mac: string | null;
  wifi_name: string | null;
  ssids: string[];
  pop_id: number;
  pop_name: string;
  last_inform: string | null;
  online: boolean;
};

const reportCache = new Map<string, { at: number; rows: ReportRow[] }>();

@Injectable()
export class CpeWifiService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly activityLogsService: ActivityLogsService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private pathsOf(value: string | string[]) {
    if (Array.isArray(value)) return value.map(String);
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }

  private tokenOf(row: ManagerRow) {
    if (!row.token_encrypted) return null;
    try {
      return decrypt(row.token_encrypted);
    } catch {
      return null;
    }
  }

  private async contractOf(slug: string, contractId: number) {
    const schema = this.schema(slug);
    const [row] = await this.dataSource.query(
      `
      SELECT id, client_id, pop_id, pppoe_username
      FROM \`${schema}\`.\`contracts\`
      WHERE id = ?
      LIMIT 1
    `,
      [contractId],
    );
    if (!row) throw new BadRequestException('Contrato nao encontrado');
    return row as {
      id: number;
      client_id: number;
      pop_id: number | null;
      pppoe_username: string | null;
    };
  }

  private async managersFor(slug: string, popId: number | null) {
    const schema = this.schema(slug);
    const rows: ManagerRow[] = await this.dataSource.query(
      `
      SELECT m.id, m.url, m.token_encrypted, m.username_paths, m.debug, m.show_wifi_password
      FROM \`${schema}\`.\`cpe_managers\` m
      WHERE m.deleted_at IS NULL
        AND m.is_active = 1
        AND m.vendor = 'genieacs'
        AND (
          m.filter_by_pop = 0
          OR (
            ? IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM \`${schema}\`.\`cpe_manager_pops\` link
              WHERE link.cpe_manager_id = m.id
                AND link.pop_id = ?
            )
          )
        )
      ORDER BY m.id ASC
    `,
      [popId, popId],
    );
    return rows;
  }

  private async findDevice(manager: ManagerRow, username: string) {
    const base = genieacsBase(manager.url);
    const token = this.tokenOf(manager);
    let refused = false;
    let connectionFailed = false;
    for (const path of this.pathsOf(manager.username_paths)) {
      const query = encodeURIComponent(JSON.stringify({ [path]: username }));
      let response: { status: number; text: string };
      try {
        response = await genieacsRequest(
          base,
          token,
          `/devices/?query=${query}&limit=1&projection=${WIFI_PROJECTION}`,
          { timeoutMs: 8000 },
        );
      } catch {
        connectionFailed = true;
        continue;
      }
      if (response.status === 401 || response.status === 403) {
        refused = true;
        continue;
      }
      if (response.status >= 300) continue;
      let data: unknown;
      try {
        data = JSON.parse(response.text);
      } catch {
        continue;
      }
      if (Array.isArray(data) && data[0] && typeof data[0] === 'object') {
        return { base, token, device: data[0] as Record<string, unknown> };
      }
    }
    if (refused) throw new BadRequestException('O GenieACS recusou o token');
    if (connectionFailed) throw new BadRequestException('O GenieACS nao respondeu a tempo');
    return null;
  }

  async status(slug: string, contractId: number, refresh = false) {
    const contract = await this.contractOf(slug, contractId);
    const managers = await this.managersFor(slug, contract.pop_id);
    if (!managers.length) {
      return {
        configured: false,
        found: false,
        message: 'Nenhuma integracao TR-069 ativa para este contrato',
        networks: [],
        devices: [],
      };
    }
    const username = String(contract.pppoe_username || '').trim();
    if (!username) {
      return {
        configured: true,
        found: false,
        message: 'Contrato sem login PPPoE',
        networks: [],
        devices: [],
      };
    }

    for (const manager of managers) {
      const found = await this.findDevice(manager, username);
      if (!found) continue;
      if (refresh) {
        await this.refreshWifi(found.base, found.token, found.device);
        const again = await this.findDevice(manager, username);
        if (again) found.device = again.device;
      }
      return this.present(manager, found.device, refresh, username);
    }

    return {
      configured: true,
      found: false,
      message: 'Roteador nao encontrado no GenieACS para este login PPPoE',
      networks: [],
      devices: [],
    };
  }

  async report(
    slug: string,
    filters: { status?: 'online' | 'offline'; popId?: number; q?: string },
  ) {
    const schema = this.schema(slug);
    const managers: Array<{ id: number }> = await this.dataSource.query(
      `
      SELECT m.id
      FROM \`${schema}\`.\`cpe_managers\` m
      WHERE m.deleted_at IS NULL
        AND m.is_active = 1
        AND m.vendor = 'genieacs'
      LIMIT 1
    `,
    );
    if (!managers.length) {
      return {
        configured: false,
        message: 'Nenhuma integracao TR-069 ativa',
        totals: { active: 0, online: 0, offline: 0 },
        pops: [],
        rows: [],
      };
    }
    const rows = await this.loadReportRows(slug);
    const pops = new Map<number, { pop_id: number; pop_name: string; active: number; online: number; offline: number }>();
    for (const row of rows) {
      const popId = Number(row.pop_id) || 0;
      const current = pops.get(popId) || {
        pop_id: popId,
        pop_name: row.pop_name,
        active: 0,
        online: 0,
        offline: 0,
      };
      current.active += 1;
      if (row.online) current.online += 1;
      else current.offline += 1;
      pops.set(popId, current);
    }
    const filtered = rows.filter((row) => {
      if (filters.popId && Number(row.pop_id) !== filters.popId) return false;
      if (filters.status === 'online' && !row.online) return false;
      if (filters.status === 'offline' && row.online) return false;
      if (!filters.q) return true;
      const query = foldText(filters.q);
      const macQuery = filters.q.replace(/[^a-fA-F0-9]/g, '').toLowerCase();
      const mac = (row.mac || '').replace(/[^a-fA-F0-9]/g, '').toLowerCase();
      return foldText(row.client_name).includes(query)
        || foldText(row.login).includes(query)
        || foldText(row.wifi_name || '').includes(query)
        || row.ssids.some((ssid) => foldText(ssid).includes(query))
        || (macQuery.length > 0 && mac.includes(macQuery));
    });
    const showRows = Boolean(filters.status || filters.q);
    return {
      configured: true,
      totals: {
        active: rows.length,
        online: rows.filter((row) => row.online).length,
        offline: rows.filter((row) => !row.online).length,
      },
      pops: [...pops.values()].sort((a, b) => a.pop_name.localeCompare(b.pop_name, 'pt-BR')),
      rows: showRows
        ? filtered
          .sort((a, b) => a.client_name.localeCompare(b.client_name, 'pt-BR'))
          .map((row) => ({
            contract_id: row.contract_id,
            client_id: row.client_id,
            client_name: row.client_name,
            login: row.login,
            mac: row.mac,
            wifi_name: row.wifi_name,
            pop_id: row.pop_id,
            pop_name: row.pop_name,
            online: row.online,
            last_inform: row.last_inform,
            contact_label: contactLabel(row.last_inform, row.online),
          }))
        : [],
    };
  }

  private async loadReportRows(slug: string) {
    const cached = reportCache.get(slug);
    if (cached && Date.now() - cached.at < REPORT_CACHE_MS) return cached.rows;
    const schema = this.schema(slug);
    const contracts: Array<{
      contract_id: number;
      client_id: number;
      pop_id: number | null;
      login: string;
      client_name: string;
      pop_name: string;
    }> = await this.dataSource.query(
      `
      SELECT ct.id AS contract_id, ct.client_id, ct.pop_id,
             ct.pppoe_username AS login, cl.name AS client_name,
             COALESCE(p.name, 'Sem POP') AS pop_name
      FROM \`${schema}\`.\`contracts\` ct
      INNER JOIN \`${schema}\`.\`clients\` cl ON cl.id = ct.client_id AND cl.status <> 'cancelled'
      LEFT JOIN \`${schema}\`.\`pops\` p ON p.id = ct.pop_id
      WHERE ct.deleted_at IS NULL
        AND ct.status <> 'cancelled'
        AND ct.pppoe_username IS NOT NULL
        AND TRIM(ct.pppoe_username) <> ''
    `,
    );
    const byLogin = new Map<string, typeof contracts>();
    for (const contract of contracts) {
      const key = String(contract.login).trim().toLowerCase();
      const list = byLogin.get(key) || [];
      list.push(contract);
      byLogin.set(key, list);
    }
    const managers: Array<ManagerRow & { filter_by_pop: number }> = await this.dataSource.query(
      `
      SELECT m.id, m.url, m.token_encrypted, m.username_paths, m.debug, m.show_wifi_password, m.filter_by_pop
      FROM \`${schema}\`.\`cpe_managers\` m
      WHERE m.deleted_at IS NULL
        AND m.is_active = 1
        AND m.vendor = 'genieacs'
      ORDER BY m.id ASC
    `,
    );
    const best = new Map<number, ReportRow>();
    let failedManagers = 0;
    for (const manager of managers) {
      const allowedPops = Number(manager.filter_by_pop) === 1
        ? new Set<number>(
          (await this.dataSource.query(
            `SELECT pop_id FROM \`${schema}\`.\`cpe_manager_pops\` WHERE cpe_manager_id = ?`,
            [manager.id],
          ) as Array<{ pop_id: number }>).map((item) => Number(item.pop_id)),
        )
        : null;
      let devices: Record<string, unknown>[] = [];
      try {
        devices = await this.listManagerDevices(manager);
      } catch {
        failedManagers += 1;
        continue;
      }
      const paths = this.pathsOf(manager.username_paths);
      for (const device of devices) {
        const lastInform = informDate(device._lastInform);
        const online = lastInform ? Date.now() - lastInform.getTime() <= ONLINE_WINDOW_MS : false;
        const networks = extractNetworks(device);
        const primary = pick24(networks);
        for (const login of loginsInDevice(device, paths)) {
          for (const contract of byLogin.get(login) || []) {
            if (allowedPops && (contract.pop_id == null || !allowedPops.has(Number(contract.pop_id)))) continue;
            const link = extractLink(device, String(contract.login));
            const next: ReportRow = {
              contract_id: Number(contract.contract_id),
              client_id: Number(contract.client_id),
              client_name: String(contract.client_name || ''),
              login: String(contract.login),
              mac: link.mac,
              wifi_name: primary?.ssid || networks[0]?.ssid || null,
              ssids: networks.map((network) => network.ssid),
              pop_id: contract.pop_id == null ? 0 : Number(contract.pop_id),
              pop_name: String(contract.pop_name || 'Sem POP'),
              last_inform: lastInform ? lastInform.toISOString() : null,
              online,
            };
            const previous = best.get(next.contract_id);
            const previousAt = previous?.last_inform ? new Date(previous.last_inform).getTime() : 0;
            const nextAt = lastInform ? lastInform.getTime() : 0;
            if (!previous || nextAt >= previousAt) best.set(next.contract_id, next);
          }
        }
      }
    }
    if (managers.length > 0 && failedManagers === managers.length) {
      throw new BadRequestException('O GenieACS nao respondeu a tempo');
    }
    const rows = [...best.values()];
    reportCache.set(slug, { at: Date.now(), rows });
    return rows;
  }

  private async listManagerDevices(manager: ManagerRow) {
    const base = genieacsBase(manager.url);
    const token = this.tokenOf(manager);
    const projection = encodeURIComponent(
      [
        '_id',
        '_lastInform',
        'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection',
        'Device.PPP',
        'Device.Ethernet.Link',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration',
        'Device.WiFi.SSID',
        'Device.WiFi.Radio',
        ...this.pathsOf(manager.username_paths),
      ].filter((path, index, list) => list.indexOf(path) === index).join(','),
    );
    const devices: Record<string, unknown>[] = [];
    const pageSize = 100;
    for (let skip = 0; skip < 2000; skip += pageSize) {
      const response = await genieacsRequest(
        base,
        token,
        `/devices/?limit=${pageSize}&skip=${skip}&projection=${projection}`,
        { timeoutMs: 20000 },
      );
      if (response.status === 401 || response.status === 403) break;
      if (response.status >= 300) break;
      let data: unknown;
      try {
        data = JSON.parse(response.text);
      } catch {
        break;
      }
      if (!Array.isArray(data) || data.length === 0) break;
      for (const item of data) {
        if (item && typeof item === 'object') devices.push(item as Record<string, unknown>);
      }
      if (data.length < pageSize) break;
    }
    return devices;
  }

  async setWifi(
    slug: string,
    contractId: number,
    input: { ssid?: string; password?: string; apply5g?: boolean },
    actor: { userId?: string; userName?: string },
  ) {
    const ssid = input.ssid?.trim() || '';
    const password = input.password?.trim() || '';
    const apply5g = input.apply5g !== false;
    if (!ssid && !password) {
      throw new BadRequestException('Informe o nome ou a senha da rede');
    }
    if (ssid && (ssid.length < 1 || ssid.length > 29)) {
      throw new BadRequestException('O nome da rede deve ter no maximo 29 caracteres');
    }
    if (password && (password.length < 8 || password.length > 63)) {
      throw new BadRequestException('A senha da rede deve ter de 8 a 63 caracteres');
    }

    const current = await this.status(slug, contractId, false);
    if (!current.configured) {
      throw new BadRequestException(current.message);
    }
    if (!current.found || !('device_id' in current) || !current.device_id) {
      throw new BadRequestException(current.message || 'Roteador nao encontrado no GenieACS');
    }

    const contract = await this.contractOf(slug, contractId);
    const managers = await this.managersFor(slug, contract.pop_id);
    const manager = managers.find((item) => item.id === current.manager_id) || managers[0];
    const located = await this.findDevice(manager, String(contract.pppoe_username).trim());
    if (!located) throw new BadRequestException('Roteador nao encontrado no GenieACS');

    const networks = extractNetworks(located.device);
    const primary = pick24(networks);
    const five = apply5g ? pick5(networks, primary) : null;
    if (!primary) throw new BadRequestException('O GenieACS nao informou uma rede Wi-Fi neste roteador');

    const values: Array<[string, string, string]> = [];
    if (ssid) values.push([primary.ssid_path, ssid, 'xsd:string']);
    if (password) {
      if (!primary.password_path) {
        throw new BadRequestException('Este roteador nao informou o caminho da senha Wi-Fi');
      }
      values.push([primary.password_path, password, 'xsd:string']);
    }
    if (five) {
      if (ssid) {
        const suffix = ssid.toUpperCase().endsWith('-5G') ? ssid : `${ssid.slice(0, 26)}-5G`;
        values.push([five.ssid_path, suffix, 'xsd:string']);
      }
      if (password && five.password_path) {
        values.push([five.password_path, password, 'xsd:string']);
      }
    }

    const deviceId = encodeURIComponent(String(located.device._id));
    const response = await genieacsRequest(
      located.base,
      located.token,
      `/devices/${deviceId}/tasks?connection_request&timeout=15000`,
      {
        method: 'POST',
        body: JSON.stringify({ name: 'setParameterValues', parameterValues: values }),
        timeoutMs: 20000,
      },
    );

    const queued = response.status === 202;
    const ok = response.status === 200 || queued;
    const message = queued
      ? 'O roteador nao respondeu agora. A alteracao ficou na fila do GenieACS.'
      : ok
        ? 'Wi-Fi atualizado no roteador.'
        : response.status === 503
          ? 'O roteador esta ocupado. Tente de novo em instantes.'
          : 'O GenieACS nao confirmou a alteracao do Wi-Fi.';

    try {
      await this.activityLogsService.log(slug, {
        clientId: contract.client_id,
        contractId,
        userId: actor.userId,
        userName: actor.userName || 'API publica',
        relatedObject: `Contrato #${contractId}`,
        action: ok
          ? `Wi-Fi alterado via TR-069${queued ? ' (na fila)' : ''}`
          : `Falha ao alterar Wi-Fi via TR-069: ${message}`,
      });
    } catch {
      // o historico nao impede a resposta da alteracao
    }

    if (!ok) throw new BadRequestException(message);
    return { success: true, message };
  }

  async sync(
    slug: string,
    contractId: number,
    actor: { userId?: string; userName?: string },
  ) {
    const current = await this.status(slug, contractId, true);
    if (!current.found) {
      throw new BadRequestException(current.message || 'Roteador nao encontrado no GenieACS');
    }
    const contract = await this.contractOf(slug, contractId);
    await this.record(slug, contract.client_id, contractId, actor, 'Roteador sincronizado via TR-069');
    return current;
  }

  async reboot(
    slug: string,
    contractId: number,
    actor: { userId?: string; userName?: string },
  ) {
    const located = await this.locate(slug, contractId);
    const deviceId = encodeURIComponent(String(located.device._id || ''));
    const response = await genieacsRequest(
      located.base,
      located.token,
      `/devices/${deviceId}/tasks?connection_request&timeout=15000`,
      {
        method: 'POST',
        body: JSON.stringify({ name: 'reboot' }),
        timeoutMs: 20000,
      },
    );
    const queued = response.status === 202;
    const ok = response.status === 200 || queued;
    const message = queued
      ? 'O roteador nao respondeu agora. O reinicio ficou na fila do GenieACS.'
      : ok
        ? 'Reinicio enviado. O roteador volta a responder em alguns instantes.'
        : response.status === 503
          ? 'O roteador esta ocupado. Tente de novo em instantes.'
          : 'O GenieACS nao confirmou o reinicio.';
    await this.record(
      slug,
      located.contract.client_id,
      contractId,
      actor,
      ok ? `Roteador reiniciado via TR-069${queued ? ' (na fila)' : ''}` : `Falha ao reiniciar roteador via TR-069: ${message}`,
    );
    if (!ok) throw new BadRequestException(message);
    return { success: true, message };
  }

  private async locate(slug: string, contractId: number) {
    const contract = await this.contractOf(slug, contractId);
    const username = String(contract.pppoe_username || '').trim();
    if (!username) throw new BadRequestException('Contrato sem login PPPoE');
    const managers = await this.managersFor(slug, contract.pop_id);
    if (!managers.length) {
      throw new BadRequestException('Nenhuma integracao TR-069 ativa para este contrato');
    }
    for (const manager of managers) {
      const found = await this.findDevice(manager, username);
      if (found) return { contract, manager, ...found };
    }
    throw new BadRequestException('Roteador nao encontrado no GenieACS para este login PPPoE');
  }

  private async record(
    slug: string,
    clientId: number,
    contractId: number,
    actor: { userId?: string; userName?: string },
    action: string,
  ) {
    try {
      await this.activityLogsService.log(slug, {
        clientId,
        contractId,
        userId: actor.userId,
        userName: actor.userName || 'API publica',
        relatedObject: `Contrato #${contractId}`,
        action,
      });
    } catch {
      // o historico nao impede a resposta da operacao
    }
  }

  private async refreshWifi(base: string, token: string | null, device: Record<string, unknown>) {
    const deviceId = encodeURIComponent(String(device._id || ''));
    if (!deviceId) return;
    const objectNames = device.Device
      ? [
          'Device.PPP',
          'Device.DNS',
          'Device.NAT',
          'Device.Optical',
          'Device.Ethernet.VLANTermination',
          'Device.Ethernet.Link',
          'Device.WiFi',
          'Device.WiFi.Radio',
          'Device.WiFi.SSID',
          'Device.Hosts',
        ]
      : [
          'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection',
          'InternetGatewayDevice.LANDevice.1.WLANConfiguration',
          'InternetGatewayDevice.LANDevice.1.Hosts',
        ];
    await genieacsRequest(
      base,
      token,
      `/devices/${deviceId}/tasks?connection_request&timeout=20000`,
      {
        method: 'POST',
        body: JSON.stringify(objectNames.map((objectName) => ({ name: 'refreshObject', objectName }))),
        timeoutMs: 25000,
      },
    );
  }

  private present(manager: ManagerRow, device: Record<string, unknown>, refreshed: boolean, username: string) {
    const networks = extractNetworks(device);
    const link = extractLink(device, username);
    const showPassword = manager.show_wifi_password === 1;
    const lastInform = informDate(device._lastInform);
    const info = deviceInfo(device);
    return {
      configured: true,
      found: true,
      manager_id: manager.id,
      device_id: String(device._id || ''),
      manufacturer: info.manufacturer,
      model: info.model,
      serial_number: info.serial,
      last_inform: lastInform ? lastInform.toISOString() : null,
      online: lastInform ? Date.now() - lastInform.getTime() <= ONLINE_WINDOW_MS : false,
      show_password: showPassword,
      link,
      refreshed,
      message: networks.length
        ? 'Roteador encontrado no GenieACS.'
        : 'Roteador encontrado, sem parametros de Wi-Fi gravados. Use Ler do roteador.',
      networks: networks.map((network) => ({
        band: network.band,
        ssid: network.ssid,
        password: showPassword ? network.password : null,
        enabled: network.enabled,
      })),
      devices: extractHosts(device),
      radios: customerRadios(device, networks).map((radio) => ({
        band: radio.band,
        ssid: radio.ssid,
        channel: radio.channel,
        channels: radio.channels,
        auto: radio.auto,
      })),
    };
  }

  async setChannel(
    slug: string,
    contractId: number,
    band: '2.4' | '5',
    channel: number,
    actor: { userId?: string; userName?: string },
  ) {
    const located = await this.locate(slug, contractId);
    const radio = customerRadios(located.device, extractNetworks(located.device))
      .find((item) => item.band === band);
    if (!radio) {
      throw new BadRequestException(band === '5'
        ? 'O roteador nao informou a rede 5 GHz'
        : 'O roteador nao informou a rede 2,4 GHz');
    }
    if (!radio.channels.includes(channel)) {
      throw new BadRequestException('Esse canal nao esta na lista informada pelo roteador');
    }
    const values: Array<[string, string, string]> = [
      [radio.channel_path, String(channel), 'xsd:unsignedInt'],
    ];
    if (radio.auto_path) values.push([radio.auto_path, 'false', 'xsd:boolean']);
    const deviceId = encodeURIComponent(String(located.device._id));
    const response = await genieacsRequest(
      located.base,
      located.token,
      `/devices/${deviceId}/tasks?connection_request&timeout=15000`,
      {
        method: 'POST',
        body: JSON.stringify({ name: 'setParameterValues', parameterValues: values }),
        timeoutMs: 20000,
      },
    );
    const queued = response.status === 202;
    const ok = response.status === 200 || queued;
    const bandLabel = band === '5' ? '5 GHz' : '2,4 GHz';
    const message = queued
      ? 'O roteador nao respondeu agora. A troca de canal ficou na fila do GenieACS.'
      : ok
        ? `Canal ${channel} aplicado na rede ${radio.ssid}.`
        : response.status === 503
          ? 'O roteador esta ocupado. Tente de novo em instantes.'
          : 'O GenieACS nao confirmou a troca de canal.';
    await this.record(
      slug,
      located.contract.client_id,
      contractId,
      actor,
      ok
        ? `Canal Wi-Fi ${bandLabel} alterado para ${channel} via TR-069${queued ? ' (na fila)' : ''}`
        : `Falha ao alterar canal Wi-Fi ${bandLabel} via TR-069: ${message}`,
    );
    if (!ok) throw new BadRequestException(message);
    return { success: true, message };
  }
}

function paramValue(node: unknown): unknown {
  if (!node || typeof node !== 'object' || !('_value' in node)) return undefined;
  return (node as { _value: unknown })._value;
}

function valueAt(root: Record<string, unknown>, path: string) {
  let current: unknown = root;
  for (const part of path.split('.')) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return paramValue(current);
}

function walk(node: unknown, path: string, visit: (path: string, value: unknown) => void) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return;
  const record = node as Record<string, unknown>;
  if ('_value' in record) {
    visit(path, record._value);
    return;
  }
  for (const [key, child] of Object.entries(record)) {
    if (key.startsWith('_')) continue;
    walk(child, path ? `${path}.${key}` : key, visit);
  }
}

function extractNetworks(device: Record<string, unknown>): WifiNetwork[] {
  const found: WifiNetwork[] = [];
  walk(device, '', (path, value) => {
    if (!path.endsWith('.SSID') || path.endsWith('.SSIDAdvertisementEnabled')) return;
    const ssid = String(value ?? '').trim();
    if (!ssid) return;
    const parent = path.slice(0, -'.SSID'.length);
    const passwordPath = passwordPathFor(device, path, parent);
    const accessEnabled = accessPointEnabled(device, parent);
    const enabledRaw = accessEnabled === null ? valueAt(device, `${parent}.Enable`) : accessEnabled;
    found.push({
      band: bandOf(device, path, ssid),
      ssid,
      password: passwordPath ? stringOrNull(valueAt(device, passwordPath)) : null,
      ssid_path: path,
      password_path: passwordPath,
      enabled: enabledRaw === undefined || enabledRaw === null ? null : truthy(enabledRaw),
    });
  });
  return found;
}

function passwordPathFor(device: Record<string, unknown>, ssidPath: string, parent: string) {
  const tr098 = [
    `${parent}.KeyPassphrase`,
    `${parent}.PreSharedKey.1.KeyPassphrase`,
    `${parent}.PreSharedKey.1.PreSharedKey`,
  ];
  if (ssidPath.includes('WLANConfiguration')) {
    return tr098.find((path) => valueAt(device, path) !== undefined) || tr098[0];
  }
  const index = ssidPath.split('.')[3];
  const tr181 = [
    `Device.WiFi.AccessPoint.${index}.Security.KeyPassphrase`,
    `Device.WiFi.AccessPoint.${index}.Security.PreSharedKey`,
  ];
  return tr181.find((path) => valueAt(device, path) !== undefined) || tr181[0];
}

function bandOf(device: Record<string, unknown>, ssidPath: string, ssid: string): WifiNetwork['band'] {
  if (/5g/i.test(ssid)) return '5';
  if (/2[.,]?4/i.test(ssid)) return '2.4';
  if (ssidPath.includes('WLANConfiguration')) {
    const parent = ssidPath.slice(0, -'.SSID'.length);
    const channel = Number(valueAt(device, `${parent}.Channel`));
    if (channel > 0 && channel <= 14) return '2.4';
    if (channel > 14) return '5';
  }
  if (ssidPath.startsWith('Device.WiFi.SSID.')) {
    const index = ssidPath.split('.')[3];
    const lower = String(valueAt(device, `Device.WiFi.SSID.${index}.LowerLayers`) || '');
    const radio = lower.match(/Radio\.(\d+)/)?.[1] || index;
    const freq = String(valueAt(device, `Device.WiFi.Radio.${radio}.OperatingFrequencyBand`) || '');
    if (freq.includes('5')) return '5';
    if (freq.includes('2')) return '2.4';
  }
  return 'unknown';
}

function isGenericSsid(ssid: string) {
  return /^(2g|5g|2\.4g|5ghz|wlan|wifi|ssid)$/i.test(ssid.trim());
}

function isCustomerNetwork(network: WifiNetwork, band: WifiNetwork['band']) {
  return network.band === band
    && network.enabled !== false
    && !/guest|visita/i.test(network.ssid)
    && !isGenericSsid(network.ssid);
}

function pick24(networks: WifiNetwork[]) {
  return (
    networks.find((network) => isCustomerNetwork(network, '2.4'))
    || networks.find((network) => network.band === '2.4' && network.enabled !== false && !/guest|visita/i.test(network.ssid))
    || networks.find((network) => network.band === '2.4')
    || networks.find((network) => network.band === 'unknown' && !/guest|visita/i.test(network.ssid))
    || networks[0]
    || null
  );
}

type WifiRadioView = {
  band: '2.4' | '5';
  ssid: string;
  channel: number | null;
  channels: number[];
  auto: boolean;
  channel_path: string;
  auto_path: string | null;
};

const CHANNELS_24 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const CHANNELS_5 = [36, 40, 44, 48, 149, 153, 157, 161, 165];

function nodeAt(root: Record<string, unknown>, path: string) {
  let current: unknown = root;
  for (const part of path.split('.')) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function numericKeys(node: unknown) {
  if (!node || typeof node !== 'object') return [];
  return Object.keys(node as Record<string, unknown>).filter((key) => /^\d+$/.test(key));
}

function customerRadios(device: Record<string, unknown>, networks: WifiNetwork[]) {
  const primary = pick24(networks);
  const five = pick5(networks, primary);
  const byBand = new Map<'2.4' | '5', WifiRadioView>();
  const put = (
    band: '2.4' | '5',
    network: WifiNetwork | null,
    channelPath: string,
    possiblePath: string,
    autoPath: string,
  ) => {
    if (byBand.has(band)) return;
    byBand.set(band, radioView(
      device,
      band,
      network?.ssid || (band === '5' ? '5 GHz' : '2,4 GHz'),
      channelPath,
      possiblePath,
      autoPath,
    ));
  };

  for (const network of [primary, five]) {
    if (!network) continue;
    if (network.ssid_path.includes('WLANConfiguration')) {
      const parent = network.ssid_path.slice(0, -'.SSID'.length);
      const band = resolvedBand(device, `${parent}.Channel`, network.band);
      if (!band) continue;
      put(band, network, `${parent}.Channel`, `${parent}.PossibleChannels`, `${parent}.AutoChannelEnable`);
    } else if (network.ssid_path.startsWith('Device.WiFi.SSID.')) {
      const index = network.ssid_path.split('.')[3];
      const lower = String(valueAt(device, `Device.WiFi.SSID.${index}.LowerLayers`) || '');
      const radio = lower.match(/Radio\.(\d+)/)?.[1]
        || (network.band === '5' ? '2' : network.band === '2.4' ? '1' : '');
      if (!radio) continue;
      const channelPath = `Device.WiFi.Radio.${radio}.Channel`;
      const band = resolvedBand(device, channelPath, network.band);
      if (!band) continue;
      put(
        band,
        network,
        channelPath,
        `Device.WiFi.Radio.${radio}.PossibleChannels`,
        `Device.WiFi.Radio.${radio}.AutoChannelEnable`,
      );
    }
  }

  for (const index of numericKeys(nodeAt(device, 'Device.WiFi.Radio'))) {
    const channelPath = `Device.WiFi.Radio.${index}.Channel`;
    const band = resolvedBand(device, channelPath, index === '1' ? '2.4' : index === '2' ? '5' : 'unknown');
    if (!band) continue;
    put(
      band,
      band === '5' ? five : primary,
      channelPath,
      `Device.WiFi.Radio.${index}.PossibleChannels`,
      `Device.WiFi.Radio.${index}.AutoChannelEnable`,
    );
  }

  if (nodeAt(device, 'Device.WiFi') && !byBand.has('2.4')) {
    put('2.4', primary, 'Device.WiFi.Radio.1.Channel', 'Device.WiFi.Radio.1.PossibleChannels', 'Device.WiFi.Radio.1.AutoChannelEnable');
  }
  if (nodeAt(device, 'Device.WiFi') && !byBand.has('5')) {
    put('5', five, 'Device.WiFi.Radio.2.Channel', 'Device.WiFi.Radio.2.PossibleChannels', 'Device.WiFi.Radio.2.AutoChannelEnable');
  }

  return (['2.4', '5'] as const).map((band) => byBand.get(band)).filter((radio): radio is WifiRadioView => radio != null);
}

function resolvedBand(
  device: Record<string, unknown>,
  channelPath: string,
  hinted: WifiNetwork['band'] | 'unknown',
): '2.4' | '5' | null {
  if (hinted === '2.4' || hinted === '5') return hinted;
  const parent = channelPath.replace(/\.Channel$/, '');
  const freq = String(
    valueAt(device, `${parent}.OperatingFrequencyBand`)
    || valueAt(device, `${parent}.OperatingStandards`)
    || '',
  );
  if (/\b5/.test(freq) && !/2\.?4/.test(freq)) return '5';
  if (/2\.?4/.test(freq)) return '2.4';
  const channel = Number(valueAt(device, channelPath));
  if (channel > 14) return '5';
  if (channel > 0 && channel <= 14) return '2.4';
  const radio = parent.match(/Radio\.(\d+)/)?.[1];
  if (radio === '1') return '2.4';
  if (radio === '2') return '5';
  return null;
}

function radioView(
  device: Record<string, unknown>,
  band: '2.4' | '5',
  ssid: string,
  channelPath: string,
  possiblePath: string,
  autoPath: string,
): WifiRadioView {
  const channelRaw = Number(valueAt(device, channelPath));
  const channel = Number.isFinite(channelRaw) && channelRaw > 0 ? channelRaw : null;
  const reported = parseChannels(
    valueAt(device, possiblePath)
    ?? valueAt(device, possiblePath.replace(/PossibleChannels$/, 'ChannelsInUse')),
  );
  const channels = reported.length ? reported : (band === '5' ? [...CHANNELS_5] : [...CHANNELS_24]);
  if (channel && !channels.includes(channel)) channels.push(channel);
  channels.sort((a, b) => a - b);
  const autoValue = valueAt(device, autoPath);
  return {
    band,
    ssid,
    channel,
    channels,
    auto: autoValue === undefined ? false : truthy(autoValue),
    channel_path: channelPath,
    auto_path: autoValue === undefined ? null : autoPath,
  };
}

function parseChannels(value: unknown) {
  const found = new Set<number>();
  for (const part of String(value ?? '').split(/[,;\s]+/)) {
    const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const start = Math.min(Number(range[1]), Number(range[2]));
      const end = Math.max(Number(range[1]), Number(range[2]));
      if (end - start > 200) continue;
      for (let number = start; number <= end; number += 1) found.add(number);
      continue;
    }
    if (/^\d+$/.test(part)) found.add(Number(part));
  }
  return [...found].filter((number) => number > 0 && number <= 196);
}

function pick5(networks: WifiNetwork[], primary: WifiNetwork | null) {
  return (
    networks.find((network) => network.band === '5' && network !== primary && !/guest|visita/i.test(network.ssid))
    || networks.find((network) => network.band === '5' && network !== primary)
    || networks.find((network) => network !== primary && network.band === 'unknown')
    || null
  );
}

function deviceInfo(device: Record<string, unknown>) {
  const id = (device._deviceId || {}) as Record<string, unknown>;
  const raw = stringOrNull(
    valueAt(device, 'InternetGatewayDevice.DeviceInfo.Manufacturer')
    ?? valueAt(device, 'Device.DeviceInfo.Manufacturer')
    ?? id._Manufacturer,
  );
  return {
    manufacturer: manufacturerLabel(raw),
    model: stringOrNull(
      valueAt(device, 'InternetGatewayDevice.DeviceInfo.ModelName')
      ?? valueAt(device, 'Device.DeviceInfo.ModelName')
      ?? id._ProductClass,
    ),
    serial: stringOrNull(
      valueAt(device, 'InternetGatewayDevice.DeviceInfo.SerialNumber')
      ?? valueAt(device, 'Device.DeviceInfo.SerialNumber')
      ?? id._SerialNumber,
    ),
  };
}

function informDate(value: unknown) {
  if (!value) return null;
  const raw = String(value).trim();
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T').replace(' +', '+');
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

function stringOrNull(value: unknown) {
  if (value === undefined || value === null || value === '') return null;
  return String(value);
}

function truthy(value: unknown) {
  return value === true || value === 1 || value === '1' || value === 'true';
}

function manufacturerLabel(value: string | null) {
  if (!value) return null;
  const known: Record<string, string> = {
    ALCL: 'Nokia',
    HWTC: 'Huawei',
    ZTEG: 'ZTE',
    FHTT: 'FiberHome',
    NBEL: 'Nokia',
  };
  return known[value.trim().toUpperCase()] || value;
}

function accessPointEnabled(device: Record<string, unknown>, ssidObject: string) {
  let enabled: boolean | null = null;
  walk(device, '', (path, value) => {
    if (!path.endsWith('.SSIDReference') || String(value) !== ssidObject) return;
    const accessPoint = path.slice(0, -'.SSIDReference'.length);
    const raw = valueAt(device, `${accessPoint}.Enable`);
    if (raw !== undefined) enabled = truthy(raw);
  });
  return enabled;
}

function extractLink(device: Record<string, unknown>, username: string) {
  const values = new Map<string, unknown>();
  walk(device, '', (path, value) => values.set(path, value));
  const accounts: Array<{ parent: string; login: string }> = [];
  for (const [path, value] of values) {
    if (!path.endsWith('.Username')) continue;
    if (/ManagementServer|ConnectionRequest|UserInterface|Users\./.test(path)) continue;
    const login = String(value ?? '').trim();
    if (!login) continue;
    accounts.push({ parent: path.slice(0, -'.Username'.length), login });
  }
  const wanted = username.trim().toLowerCase();
  const chosen = accounts.find((item) => item.login.toLowerCase() === wanted)
    || accounts.find((item) => /PPP|WANPPPConnection/i.test(item.parent))
    || accounts[0];
  const parent = chosen?.parent || '';
  const read = (suffix: string) => (parent ? stringOrNull(values.get(`${parent}.${suffix}`)) : null);
  const dnsRaw = read('IPCP.DNSServers') || read('DNSServers') || dnsServers(values);
  const chain = followLayers(parent, values);
  const optical = opticalLevels(values);
  return {
    pppoe_ip: read('IPCP.LocalIPAddress') || read('ExternalIPAddress'),
    pppoe_login: chosen?.login || null,
    pppoe_password: read('Password'),
    dns: dnsRaw ? dnsRaw.split(/[,\s]+/).filter(Boolean).join(', ') : null,
    mac: chain.mac,
    nat: natState(values),
    optical_rx_dbm: optical.rx,
    optical_tx_dbm: optical.tx,
    vlan: chain.vlan,
  };
}

function dnsServers(values: Map<string, unknown>) {
  const servers: string[] = [];
  for (const [path, value] of values) {
    if (!path.endsWith('.DNSServer') || /Diagnostics/.test(path)) continue;
    const server = stringOrNull(value);
    if (server) servers.push(server);
  }
  return servers.length ? servers.join(', ') : null;
}

function followLayers(start: string, values: Map<string, unknown>) {
  let mac: string | null = null;
  let vlan: string | null = null;
  const seen = new Set<string>();
  let current = start;
  while (current && !seen.has(current)) {
    seen.add(current);
    const vlanId = stringOrNull(values.get(`${current}.VLANID`));
    if (vlanId) vlan = vlanId;
    const name = String(values.get(`${current}.Name`) || '');
    const macValue = stringOrNull(values.get(`${current}.MACAddress`));
    if (macValue && !/lan/i.test(name)) mac = macValue;
    else if (macValue && !mac) mac = macValue;
    const lower = String(values.get(`${current}.LowerLayers`) || '').trim();
    current = lower.split(/[,\s]+/).filter(Boolean)[0] || '';
  }
  if (!vlan) {
    for (const [path, value] of values) {
      if (!path.endsWith('.VLANID')) continue;
      const vlanId = stringOrNull(value);
      if (vlanId) {
        vlan = vlanId;
        break;
      }
    }
  }
  return { mac, vlan };
}

function natState(values: Map<string, unknown>) {
  const flags: boolean[] = [];
  for (const [path, value] of values) {
    if (!path.includes('.NAT.') || !path.includes('InterfaceSetting.')) continue;
    if (path.endsWith('.Enable')) flags.push(truthy(value));
    if (path.endsWith('.Status')) {
      const text = String(value || '').toLowerCase();
      if (text === 'enabled' || text === 'up') flags.push(true);
      if (text === 'disabled' || text === 'down') flags.push(false);
    }
  }
  if (!flags.length) return null;
  return flags.some(Boolean) ? 'ativo' : 'desativado';
}

function opticalDbm(value: unknown) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const scaled = Math.abs(number) >= 100 ? number / 1000 : number;
  return Math.round(scaled * 100) / 100;
}

function opticalLevels(values: Map<string, unknown>) {
  let rx: number | null = null;
  let tx: number | null = null;
  for (const [path, value] of values) {
    const low = path.toLowerCase();
    if (low.endsWith('.opticalsignallevel') || low.endsWith('rxpower') || low.includes('rxoptical')) {
      rx = opticalDbm(value);
    }
    if (low.endsWith('.transmitopticallevel') || low.endsWith('txpower') || low.includes('txoptical')) {
      tx = opticalDbm(value);
    }
  }
  return { rx, tx };
}

type ConnectedHost = {
  name: string;
  ip: string | null;
  mac: string | null;
  connection: string;
  device_type: string;
};

function extractHosts(device: Record<string, unknown>): ConnectedHost[] {
  const bands = macBands(device);
  const hosts = new Map<string, {
    name: string;
    ip: string | null;
    mac: string | null;
    active: boolean | null;
    interfaceType: string | null;
  }>();
  walk(device, '', (path, value) => {
    const match = path.match(/^(?:InternetGatewayDevice\.LANDevice\.\d+\.Hosts\.Host\.\d+|Device\.Hosts\.Host\.\d+)\.(HostName|IPAddress|MACAddress|PhysAddress|Active|InterfaceType)$/);
    if (!match) return;
    const field = match[1];
    const parent = path.slice(0, -(field.length + 1));
    const current = hosts.get(parent) || { name: '', ip: null, mac: null, active: null, interfaceType: null };
    if (field === 'HostName') current.name = String(value ?? '').trim();
    if (field === 'IPAddress') current.ip = stringOrNull(value);
    if (field === 'MACAddress' || field === 'PhysAddress') current.mac = current.mac || stringOrNull(value);
    if (field === 'Active') current.active = truthy(value);
    if (field === 'InterfaceType') current.interfaceType = stringOrNull(value);
    hosts.set(parent, current);
  });
  const seen = new Set<string>();
  const list: ConnectedHost[] = [];
  for (const host of hosts.values()) {
    if (host.active === false) continue;
    if (!host.name && !host.ip && !host.mac) continue;
    const macKey = normalizeMac(host.mac);
    if (macKey && seen.has(macKey)) continue;
    if (macKey) seen.add(macKey);
    const name = host.name || 'Sem nome';
    list.push({
      name,
      ip: host.ip,
      mac: host.mac,
      connection: connectionLabel(host.interfaceType, host.mac, bands),
      device_type: deviceType(name),
    });
  }
  return list.sort((a, b) => a.device_type.localeCompare(b.device_type, 'pt-BR') || a.name.localeCompare(b.name, 'pt-BR'));
}

function macBands(device: Record<string, unknown>) {
  const map = new Map<string, '2.4' | '5' | 'wifi'>();
  walk(device, '', (path, value) => {
    const associated = path.endsWith('.AssociatedDeviceMACAddress')
      || /AssociatedDevice\.\d+\.(MACAddress|PhysAddress)$/.test(path);
    if (!associated) return;
    const mac = normalizeMac(value);
    if (!mac) return;
    const lan = path.match(/LANDevice\.(\d+)\.WLANConfiguration\.(\d+)/);
    if (lan) {
      const ssidPath = `InternetGatewayDevice.LANDevice.${lan[1]}.WLANConfiguration.${lan[2]}.SSID`;
      const band = bandOf(device, ssidPath, String(valueAt(device, ssidPath) || ''));
      map.set(mac, band === 'unknown' ? 'wifi' : band);
      return;
    }
    const accessPoint = path.match(/AccessPoint\.(\d+)/);
    if (!accessPoint) return;
    const reference = String(valueAt(device, `Device.WiFi.AccessPoint.${accessPoint[1]}.SSIDReference`) || '');
    const ssidIndex = reference.match(/SSID\.(\d+)/)?.[1] || accessPoint[1];
    const ssidPath = `Device.WiFi.SSID.${ssidIndex}.SSID`;
    const band = bandOf(device, ssidPath, String(valueAt(device, ssidPath) || ''));
    map.set(mac, band === 'unknown' ? 'wifi' : band);
  });
  return map;
}

function connectionLabel(interfaceType: string | null, mac: string | null, bands: Map<string, '2.4' | '5' | 'wifi'>) {
  const band = bands.get(normalizeMac(mac));
  if (band === '2.4') return 'Wi-Fi 2,4 GHz';
  if (band === '5') return 'Wi-Fi 5 GHz';
  const iface = String(interfaceType || '').toLowerCase();
  if (band === 'wifi' || iface.includes('802.11') || iface.includes('wi-fi') || iface.includes('wifi')) return 'Wi-Fi';
  if (iface.includes('ethernet')) return 'Cabo';
  return '—';
}

function deviceType(name: string) {
  const text = name.toLowerCase();
  if (/chromecast|roku|firestick|fire tv|smarttv|bravia|webos|\btv\b/.test(text)) return 'TV';
  if (/alexa|echo/.test(text)) return 'Alexa';
  if (/camera|hikvision|intelbras|tapo|imou|\bdvr\b|\bnvr\b|\bcam\b/.test(text)) return 'Camera';
  if (/iphone|ipad|android|samsung|motorola|xiaomi|redmi|poco|galaxy|pixel|celular|smartphone/.test(text)) return 'Celular';
  if (/macbook|imac|windows|desktop|notebook|laptop|dell|lenovo|asus|positivo|computador/.test(text)) return 'Computador';
  if (/printer|impressora|epson|brother/.test(text)) return 'Impressora';
  return 'Dispositivo';
}

function normalizeMac(value: unknown) {
  return String(value || '').replace(/[^a-fA-F0-9]/g, '').toUpperCase();
}

function loginsInDevice(device: Record<string, unknown>, paths: string[]) {
  const found = new Set<string>();
  for (const path of paths) {
    const login = stringOrNull(valueAt(device, path));
    if (login) found.add(login.trim().toLowerCase());
  }
  walk(device, '', (path, value) => {
    if (!path.endsWith('.Username')) return;
    if (/ManagementServer|ConnectionRequest|UserInterface|Users\./.test(path)) return;
    const login = String(value ?? '').trim().toLowerCase();
    if (login) found.add(login);
  });
  return found;
}

function foldText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function contactLabel(lastInform: string | null, online: boolean) {
  if (!lastInform) return 'Sem contato registrado';
  const elapsed = Date.now() - new Date(lastInform).getTime();
  const text = relativePt(Number.isFinite(elapsed) ? elapsed : 0);
  return online ? `Contato ${text}` : `Offline ${text}`;
}

function relativePt(ms: number) {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (minutes < 1) return 'há menos de 1 minuto';
  if (minutes === 1) return 'há 1 minuto';
  if (minutes < 60) return `há ${minutes} minutos`;
  const hours = Math.floor(minutes / 60);
  if (hours === 1) return 'há 1 hora';
  if (hours < 48) return `há ${hours} horas`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'há 1 dia';
  return `há ${days} dias`;
}
