/**
 * Decodificacao de estado e de sinal RX.
 * OIDs e as tabelas de fase ZTE, C-Data e HiOSO foram conferidas no equipamento
 * pelo KusumaVision NMS (MIT), PT Berkah Media Kusuma Vision:
 * https://github.com/Masamune21-dev/KusumaVisionNMS
 * As tabelas GPON Huawei (serial, nome, run status e RX) foram lidas numa MA5800
 * em producao: run status 1 online e 2 offline; RX em centesimos de dBm.
 */

export type OnuRunState = 'online' | 'los' | 'power_off' | 'offline' | 'unknown';

export type CollectedOnu = {
  slot: number;
  port: number;
  onuId: number;
  serial: string;
  name: string;
  runState: OnuRunState;
  rxDbm: number | null;
  downCause: string;
};

export type CollectedPort = {
  slot: number;
  port: number;
  oper: 'up' | 'down' | 'unknown';
  /** up = PON com link. down = sem ONU, com o GBIC ainda podendo transmitir. */
  link?: 'up' | 'down' | 'unknown';
  /** Potencia de saida do transceiver da PON, em dBm. */
  txDbm?: number | null;
};

export type CollectedBoard = {
  frame: number;
  slot: number;
  name: string;
  role: 'principal' | 'reserva' | 'servico';
  oper: 'online' | 'fault' | 'offline' | 'other';
};

export function intFromSnmp(value: string | undefined | null): number | null {
  if (value == null || value === '') return null;
  const match = String(value).match(/-?\d+/);
  if (!match) return null;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

export function zteC300RunState(phase: number | null): OnuRunState {
  if (phase === 3) return 'online';
  if (phase === 1) return 'los';
  if (phase === 4) return 'power_off';
  if (phase === 6) return 'offline';
  return 'unknown';
}

/** hwGponDeviceOntControlRunStatus na MA5800: 1 online, 2 offline. */
export function huaweiRunState(code: number | null): OnuRunState {
  if (code === 1) return 'online';
  if (code === 2) return 'offline';
  return 'unknown';
}

/** Indice de porta GPON Huawei. Conferido: 0xFA002000 = frame 0, slot 1, porta 0. */
export function huaweiGponPosition(index: number): { frame: number; slot: number; port: number } {
  return {
    frame: (index >> 19) & 0x3f,
    slot: (index >> 13) & 0x3f,
    port: (index >> 8) & 0x1f,
  };
}

/** hwSlotOperStatus: 2 normal. Lido na MA5800 com as placas em normal(2). */
export function huaweiBoardOper(code: number | null): CollectedBoard['oper'] {
  if (code === 2) return 'online';
  if (code === 3 || code === 8 || code === 9) return 'fault';
  if (code === 4 || code === 7 || code === 11 || (code != null && code >= 13 && code <= 20)) return 'offline';
  return 'other';
}

/** hwSlotWorkMode: 1 principal, 2 reserva, 255 placa de servico. */
export function huaweiBoardRole(code: number | null): CollectedBoard['role'] {
  if (code === 1) return 'principal';
  if (code === 2) return 'reserva';
  return 'servico';
}

/** hwGponOltOpticsDdmInfoTxPower em 0,01 dBm. 703 = 7,03 dBm na Campestre. */
export function huaweiTxDbm(raw: number | null): number | null {
  if (raw == null || raw === 2147483647 || raw <= -100000) return null;
  const dbm = Math.round(raw) / 100;
  if (dbm < -5 || dbm > 12) return null;
  return Math.round(dbm * 100) / 100;
}

export function zteC600RunState(phase: number | null): OnuRunState {
  if (phase === 4) return 'online';
  if (phase === 2) return 'los';
  if (phase === 5) return 'power_off';
  if (phase === 7) return 'offline';
  return 'unknown';
}

/** ZTE C300/C320/C600: raw SNMP da tabela de RX para dBm. */
export function zteRxDbm(raw: number | null): number | null {
  if (raw == null) return null;
  if (raw <= -80000 || raw >= 2147480000 || raw === -32768 || raw === 65535) return null;
  let dbm: number | null = null;
  if (raw >= -50000 && raw <= -3000) dbm = raw / 1000;
  else if (raw >= -500 && raw <= -5) dbm = raw / 10;
  else if (raw > 0 && raw <= 65534) {
    const signed = raw > 32767 ? raw - 65536 : raw;
    dbm = signed * 0.002 - 30;
    if (dbm < -45 || dbm > 0) return null;
  }
  if (dbm == null || dbm < -60 || dbm > 5) return null;
  return Math.round(dbm * 100) / 100;
}

export function centiRxDbm(raw: number | null, dropNonNegative = false): number | null {
  if (raw == null) return null;
  if (dropNonNegative && raw >= -1) return null;
  if (!dropNonNegative && raw === 0) return null;
  const dbm = Math.round((raw / 100) * 100) / 100;
  if (dbm < -60 || dbm > 5) return null;
  return dbm;
}

export function hiosoRxDbm(raw: string | undefined): number | null {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean || clean === 'na' || clean === 'n/a') return null;
  const dbm = Number(clean);
  if (!Number.isFinite(dbm) || dbm === 0 || dbm < -60 || dbm > 5) return null;
  return Math.round(dbm * 100) / 100;
}

