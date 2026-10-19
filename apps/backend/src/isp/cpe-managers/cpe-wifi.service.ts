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
  'Device.DeviceInfo.Manufacturer',
  'Device.DeviceInfo.ModelName',
  'Device.DeviceInfo.SerialNumber',
  'Device.WiFi',
  'Device.PPP',
  'Device.DNS.Client',
  'Device.NAT.InterfaceSetting',
  'Device.Optical.Interface',
  'Device.Ethernet.VLANTermination',
  'Device.Ethernet.Link',
  'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection',
].join(',');

const ONLINE_WINDOW_MS = 15 * 60 * 1000;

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
      };
    }
    const username = String(contract.pppoe_username || '').trim();
    if (!username) {
      return {
        configured: true,
        found: false,
        message: 'Contrato sem login PPPoE',
        networks: [],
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
    };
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
        ]
      : [
          'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection',
          'InternetGatewayDevice.LANDevice.1.WLANConfiguration',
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
    };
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
