import { Injectable } from '@nestjs/common';
import {
  MessagingDriver,
  MessagingSendParams,
  MessagingSendResult,
} from './messaging-driver.interface';
import { HttpGenericDriver } from './http-generic.driver';

/**
 * Chat RD-Nexus (Eryx).
 * GET na URL do provedor, com os nomes de campo fixos do chat:
 * numero (telefone), mensagem (modelo ja preenchido) e cliente (numero do contrato).
 * O link do boleto vai dentro de mensagem. O chat nao recebe arquivo PDF.
 */
@Injectable()
export class RdNexusDriver implements MessagingDriver {
  constructor(private readonly httpGenericDriver: HttpGenericDriver) {}

  async send(
    config: Record<string, any>,
    params: MessagingSendParams,
  ): Promise<MessagingSendResult> {
    const result = await this.httpGenericDriver.send(
      {
        url: config?.url,
        method: 'GET',
        set_to: 'numero',
        set_msg: 'mensagem',
        set_contrato: 'cliente',
        preserve_pipe_in_query: true,
        set_link: '',
        set_pdf: '',
        set_invoice_id: '',
        set_file_name: '',
        set_mimetype: '',
      },
      params,
    );

    // O Chat RD responde HTTP 200 mesmo quando recusa o modelo.
    // Sem isso o log fica "enviado" e o aviso do dia nao tenta de novo.
    if (result.success && /recusado/i.test(result.providerResponse || '')) {
      return { success: false, providerResponse: result.providerResponse };
    }

    return result;
  }
}
