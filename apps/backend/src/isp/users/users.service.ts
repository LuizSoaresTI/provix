import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { PROVIDER_SLUG_RE } from '../../common/provider-slug';
import { UserCashboxService } from '../company-finance/user-cashbox.service';

export const DEFAULT_PERMISSIONS = {
  admin: {
    dashboard: true,
    clients: { view: true, create: true, edit: true, delete: true },
    contracts: { view: true, create: true, edit: true, delete: true },
    service_orders: { view: true, create: true, edit: true, delete: true },
    financial: { view: true, create: true, edit: true, delete: true },
    network: { view: true, create: true, edit: true, delete: true },
    stock: { view: true, create: true, edit: true, delete: true },
    reports: { view: true },
    settings: { view: true, users: true },
  },
  attendant: {
    dashboard: true,
    clients: { view: true, create: true, edit: true, delete: false },
    contracts: { view: true, create: true, edit: true, delete: false },
    service_orders: { view: true, create: true, edit: true, delete: false },
    financial: { view: false, create: false, edit: false, delete: false },
    network: { view: false, create: false, edit: false, delete: false },
    stock: { view: true, create: true, edit: true, delete: false },
    reports: { view: false },
    settings: { view: false, users: false },
  },
  technician: {
    dashboard: true,
    clients: { view: true, create: false, edit: false, delete: false },
    contracts: { view: true, create: false, edit: false, delete: false },
    service_orders: { view: true, create: true, edit: true, delete: false },
    financial: { view: false, create: false, edit: false, delete: false },
    network: { view: true, create: false, edit: false, delete: false },
    stock: { view: true, create: true, edit: true, delete: false },
    reports: { view: false },
    settings: { view: false, users: false },
  },
  financial: {
    dashboard: true,
    clients: { view: true, create: false, edit: false, delete: false },
    contracts: { view: true, create: false, edit: false, delete: false },
    service_orders: { view: false, create: false, edit: false, delete: false },
    financial: { view: true, create: true, edit: true, delete: false },
    network: { view: false, create: false, edit: false, delete: false },
    stock: { view: false, create: false, edit: false, delete: false },
    reports: { view: true },
    settings: { view: false, users: false },
  },
};

export function mergePermissions(
  base: Record<string, unknown>,
  override: Record<string, unknown>,
) {
  const result = { ...base };
  for (const key of Object.keys(override)) {
    if (
      typeof override[key] === 'object' &&
      override[key] !== null &&
      !Array.isArray(override[key])
    ) {
      result[key] = {
        ...((base[key] as Record<string, unknown>) || {}),
        ...(override[key] as Record<string, unknown>),
      };
    } else {
      result[key] = override[key];
    }
  }
  return result;
}

export function resolveEffectivePermissions(
  role: string,
  permissions: unknown,
): Record<string, unknown> {
  const base =
    DEFAULT_PERMISSIONS[role as keyof typeof DEFAULT_PERMISSIONS] ||
    DEFAULT_PERMISSIONS.attendant;

  if (permissions == null || permissions === '') {
    return base as Record<string, unknown>;
  }

  const stored =
    typeof permissions === 'string' ? JSON.parse(permissions) : permissions;

  return mergePermissions(
    base as Record<string, unknown>,
    stored as Record<string, unknown>,
  );
}

const ACTIVE_WHERE = '(COALESCE(active, is_active) = 1)';

