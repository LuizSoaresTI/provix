import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { resolveEffectivePermissions } from '../isp/users/users.service';

const SLUG_RE = /^[a-z0-9_]+$/i;

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    @InjectDataSource() private dataSource: DataSource,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get('JWT_SECRET'),
    });
  }

  async validate(payload: any) {
    const base = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      name: payload.name,
      providerId: payload.providerId,
      providerSlug: payload.providerSlug,
      permissions: payload.permissions,
      nocSupport: payload.nocSupport === true,
      nocUserName: payload.nocUserName,
    };

    const slug = String(payload.providerSlug || '');
    if (
      payload.role === 'super_admin' ||
      !slug ||
      !SLUG_RE.test(slug) ||
      payload.sub == null
    ) {
      return base;
    }

    try {
      const [row] = await this.dataSource.query(
        `
        SELECT role, permissions
        FROM \`provix_isp_${slug}\`.\`isp_users\`
        WHERE id = ?
        LIMIT 1
      `,
        [payload.sub],
      );
      if (row) {
        return {
          ...base,
          role: row.role || base.role,
          permissions: resolveEffectivePermissions(row.role, row.permissions),
        };
      }
    } catch {
      // fallback para o payload do JWT
    }

    return base;
  }
}
