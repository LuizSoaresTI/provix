import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { Provider } from './provider.entity';
import { SaasPlan } from './saas-plan.entity';
import { CreateProviderDto } from './dto/create-provider.dto';
import { UpdateProviderDto } from './dto/update-provider.dto';
import { CreatePlanDto } from './dto/create-plan.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { SchemaService } from '../database/schema.service';
import { generateAdminPassword } from '../common/generate-password';
import { v4 as uuidv4 } from 'uuid';

const execFileAsync = promisify(execFile);

export interface ProviderAdminAccess {
  login: string;
  email: string;
  password: string;
}

export interface CreateProviderResult {
  provider: Provider;
  adminAccess: ProviderAdminAccess;
  migrationsApplied: string[];
  migrationsMessage: string;
}

@Injectable()
export class ProvidersService {
  private readonly logger = new Logger(ProvidersService.name);

  constructor(
    @InjectRepository(Provider)
    private providersRepository: Repository<Provider>,
    @InjectRepository(SaasPlan)
    private plansRepository: Repository<SaasPlan>,
    @InjectDataSource()
    private dataSource: DataSource,
    private schemaService: SchemaService,
  ) {}

  async findAllProviders(filters?: { status?: string; search?: string; page?: number; limit?: number }) {
    const page = filters?.page || 1;
    const limit = filters?.limit || 10;
    const skip = (page - 1) * limit;

    const qb = this.providersRepository.createQueryBuilder('p')
      .leftJoinAndSelect('p.saasPlan', 'plan')
      .orderBy('p.created_at', 'DESC');

    if (filters?.status) {
      qb.andWhere('p.status = :status', { status: filters.status });
    }

    if (filters?.search) {
      qb.andWhere('(p.company_name LIKE :search OR p.email LIKE :search OR p.cnpj LIKE :search)', {
        search: `%${filters.search}%`,
      });
    }

    const [data, total] = await qb.skip(skip).take(limit).getManyAndCount();
    const totalPages = Math.ceil(total / limit);

    return { data, total, page, limit, totalPages };
  }

  async findProvider(id: string): Promise<Provider> {
    const provider = await this.providersRepository.findOne({ where: { id } });
    if (!provider) throw new NotFoundException('Provedor não encontrado');
    return provider;
  }

  /**
   * Aloca o proximo bloco de portas publicadas no host Docker (NAS -> FreeRADIUS).
   * Convencao: 1812 + (N-1)*10000 / +1 / +1987 (ex: 1812/1813/3799, 11812/11813/13799).
   *
   * ATENCAO: a porta CoA publicada no Docker (ex. 13799) NAO e a porta para
   * Disconnect/CoA enviados AO NAS. A NE20 escuta CoA em 3799; ver createProvider
   * (radius_coa_port = 3799 fixo).
   */
  private async allocateRadiusPortBlock(): Promise<{
    authPort: number;
    acctPort: number;
    coaPort: number;
  }> {
    const [row] = await this.dataSource.query(
      `SELECT MAX(radius_auth_port) AS max_port FROM provix_core.providers`,
    );
    const basePort = row?.max_port ? Number(row.max_port) + 10000 : 1812;
    return {
      authPort: basePort,
      acctPort: basePort + 1,
      coaPort: basePort + 1987,
    };
  }

  /**
   * Dispara provisionamento do container FreeRADIUS na VM Docker via SSH
   * (mesmo padrao execFile do VpnService). Falha nao aborta o createProvider.
   */
  private async provisionFreeradiusContainer(
    slug: string,
    ports: { authPort: number; acctPort: number; coaPort: number },
  ): Promise<void> {
    try {
      await execFileAsync(
        'ssh',
        [
          'freeradius-docker',
          '/opt/freeradius-containers/provision-freeradius.sh',
          slug,
          String(ports.authPort),
          String(ports.acctPort),
          String(ports.coaPort),
        ],
        { timeout: 180000 },
      );
      this.logger.log(
        `Container FreeRADIUS provisionado para ${slug} (portas ${ports.authPort}/${ports.acctPort}/${ports.coaPort})`,
      );
    } catch (e: any) {
      const detail = [e.stderr, e.stdout, e.message]
        .filter(Boolean)
        .map((s) => String(s).trim())
        .join('\n');
      this.logger.error(
        `Falha ao provisionar container FreeRADIUS para ${slug}: ${detail || e.message}`,
      );
    }
  }

