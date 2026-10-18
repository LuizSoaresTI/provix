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
    for (const path of this.pathsOf(manager.username_paths)) {
      const query = encodeURIComponent(JSON.stringify({ [path]: username }));
      const response = await genieacsRequest(
        base,
        token,
        `/devices/?query=${query}&limit=1&projection=${WIFI_PROJECTION}`,
        { timeoutMs: 8000 },
      );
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
      return this.present(manager, found.device, refresh);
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

  private async refreshWifi(base: string, token: string | null, device: Record<string, unknown>) {
    const deviceId = encodeURIComponent(String(device._id || ''));
    if (!deviceId) return;
    const objectName = device.Device ? 'Device.WiFi' : 'InternetGatewayDevice.LANDevice.1.WLANConfiguration';
    await genieacsRequest(
      base,
      token,
      `/devices/${deviceId}/tasks?connection_request&timeout=12000`,
      {
        method: 'POST',
        body: JSON.stringify({ name: 'refreshObject', objectName }),
        timeoutMs: 16000,
      },
    );
  }

  private present(manager: ManagerRow, device: Record<string, unknown>, refreshed: boolean) {
    const networks = extractNetworks(device);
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
    const enabledRaw = valueAt(device, `${parent}.Enable`);
    found.push({
      band: bandOf(device, path, ssid),
      ssid,
      password: passwordPath ? stringOrNull(valueAt(device, passwordPath)) : null,
      ssid_path: path,
      password_path: passwordPath,
      enabled: enabledRaw === undefined ? null : truthy(enabledRaw),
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

function pick24(networks: WifiNetwork[]) {
  return (
    networks.find((network) => network.band === '2.4' && !/guest|visita/i.test(network.ssid))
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
  return {
    manufacturer: stringOrNull(
      valueAt(device, 'InternetGatewayDevice.DeviceInfo.Manufacturer')
      ?? valueAt(device, 'Device.DeviceInfo.Manufacturer')
      ?? id._Manufacturer,
    ),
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
