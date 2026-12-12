import {
  cdataDownState,
  centiRxDbm,
  CollectedBoard,
  CollectedOnu,
  CollectedPort,
  decodeCdataSerial,
  decodeZteSerial,
  eponIndexPosition,
  hiosoRxDbm,
  huaweiBoardOper,
  huaweiBoardRole,
  huaweiGponPosition,
  huaweiRunState,
  huaweiTxDbm,
  intFromSnmp,
  isC600,
  parseEponOnuName,
  parseGponOnuName,
  parsePonLabel,
  zteC300RunState,
  zteC600RunState,
  zteRxDbm,
} from './monitor-decode';
import { SnmpClient, SnmpVersion, tcpReachable } from './snmp-client';

const SYS_DESCR = '1.3.6.1.2.1.1.1.0';
const SYS_OBJECT = '1.3.6.1.2.1.1.2.0';
const SYS_UPTIME = '1.3.6.1.2.1.1.3.0';
const SYS_NAME = '1.3.6.1.2.1.1.5.0';
const IF_DESCR = '1.3.6.1.2.1.2.2.1.2';
const IF_OPER = '1.3.6.1.2.1.2.2.1.8';
const IF_NAME = '1.3.6.1.2.1.31.1.1.1.1';

const ZTE_TYPE = '1.3.6.1.4.1.3902.1012.3.28.1.1.1';
const ZTE_NAME = '1.3.6.1.4.1.3902.1012.3.28.1.1.2';
const ZTE_SN = '1.3.6.1.4.1.3902.1012.3.28.1.1.5';
const ZTE_PHASE = '1.3.6.1.4.1.3902.1012.3.28.2.1.4';
const ZTE_DOWN = '1.3.6.1.4.1.3902.1012.3.28.2.1.7';
const ZTE_RX = '1.3.6.1.4.1.3902.1012.3.50.12.1.1.10';

const C600_TYPE = '1.3.6.1.4.1.3902.1082.500.20.2.1.2.1.8';
const C600_SN = '1.3.6.1.4.1.3902.1082.500.20.2.1.2.1.3';
const C600_NAME = '1.3.6.1.4.1.3902.1082.500.10.2.3.3.1.2';
const C600_PHASE = '1.3.6.1.4.1.3902.1082.500.10.2.3.8.1.4';
const C600_RX = '1.3.6.1.4.1.3902.1082.500.20.2.2.2.1.10';

const CDATA_GPON_NAME = '1.3.6.1.4.1.17409.2.8.4.1.1.2';
const CDATA_GPON_SN = '1.3.6.1.4.1.17409.2.8.4.1.1.3';
const CDATA_GPON_OPER = '1.3.6.1.4.1.17409.2.8.4.1.1.7';
const CDATA_GPON_CAUSE = '1.3.6.1.4.1.17409.2.8.4.1.1.103';
const CDATA_GPON_RX = '1.3.6.1.4.1.17409.2.8.4.4.1.4';

const CDATA_EPON_NAME = '1.3.6.1.4.1.17409.2.3.4.1.1.2';
const CDATA_EPON_STATUS = '1.3.6.1.4.1.17409.2.3.4.1.1.8';
const CDATA_EPON_SN = '1.3.6.1.4.1.17409.2.3.4.1.1.28';
const CDATA_EPON_RX = '1.3.6.1.4.1.17409.2.3.4.2.1.4';

const HW_BOARD_NAME = '1.3.6.1.4.1.2011.6.3.3.2.1.3';
const HW_BOARD_ROLE = '1.3.6.1.4.1.2011.6.3.3.2.1.6';
const HW_BOARD_OPER = '1.3.6.1.4.1.2011.6.3.3.2.1.8';
const HW_PON_LASER = '1.3.6.1.4.1.2011.6.128.1.1.2.21.1.9';
const HW_PON_STATUS = '1.3.6.1.4.1.2011.6.128.1.1.2.21.1.10';
const HW_PON_MODULE = '1.3.6.1.4.1.2011.6.128.1.1.2.21.1.13';
const HW_PON_TX = '1.3.6.1.4.1.2011.6.128.1.1.2.23.1.4';