  async createProvider(dto: CreateProviderDto): Promise<CreateProviderResult> {
    const adminPassword = generateAdminPassword();
    const adminAccess: ProviderAdminAccess = {
      login: `admin.${dto.slug}`,
      email: `admin@${dto.slug}.local`,
      password: adminPassword,
    };

    const radiusPorts = await this.allocateRadiusPortBlock();

    const provider = this.providersRepository.create({
      id: uuidv4(),
      company_name: dto.name,
      slug: dto.slug,
      cnpj: dto.cnpj || null,
      email: dto.contactEmail || '',
      phone: dto.contactPhone || null,
      website: dto.website || null,
      saas_plan_id: dto.saasPlanId || null,
      db_schema: `provix_isp_${dto.slug}`,
      status: 'trial',
      timezone: dto.timezone || 'America/Fortaleza',
      currency: dto.currency || 'BRL',
      trial_ends_at: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
      radius_auth_port: radiusPorts.authPort,
      radius_acct_port: radiusPorts.acctPort,
      // Porta no NAS para Disconnect/CoA (NE20 = 3799). Nao usar a porta
      // publicada do container Docker (ex. 13799) — sao caminhos opostos.
      radius_coa_port: 3799,
    });

    try {
      const schemaResult = await this.schemaService.createProviderSchema(
        dto.slug,
        adminPassword,
      );
      const saved = await this.providersRepository.save(provider);

      // Apos schema + registro persistido: provisiona container (nao bloqueia o create se falhar)
      await this.provisionFreeradiusContainer(dto.slug, radiusPorts);

      const versions = schemaResult.migrationsApplied.join(', ');
      return {
        provider: saved,
        adminAccess,
        migrationsApplied: schemaResult.migrationsApplied,
        migrationsMessage: `Schema inicializado com migrations: ${versions}`,
      };
    } catch (error: any) {
      if (error.errno === 1062 || error.code === 'ER_DUP_ENTRY') {
        throw new ConflictException('Já existe um provedor com esses dados (CNPJ ou slug duplicado).');
      }
      throw error;
    }
  }

  async updateProvider(id: string, dto: UpdateProviderDto): Promise<Provider> {
    const provider = await this.findProvider(id);

    if (dto.name) provider.company_name = dto.name;
    if (dto.cnpj !== undefined) provider.cnpj = dto.cnpj;
    if (dto.contactEmail !== undefined) provider.email = dto.contactEmail;
    if (dto.contactPhone !== undefined) provider.phone = dto.contactPhone;
    if (dto.website !== undefined) provider.website = dto.website;
    if (dto.saasPlanId !== undefined) provider.saas_plan_id = dto.saasPlanId;
    if (dto.timezone) provider.timezone = dto.timezone;
    if (dto.currency) provider.currency = dto.currency;
    if (dto.status) provider.status = dto.status;

    return this.providersRepository.save(provider);
  }

  async updateStatus(id: string, status: string): Promise<Provider> {
    const provider = await this.findProvider(id);
    provider.status = status;
    return this.providersRepository.save(provider);
  }

  async uploadLogo(id: string, filename: string): Promise<Provider> {
    const provider = await this.findProvider(id);
    provider.logo_url = `/uploads/logos/${filename}`;
    return this.providersRepository.save(provider);
  }

  async stats() {
    const total = await this.providersRepository.count();
    const active = await this.providersRepository.count({ where: { status: 'active' } });
    const trial = await this.providersRepository.count({ where: { status: 'trial' } });
    const suspended = await this.providersRepository.count({ where: { status: 'suspended' } });
    const cancelled = await this.providersRepository.count({ where: { status: 'cancelled' } });
    return { total, active, trial, suspended, cancelled };
  }

  // Plans
  async findAllPlans(): Promise<SaasPlan[]> {
    return this.plansRepository.find({ order: { price_monthly: 'ASC' } });
  }

  async findPlan(id: string): Promise<SaasPlan> {
    const plan = await this.plansRepository.findOne({ where: { id } });
    if (!plan) throw new NotFoundException('Plano não encontrado');
    return plan;
  }

  async createPlan(dto: CreatePlanDto): Promise<SaasPlan> {
    const plan = this.plansRepository.create({
      id: uuidv4(),
      name: dto.name,
      slug: dto.slug,
      description: dto.description || null,
      price_monthly: dto.priceMonthly,
      price_yearly: dto.priceYearly,
      max_clients: dto.maxClients || 100,
      max_users: dto.maxUsers || 3,
      max_connections: dto.maxConnections || 100,
      is_active: 1,
    });
    return this.plansRepository.save(plan);
  }

  async updatePlan(id: string, dto: UpdatePlanDto): Promise<SaasPlan> {
    const plan = await this.findPlan(id);

    if (dto.name) plan.name = dto.name;
    if (dto.slug) plan.slug = dto.slug;
    if (dto.description !== undefined) plan.description = dto.description;
    if (dto.priceMonthly !== undefined) plan.price_monthly = dto.priceMonthly;
    if (dto.priceYearly !== undefined) plan.price_yearly = dto.priceYearly;
    if (dto.maxClients !== undefined) plan.max_clients = dto.maxClients;
    if (dto.maxUsers !== undefined) plan.max_users = dto.maxUsers;
    if (dto.maxConnections !== undefined) plan.max_connections = dto.maxConnections;
    if (dto.isActive !== undefined) plan.is_active = dto.isActive ? 1 : 0;

    return this.plansRepository.save(plan);
  }

  async togglePlanStatus(id: string): Promise<SaasPlan> {
    const plan = await this.findPlan(id);
    plan.is_active = plan.is_active ? 0 : 1;
    return this.plansRepository.save(plan);
  }
}
