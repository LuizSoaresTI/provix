/**
 * Montagem de atributos VSA Huawei para radreply.
 * Nomes confirmados em /usr/share/freeradius/dictionary.huawei (VM FreeRADIUS):
 *   ATTRIBUTE Huawei-Input-Average-Rate   2 integer  (upload: cliente -> rede)
 *   ATTRIBUTE Huawei-Output-Average-Rate  5 integer  (download: rede -> cliente)
 */

export const RADIUS_SUSPENDED_PROFILE_MBPS = { download: 1, upload: 1 };

/** Pool de IP de bloqueio na NE20 (homolog: 10.24.0.0/22). */
export const RADIUS_BLOCKED_POOL = 'bloqueio';

export const HUAWEI_INPUT_AVERAGE_RATE = 'Huawei-Input-Average-Rate';
export const HUAWEI_OUTPUT_AVERAGE_RATE = 'Huawei-Output-Average-Rate';
/** RFC padrao — NE20 Huawei ignora para selecao de pool BAS. */
export const FRAMED_POOL = 'Framed-Pool';
/**
 * VSA Huawei (dictionary.huawei attr 88) — e este que a NE20 usa para
 * escolher o ip pool local (ex.: bloqueio -> 10.24.0.0/22).
 * Mantido como fallback se a alocacao de Framed-IP-Address falhar.
 */
export const HUAWEI_FRAMED_POOL = 'Huawei-Framed-Pool';
/** RFC 2865 attr 8 — atribuicao direta de IPv4 (padrao SGP na suspensao). */
export const FRAMED_IP_ADDRESS = 'Framed-IP-Address';
/** Faixa default de bloqueio quando o NAS nao tem radius_bloqueio_cidr. */
export const DEFAULT_BLOCKED_CIDR = '10.24.0.0/22';
/**
 * Janela para tratar radacct como sessao ativa (Disconnect / sessao atual).
 * 3 horas — nao 15 minutos. No carlos-net uma sessao genuina ficou ~2h30
 * sem Interim-Update e ainda podia estar viva na NE20; 15 min geraria falso
 * positivo e o Disconnect da sessao real seria ignorado. O objetivo e so
 * descartar fantasmas de dias parados (ex.: bflink 17/08, Accounting-Stop
 * ausente). COALESCE: NAS sem Interim-Update cai no acctstarttime, para nao
 * zerar sessao recem-aberta so porque acctupdatetime e NULL.
 */
export const RADIUS_ACTIVE_SESSION_MAX_STALE_HOURS = 3;
export const RADIUS_ACCT_NOT_STALE_SQL =
  `COALESCE(acctupdatetime, acctstarttime) > DATE_SUB(NOW(), INTERVAL ${RADIUS_ACTIVE_SESSION_MAX_STALE_HOURS} HOUR)`;

export type HuaweiBandwidthAttribute = {
  attribute: string;
  op: string;
  value: string;
};

/** Converte Mbps para bps (inteiro). */
export function mbpsToBps(mbps: number): number {
  const n = Number(mbps);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 1_000_000);
}

/**
 * Atributos radreply de banda Huawei.
 * Input = upload do cliente; Output = download do cliente (convencao Huawei).
 */
export function buildHuaweiBandwidthAttributes(
  downloadMbps: number,
  uploadMbps: number,
): HuaweiBandwidthAttribute[] {
  return [
    {
      attribute: HUAWEI_INPUT_AVERAGE_RATE,
      op: '=',
      value: String(mbpsToBps(uploadMbps)),
    },
    {
      attribute: HUAWEI_OUTPUT_AVERAGE_RATE,
      op: '=',
      value: String(mbpsToBps(downloadMbps)),
    },
  ];
}

/**
 * Username RADIUS = login PPPoE puro.
 * Isolamento multi-tenant e pelo container FreeRADIUS dedicado + provider_slug nas queries;
 * o sufixo @{slug}.provix nao e mais necessario.
 * providerSlug permanece na assinatura para nao quebrar call sites.
 */
export function buildRadiusUsername(pppoeUsername: string, providerSlug: string): string {
  void providerSlug;
  return String(pppoeUsername || '').trim();
}

/**
 * Formata NAS-Port-Id para exibicao: "Port ID: {slot}/{port} vlanid {vlanid} pppoe {radacctid}".
 *
 * Formatos suportados:
 * - Huawei key=value: `slot=0;subslot=3;port=0;vlanid=2100;`
 * - Redback-simple (NE20): `0/0 vlanid 1020 pppoe 62615`
 *
 * Se o formato nao for reconhecido, devolve o valor bruto (nunca "0/? vlanid ?").
 */
export function formatHuaweiPortId(
  nasportid: string | null | undefined,
  radacctid: number | string,
): string | null {
  if (!nasportid?.trim()) return null;

  // Aceita valor limpo ou residual MIME (=3D / =3B) de sessoes antigas
  const normalized = nasportid
    .replace(/=3[Dd]/g, '=')
    .replace(/=3[Bb]/g, ';')
    .trim();

  // Huawei: slot=0;subslot=3;port=0;vlanid=2100;
  if (normalized.includes('=')) {
    const params: Record<string, string> = {};
    for (const pair of normalized.split(';')) {
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const key = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (key && value) params[key] = value;
    }
    if (params.port != null || params.vlanid != null || params.slot != null) {
      const slot = params.slot ?? '0';
      const port = params.port ?? '?';
      const vlanid = params.vlanid ?? '?';
      return `Port ID: ${slot}/${port} vlanid ${vlanid} pppoe ${radacctid}`;
    }
  }

  // Redback-simple (radius-server format-attribute nas-port-id vendor redback-simple)
  const redback = normalized.match(
    /^(\d+)\s*\/\s*(\d+)\s+vlanid\s+(\d+)(?:\s+pppoe\s+\d+)?/i,
  );
  if (redback) {
    const [, slot, port, vlanid] = redback;
    return `Port ID: ${slot}/${port} vlanid ${vlanid} pppoe ${radacctid}`;
  }

  return normalized;
}