const HW_SN = '1.3.6.1.4.1.2011.6.128.1.1.2.43.1.3';
const HW_NAME = '1.3.6.1.4.1.2011.6.128.1.1.2.43.1.9';
const HW_RUN = '1.3.6.1.4.1.2011.6.128.1.1.2.46.1.15';
const HW_RX = '1.3.6.1.4.1.2011.6.128.1.1.2.51.1.4';

const HIOSO_NAME = '1.3.6.1.4.1.25355.3.2.6.3.2.1.37.1';
const HIOSO_MAC = '1.3.6.1.4.1.25355.3.2.6.3.2.1.11.1';
const HIOSO_RX = '1.3.6.1.4.1.25355.3.2.6.14.2.1.8.1';
const HIOSO_LINK = '1.3.6.1.4.1.25355.3.2.6.3.2.1.39.1';

export type OltPollTarget = {
  ip_address: string;
  ssh_port: number;
  vendor: string;
  model: string;
  snmp_community: string | null;
  snmp_port: number;
  snmp_version: SnmpVersion;
  pon_standard: 'gpon' | 'epon';
};

export type PollSnapshot = {
  reachable: boolean;
  snmpOk: boolean;
  driver: string;
  sysName: string;
  error: string | null;
  /** null = nao mexer no inventario nem nos alarmes de ONU/porta. */
  onus: CollectedOnu[] | null;
  ports: CollectedPort[] | null;
  /** null = nao mexer nas placas. */
  boards: CollectedBoard[] | null;
};

const INVENTORY_VENDORS = new Set(['zte', 'cdata', 'hioso', 'huawei']);

export async function collectOlt(target: OltPollTarget): Promise<PollSnapshot> {
  const vendor = target.vendor || 'huawei';
  const tcpOk = await tcpReachable(target.ip_address, Number(target.ssh_port) || 23);
  const community = String(target.snmp_community || '').trim();
  if (!community) {
    return {
      reachable: tcpOk,
      snmpOk: false,
      driver: vendor,
      sysName: '',
      error: tcpOk
        ? 'Comunidade SNMP vazia. A OLT responde na porta de gerencia, mas o inventario de ONU nao foi lido.'
        : 'OLT sem resposta na porta de gerencia e sem comunidade SNMP.',
      onus: null,
      ports: null,
      boards: null,
    };
  }

  const client = new SnmpClient(
    target.ip_address,
    Number(target.snmp_port) || 161,
    community,
    target.snmp_version === '1' ? '1' : '2c',
  );
  try {
    const uptime = await client.get(SYS_UPTIME);
    if (!uptime) {
      return {
        reachable: tcpOk,
        snmpOk: false,
        driver: vendor,
        sysName: '',
        error: tcpOk
          ? 'A porta de gerencia respondeu, mas o SNMP nao devolveu sysUpTime.'
          : 'SNMP sem resposta e porta de gerencia fechada.',
        onus: null,
        ports: null,
        boards: null,
      };
    }
    const sysName = (await client.get(SYS_NAME)) || '';
    const sysDescr = (await client.get(SYS_DESCR)) || '';
    const sysObject = (await client.get(SYS_OBJECT)) || '';
    if (!INVENTORY_VENDORS.has(vendor)) {
      return {
        reachable: true,
        snmpOk: true,
        driver: vendor,
        sysName,
        error: null,
        onus: null,
        ports: null,
        boards: null,
      };
    }
    const onus = await collectOnus(client, vendor, target, sysDescr, sysObject);
    let ports: CollectedPort[] | null = [];
    let boards: CollectedBoard[] | null = null;
    if (vendor === 'huawei') {
      try {
        boards = await collectHuaweiBoards(client);
        ports = await collectHuaweiPons(client);
      } catch {
        boards = null;
        ports = null;
      }
    } else {
      ports = await collectPorts(client);
    }
    return {
      reachable: true,
      snmpOk: true,
      driver: vendor === 'zte' && isC600(sysDescr, sysObject, target.model) ? 'zte-c600' : vendor,
      sysName,
      error: null,
      onus,
      ports,
      boards,
    };
  } catch {
    const snmpDown = tcpOk
      ? 'A porta de gerencia respondeu, mas o SNMP nao respondeu.'
      : 'SNMP sem resposta e porta de gerencia fechada.';
    return {
      reachable: tcpOk,
      snmpOk: false,
      driver: vendor,
      sysName: '',
      error: tcpOk && !INVENTORY_VENDORS.has(vendor) ? null : snmpDown,
      onus: null,
      ports: null,
      boards: null,
    };
  } finally {
    client.close();
  }
}

