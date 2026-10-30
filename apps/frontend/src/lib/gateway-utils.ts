export type GatewayFlags = {
  internal: boolean;
  efi: boolean;
  asaas: boolean;
  sicoob: boolean;
  lytex?: boolean;
  sicredi?: boolean;
};

export type ConfiguredGateway = { value: string; label?: string; sandbox?: number };

/** GET /isp/gateways/configured devolve `{ gateways, accounts_by_type }` (array legado ainda e aceito). */
export function parseConfiguredGateways(data: unknown): ConfiguredGateway[] {
  if (Array.isArray(data)) {
    return data.filter(
      (g): g is ConfiguredGateway =>
        !!g && typeof g === 'object' && typeof (g as ConfiguredGateway).value === 'string',
    );
  }
  if (data && typeof data === 'object' && Array.isArray((data as { gateways?: unknown }).gateways)) {
    return ((data as { gateways: unknown[] }).gateways).filter(
      (g): g is ConfiguredGateway =>
        !!g && typeof g === 'object' && typeof (g as ConfiguredGateway).value === 'string',
    );
  }
  return [];
}

export type ContractGatewaySource = {
  id?: string | number;
  gateway?: string | null;
};

/**
 * Prioridade: gateway do contrato (ou hint) > flags do provedor > sicoob.
 * Mesma logica usada na aba financeira do cliente e no modal de cobranca manual.
 */
export function pickGatewayForContract(
  contractId: string | number | null | undefined,
  contracts: ContractGatewaySource[],
  flags: GatewayFlags,
  contractGatewayHint?: string | null,
): string {
  const contract = contractId
    ? contracts.find((c) => String(c.id) === String(contractId))
    : contracts[0];
  const gw = contract?.gateway || contractGatewayHint;

  if (
    gw === 'sicoob' ||
    gw === 'efi' ||
    gw === 'asaas' ||
    gw === 'internal' ||
    gw === 'lytex' ||
    gw === 'sicredi'
  ) {
    return gw;
  }

  if (flags.sicoob) return 'sicoob';
  if (flags.efi) return 'efi';
  if (flags.asaas) return 'asaas';
  if (flags.lytex) return 'lytex';
  if (flags.internal) return 'internal';
  if (flags.sicredi) return 'sicredi';
  return 'sicoob';
}
