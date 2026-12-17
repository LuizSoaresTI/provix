import { Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { isValidProviderSlugFormat } from '../common/provider-slug';
import { ActivityLogsService } from '../isp/clients/activity-logs/activity-logs.service';

interface SupportSessionRow {
  id: number;
  noc_user_name: string;
  client_id: number;
  contract_id: number;
  provider_slug: string;
  exchanged_at: Date | string | null;
}

interface ExchangeTokenPayload {
  type?: string;
  jti?: string;
  sub?: number;
  contract_id?: number;
  slug?: string;
}

const PORTAL_LOGIN_DENIED = 'CPF/CNPJ ou senha incorretos';

@Injectable()
export class PortalAuthService {
  private readonly logger = new Logger(PortalAuthService.name);

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private jwtService: JwtService,
    private activityLogs: ActivityLogsService,
  ) {}

  async getProviderInfo(slug: string) {
    if (!isValidProviderSlugFormat(slug)) {
      throw new NotFoundException('Provedor nao encontrado');
    }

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
    let collapsedLogo: string | null = null;
    let companyLogo: string | null = null;
    try {
      const [cs] = await this.dataSource.query(
        `SELECT logo_url, logo_collapsed_url FROM \`${schema}\`.company_settings ORDER BY id DESC LIMIT 1`,
      );
      collapsedLogo = cs?.logo_collapsed_url || null;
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
      logo_collapsed_url: collapsedLogo,
      logo_url: companyLogo || provider.logo_url,
    };
  }

  async login(slug: string, cpfCnpj: string, password: string, ip?: string | null) {
    await this.getProviderInfo(slug);

    const cpfCnpjClean = String(cpfCnpj ?? '').replace(/\D/g, '');

    const contracts = await this.dataSource.query(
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
      ORDER BY
        CASE
          WHEN EXISTS (
            SELECT 1 FROM \`provix_isp_${slug}\`.invoices inv
            WHERE inv.contract_id = ct.id AND inv.status IN ('pending', 'overdue')
          ) THEN 0
          ELSE 1
        END ASC,
        ct.id DESC
      LIMIT 20
    `,
      [cpfCnpjClean],
    );

    if (!contracts?.length) {
      await this.recordUnmatchedPortalLogin(slug, cpfCnpjClean, ip);
      throw new UnauthorizedException(PORTAL_LOGIN_DENIED);
    }

    let client: (typeof contracts)[number] | null = null;
    let comparedHash = false;
    for (const row of contracts) {
      const hash = row?.portal_password_hash;
      if (typeof hash !== 'string' || !hash.startsWith('$2')) continue;
      comparedHash = true;
      try {
        if (await bcrypt.compare(password, hash)) {
          client = row;
          break;
        }
      } catch {
        continue;
      }
    }

    if (!client) {
      await this.recordDeniedPortalLogin(
        slug,
        contracts,
        comparedHash ? 'senha incorreta' : 'senha da central nao cadastrada',
        ip,
      );
      throw new UnauthorizedException(PORTAL_LOGIN_DENIED);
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

  private async recordDeniedPortalLogin(
    slug: string,
    contracts: Array<{ client_id: number; contract_id: number }>,
    reason: string,
    ip?: string | null,
  ) {
    const seen = new Set<number>();
    for (const row of contracts) {
      const clientId = Number(row.client_id);
      if (!clientId || seen.has(clientId)) continue;
      seen.add(clientId);
      await this.writePortalLoginFailure(slug, clientId, Number(row.contract_id) || null, reason, ip);
    }
  }

  private async recordUnmatchedPortalLogin(slug: string, cpfCnpjClean: string, ip?: string | null) {
    if (!cpfCnpjClean) return;

    const rows = await this.dataSource.query(
      `
      SELECT
        cl.id AS client_id,
        cl.status AS client_status,
        ct.id AS contract_id,
        ct.status AS contract_status,
        ct.portal_password_hash
      FROM \`provix_isp_${slug}\`.clients cl
      LEFT JOIN \`provix_isp_${slug}\`.contracts ct ON ct.client_id = cl.id
      WHERE REPLACE(REPLACE(REPLACE(cl.cpf_cnpj, '.', ''), '-', ''), '/', '') = ?
      LIMIT 50
    `,
      [cpfCnpjClean],
    );

    const byClient = new Map<number, typeof rows>();
    for (const row of rows || []) {
      const clientId = Number(row.client_id);
      if (!clientId) continue;
      const list = byClient.get(clientId) || [];
      list.push(row);
      byClient.set(clientId, list);
    }

    for (const [clientId, list] of byClient) {
      const contracts = list.filter((row) => row.contract_id != null);
      const openContracts = contracts.filter((row) => row.contract_status !== 'cancelled');
      const clientStatus = String(list[0]?.client_status || '');
      let reason = 'acesso recusado';
      let contractId: number | null = openContracts[0]?.contract_id ?? contracts[0]?.contract_id ?? null;

      if (clientStatus !== 'active') {
        reason = `cliente com status ${clientStatus}`;
      } else if (!openContracts.length) {
        reason = 'nenhum contrato disponivel';
      } else if (!openContracts.some((row) => row.portal_password_hash)) {
        reason = 'senha da central nao cadastrada';
        contractId = openContracts[0].contract_id;
      }

      await this.writePortalLoginFailure(slug, clientId, contractId ? Number(contractId) : null, reason, ip);
    }
  }

  private async writePortalLoginFailure(
    slug: string,
    clientId: number,
    contractId: number | null,
    reason: string,
    ip?: string | null,
  ) {
    try {
      await this.activityLogs.log(slug, {
        clientId,
        contractId: contractId ?? undefined,
        application: 'central',
        userName: 'Central do Cliente',
        relatedObject: contractId ? `Contrato #${contractId}` : 'Central do Cliente',
        action: `Acesso a central recusado — ${reason}`,
        ipAddress: ip || undefined,
      });
    } catch (err: any) {
      this.logger.warn(`Falha ao registrar acesso recusado da central: ${err?.message || err}`);
    }
  }

  async exchangeSupportToken(slug: string, exchangeToken: string) {
    await this.getProviderInfo(slug);

    let payload: ExchangeTokenPayload;
    try {
      payload = this.jwtService.verify<ExchangeTokenPayload>(exchangeToken);
    } catch (err: any) {
      if (err?.name === 'TokenExpiredError') {
        throw new UnauthorizedException('Link de acesso expirado, gere um novo');
      }
      throw new UnauthorizedException('Acesso nao autorizado');
    }

    if (payload?.type !== 'portal-impersonation-exchange' || !payload.jti) {
      throw new UnauthorizedException('Acesso nao autorizado');
    }

    if (payload.slug !== slug) {
      throw new UnauthorizedException('Acesso nao autorizado');
    }

    const [session] = await this.dataSource.query<SupportSessionRow[]>(
      `
      SELECT
        id,
        noc_user_name,
        client_id,
        contract_id,
        provider_slug,
        exchanged_at
      FROM \`provix_core\`.\`noc_support_sessions\`
      WHERE exchange_token_jti = ?
      LIMIT 1
    `,
      [payload.jti],
    );

    if (!session) {
      throw new UnauthorizedException('Acesso nao autorizado');
    }

    if (session.exchanged_at != null) {
      throw new UnauthorizedException('Este link de acesso ja foi utilizado');
    }

    if (
      session.provider_slug !== slug ||
      Number(session.client_id) !== Number(payload.sub) ||
      Number(session.contract_id) !== Number(payload.contract_id)
    ) {
      throw new UnauthorizedException('Acesso nao autorizado');
    }

    const updateResult = await this.dataSource.query(
      `
      UPDATE \`provix_core\`.\`noc_support_sessions\`
      SET
        exchanged_at = NOW(),
        session_expires_at = NOW() + INTERVAL 2 HOUR
      WHERE exchange_token_jti = ?
        AND exchanged_at IS NULL
    `,
      [payload.jti],
    );

    const affected =
      typeof updateResult?.affectedRows === 'number'
        ? updateResult.affectedRows
        : updateResult?.[0]?.affectedRows;

    if (!affected) {
      throw new UnauthorizedException('Este link de acesso ja foi utilizado');
    }

    const schema = `provix_isp_${slug}`;
    const [client] = await this.dataSource.query(
      `
      SELECT
        cl.name         AS client_name,
        ct.status       AS contract_status
      FROM \`${schema}\`.\`clients\` cl
      INNER JOIN \`${schema}\`.\`contracts\` ct ON ct.id = ?
      WHERE cl.id = ?
      LIMIT 1
    `,
      [session.contract_id, session.client_id],
    );

    if (!client) {
      throw new UnauthorizedException('Acesso nao autorizado');
    }

    const accessToken = this.jwtService.sign(
      {
        sub: session.client_id,
        contract_id: session.contract_id,
        slug,
        type: 'portal',
        impersonated: true,
        nocUserName: session.noc_user_name,
      },
      { expiresIn: '2h' },
    );

    return {
      access_token: accessToken,
      client_name: client.client_name,
      contract_status: client.contract_status,
      impersonated: true,
    };
  }
}
