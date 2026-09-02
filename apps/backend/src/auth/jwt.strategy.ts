import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { resolveEffectivePermissions } from '../isp/users/users.service';
import { PROVIDER_SLUG_RE } from '../common/provider-slug';
import { isIspTotpRolledOut } from './isp-totp-rollout.util';

// Deve aceitar o mesmo alfabeto da criacao de provedor ([a-z0-9-])
// e slugs internos com underscore (ex: superget_ref). Bloqueia o restante
// (aspas, backtick, espaco, ponto-e-virgula) antes de interpolar o schema.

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
    if (payload?.type === 'portal'
      || payload?.type === 'super-admin-2fa-pending'
      || payload?.type === 'provider-2fa-pending') {
      throw new UnauthorizedException('Acesso nao autorizado');
    }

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

    if (payload.role === 'super_admin') {
      try {
        const [row] = await this.dataSource.query(
          `
          SELECT id, is_active, token_version
          FROM \`provix_core\`.\`users\`
          WHERE id = ?
          LIMIT 1
        `,
          [payload.sub],
        );
        if (!row || !row.is_active) {
          throw new UnauthorizedException('Acesso nao autorizado');
        }
        const claimedVersion =
          payload.token_version != null ? Number(payload.token_version) : 1;
        if (claimedVersion !== Number(row.token_version)) {
          throw new UnauthorizedException('Acesso nao autorizado');
        }
        return base;
      } catch (err) {
        if (err instanceof UnauthorizedException) throw err;
        throw new UnauthorizedException('Acesso nao autorizado');
      }
    }

    // Token de impersonacao NOC (sub=0, nao e linha de isp_users).
    if (payload.nocSupport === true) {
      return base;
    }

    const slug = String(payload.providerSlug || '');
    if (!slug || !PROVIDER_SLUG_RE.test(slug) || payload.sub == null) {
      throw new UnauthorizedException('Acesso nao autorizado');
    }

    try {
      const totpOn = await isIspTotpRolledOut(this.dataSource, slug);
      const [row] = await this.dataSource.query(
        totpOn
          ? `
        SELECT role, permissions, token_version
        FROM \`provix_isp_${slug}\`.\`isp_users\`
        WHERE id = ?
          AND (COALESCE(active, is_active) = 1)
        LIMIT 1
      `
          : `
        SELECT role, permissions
        FROM \`provix_isp_${slug}\`.\`isp_users\`
        WHERE id = ?
          AND (COALESCE(active, is_active) = 1)
        LIMIT 1
      `,
        [payload.sub],
      );
      if (!row) {
        throw new UnauthorizedException('Acesso nao autorizado');
      }
      if (totpOn) {
        const claimedVersion =
          payload.token_version != null ? Number(payload.token_version) : 1;
        if (claimedVersion !== Number(row.token_version)) {
          throw new UnauthorizedException('Acesso nao autorizado');
        }
      }
      return {
        ...base,
        role: row.role || base.role,
        permissions: resolveEffectivePermissions(row.role, row.permissions),
      };
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Acesso nao autorizado');
    }
  }
}
