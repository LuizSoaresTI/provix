import { createParamDecorator, ExecutionContext, ForbiddenException } from '@nestjs/common';

export const ApiProviderSlug = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest();
    const slug = request.apiKeyContext?.providerSlug;
    if (!slug) {
      throw new ForbiddenException('Contexto de API Key nao encontrado');
    }
    return slug;
  },
);
