import { createParamDecorator, ExecutionContext, ForbiddenException } from '@nestjs/common';

export const ProviderSlug = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest();
    const slug = request.user?.providerSlug;
    if (!slug) {
      throw new ForbiddenException('Acesso restrito a usuarios de provedor');
    }
    return slug;
  },
);
