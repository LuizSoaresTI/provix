import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { isValidProviderSlugFormat } from '../common/provider-slug';

@Injectable()
export class PortalJwtStrategy extends PassportStrategy(Strategy, 'portal-jwt') {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get('JWT_SECRET'),
    });
  }

  async validate(payload: any) {
    if (payload?.type !== 'portal') {
      return null;
    }
    if (!isValidProviderSlugFormat(payload?.slug)) {
      return null;
    }
    return {
      sub: payload.sub,
      contract_id: payload.contract_id,
      slug: payload.slug,
      type: payload.type,
      impersonated: payload.impersonated === true,
      nocUserName: payload.nocUserName || undefined,
    };
  }
}