export function decodeZteSerial(raw: string | undefined): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  const parts = text.split(/\s+/);
  if (parts.length === 8 && parts.every((part) => /^[0-9a-f]{2}$/i.test(part))) {
    const bytes = Buffer.from(parts.map((part) => Number.parseInt(part, 16)));
    const vendor = bytes.subarray(0, 4).toString('ascii');
    if (/^[A-Za-z0-9]{4}$/.test(vendor)) {
      return (vendor + bytes.subarray(4).toString('hex')).toUpperCase();
    }
  }
  if (/^[A-Za-z0-9]{4}[0-9A-Fa-f]{8}$/.test(text)) return text.toUpperCase();
  return text.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function decodeCdataSerial(raw: string | undefined): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  if (/^[A-Za-z0-9]{4}[0-9A-Fa-f]{8}$/.test(text)) return text.toUpperCase();
  const hex = text.split(/\s+/);
  if (hex.length === 8 && hex.every((part) => /^[0-9a-f]{2}$/i.test(part))) {
    const bytes = Buffer.from(hex.map((part) => Number.parseInt(part, 16)));
    const vendor = bytes.subarray(0, 4).toString('ascii');
    if (/^[A-Za-z0-9]{4}$/.test(vendor)) {
      return (vendor + bytes.subarray(4).toString('hex')).toUpperCase();
    }
  }
  if (text.length === 8) {
    const vendor = text.slice(0, 4);
    if (/^[A-Za-z0-9]{4}$/.test(vendor)) {
      return (vendor + Buffer.from(text.slice(4), 'binary').toString('hex')).toUpperCase();
    }
  }
  return text.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function parseGponOnuName(name: string | undefined): {
  slot: number;
  port: number;
  onuId: number;
  label: string;
} | null {
  const match = String(name || '').match(/gpon\s+\d+\/(\d+)\/(\d+)\s+onu\s+(\d+)\s*(.*)$/i);
  if (!match) return null;
  return {
    slot: Number(match[1]),
    port: Number(match[2]),
    onuId: Number(match[3]),
    label: match[4].trim(),
  };
}

export function parseEponOnuName(name: string | undefined): {
  slot: number;
  port: number;
  onuId: number;
  label: string;
} | null {
  const match = String(name || '').match(/epon\s+0\/(\d+)\/(\d+)\s+onu\s+(\d+)\s*(.*)$/i);
  if (!match) return null;
  return {
    slot: Number(match[1]),
    port: Number(match[2]),
    onuId: Number(match[3]),
    label: match[4].trim(),
  };
}

export function eponIndexPosition(deviceIndex: number): { slot: number; port: number; onuId: number } {
  const slot = (deviceIndex >> 24) & 0xff;
  const encodedPort = (deviceIndex >> 8) & 0xff;
  return {
    slot,
    port: Math.floor(encodedPort / 0x10) + 1,
    onuId: deviceIndex & 0xff,
  };
}

export function cdataDownState(online: boolean, cause: string): OnuRunState {
  if (online) return 'online';
  const text = cause.toLowerCase();
  if (text.includes('dying')) return 'power_off';
  if (text.includes('los')) return 'los';
  return 'offline';
}

export function parsePonLabel(label: string): { slot: number; port: number } | null {
  if (!/gpon|epon/i.test(label)) return null;
  const match = label.match(/(\d+)\/(\d+)\/(\d+)/);
  if (!match) return null;
  return { slot: Number(match[2]), port: Number(match[3]) };
}

export function isC600(sysDescr: string, sysObjectId: string, model: string): boolean {
  const text = `${sysDescr} ${sysObjectId} ${model}`.toLowerCase();
  return text.includes('c600') || text.includes('3902.1082.1001.600');
}
