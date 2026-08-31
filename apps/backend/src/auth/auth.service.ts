import { Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { ProvidersService } from '../providers/providers.service';
import { AccessLogsService } from '../isp/access-logs/access-logs.service';
import { resolveEffectivePermissions } from '../isp/users/users.service';

export interface AuthRequestMeta {
  ip?: string | null;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private jwtService: JwtService,
    private usersService: UsersService,
    private providersService: ProvidersService,
    private accessLogsService: AccessLogsService,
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

    await this.usersService.updateLastLogin(user.id);

    const payload = { sub: user.id, email: user.email, role: 'super_admin' };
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

  async loginProvider(email: string, password: string, meta: AuthRequestMeta = {}) {
    const identifier = String(email || '').trim();
    const digits = identifier.replace(/\D/g, '');
    const result = await this.providersService.findAllProviders({ limit: 1000 });
    const activeProviders = result.data.filter(
      (p) => p.status === 'active' || p.status === 'trial',
    );

    for (const provider of activeProviders) {
      try {
        const where = ['email = ?', 'login = ?'];
        const params: string[] = [identifier, identifier];
        if (digits.length === 11 || digits.length === 14) {
          where.push('cpf = ?');
          where.push(
            "REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(cpf, ''), '.', ''), '-', ''), '/', ''), ' ', '') = ?",
          );
          params.push(identifier, digits);
        }

        const users = await this.dataSource.query(
          `SELECT id, name, email, login, password_hash, role, permissions
           FROM \`${provider.db_schema}\`.isp_users
           WHERE (${where.join(' OR ')}) AND (COALESCE(active, is_active) = 1)`,
          params,
        );

        if (users && users.length > 0) {
          const ispUser = users[0];
          const isPasswordValid = await bcrypt.compare(password, ispUser.password_hash);

          if (isPasswordValid) {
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

            const payload = {
              sub: ispUser.id,
              email: ispUser.email,
              role: ispUser.role,
              providerId: provider.id,
              providerSlug: provider.slug,
              providerName: provider.company_name,
              permissions: effectivePermissions,
            };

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

          await this.accessLogsService.recordLoginFailed(
            provider.slug,
            ispUser.name,
            meta.ip,
            meta.userAgent,
            ispUser.id,
          );
        }
      } catch {
        continue;
      }
    }

    throw new UnauthorizedException('Credenciais inválidas');
  }

  async logoutProvider(
    user: { id: number | string; email?: string; providerSlug?: string },
    meta: AuthRequestMeta = {},
  ) {
    const slug = user.providerSlug;
    if (!slug) {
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

    return { success: true };
  }
}
