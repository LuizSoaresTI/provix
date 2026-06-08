import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

@Injectable()
export class PortalAuthService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private jwtService: JwtService,
  ) {}

  async getProviderInfo(slug: string) {
    const [provider] = await this.dataSource.query(
      `
      SELECT
        p.slug,
        p.company_name,
        p.trade_name,
        p.phone,
        p.whatsapp,
        p.logo_url
      FROM provix_core.providers p
      WHERE p.slug = ? AND p.status IN ('active', 'trial')
      LIMIT 1
    `,
      [slug],
    );

    if (!provider) {
      throw new NotFoundException('Provedor nao encontrado');
    }

    const schema = `provix_isp_${slug}`;
    let companyLogo: string | null = null;
    try {
      const [cs] = await this.dataSource.query(
        `SELECT logo_url FROM \`${schema}\`.company_settings ORDER BY id DESC LIMIT 1`,
      );
      companyLogo = cs?.logo_url || null;
    } catch {
      companyLogo = null;
    }

    return {
      slug: provider.slug,
      company_name: provider.company_name,
      trade_name: provider.trade_name || provider.company_name,
      phone: provider.phone,
      whatsapp: provider.whatsapp,
      logo_url: companyLogo || provider.logo_url,
    };
  }

  async login(slug: string, cpfCnpj: string, password: string) {
    await this.getProviderInfo(slug);

    const cpfCnpjClean = cpfCnpj.replace(/\D/g, '');

    const [client] = await this.dataSource.query(
      `
      SELECT
        cl.id           AS client_id,
        cl.name         AS client_name,
        cl.cpf_cnpj,
        ct.id           AS contract_id,
        ct.status       AS contract_status,
        ct.portal_password_hash
      FROM \`provix_isp_${slug}\`.clients cl
      JOIN \`provix_isp_${slug}\`.contracts ct ON ct.client_id = cl.id
      WHERE REPLACE(REPLACE(REPLACE(cl.cpf_cnpj, '.', ''), '-', ''), '/', '') = ?
        AND cl.status = 'active'
        AND ct.status != 'cancelled'
        AND ct.portal_password_hash IS NOT NULL
      ORDER BY ct.id DESC
      LIMIT 1
    `,
      [cpfCnpjClean],
    );

    if (!client) {
      throw new UnauthorizedException('CPF/CNPJ ou senha incorretos');
    }

    const valid = await bcrypt.compare(password, client.portal_password_hash);
    if (!valid) {
      throw new UnauthorizedException('CPF/CNPJ ou senha incorretos');
    }

    const token = this.jwtService.sign({
      sub: client.client_id,
      contract_id: client.contract_id,
      slug,
      type: 'portal',
    });

    return {
      access_token: token,
      client_name: client.client_name,
      contract_status: client.contract_status,
    };
  }
}
