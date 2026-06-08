import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class PortalJwtGuard extends AuthGuard('portal-jwt') {
  handleRequest(err: any, user: any) {
    if (err || !user || user.type !== 'portal') {
      throw new UnauthorizedException('Acesso nao autorizado');
    }
    return user;
  }
}
