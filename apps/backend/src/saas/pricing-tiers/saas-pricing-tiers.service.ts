import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { SaasPricingTier } from './saas-pricing-tier.entity';
import { CreatePricingTierDto } from './dto/create-pricing-tier.dto';
import { UpdatePricingTierDto } from './dto/update-pricing-tier.dto';
import { Provider } from '../../providers/provider.entity';

/** Status de contrato ativo — alinhado a contract.entity.ts (ContractStatus). */
export const ACTIVE_CONTRACT_STATUS = 'active';

@Injectable()
export class SaasPricingTiersService {
  constructor(
    @InjectRepository(SaasPricingTier)
    private tiersRepository: Repository<SaasPricingTier>,
    @InjectRepository(Provider)
    private providersRepository: Repository<Provider>,
    @InjectDataSource()
    private dataSource: DataSource,
  ) {}

  async list(): Promise<SaasPricingTier[]> {
    return this.tiersRepository.find({ order: { min_clients: 'ASC' } });
  }

  async findOne(id: number): Promise<SaasPricingTier> {
    const tier = await this.tiersRepository.findOne({ where: { id } });
    if (!tier) throw new NotFoundException('Faixa de preco nao encontrada');
    return tier;
  }

  private validateTierContiguity(tiers: SaasPricingTier[]): void {
    const sorted = [...tiers].sort((a, b) => a.min_clients - b.min_clients);

    for (let i = 0; i < sorted.length; i++) {
      const tier = sorted[i];

      if (i === 0 && tier.min_clients !== 0) {
        throw new BadRequestException(
          'A primeira faixa deve comecar em min_clients = 0',
        );
      }

      if (i > 0) {
        const prev = sorted[i - 1];
        if (prev.max_clients === null) {
          throw new BadRequestException(
            `Somente a ultima faixa pode ter max_clients NULL — conflito apos "${prev.label}"`,
          );
        }
        if (tier.min_clients !== prev.max_clients + 1) {
          throw new BadRequestException(
            `Buraco ou sobreposicao entre faixa "${prev.label}" (${prev.min_clients}-${prev.max_clients}) e "${tier.label}" (min ${tier.min_clients})`,
          );
        }
      }

      if (tier.max_clients !== null && tier.max_clients < tier.min_clients) {
        throw new BadRequestException(
          `Faixa "${tier.label}": max_clients nao pode ser menor que min_clients`,
        );
      }

      if (i < sorted.length - 1 && tier.max_clients === null) {
        throw new BadRequestException(
          `Somente a ultima faixa pode ter max_clients NULL — "${tier.label}" nao e a ultima`,
        );
      }
    }
  }

  private async validateAllTiersAfterChange(): Promise<void> {
    const all = await this.list();
    this.validateTierContiguity(all);
  }

  async update(id: number, dto: UpdatePricingTierDto): Promise<SaasPricingTier> {
    const tier = await this.findOne(id);

    if (dto.label !== undefined) tier.label = dto.label;
    if (dto.price !== undefined) tier.price = dto.price;
    if (dto.isActive !== undefined) tier.is_active = dto.isActive ? 1 : 0;
    if (dto.minClients !== undefined) tier.min_clients = dto.minClients;
    if (dto.maxClients !== undefined) tier.max_clients = dto.maxClients;

    await this.tiersRepository.save(tier);
    await this.validateAllTiersAfterChange();

    return this.findOne(id);
  }

  async create(dto: CreatePricingTierDto): Promise<SaasPricingTier> {
    const all = await this.list();
    if (all.length > 0) {
      const last = [...all].sort((a, b) => a.min_clients - b.min_clients).pop()!;
      if (last.max_clients === null) {
        throw new BadRequestException(
          'Ja existe faixa aberta (600+). Ajuste a faixa anterior antes de adicionar outra.',
        );
      }
      if (dto.minClients !== last.max_clients + 1) {
        throw new BadRequestException(
          `Nova faixa deve comecar em min_clients = ${last.max_clients + 1} (logo apos "${last.label}")`,
        );
      }
    } else if (dto.minClients !== 0) {
      throw new BadRequestException('A primeira faixa deve comecar em min_clients = 0');
    }

    const tier = this.tiersRepository.create({
      label: dto.label,
      min_clients: dto.minClients,
      max_clients: dto.maxClients ?? null,
      price: dto.price ?? null,
      is_active: dto.isActive === false ? 0 : 1,
    });

    await this.tiersRepository.save(tier);
    await this.validateAllTiersAfterChange();

    return tier;
  }

  calculateTierForClientCount(
    count: number,
    tiers: SaasPricingTier[],
  ): { tier: SaasPricingTier; negotiated: boolean } {
    const activeTiers = tiers
      .filter((t) => t.is_active)
      .sort((a, b) => a.min_clients - b.min_clients);

    const tier = activeTiers.find(
      (t) =>
        count >= t.min_clients &&
        (t.max_clients === null || count <= t.max_clients),
    );

    if (!tier) {
      throw new BadRequestException(
        `Nenhuma faixa ativa encontrada para ${count} clientes ativos`,
      );
    }

    return {
      tier,
      negotiated: tier.price === null,
    };
  }

  async getActiveClientCount(slug: string): Promise<number> {
    try {
      const [row] = await this.dataSource.query(
        `
        SELECT COUNT(DISTINCT c.client_id) AS total
        FROM \`provix_isp_${slug}\`.\`contracts\` c
        WHERE c.status = ?
      `,
        [ACTIVE_CONTRACT_STATUS],
      );
      return Number(row?.total ?? 0);
    } catch {
      return 0;
    }
  }

  async getBillingSuggestion(providerId: string) {
    const provider = await this.providersRepository.findOne({
      where: { id: providerId },
    });
    if (!provider) throw new NotFoundException('Provedor nao encontrado');

    const activeClients = await this.getActiveClientCount(provider.slug);
    const tiers = await this.list();
    const { tier, negotiated } = this.calculateTierForClientCount(
      activeClients,
      tiers,
    );

    return {
      activeClients,
      tierLabel: tier.label,
      price: tier.price !== null ? Number(tier.price) : null,
      negotiated,
    };
  }
}
