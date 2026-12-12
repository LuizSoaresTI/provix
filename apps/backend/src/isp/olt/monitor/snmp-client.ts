import * as net from 'net';

// net-snmp nao publica tipos. A superficie usada aqui e a de session.get e session.subtree.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const snmp = require('net-snmp');

export type SnmpVersion = '1' | '2c';

type Varbind = { oid: string; value: Buffer | number | string | null };

type SnmpSession = {
  get(oids: string[], cb: (error: Error | null, varbinds: Varbind[]) => void): void;
  subtree(
    oid: string,
    maxRepetitions: number,
    feed: (varbinds: Varbind[]) => boolean | void,
    done: (error: Error | null) => void,
  ): void;
  close(): void;
};

function normalizeOid(oid: string): string {
  return String(oid || '').replace(/^\./, '');
}

export function formatSnmpValue(value: Buffer | number | string | null | undefined): string {
  if (value == null) return '';
  if (Buffer.isBuffer(value)) {
    const printable = value.every(
      (byte) => byte === 9 || byte === 10 || byte === 13 || (byte >= 32 && byte <= 126),
    );
    if (printable) {
      const text = value.toString('utf8');
      const cut = text.indexOf('\0');
      return (cut >= 0 ? text.slice(0, cut) : text).trim();
    }
    return [...value]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join(' ')
      .toUpperCase();
  }
  return String(value).trim();
}

export class SnmpClient {
  private readonly session: SnmpSession;

  constructor(host: string, port: number, community: string, version: SnmpVersion) {
    this.session = snmp.createSession(host, community, {
      port,
      version: version === '1' ? snmp.Version1 : snmp.Version2c,
      timeout: 6000,
      retries: 1,
    });
  }

  close() {
    try {
      this.session.close();
    } catch {
      /* sessao ja encerrada */
    }
  }

  get(oid: string): Promise<string | null> {
    const target = normalizeOid(oid);
    return new Promise((resolve, reject) => {
      this.session.get([target], (error, varbinds) => {
        if (error) {
          reject(error);
          return;
        }
        const row = varbinds?.[0];
        if (!row || snmp.isVarbindError(row)) {
          resolve(null);
          return;
        }
        resolve(formatSnmpValue(row.value));
      });
    });
  }

  /** Mapa do sufixo (index) para o valor, a partir da coluna OID. */
  walk(baseOid: string): Promise<Map<string, string>> {
    const base = normalizeOid(baseOid);
    const rows = new Map<string, string>();
    return new Promise((resolve, reject) => {
      this.session.subtree(
        base,
        10,
        (varbinds) => {
          for (const row of varbinds || []) {
            if (snmp.isVarbindError(row)) continue;
            const oid = normalizeOid(row.oid);
            if (!oid.startsWith(`${base}.`)) continue;
            rows.set(oid.slice(base.length + 1), formatSnmpValue(row.value));
          }
        },
        (error) => {
          if (error) reject(error);
          else resolve(rows);
        },
      );
    });
  }
}

function tcpReachableOnce(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const finish = (ok: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

export async function tcpReachable(host: string, port: number, timeoutMs = 4000): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await tcpReachableOnce(host, port, timeoutMs)) return true;
  }
  return false;
}
