import {
  Injectable,
  CanActivate,
  ExecutionContext,
  SetMetadata,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionAction } from './permissions.types';

export const PERMISSION_KEY = 'permission';

export const RequirePermission = (module: string, action: PermissionAction) =>
  SetMetadata(PERMISSION_KEY, { module, action });

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<{
      module: string;
      action: PermissionAction;
    }>(PERMISSION_KEY, [context.getHandler(), context.getClass()]);

    if (!required) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    const modulePerms = user?.permissions?.[required.module] as
      | Record<string, boolean>
      | undefined;

    if (modulePerms?.[required.action] === true) {
      return true;
    }

    throw new ForbiddenException(
      'Sem permissao para esta acao no modulo de estoque',
    );
  }
}