@Injectable()
export class UsersService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private userCashboxService: UserCashboxService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  async findAll(slug: string) {
    return this.dataSource.query(`
      SELECT id, name, cpf, email, phone, role, job_title, login,
             COALESCE(active, is_active) AS active, created_at
      FROM \`${this.schema(slug)}\`.isp_users
      ORDER BY COALESCE(active, is_active) DESC, name ASC
    `);
  }

  async findOne(slug: string, id: string) {
    const [user] = await this.dataSource.query(
      `
      SELECT id, name, cpf, email, phone, zip_code, address, address_number,
             neighborhood, city, state, role, job_title, login, permissions,
             COALESCE(active, is_active) AS active
      FROM \`${this.schema(slug)}\`.isp_users
      WHERE id = ?
    `,
      [id],
    );
    if (!user) throw new NotFoundException('Usuário não encontrado');
    return user;
  }

  async findActiveOptions(slug: string) {
    return this.dataSource.query(`
      SELECT id, name
      FROM \`${this.schema(slug)}\`.isp_users
      WHERE ${ACTIVE_WHERE}
      ORDER BY name ASC
    `);
  }

  async findTechnicians(slug: string) {
    return this.dataSource.query(`
      SELECT id, name, job_title, phone
      FROM \`${this.schema(slug)}\`.isp_users
      WHERE ${ACTIVE_WHERE}
        AND role IN ('technician', 'admin')
      ORDER BY name ASC
    `);
  }

  async create(slug: string, dto: CreateUserDto) {
    const schema = this.schema(slug);
    const [existing] = await this.dataSource.query(
      `SELECT id FROM \`${schema}\`.isp_users WHERE login = ? OR email = ? LIMIT 1`,
      [dto.login, dto.email],
    );
    if (existing) throw new BadRequestException('Login ou e-mail já cadastrado');

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const basePermissions = DEFAULT_PERMISSIONS[dto.role] || DEFAULT_PERMISSIONS.attendant;
    const permissions = dto.permissions
      ? mergePermissions(basePermissions, dto.permissions)
      : null;

    const result = await this.dataSource.query(
      `
      INSERT INTO \`${schema}\`.isp_users
        (name, cpf, email, phone, zip_code, address, address_number,
         neighborhood, city, state, role, job_title, login, password_hash, permissions, active, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)
    `,
      [
        dto.name,
        dto.cpf || null,
        dto.email,
        dto.phone || null,
        dto.zip_code || null,
        dto.address || null,
        dto.address_number || null,
        dto.neighborhood || null,
        dto.city || null,
        dto.state || null,
        dto.role,
        dto.job_title || null,
        dto.login,
        passwordHash,
        permissions ? JSON.stringify(permissions) : null,
      ],
    );

    await this.ensureUserCashbox(slug, result.insertId, dto.name, dto.role, permissions);

    return { id: result.insertId, message: 'Usuário criado com sucesso' };
  }

  async update(slug: string, id: string, dto: UpdateUserDto) {
    await this.findOne(slug, id);
    const schema = this.schema(slug);

    if (dto.login) {
      const [dupLogin] = await this.dataSource.query(
        `SELECT id FROM \`${schema}\`.isp_users WHERE login = ? AND id != ? LIMIT 1`,
        [dto.login, id],
      );
      if (dupLogin) throw new BadRequestException('Login já cadastrado');
    }
    if (dto.email) {
      const [dupEmail] = await this.dataSource.query(
        `SELECT id FROM \`${schema}\`.isp_users WHERE email = ? AND id != ? LIMIT 1`,
        [dto.email, id],
      );
      if (dupEmail) throw new BadRequestException('E-mail já cadastrado');
    }

    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];

    if (dto.name) {
      sets.push('name = ?');
      params.push(dto.name);
    }
    if (dto.cpf !== undefined) {
      sets.push('cpf = ?');
      params.push(dto.cpf);
    }
    if (dto.email) {
      sets.push('email = ?');
      params.push(dto.email);
    }
    if (dto.phone !== undefined) {
      sets.push('phone = ?');
      params.push(dto.phone);
    }
    if (dto.zip_code !== undefined) {
      sets.push('zip_code = ?');
      params.push(dto.zip_code);
    }
    if (dto.address !== undefined) {
      sets.push('address = ?');
      params.push(dto.address);
    }
    if (dto.address_number !== undefined) {
      sets.push('address_number = ?');
      params.push(dto.address_number);
    }
    if (dto.neighborhood !== undefined) {
      sets.push('neighborhood = ?');
      params.push(dto.neighborhood);
    }
    if (dto.city !== undefined) {
      sets.push('city = ?');
      params.push(dto.city);
    }
    if (dto.state !== undefined) {
      sets.push('state = ?');
      params.push(dto.state);
    }
    if (dto.role) {
      sets.push('role = ?');
      params.push(dto.role);
    }
    if (dto.job_title !== undefined) {
      sets.push('job_title = ?');
      params.push(dto.job_title);
    }
    if (dto.login) {
      sets.push('login = ?');
      params.push(dto.login);
    }
    if (dto.password) {
      const hash = await bcrypt.hash(dto.password, 10);
      sets.push('password_hash = ?');
      params.push(hash);
    }

    params.push(id);
    await this.dataSource.query(
      `UPDATE \`${schema}\`.isp_users SET ${sets.join(', ')} WHERE id = ?`,
      params,
    );

    const updated = await this.findOne(slug, id);
    await this.ensureUserCashbox(
      slug,
      updated.id,
      updated.name,
      updated.role,
      updated.permissions,
    );

    return { message: 'Usuário atualizado com sucesso' };
  }

  async updatePermissions(
    slug: string,
    id: string,
    permissions: Record<string, unknown> | null,
  ) {
    const user = await this.findOne(slug, id);
    const schema = this.schema(slug);

    if (permissions === null) {
      await this.dataSource.query(
        `UPDATE \`${schema}\`.isp_users SET permissions = NULL, updated_at = NOW() WHERE id = ?`,
        [id],
      );
      const base = DEFAULT_PERMISSIONS[user.role] || DEFAULT_PERMISSIONS.attendant;
      await this.ensureUserCashbox(slug, user.id, user.name, user.role, base);
      return { message: 'Permissões restauradas ao padrão do perfil', permissions: base };
    }

    const base = DEFAULT_PERMISSIONS[user.role] || DEFAULT_PERMISSIONS.attendant;
    const merged = mergePermissions(base, permissions);

    await this.dataSource.query(
      `UPDATE \`${schema}\`.isp_users SET permissions = ?, updated_at = NOW() WHERE id = ?`,
      [JSON.stringify(merged), id],
    );

    await this.ensureUserCashbox(slug, user.id, user.name, user.role, merged);
    return { message: 'Permissões atualizadas', permissions: merged };
  }

  async toggleActive(slug: string, id: string) {
    const user = await this.findOne(slug, id);
    const newStatus = user.active ? 0 : 1;
    const schema = this.schema(slug);

    await this.dataSource.query(
      `
      UPDATE \`${schema}\`.isp_users
      SET active = ?, is_active = ?, updated_at = NOW()
      WHERE id = ?
    `,
      [newStatus, newStatus, id],
    );

    return {
      message: newStatus ? 'Usuário ativado' : 'Usuário desativado',
      active: !!newStatus,
    };
  }

  async getEffectivePermissions(slug: string, id: string) {
    const user = await this.findOne(slug, id);
    return resolveEffectivePermissions(user.role, user.permissions);
  }

  private async ensureUserCashbox(
    slug: string,
    userId: string | number,
    userName: string,
    role: string,
    permissions: unknown,
  ) {
    if (!this.userCashboxService.hasFinancialAccess(role, permissions)) return;
    try {
      await this.userCashboxService.ensureForUser(slug, userId, userName);
    } catch {
      /* caixa e criado na primeira baixa ou na tela de caixa */
    }
  }

  async bumpTokenVersion(slug: string, userId: string | number): Promise<void> {
    if (!slug || !PROVIDER_SLUG_RE.test(slug)) {
      throw new BadRequestException('Provedor invalido');
    }
    await this.dataSource.query(
      `
      UPDATE \`${this.schema(slug)}\`.\`isp_users\`
      SET token_version = token_version + 1
      WHERE id = ?
    `,
      [userId],
    );
  }
}
