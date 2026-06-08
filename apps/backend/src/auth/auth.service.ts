import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { ProvidersService } from '../providers/providers.service';

@Injectable()
export class AuthService {
  constructor(
    private jwtService: JwtService,
    private usersService: UsersService,
    private providersService: ProvidersService,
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

  async loginProvider(email: string, password: string) {
    const result = await this.providersService.findAllProviders({ limit: 1000 });
    const activeProviders = result.data.filter(
      (p) => p.status === 'active' || p.status === 'trial',
    );

    for (const provider of activeProviders) {
      try {
        const users = await this.dataSource.query(
          `SELECT * FROM \`${provider.db_schema}\`.isp_users WHERE (email = ? OR login = ?) AND (COALESCE(active, is_active) = 1)`,
          [email, email],
        );

        if (users && users.length > 0) {
          const ispUser = users[0];
          const isPasswordValid = await bcrypt.compare(password, ispUser.password_hash);

          if (isPasswordValid) {
            // Update last login
            await this.dataSource.query(
              `UPDATE \`${provider.db_schema}\`.isp_users SET last_login_at = NOW() WHERE id = ?`,
              [ispUser.id],
            );

            const payload = {
              sub: ispUser.id,
              email: ispUser.email,
              role: ispUser.role,
              providerId: provider.id,
              providerSlug: provider.slug,
              providerName: provider.company_name,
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
        }
      } catch (error) {
        // Schema doesn't exist or query failed, continue to next provider
        continue;
      }
    }

    throw new UnauthorizedException('Credenciais inválidas');
  }
}
