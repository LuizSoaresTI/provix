import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as crypto from 'crypto';

export type ApiKeyContext = {
  providerSlug: string;
  providerId: string;
  keyId: number;
  keyName?: string;
};

@Injectable()
export class ApiKeysService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  private tokenPreview(token: string) {
    return `${token.slice(0, 8)}...${token.slice(-4)}`;
  }

  async generate(providerId: string, providerSlug: string, name: string, createdBy: string) {
    try {
      if (!providerId || !providerSlug) {
        throw new BadRequestException('Provedor invalido para geracao da chave');
      }
      if (!name?.trim()) {
        throw new BadRequestException('Nome da chave e obrigatorio');
      }

      const token = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const token_preview = this.tokenPreview(token);

      const result = await this.dataSource.query(
        `
        INSERT INTO \`provix_core\`.\`isp_api_keys\`
          (provider_id, provider_slug, name, token_hash, token_preview, created_by)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
        [providerId, providerSlug, name.trim(), tokenHash, token_preview, createdBy || null],
      );

      const [row] = await this.dataSource.query(
        `
        SELECT id, name, token_preview, created_at
        FROM \`provix_core\`.\`isp_api_keys\`
        WHERE id = ?
        LIMIT 1
      `,
        [result.insertId],
      );

      return {
        id: row.id,
        name: row.name,
        token,
        token_preview: row.token_preview,
        created_at: row.created_at,
      };
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new InternalServerErrorException('Erro ao gerar chave de API');
    }
  }

  async list(providerSlug: string) {
    try {
      return this.dataSource.query(
        `
        SELECT
          id,
          provider_id,
          provider_slug,
          name,
          token_preview,
          is_active,
          last_used_at,
          created_by,
          created_at,
          revoked_at
        FROM \`provix_core\`.\`isp_api_keys\`
        WHERE provider_slug = ?
        ORDER BY created_at DESC
      `,
        [providerSlug],
      );
    } catch {
      throw new InternalServerErrorException('Erro ao listar chaves de API');
    }
  }

  async revoke(id: number, providerSlug: string) {
    try {
      const [existing] = await this.dataSource.query(
        `
        SELECT id, provider_slug, is_active
        FROM \`provix_core\`.\`isp_api_keys\`
        WHERE id = ? AND provider_slug = ?
        LIMIT 1
      `,
        [id, providerSlug],
      );

      if (!existing) {
        throw new NotFoundException('Chave de API nao encontrada para este provedor');
      }

      await this.dataSource.query(
        `
        UPDATE \`provix_core\`.\`isp_api_keys\`
        SET is_active = 0, revoked_at = NOW()
        WHERE id = ? AND provider_slug = ?
      `,
        [id, providerSlug],
      );

      return { message: 'Chave de API revogada com sucesso' };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException('Erro ao revogar chave de API');
    }
  }

  async validateToken(token: string): Promise<ApiKeyContext | null> {
    try {
      if (!token || typeof token !== 'string') return null;

      const incomingHash = crypto.createHash('sha256').update(token).digest('hex');
      const [row] = await this.dataSource.query(
        `
        SELECT provider_slug, provider_id, id, name, token_hash
        FROM \`provix_core\`.\`isp_api_keys\`
        WHERE token_hash = ?
          AND is_active = 1
          AND revoked_at IS NULL
        LIMIT 1
      `,
        [incomingHash],
      );

      if (!row) return null;
      if (!this.tokenHashEquals(incomingHash, String(row.token_hash || ''))) {
        return null;
      }

      await this.dataSource.query(
        `
        UPDATE \`provix_core\`.\`isp_api_keys\`
        SET last_used_at = NOW()
        WHERE id = ?
      `,
        [row.id],
      );

      return {
        providerSlug: row.provider_slug,
        providerId: row.provider_id,
        keyId: row.id,
        keyName: row.name,
      };
    } catch (error) {
      if (error instanceof InternalServerErrorException) throw error;
      throw new InternalServerErrorException('Erro ao validar token de API');
    }
  }

  /**
   * Defesa em profundidade: o lookup ja e indexado no MySQL (hash SHA-256).
   * A comparacao em JS usa tempo constante; tamanho diferente = nao bate
   * (SHA-256 hex tem sempre 64 chars / 32 bytes).
   */
  private tokenHashEquals(computedHex: string, storedHex: string): boolean {
    let computed: Buffer;
    let stored: Buffer;
    try {
      computed = Buffer.from(computedHex, 'hex');
      stored = Buffer.from(storedHex, 'hex');
    } catch {
      return false;
    }
    if (computed.length !== stored.length || computed.length === 0) {
      return false;
    }
    return crypto.timingSafeEqual(computed, stored);
  }
}
