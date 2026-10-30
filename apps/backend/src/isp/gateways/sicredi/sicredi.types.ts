import { HttpException } from '@nestjs/common';

export class SicrediNetworkError extends HttpException {
  constructor(message: string) {
    super(message, 503);
    this.name = 'SicrediNetworkError';
  }
}

export class SicrediApiError extends HttpException {
  constructor(
    public readonly bankStatus: number,
    public readonly bodySummary: string,
  ) {
    const status = bankStatus >= 400 && bankStatus <= 599 ? bankStatus : 502;
    super(`Sicredi recusou a operacao (${bankStatus}): ${bodySummary}`, status);
    this.name = 'SicrediApiError';
  }
}

export interface SicrediTokenCache {
  accessToken: string;
  accessExpiresAt: number;
  refreshToken: string;
  refreshExpiresAt: number;
}

export interface SicrediBoletoEmitido {
  nossoNumero: string;
  linhaDigitavel: string;
  codigoBarras: string | null;
  txid: string | null;
  qrCode: string | null;
  qrCodeImage: string | null;
  pdf: string | null;
  valor: string;
  recuperado: boolean;
}

export interface SicrediBoletoConsulta {
  situacao: string;
  liquidado: boolean;
  valorPago: number | null;
  dataPagamento: string | null;
  juros: number | null;
  multa: number | null;
  desconto: number | null;
  abatimento: number | null;
  txId: string | null;
  codigoQrCode: string | null;
  linhaDigitavel: string | null;
}

export interface SicrediBaixaResultado {
  statusComando: string | null;
  transactionId: string | null;
}

export interface SicrediContratoWebhook {
  id: string;
  url: string;
  urlStatus: string | null;
  contratoStatus: string | null;
}

export interface SicrediHttpResult {
  status: number;
  contentType: string;
  json: unknown;
  buffer: Buffer;
}
