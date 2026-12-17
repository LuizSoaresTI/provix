import { randomUUID } from 'crypto';
import { LogoKind, prepareCompanyLogo } from './company-logo';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Provider } from '../../providers/provider.entity';
import { SaveCompanySettingsDto } from './dto/save-company-settings.dto';
import { getCertsDir, getUploadsDir } from '../../common/paths';
import { decrypt, encrypt } from '../../common/utils/crypto.util';
import { parseDueDays, serializeDueDays } from './due-days.util';
import { readA1Certificate, signPdfWithA1 } from './a1-certificate.util';
import * as fs from 'fs';
import * as path from 'path';

const A1_FILE = 'assinatura-a1.pfx';
const A1_REQUIRED = 'Cadastre o certificado A1 e a senha para ativar o modulo de assinatura eletronica.';

@Injectable()
export class IspCompanyService {
  private readonly logger = new Logger(IspCompanyService.name);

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
      status: provider.status,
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
      logo_collapsed_url: settings.logo_collapsed_url || null,
      logo_print_url: settings.logo_print_url,
      boleto_footer_message: settings.boleto_footer_message,
      boleto_address: settings.boleto_address,
      os_default_note: settings.os_default_note,
      allowed_due_days: parseDueDays(settings.allowed_due_days),
      signature_module_enabled: Number(settings.signature_module_enabled) === 1,
      signature_certificate: settings.signature_cert_path && settings.signature_cert_password
        ? {
            subject: settings.signature_cert_subject || '',
            not_after: settings.signature_cert_not_after || null,
          }
        : null,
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

  async uploadLogo(slug: string, file: Express.Multer.File, kind: LogoKind) {
    const buffer = await prepareCompanyLogo(file, kind);
    const settings = await this.getOrCreateSettings(slug);
    const col = { logo: 'logo_url', 'logo-print': 'logo_print_url', 'logo-collapsed': 'logo_collapsed_url' }[kind];
    const filename = `${kind}-${randomUUID()}.png`;
    const url = `/uploads/${slug}/empresa/${filename}`;
    await fs.promises.writeFile(path.join(getUploadsDir(slug, 'empresa'), filename), buffer);
    await this.dataSource.query(
      `UPDATE \`${this.schema(slug)}\`.company_settings SET ${col} = ? WHERE id = ?`,
      [url, settings.id],
    );
    if (kind === 'logo') {
      const provider = await this.getProviderBySlug(slug);
      provider.logo_url = url;
      await this.providersRepo.save(provider);
    }
    return { [col]: url };
  }

  async saveSignatureCertificate(slug: string, file: Express.Multer.File | undefined, password: string | undefined) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Envie o arquivo do certificado A1.');
    }
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext !== '.pfx' && ext !== '.p12') {
      throw new BadRequestException('O certificado A1 precisa ser um arquivo .pfx ou .p12.');
    }
    const secret = String(password || '');
    if (!secret.trim()) {
      throw new BadRequestException('Informe a senha do certificado A1.');
    }

    let info: { subject: string; notAfter: Date };
    try {
      info = readA1Certificate(file.buffer, secret);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : A1_REQUIRED);
    }

    const dir = getCertsDir(slug);
    fs.writeFileSync(path.join(dir, A1_FILE), file.buffer);
    const settings = await this.getOrCreateSettings(slug);
    const notAfter = info.notAfter.toISOString().slice(0, 19).replace('T', ' ');
    await this.dataSource.query(
      `UPDATE \`${this.schema(slug)}\`.company_settings
       SET signature_cert_path = ?, signature_cert_password = ?, signature_cert_pfx = ?, signature_cert_subject = ?, signature_cert_not_after = ?
       WHERE id = ?`,
      [A1_FILE, encrypt(secret), file.buffer, info.subject, notAfter, settings.id],
    );
    return this.getSettings(slug);
  }

  async setSignatureModule(slug: string, enabled: boolean) {
    const settings = await this.getOrCreateSettings(slug);
    if (enabled) {
      await this.openStoredCertificate(slug, settings);
    }
    await this.dataSource.query(
      `UPDATE \`${this.schema(slug)}\`.company_settings SET signature_module_enabled = ? WHERE id = ?`,
      [enabled ? 1 : 0, settings.id],
    );
    return this.getSettings(slug);
  }

  async signatureModuleEnabled(slug: string): Promise<boolean> {
    const [row] = await this.dataSource.query(
      `SELECT signature_module_enabled AS enabled
       FROM \`${this.schema(slug)}\`.company_settings
       ORDER BY id DESC LIMIT 1`,
    );
    return Number(row?.enabled) === 1;
  }

  async signContractPdf(slug: string, pdf: Buffer, location: string): Promise<Buffer> {
    if (!(await this.signatureModuleEnabled(slug))) return pdf;
    const settings = await this.getOrCreateSettings(slug);
    const opened = await this.openStoredCertificate(slug, settings);
    const provider = await this.getProviderBySlug(slug);
    try {
      return await signPdfWithA1(pdf, opened.buffer, opened.password, {
        name: provider.trade_name || provider.company_name || 'Provix',
        reason: 'Assinatura eletronica do contrato',
        location: location || provider.city || ' ',
        contactInfo: provider.email || ' ',
      });
    } catch (error) {
      this.logger.error(
        `Falha ao assinar PDF com A1 (slug=${slug}): ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new BadRequestException('Nao foi possivel assinar o PDF com o certificado A1.');
    }
  }

  private async openStoredCertificate(slug: string, settings: { signature_cert_path?: string | null; signature_cert_password?: string | null; signature_cert_pfx?: Buffer | null }) {
    if (!settings.signature_cert_password) {
      throw new BadRequestException(A1_REQUIRED);
    }
    const stored = settings.signature_cert_pfx;
    const fromDb = Buffer.isBuffer(stored) ? stored : stored ? Buffer.from(stored) : Buffer.alloc(0);
    let buffer = fromDb.length ? fromDb : Buffer.alloc(0);
    if (!buffer.length && settings.signature_cert_path) {
      const filePath = path.join(getCertsDir(slug), path.basename(settings.signature_cert_path));
      if (fs.existsSync(filePath)) buffer = fs.readFileSync(filePath);
    }
    if (!buffer.length) {
      throw new BadRequestException(A1_REQUIRED);
    }
    let password = '';
    try {
      password = decrypt(settings.signature_cert_password);
    } catch {
      throw new BadRequestException(A1_REQUIRED);
    }
    try {
      readA1Certificate(buffer, password);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : A1_REQUIRED);
    }
    return { buffer, password };
  }
}
