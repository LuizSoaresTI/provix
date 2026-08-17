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
export const FRAMED_POOL = 'Framed-Pool';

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
 * Formata NAS-Port-Id Huawei (slot=X;subslot=Y;port=Z;vlanid=W;...)
 * para exibicao: "Port ID: {slot}/{port} vlanid {vlanid} pppoe {radacctid}"
 */
export function formatHuaweiPortId(
  nasportid: string | null | undefined,
  radacctid: number | string,
): string | null {
  if (!nasportid?.trim()) return null;

  // Aceita valor limpo ou residual MIME (=3D / =3B) de sessoes antigas
  const normalized = nasportid
    .replace(/=3[Dd]/g, '=')
    .replace(/=3[Bb]/g, ';');

  const params: Record<string, string> = {};
  for (const pair of normalized.split(';')) {
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const key = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (key && value) params[key] = value;
  }

  const slot = params.slot ?? '0';
  const port = params.port ?? '?';
  const vlanid = params.vlanid ?? '?';
  return `Port ID: ${slot}/${port} vlanid ${vlanid} pppoe ${radacctid}`;
}

