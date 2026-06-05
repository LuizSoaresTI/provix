import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const ProviderSlug = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest();
    return request.user?.providerSlug;
  },
);
