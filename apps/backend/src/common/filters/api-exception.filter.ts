import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { messageForQueryFailure } from './user-facing-error';

function textFromUnknownMessage(message: unknown): string | null {
  if (typeof message === 'string' && message.trim()) return message.trim();
  if (Array.isArray(message)) {
    const text = message.map((item) => String(item || '').trim()).filter(Boolean).join(' ');
    return text || null;
  }
  return null;
}

function httpBody(exception: HttpException): { status: number; message: string } {
  const status = exception.getStatus();
  const body = exception.getResponse();
  if (typeof body === 'string') return { status, message: body };
  if (body && typeof body === 'object') {
    const text = textFromUnknownMessage((body as { message?: unknown }).message);
    if (text) return { status, message: text };
  }
  return { status, message: exception.message };
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionsHandler');

  catch(exception: unknown, host: ArgumentsHost) {
    if (host.getType() !== 'http') throw exception;

    const response = host.switchToHttp().getResponse();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Nao foi possivel concluir a operacao.';

    if (exception instanceof HttpException) {
      const body = httpBody(exception);
      status = body.status;
      message = body.message;
    } else {
      const queryMessage = messageForQueryFailure(exception);
      if (queryMessage) {
        status = queryMessage.status;
        message = queryMessage.message;
        const driver = (exception as { code?: string; errno?: number; driverError?: { code?: string; errno?: number } }).driverError
          || (exception as { code?: string; errno?: number });
        this.logger.warn(`${driver?.code || driver?.errno || 'query'} ${message}`);
      } else {
        const detail = exception instanceof Error ? exception.stack || exception.message : String(exception);
        this.logger.error(detail);
      }
    }

    response.status(status).json({
      statusCode: status,
      message,
      error: HttpStatus[status] || 'Error',
    });
  }
}
