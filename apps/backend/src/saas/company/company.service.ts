import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Provider } from '../../providers/provider.entity';
import { UpdateCompanyDto } from './dto/update-company.dto';

@Injectable()
export class CompanyService {
  constructor(
    @InjectRepository(Provider)
    private providersRepository: Repository<Provider>,
  ) {}

  async getCompanyData(providerId: string) {
    const provider = await this.providersRepository.findOne({ where: { id: providerId } });
    if (!provider) throw new NotFoundException('Empresa não encontrada');
    return provider;
  }

  async updateCompanyData(providerId: string, dto: UpdateCompanyDto) {
    const provider = await this.getCompanyData(providerId);
    if (dto.name) provider.company_name = dto.name;
    if (dto.tradeName !== undefined) (provider as any).trade_name = dto.tradeName;
    if (dto.cnpj !== undefined) provider.cnpj = dto.cnpj;
    if (dto.street !== undefined) (provider as any).street = dto.street;
    if (dto.number !== undefined) (provider as any).number = dto.number;
    if (dto.complement !== undefined) (provider as any).complement = dto.complement;
    if (dto.neighborhood !== undefined) (provider as any).neighborhood = dto.neighborhood;
    if (dto.city !== undefined) (provider as any).city = dto.city;
    if (dto.state !== undefined) (provider as any).state = dto.state;
    if (dto.zipCode !== undefined) (provider as any).zip_code = dto.zipCode;
    if (dto.contactPhone !== undefined) provider.phone = dto.contactPhone;
    if (dto.contactEmail !== undefined) provider.email = dto.contactEmail;
    if (dto.website !== undefined) provider.website = dto.website;
    return this.providersRepository.save(provider);
  }
}
