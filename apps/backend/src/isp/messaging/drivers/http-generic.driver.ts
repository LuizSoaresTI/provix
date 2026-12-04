import { Injectable, Logger } from '@nestjs/common';
import {
  MessagingDriver,
  MessagingSendParams,
  MessagingSendResult,
} from './messaging-driver.interface';

const TIMEOUT_MS = 10000;
const RESPONSE_MAX_CHARS = 2000;

/**
 * Driver HTTP generico — equivalente ao "HTTP Generico" (sms_http) do SGP.
 * Os nomes dos campos enviados ao provedor vem da config (set_to/set_msg/set_contrato),
 * o que permite integrar qualquer gateway SMS que aceite um POST/GET simples.
 */
@Injectable()
export class HttpGenericDriver implements MessagingDriver {
  private readonly logger = new Logger(HttpGenericDriver.name);

  async send(
    config: Record<string, any>,
    params: MessagingSendParams,
  ): Promise<MessagingSendResult> {
    const url = String(config?.url ?? '').trim();
    if (!url) {
      return { success: false, providerResponse: 'Config sem url definida' };
    }

    const method = String(config?.method ?? 'POST')
      .trim()
      .toUpperCase();
    const setTo = String(config?.set_to ?? 'to').trim() || 'to';
    const setMsg = String(config?.set_msg ?? 'msg').trim() || 'msg';
    const setContrato = String(config?.set_contrato ?? '').trim();
    const setLink = String(config?.set_link ?? 'link').trim();
    const setPdf = String(config?.set_pdf ?? 'pdf').trim();
    const setInvoiceId = String(config?.set_invoice_id ?? 'invoice_id').trim();
    const setFileName = String(config?.set_file_name ?? 'fileName').trim();
    const setMimetype = String(config?.set_mimetype ?? 'mimetype').trim();
    const preservePipeInQuery = !!config?.preserve_pipe_in_query;

    const payload: Record<string, any> = {
      [setTo]: params.to,
      [setMsg]: params.message,
      ...(setContrato && params.contractId
        ? { [setContrato]: params.contractId }
        : {}),
      ...(setLink && params.link ? { [setLink]: params.link } : {}),
      ...(setPdf && params.pdf ? { [setPdf]: params.pdf } : {}),
      ...(setInvoiceId && params.invoiceId
        ? { [setInvoiceId]: params.invoiceId }
        : {}),
      ...(setFileName && params.fileName
        ? { [setFileName]: params.fileName }
        : {}),
      ...(setMimetype && params.mimetype
        ? { [setMimetype]: params.mimetype }
        : {}),
    };

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (config?.headers && typeof config.headers === 'object') {
      for (const [key, value] of Object.entries(
        config.headers as Record<string, any>,
      )) {
        if (value !== null && value !== undefined) {
          headers[key] = String(value);
        }
      }
    }

    let requestUrl = url;
    let body: string | undefined;
    if (method === 'GET' || method === 'HEAD') {
      const separator = url.includes('?') ? '&' : '?';
      let query = new URLSearchParams(
        Object.entries(payload).map(([key, value]) => [key, String(value)]),
      ).toString();
      if (preservePipeInQuery) {
        // Alguns provedores esperam o separador "|" literal no template.
        query = query.replace(/%7C/gi, '|');
      }
      requestUrl = `${url}${separator}${query}`;
    } else {
      body = JSON.stringify(payload);
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/json';
      }
    }

    // Lytex e Sicoob nao definem timeout; aqui o AbortController evita que um
    // provedor SMS lento segure o request (ou o cron de avisos) indefinidamente.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const response = await fetch(requestUrl, {
        method,
        headers,
        body,
        signal: controller.signal,
      });
      const raw = (await response.text()).slice(0, RESPONSE_MAX_CHARS);
      const providerResponse = `HTTP ${response.status} ${raw}`.trim();

      if (!response.ok) {
        this.logger.error(
          `Envio recusado pelo provedor (${method} ${url}): HTTP ${response.status}`,
        );
        return { success: false, providerResponse };
      }

      return { success: true, providerResponse };
    } catch (err: any) {
      const aborted = err?.name === 'AbortError';
      const providerResponse = aborted
        ? `Timeout de ${TIMEOUT_MS}ms ao chamar o provedor`
        : `Falha de rede: ${err?.message ?? 'erro desconhecido'}`;
      this.logger.error(`Envio falhou (${method} ${url}): ${providerResponse}`);
      return { success: false, providerResponse };
    } finally {
      clearTimeout(timer);
    }
  }
}