async function collectPorts(client: SnmpClient): Promise<CollectedPort[]> {
  const names = await client.walk(IF_NAME);
  const descriptions = await client.walk(IF_DESCR);
  const status = await client.walk(IF_OPER);
  const ports: CollectedPort[] = [];
  const seen = new Set<string>();
  const labels = new Map<string, string>();
  for (const [index, value] of descriptions) labels.set(index, value);
  for (const [index, value] of names) {
    if (!labels.get(index)) labels.set(index, value);
  }
  for (const [index, label] of labels) {
    const parsed = parsePonLabel(label) || parsePonLabel(names.get(index) || '');
    if (!parsed) continue;
    const key = `${parsed.slot}/${parsed.port}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const code = intFromSnmp(status.get(index));
    ports.push({
      slot: parsed.slot,
      port: parsed.port,
      oper: code === 1 ? 'up' : code === 2 ? 'down' : 'unknown',
    });
  }
  return ports;
}

async function collectOnus(
  client: SnmpClient,
  vendor: string,
  target: OltPollTarget,
  sysDescr: string,
  sysObject: string,
): Promise<CollectedOnu[]> {
  if (vendor === 'zte') {
    return isC600(sysDescr, sysObject, target.model)
      ? collectZteC600(client)
      : collectZteC300(client);
  }
  if (vendor === 'huawei') return collectHuawei(client);
  if (vendor === 'hioso') return collectHioso(client);
  if (target.pon_standard === 'epon') return collectCdataEpon(client);
  return collectCdataGpon(client);
}

function twoPart(index: string): [string, string] | null {
  const parts = index.split('.');
  if (parts.length < 2) return null;
  return [parts[0], parts[1]];
}

function decodeIfIndex(ifIndex: number): { slot: number; port: number } {
  return { slot: (ifIndex >> 16) & 0xff, port: (ifIndex >> 8) & 0xff };
}

function decodeIfIndexC600(ifIndex: number): { slot: number; port: number } {
  return { slot: (ifIndex >> 8) & 0xff, port: ifIndex & 0xff };
}

async function optionalWalk(client: SnmpClient, oid: string): Promise<Map<string, string>> {
  try {
    return await client.walk(oid);
  } catch {
    return new Map();
  }
}

async function collectHuaweiBoards(client: SnmpClient): Promise<CollectedBoard[]> {
  const names = await client.walk(HW_BOARD_NAME);
  if (!names.size) return [];
  const roles = await optionalWalk(client, HW_BOARD_ROLE);
  const status = await client.walk(HW_BOARD_OPER);
  const boards: CollectedBoard[] = [];
  for (const [index, rawName] of names) {
    const parts = index.split('.');
    if (parts.length < 2) continue;
    const name = String(rawName || '').replace(/_\d+_\d+$/, '').trim();
    boards.push({
      frame: Number(parts[0]),
      slot: Number(parts[1]),
      name: name || String(rawName || ''),
      role: huaweiBoardRole(intFromSnmp(roles.get(index))),
      oper: huaweiBoardOper(intFromSnmp(status.get(index))),
    });
  }
  return boards;
}

async function collectHuaweiPons(client: SnmpClient): Promise<CollectedPort[]> {
  const status = await client.walk(HW_PON_STATUS);
  const tx = await client.walk(HW_PON_TX);
  if (!status.size && !tx.size) return [];
  const lasers = await optionalWalk(client, HW_PON_LASER);
  const modules = await optionalWalk(client, HW_PON_MODULE);
  const indexes = new Set<string>([...status.keys(), ...tx.keys()]);
  const ports: CollectedPort[] = [];
  for (const index of indexes) {
    const position = huaweiGponPosition(Number(index));
    const linkCode = intFromSnmp(status.get(index));
    const moduleCode = intFromSnmp(modules.get(index));
    const laserCode = intFromSnmp(lasers.get(index));
    const txDbm = huaweiTxDbm(intFromSnmp(tx.get(index)));
    const link = linkCode === 1 ? 'up' : linkCode === 2 ? 'down' : 'unknown';
    const opticsDown = moduleCode === 2 || laserCode === 2 || txDbm == null;
    ports.push({
      slot: position.slot,
      port: position.port,
      link,
      txDbm,
      oper: opticsDown ? 'down' : 'up',
    });
  }
  return ports;
}

async function collectHuawei(client: SnmpClient): Promise<CollectedOnu[]> {
  const serials = await client.walk(HW_SN);
  if (!serials.size) return [];
  const runs = await client.walk(HW_RUN);
  if (!runs.size) return [];
  const names = await optionalWalk(client, HW_NAME);
  const rx = await optionalWalk(client, HW_RX);
  const onus: CollectedOnu[] = [];
  for (const [index, serialRaw] of serials) {
    const pair = twoPart(index);
    if (!pair) continue;
    const position = huaweiGponPosition(Number(pair[0]));
    const runState = huaweiRunState(intFromSnmp(runs.get(index)));
    onus.push({
      slot: position.slot,
      port: position.port,
      onuId: Number(pair[1]),
      serial: decodeZteSerial(serialRaw),
      name: names.get(index) || '',
      runState,
      rxDbm: centiRxDbm(intFromSnmp(rx.get(index))),
      downCause: '',
    });
  }
  return onus;
}

async function collectZteC300(client: SnmpClient): Promise<CollectedOnu[]> {
  const types = await client.walk(ZTE_TYPE);
  if (!types.size) return [];
  const names = await optionalWalk(client, ZTE_NAME);
  const serials = await optionalWalk(client, ZTE_SN);
  const phases = await client.walk(ZTE_PHASE);
  const causes = await optionalWalk(client, ZTE_DOWN);
  const rx = await optionalWalk(client, ZTE_RX);
  const rxByOnu = firstRx(rx);
  const onus: CollectedOnu[] = [];
  for (const [index, typeName] of types) {
    const pair = twoPart(index);
    if (!pair) continue;
    const ifIndex = Number(pair[0]);
    const onuId = Number(pair[1]);
    const position = decodeIfIndex(ifIndex);
    const phase = intFromSnmp(phases.get(index));
    const runState = zteC300RunState(phase);
    const causeCode = intFromSnmp(causes.get(index));
    onus.push({
      slot: position.slot,
      port: position.port,
      onuId,
      serial: decodeZteSerial(serials.get(index)),
      name: names.get(index) || typeName || '',
      runState,
      rxDbm: zteRxDbm(intFromSnmp(rxByOnu.get(`${pair[0]}.${pair[1]}`))),
      downCause: zteDownCause(causeCode),
    });
  }
  return onus;
}

async function collectZteC600(client: SnmpClient): Promise<CollectedOnu[]> {
  const types = await client.walk(C600_TYPE);
  if (!types.size) return [];
  const names = await optionalWalk(client, C600_NAME);
  const serials = await optionalWalk(client, C600_SN);
  const phases = await optionalWalk(client, C600_PHASE);
  const rx = await optionalWalk(client, C600_RX);
  const rxByOnu = firstRx(rx);
  const onus: CollectedOnu[] = [];
  for (const [index, typeName] of types) {
    const pair = twoPart(index);
    if (!pair) continue;
    const position = decodeIfIndexC600(Number(pair[0]));
    const phase = intFromSnmp(phases.get(index));
    const runState = zteC600RunState(phase);
    onus.push({
      slot: position.slot,
      port: position.port,
      onuId: Number(pair[1]),
      serial: decodeZteSerial(serials.get(index)),
      name: names.get(index) || typeName || '',
      runState,
      rxDbm: zteRxDbm(intFromSnmp(rxByOnu.get(`${pair[0]}.${pair[1]}`))),
      downCause: runState === 'los' ? 'LOS' : runState === 'power_off' ? 'DyingGasp' : '',
    });
  }
  return onus;
}

function firstRx(rows: Map<string, string>): Map<string, string> {
  const picked = new Map<string, string>();
  for (const [index, value] of rows) {
    const parts = index.split('.');
    if (parts.length < 2) continue;
    const key = `${parts[0]}.${parts[1]}`;
    const onuPort = parts.length >= 3 ? Number(parts[2]) : 1;
    if (picked.has(key) && onuPort !== 1) continue;
    picked.set(key, value);
  }
  return picked;
}

function zteDownCause(code: number | null): string {
  if (code == null) return '';
  if (code === 1 || code === 2) return 'LOS';
  if (code === 9) return 'DyingGasp';
  return '';
}

async function collectCdataGpon(client: SnmpClient): Promise<CollectedOnu[]> {
  const names = await client.walk(CDATA_GPON_NAME);
  if (!names.size) return [];
  const serials = await optionalWalk(client, CDATA_GPON_SN);
  const oper = await optionalWalk(client, CDATA_GPON_OPER);
  const causes = await optionalWalk(client, CDATA_GPON_CAUSE);
  const rx = await optionalWalk(client, CDATA_GPON_RX);
  const rxByIndex = new Map<string, number | null>();
  for (const [index, value] of rx) {
    const onuIndex = index.split('.')[0];
    if (rxByIndex.has(onuIndex)) continue;
    rxByIndex.set(onuIndex, centiRxDbm(intFromSnmp(value), true));
  }
  const onus: CollectedOnu[] = [];
  for (const [index, name] of names) {
    const parsed = parseGponOnuName(name);
    if (!parsed) continue;
    const online = intFromSnmp(oper.get(index)) === 1;
    const cause = causes.get(index) || '';
    onus.push({
      slot: parsed.slot,
      port: parsed.port,
      onuId: parsed.onuId,
      serial: decodeCdataSerial(serials.get(index)),
      name: parsed.label || name,
      runState: cdataDownState(online, cause),
      rxDbm: rxByIndex.get(index) ?? null,
      downCause: cause === '--' ? '' : cause,
    });
  }
  return onus;
}

async function collectCdataEpon(client: SnmpClient): Promise<CollectedOnu[]> {
  const names = await client.walk(CDATA_EPON_NAME);
  if (!names.size) return [];
  const status = await optionalWalk(client, CDATA_EPON_STATUS);
  const serials = await optionalWalk(client, CDATA_EPON_SN);
  const rx = await optionalWalk(client, CDATA_EPON_RX);
  const rxByIndex = new Map<string, number | null>();
  for (const [index, value] of rx) {
    const deviceIndex = index.split('.')[0];
    if (rxByIndex.has(deviceIndex)) continue;
    rxByIndex.set(deviceIndex, centiRxDbm(intFromSnmp(value), false));
  }
  const onus: CollectedOnu[] = [];
  for (const [index, name] of names) {
    const deviceIndex = Number(index.split('.')[0]);
    const parsed = parseEponOnuName(name) || {
      ...eponIndexPosition(deviceIndex),
      label: '',
    };
    const online = intFromSnmp(status.get(index)) === 1;
    onus.push({
      slot: parsed.slot,
      port: parsed.port,
      onuId: parsed.onuId,
      serial: decodeCdataSerial(serials.get(index)),
      name: parsed.label || name,
      runState: online ? 'online' : 'offline',
      rxDbm: rxByIndex.get(String(deviceIndex)) ?? null,
      downCause: '',
    });
  }
  return onus;
}

async function collectHioso(client: SnmpClient): Promise<CollectedOnu[]> {
  const names = await client.walk(HIOSO_NAME);
  if (!names.size) return [];
  const macs = await optionalWalk(client, HIOSO_MAC);
  const links = await optionalWalk(client, HIOSO_LINK);
  const rx = await optionalWalk(client, HIOSO_RX);
  const onus: CollectedOnu[] = [];
  for (const [index, name] of names) {
    const parts = index.split('.');
    if (parts.length < 2) continue;
    const mac = String(macs.get(index) || '').trim();
    if (!mac || mac === '00:00:00:00:00:00') continue;
    const link = intFromSnmp(links.get(index));
    onus.push({
      slot: 1,
      port: Number(parts[parts.length - 2]),
      onuId: Number(parts[parts.length - 1]),
      serial: mac.toUpperCase(),
      name: name || '',
      runState: link === 1 ? 'online' : link === 2 ? 'offline' : 'unknown',
      rxDbm: hiosoRxDbm(rx.get(index)),
      downCause: '',
    });
  }
  return onus;
}
