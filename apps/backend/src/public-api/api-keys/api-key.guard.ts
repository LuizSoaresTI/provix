import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiKeysService } from './api-keys.service';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly apiKeysService: ApiKeysService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authorization = request.headers?.authorization;

    if (!authorization || typeof authorization !== 'string') {
      throw new UnauthorizedException('Token de API ausente ou invalido');
    }

    const [scheme, token] = authorization.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Token de API ausente ou invalido');
    }

    const apiKeyContext = await this.apiKeysService.validateToken(token);
    if (!apiKeyContext) {
      throw new UnauthorizedException('Token de API invalido ou revogado');
    }

    request.apiKeyContext = apiKeyContext;
    return true;
  }
}
