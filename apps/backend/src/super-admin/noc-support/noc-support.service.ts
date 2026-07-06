import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { v4 as uuidv4 } from 'uuid';
import { ActivityLogsService } from '../../isp/clients/activity-logs/activity-logs.service';
import { getClientIp } from '../../common/client-ip';
import { Request } from 'express';
import { GenerateImpersonationDto } from './dto/generate-impersonation.dto';
import { portalImpersonationExchangeUrl } from './noc-support-url.util';

export interface NocSupportClientSearchResult {
  providerSlug: string;
  providerName: string;
  clientId: number;
  clientName: string;
  cpfCnpj: string | null;
  contractId: number;
  contractStatus: string;
}

interface ProviderRow {
  id: string;
  slug: string;
  company_name: string;
  trade_name: string | null;
}

interface RawSearchRow {
  client_id: number;
  client_name: string;
  cpf_cnpj: string | null;
  contract_id: number;
  contract_status: string;
  relevance: number;
}

interface ClientContractRow {
  client_id: number;
  client_name: string;
  contract_id: number;
  contract_status: string;
}

interface ProviderBySlugRow {
  id: string;
  slug: string;
}

interface NocUserRow {
  name: string;
}

@Injectable()
export class NocSupportService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly jwtService: JwtService,
    private readonly activityLogsService: ActivityLogsService,
  ) {}

  async searchClients(query: string): Promise<NocSupportClientSearchResult[]> {
    const q = query?.trim() || '';
    if (q.length < 3) {
      return [];
    }

    const safeQ = q.replace(/[#%_]/g, '').trim();
    if (safeQ.length < 3) {
      return [];
    }

    const providers = await this.dataSource.query<ProviderRow[]>(
      `
      SELECT
        p.id,
        p.slug,
        p.company_name,
        p.trade_name
      FROM \`provix_core\`.\`providers\` p
      WHERE p.status IN ('active', 'trial')
      ORDER BY p.company_name ASC
    `,
    );

    const like = `%${safeQ}%`;
    const prefix = `${safeQ}%`;
    const digitsOnly = safeQ.replace(/\D/g, '');
    const digitsLike = digitsOnly.length >= 3 ? `%${digitsOnly}%` : null;

    const allResults: Array<NocSupportClientSearchResult & { relevance: number }> = [];
    const qLower = safeQ.toLowerCase();

    for (const provider of providers) {
      try {
        const schema = `provix_isp_${provider.slug}`;
        const providerName = provider.trade_name || provider.company_name;
        const providerMatched =
          provider.slug.toLowerCase().includes(qLower) ||
          provider.company_name.toLowerCase().includes(qLower) ||
          (provider.trade_name || '').toLowerCase().includes(qLower);

        let rows: RawSearchRow[];

        if (providerMatched) {
          rows = await this.dataSource.query<RawSearchRow[]>(
            `
            SELECT
              cl.id            AS client_id,
              cl.name          AS client_name,
              cl.cpf_cnpj,
              ct.id            AS contract_id,
              ct.status        AS contract_status,
              0                AS relevance
            FROM \`${schema}\`.\`clients\` cl
            INNER JOIN \`${schema}\`.\`contracts\` ct ON ct.client_id = cl.id
              AND ct.status != 'cancelled'
            INNER JOIN (
              SELECT client_id, MAX(id) AS max_id
              FROM \`${schema}\`.\`contracts\`
              WHERE status != 'cancelled'
              GROUP BY client_id
            ) latest ON latest.max_id = ct.id
            WHERE cl.status != 'cancelled'
            ORDER BY cl.name ASC
            LIMIT 20
          `,
          );
        } else {
          const params: Array<string> = [prefix, like, like, like];
          let digitsClause = '';

          if (digitsLike) {
            digitsClause = `
              OR REPLACE(REPLACE(REPLACE(cl.cpf_cnpj, '.', ''), '-', ''), '/', '') LIKE ?
              OR REPLACE(REPLACE(REPLACE(REPLACE(cl.phone, '(', ''), ')', ''), '-', ''), ' ', '') LIKE ?
            `;
            params.push(digitsLike, digitsLike);
          }

          rows = await this.dataSource.query<RawSearchRow[]>(
            `
            SELECT
              cl.id            AS client_id,
              cl.name          AS client_name,
              cl.cpf_cnpj,
              ct.id            AS contract_id,
              ct.status        AS contract_status,
              CASE
                WHEN cl.name LIKE ? THEN 0
                WHEN cl.name LIKE ? THEN 1
                ELSE 2
              END              AS relevance
            FROM \`${schema}\`.\`clients\` cl
            INNER JOIN \`${schema}\`.\`contracts\` ct ON ct.client_id = cl.id
              AND ct.status != 'cancelled'
            INNER JOIN (
              SELECT client_id, MAX(id) AS max_id
              FROM \`${schema}\`.\`contracts\`
              WHERE status != 'cancelled'
              GROUP BY client_id
            ) latest ON latest.max_id = ct.id
            WHERE cl.status != 'cancelled'
              AND (
                cl.name LIKE ?
                OR cl.phone LIKE ?
                ${digitsClause}
              )
            ORDER BY relevance ASC, cl.name ASC
            LIMIT 20
          `,
            params,
          );
        }

        for (const row of rows) {
          allResults.push({
            providerSlug: provider.slug,
            providerName,
            clientId: row.client_id,
            clientName: row.client_name,
            cpfCnpj: row.cpf_cnpj,
            contractId: row.contract_id,
            contractStatus: row.contract_status,
            relevance: row.relevance,
          });
        }
      } catch {
        continue;
      }
    }

    allResults.sort((a, b) => {
      if (a.relevance !== b.relevance) {
        return a.relevance - b.relevance;
      }
      return a.clientName.localeCompare(b.clientName, 'pt-BR');
    });

    return allResults.slice(0, 20).map(({ relevance: _r, ...rest }) => rest);
  }

  async generateImpersonation(
    dto: GenerateImpersonationDto,
    nocUser: { id: string; email?: string },
    req: Request,
  ): Promise<{ exchangeToken: string; exchangeUrl: string }> {
    const ipAddress = getClientIp(req) || undefined;

    const [provider] = await this.dataSource.query<ProviderBySlugRow[]>(
      `
      SELECT p.id, p.slug
      FROM \`provix_core\`.\`providers\` p
      WHERE p.slug = ? AND p.status IN ('active', 'trial')
      LIMIT 1
    `,
      [dto.providerSlug],
    );

    if (!provider) {
      throw new NotFoundException(
        `Provedor "${dto.providerSlug}" nao encontrado ou inativo`,
      );
    }

    const schema = `provix_isp_${dto.providerSlug}`;
    const [client] = await this.dataSource.query<ClientContractRow[]>(
      `
      SELECT
        cl.id     AS client_id,
        cl.name   AS client_name,
        ct.id     AS contract_id,
        ct.status AS contract_status
      FROM \`${schema}\`.\`clients\` cl
      INNER JOIN \`${schema}\`.\`contracts\` ct ON ct.client_id = cl.id
        AND ct.status != 'cancelled'
      WHERE cl.id = ?
        AND cl.status != 'cancelled'
      ORDER BY ct.id DESC
      LIMIT 1
    `,
      [dto.clientId],
    );

    if (!client) {
      throw new NotFoundException(
        `Cliente #${dto.clientId} nao encontrado em "${dto.providerSlug}" ou sem contrato ativo`,
      );
    }

    const [nocUserRow] = await this.dataSource.query<NocUserRow[]>(
      `SELECT name FROM \`provix_core\`.\`users\` WHERE id = ? LIMIT 1`,
      [nocUser.id],
    );
    const nocUserName = nocUserRow?.name || nocUser.email || 'Super Admin';

    const jti = uuidv4();
    const exchangeToken = this.jwtService.sign(
      {
        type: 'portal-impersonation-exchange',
        jti,
        sub: client.client_id,
        contract_id: client.contract_id,
        slug: dto.providerSlug,
      },
      { expiresIn: '60s' },
    );

    // Auditoria central: falha no INSERT nao impede a geracao do token (Parte 2/4).
    try {
      await this.dataSource.query(
        `
        INSERT INTO \`provix_core\`.\`noc_support_sessions\`
          (noc_user_id, noc_user_name, provider_id, provider_slug,
           client_id, contract_id, client_name, reason,
           exchange_token_jti, ip_address)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        [
          nocUser.id,
          nocUserName,
          provider.id,
          dto.providerSlug,
          client.client_id,
          client.contract_id,
          client.client_name,
          dto.reason.trim(),
          jti,
          ipAddress || null,
        ],
      );
    } catch (err) {
      console.error('[NocSupport] Falha ao registrar noc_support_sessions:', err);
    }

    // Log no provedor: falha nao impede a geracao do token (padrao ActivityLogsService).
    try {
      await this.activityLogsService.log(dto.providerSlug, {
        clientId: client.client_id,
        contractId: client.contract_id,
        application: 'provix-suporte-noc',
        userName: `NOC: ${nocUserName}`,
        action: `Acesso de suporte gerado pela equipe NOC — motivo: ${dto.reason.trim()}`,
        ipAddress,
      });
    } catch (err) {
      console.error('[NocSupport] Falha ao registrar activity_logs:', err);
    }

    return {
      exchangeToken,
      exchangeUrl: portalImpersonationExchangeUrl(dto.providerSlug, exchangeToken),
    };
  }
}
