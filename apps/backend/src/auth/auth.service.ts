import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { ProvidersService } from '../providers/providers.service';
import { AccessLogsService } from '../isp/access-logs/access-logs.service';
import { resolveEffectivePermissions } from '../isp/users/users.service';
import { TotpService } from './totp.service';
import { isIspTotpRolledOut } from './isp-totp-rollout.util';
import { UsersService as IspUsersService } from '../isp/users/users.service';
import { PROVIDER_SLUG_RE } from '../common/provider-slug';

export interface AuthRequestMeta {
  ip?: string | null;
  userAgent?: string;
}

function asPasswordHash(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  return String(value ?? '');
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private jwtService: JwtService,
    private usersService: UsersService,
    private providersService: ProvidersService,
    private accessLogsService: AccessLogsService,
    private totpService: TotpService,
    private ispUsersService: IspUsersService,
    @InjectDataSource()
    private dataSource: DataSource,
  ) {}

  async loginSuperAdmin(email: string, password: string) {
    const user = await this.usersService.findByEmail(email);

    if (!user || !user.is_active) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    if (Number(user.totp_enabled) === 1) {
      const pre_auth_token = this.jwtService.sign(
        { sub: user.id, type: 'super-admin-2fa-pending' },
        { expiresIn: '5m' },
      );
      return { requires_2fa: true, pre_auth_token };
    }

    return this.issueSuperAdminAccess(user);
  }

  private async issueSuperAdminAccess(user: {
    id: string;
    name: string;
    email: string;
    token_version?: number;
  }) {
    await this.usersService.updateLastLogin(user.id);

    const payload = {
      sub: user.id,
      email: user.email,
      role: 'super_admin',
      token_version: Number(user.token_version ?? 1),
    };
    const access_token = this.jwtService.sign(payload);

    return {
      access_token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: 'super_admin',
      },
    };
  }

  async verifySuperAdmin2fa(preAuthToken: string, code: string) {
    let payload: { sub?: string; type?: string };
    try {
      payload = this.jwtService.verify(preAuthToken);
    } catch {
      throw new UnauthorizedException('Sessao 2FA expirada. Faca login novamente.');
    }
    if (payload?.type !== 'super-admin-2fa-pending' || !payload.sub) {
      throw new UnauthorizedException('Sessao 2FA invalida');
    }

    const user = await this.usersService.findById(String(payload.sub));
    if (!user || !user.is_active) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    await this.totpService.consumeForLogin(user.id, code);
    const fresh = await this.usersService.findById(user.id);
    return this.issueSuperAdminAccess(fresh || user);
  }

  async loginProvider(email: string, password: string, meta: AuthRequestMeta = {}) {
    const result = await this.providersService.findAllProviders({ limit: 1000 });
    const activeProviders = result.data.filter(
      (p) => p.status === 'active' || p.status === 'trial',
    );

    for (const provider of activeProviders) {
      let users: Array<{
        id: string | number;
        name: string;
        email: string;
        login?: string;
        password_hash: unknown;
        role: string;
        permissions: unknown;
        token_version?: number;
      }>;
      try {
        users = await this.dataSource.query(
          `SELECT id, name, email, login, password_hash, role, permissions
           FROM \`${provider.db_schema}\`.isp_users
           WHERE (email = ? OR login = ?) AND (COALESCE(active, is_active) = 1)`,
          [email, email],
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`loginProvider: falha ao consultar ${provider.slug}: ${msg}`);
        continue;
      }

      if (!users?.length) continue;

      const ispUser = users[0];
      const isPasswordValid = await bcrypt.compare(
        password,
        asPasswordHash(ispUser.password_hash),
      );

      if (!isPasswordValid) {
        await this.accessLogsService.recordLoginFailed(
          provider.slug,
          ispUser.name,
          meta.ip,
          meta.userAgent,
          ispUser.id,
        );
        continue;
      }

      // Senha valida: nao engolir erros (antes o catch vazio convertia falha interna em 401).
      const totpOn = await isIspTotpRolledOut(this.dataSource, provider.slug);
      if (totpOn) {
        const [totpRow] = await this.dataSource.query(
          `SELECT totp_enabled, token_version
           FROM \`${provider.db_schema}\`.isp_users WHERE id = ? LIMIT 1`,
          [ispUser.id],
        );
        if (Number(totpRow?.totp_enabled) === 1) {
          const pre_auth_token = this.jwtService.sign(
            {
              sub: ispUser.id,
              type: 'provider-2fa-pending',
              providerSlug: provider.slug,
            },
            { expiresIn: '5m' },
          );
          return { requires_2fa: true, pre_auth_token };
        }
        ispUser.token_version = totpRow?.token_version;
      }

      return this.issueProviderAccess(provider, ispUser, meta);
    }

    throw new UnauthorizedException('Credenciais inválidas');
  }

  private async issueProviderAccess(
    provider: {
      id: string | number;
      slug: string;
      company_name: string;
      db_schema: string;
    },
    ispUser: {
      id: string | number;
      name: string;
      email: string;
      role: string;
      permissions: unknown;
      token_version?: number;
    },
    meta: AuthRequestMeta,
  ) {
    await this.dataSource.query(
      `UPDATE \`${provider.db_schema}\`.isp_users SET last_login_at = NOW() WHERE id = ?`,
      [ispUser.id],
    );

    await this.accessLogsService.recordLogin(
      provider.slug,
      ispUser.id,
      ispUser.name,
      meta.ip,
      meta.userAgent,
    );

    const effectivePermissions = resolveEffectivePermissions(
      ispUser.role,
      ispUser.permissions,
    );

    const payload: Record<string, unknown> = {
      sub: ispUser.id,
      email: ispUser.email,
      role: ispUser.role,
      providerId: provider.id,
      providerSlug: provider.slug,
      providerName: provider.company_name,
      permissions: effectivePermissions,
    };
    if (ispUser.token_version != null) {
      payload.token_version = Number(ispUser.token_version);
    }

    const access_token = this.jwtService.sign(payload);

    return {
      access_token,
      user: {
        id: ispUser.id,
        name: ispUser.name,
        email: ispUser.email,
        role: ispUser.role,
        provider: {
          id: provider.id,
          name: provider.company_name,
          slug: provider.slug,
        },
      },
    };
  }

  async verifyProvider2fa(preAuthToken: string, code: string, meta: AuthRequestMeta = {}) {
    let payload: { sub?: number | string; type?: string; providerSlug?: string };
    try {
      payload = this.jwtService.verify(preAuthToken);
    } catch {
      throw new UnauthorizedException('Sessao 2FA expirada. Faca login novamente.');
    }
    if (
      payload?.type !== 'provider-2fa-pending'
      || payload.sub == null
      || !payload.providerSlug
    ) {
      throw new UnauthorizedException('Sessao 2FA invalida');
    }

    const slug = String(payload.providerSlug);
    const [provider] = await this.dataSource.query(
      `
      SELECT id, slug, company_name, db_schema, status
      FROM \`provix_core\`.\`providers\`
      WHERE slug = ?
      LIMIT 1
    `,
      [slug],
    );
    if (!provider || (provider.status !== 'active' && provider.status !== 'trial')) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const userId = String(payload.sub);
    await this.totpService.consumeForLoginIsp(slug, userId, code);

    const [ispUser] = await this.dataSource.query(
      `SELECT id, name, email, role, permissions, token_version
       FROM \`${provider.db_schema}\`.isp_users
       WHERE id = ? AND (COALESCE(active, is_active) = 1)
       LIMIT 1`,
      [userId],
    );
    if (!ispUser) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    return this.issueProviderAccess(provider, ispUser, meta);
  }

  async logoutProvider(
    user: { id: number | string; email?: string; providerSlug?: string },
    meta: AuthRequestMeta = {},
  ) {
    const slug = user.providerSlug;
    if (!slug || !PROVIDER_SLUG_RE.test(slug)) {
      throw new ForbiddenException('Logout disponivel apenas para usuarios de provedor');
    }

    const schema = `provix_isp_${slug}`;
    const [ispUser] = await this.dataSource.query(
      `SELECT id, name FROM \`${schema}\`.isp_users WHERE id = ? LIMIT 1`,
      [user.id],
    );

    const userName = ispUser?.name || user.email || 'Usuario';

    await this.accessLogsService.recordLogout(
      slug,
      user.id,
      userName,
      meta.ip,
      meta.userAgent,
    );

    if (await isIspTotpRolledOut(this.dataSource, slug)) {
      await this.ispUsersService.bumpTokenVersion(slug, user.id);
    }

    return { success: true };
  }

  async logoutSuperAdmin(user: { id?: string | number; role?: string }) {
    if (user?.role !== 'super_admin' || user.id == null) {
      throw new ForbiddenException('Logout disponivel apenas para super_admin');
    }

    await this.usersService.bumpTokenVersion(String(user.id));
    return { success: true };
  }
}
