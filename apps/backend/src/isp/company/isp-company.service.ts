import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Provider } from '../../providers/provider.entity';
import { SaveCompanySettingsDto } from './dto/save-company-settings.dto';
import { getUploadsDir } from '../../common/paths';
import { parseDueDays, serializeDueDays } from './due-days.util';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class IspCompanyService {
  constructor(
    @InjectRepository(Provider) private providersRepo: Repository<Provider>,
    @InjectDataSource() private dataSource: DataSource,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  private async getProviderBySlug(slug: string) {
    const provider = await this.providersRepo.findOne({ where: { slug } });
    if (!provider) throw new NotFoundException('Provedor nao encontrado');
    return provider;
  }

  private async getOrCreateSettings(slug: string) {
    const s = this.schema(slug);
    const [row] = await this.dataSource.query(
      `SELECT * FROM \`${s}\`.company_settings ORDER BY id DESC LIMIT 1`,
    );
    if (row) return row;
    await this.dataSource.query(`INSERT INTO \`${s}\`.company_settings () VALUES ()`);
    const [created] = await this.dataSource.query(
      `SELECT * FROM \`${s}\`.company_settings ORDER BY id DESC LIMIT 1`,
    );
    return created;
  }

  async getSettings(slug: string) {
    const provider = await this.getProviderBySlug(slug);
    const settings = await this.getOrCreateSettings(slug);
    return {
      company_name: provider.company_name,
      trade_name: provider.trade_name,
      cnpj: provider.cnpj,
      street: provider.street,
      number: provider.number,
      complement: provider.complement,
      neighborhood: provider.neighborhood,
      city: provider.city,
      state: provider.state,
      zip_code: provider.zip_code,
      phone: provider.phone,
      whatsapp: provider.whatsapp,
      email: provider.email,
      website: provider.website,
      logo_url: settings.logo_url || provider.logo_url,
      logo_print_url: settings.logo_print_url,
      boleto_footer_message: settings.boleto_footer_message,
      boleto_address: settings.boleto_address,
      os_default_note: settings.os_default_note,
      allowed_due_days: parseDueDays(settings.allowed_due_days),
    };
  }

  async saveSettings(slug: string, dto: SaveCompanySettingsDto) {
    const dueDaysCsv =
      dto.allowedDueDays !== undefined ? serializeDueDays(dto.allowedDueDays) : undefined;
    const provider = await this.getProviderBySlug(slug);
    const settings = await this.getOrCreateSettings(slug);

    if (dto.name) provider.company_name = dto.name;
    if (dto.tradeName !== undefined) provider.trade_name = dto.tradeName;
    if (dto.cnpj !== undefined) provider.cnpj = dto.cnpj;
    if (dto.street !== undefined) provider.street = dto.street;
    if (dto.number !== undefined) provider.number = dto.number;
    if (dto.complement !== undefined) provider.complement = dto.complement;
    if (dto.neighborhood !== undefined) provider.neighborhood = dto.neighborhood;
    if (dto.city !== undefined) provider.city = dto.city;
    if (dto.state !== undefined) provider.state = dto.state;
    if (dto.zipCode !== undefined) provider.zip_code = dto.zipCode;
    if (dto.contactPhone !== undefined) provider.phone = dto.contactPhone;
    if (dto.whatsapp !== undefined) provider.whatsapp = dto.whatsapp;
    if (dto.contactEmail !== undefined) provider.email = dto.contactEmail;
    if (dto.website !== undefined) provider.website = dto.website;
    await this.providersRepo.save(provider);

    const updates: string[] = [];
    const params: any[] = [];
    if (dto.boletoFooterMessage !== undefined) {
      updates.push('boleto_footer_message = ?');
      params.push(dto.boletoFooterMessage);
    }
    if (dto.boletoAddress !== undefined) {
      updates.push('boleto_address = ?');
      params.push(dto.boletoAddress);
    }
    if (dto.osDefaultNote !== undefined) {
      updates.push('os_default_note = ?');
      params.push(dto.osDefaultNote);
    }
    if (dueDaysCsv !== undefined) {
      updates.push('allowed_due_days = ?');
      params.push(dueDaysCsv);
    }
    if (updates.length) {
      params.push(settings.id);
      await this.dataSource.query(
        `UPDATE \`${this.schema(slug)}\`.company_settings SET ${updates.join(', ')} WHERE id = ?`,
        params,
      );
    }

    return this.getSettings(slug);
  }

  async uploadLogo(slug: string, file: Express.Multer.File, print = false) {
    const settings = await this.getOrCreateSettings(slug);
    const dir = getUploadsDir(slug, 'empresa');
    const ext = path.extname(file.originalname) || '.png';
    const filename = print ? `logo-print-${Date.now()}${ext}` : `logo-${Date.now()}${ext}`;
    fs.writeFileSync(path.join(dir, filename), file.buffer);
    const url = `/uploads/${slug}/empresa/${filename}`;
    const col = print ? 'logo_print_url' : 'logo_url';
    await this.dataSource.query(
      `UPDATE \`${this.schema(slug)}\`.company_settings SET ${col} = ? WHERE id = ?`,
      [url, settings.id],
    );
    if (!print) {
      const provider = await this.getProviderBySlug(slug);
      provider.logo_url = url;
      await this.providersRepo.save(provider);
    }
    return { [col]: url };
  }
}
