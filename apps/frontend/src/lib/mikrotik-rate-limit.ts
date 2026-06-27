/** Formato do rate-limit PPP no Mikrotik: upload/download (ex: 300M/550M). */
export function buildMikrotikRateLimitPreview(downloadMbps: number, uploadMbps: number): string {
  const down = Number.isFinite(downloadMbps) && downloadMbps >= 0 ? downloadMbps : 0;
  const up = Number.isFinite(uploadMbps) && uploadMbps >= 0 ? uploadMbps : 0;
  return `${up}M/${down}M`;
}
