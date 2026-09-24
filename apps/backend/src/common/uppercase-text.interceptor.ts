import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { uppercaseHumanTextDeep } from './uppercase-text.util';

@Injectable()
export class UppercaseTextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{ body?: unknown; method?: string }>();
    const method = String(req?.method || '').toUpperCase();
    if (['POST', 'PUT', 'PATCH'].includes(method) && req.body && typeof req.body === 'object') {
      req.body = uppercaseHumanTextDeep(req.body);
    }
    return next.handle();
  }
}
