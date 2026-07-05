import { createParamDecorator, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ApiKeyContext as ApiKeyContextType } from '../api-keys/api-keys.service';

export const ApiKeyContext = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ApiKeyContextType => {
    const request = ctx.switchToHttp().getRequest();
    const context = request.apiKeyContext as ApiKeyContextType | undefined;
    if (!context?.providerSlug) {
      throw new ForbiddenException('Contexto de API Key nao encontrado');
    }
    return context;
  },
);
