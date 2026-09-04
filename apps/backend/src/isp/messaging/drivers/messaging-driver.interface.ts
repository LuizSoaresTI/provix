export interface MessagingSendParams {
  to: string;
  message: string;
  contractId?: number;
  invoiceId?: number;
  link?: string;
  pdf?: string;
  fileName?: string;
  mimetype?: string;
}

export interface MessagingSendResult {
  success: boolean;
  providerResponse: string;
}

export interface MessagingDriver {
  send(
    config: Record<string, any>,
    params: MessagingSendParams,
  ): Promise<MessagingSendResult>;
}
