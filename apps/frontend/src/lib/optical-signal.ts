/**
 * Regras de alerta de sinal optico — validas para qualquer vendor
 * (Huawei, Parks, ZTE, 2Flex) quando houver leitura Rx.
 *
 * ONT Rx: Rx optical power, a potencia que a ONU recebe.
 *   <= -25 dBm          → Sinal Alto (vermelho)
 *   > -25 e <= -23 dBm  → Sinal Alterado (amarelo)
 *   > -23 dBm           → normal (verde)
 *
 * OLT Rx ONT: OLT Rx ONT optical power, a potencia que a OLT recebe da ONU.
 * Diferenca |Rx - OLT Rx ONT| >= 4 dBm → Retorno alterado (amarelo)
 */

export type OpticalAlert = {
  label: string;
  className: string;
};

export const ONU_RX_SINAL_ALTO_DBM = -25;
export const ONU_RX_SINAL_ALTERADO_DBM = -23;
export const RX_RETURN_DELTA_DBM = 4;

export function onuRxAlert(db: number | null | undefined): OpticalAlert | null {
  if (db == null || Number.isNaN(Number(db))) return null;
  const value = Number(db);
  if (value <= ONU_RX_SINAL_ALTO_DBM) {
    return { label: 'Sinal Alto', className: 'text-red-500' };
  }
  if (value <= ONU_RX_SINAL_ALTERADO_DBM) {
    return { label: 'Sinal Alterado', className: 'text-yellow-400' };
  }
  return null;
}

export function onuRxValueClass(db: number | null | undefined): string {
  if (db == null || Number.isNaN(Number(db))) return 'text-gray-500';
  const alert = onuRxAlert(db);
  if (alert) return alert.className;
  return 'text-green-500';
}

export function rxReturnAlert(
  onuRx: number | null | undefined,
  oltRx: number | null | undefined,
): OpticalAlert | null {
  if (onuRx == null || oltRx == null) return null;
  const a = Number(onuRx);
  const b = Number(oltRx);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  const delta = Math.abs(a - b);
  if (delta >= RX_RETURN_DELTA_DBM) {
    return { label: 'Retorno alterado', className: 'text-yellow-400' };
  }
  return null;
}

export function oltRxValueClass(
  onuRx: number | null | undefined,
  oltRx: number | null | undefined,
): string {
  if (oltRx == null || Number.isNaN(Number(oltRx))) return 'text-gray-500';
  const alert = rxReturnAlert(onuRx, oltRx);
  if (alert) return alert.className;
  return 'text-green-500';
}
