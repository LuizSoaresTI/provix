import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import * as dgram from 'dgram';
import * as http from 'http';
import * as https from 'https';
import * as radius from 'radius';
import { execFile } from 'child_process';
import { promisify } from 'util';
import {
  DEFAULT_BLOCKED_CIDR,
  FRAMED_IP_ADDRESS,
  FRAMED_POOL,
  HUAWEI_FRAMED_POOL,
  RADIUS_ACCT_NOT_STALE_SQL,
  RADIUS_BLOCKED_POOL,
  RADIUS_SUSPENDED_PROFILE_MBPS,
  buildHuaweiBandwidthAttributes,
  buildRadiusUsername,
} from './huawei-vsa.util';
import { normalizeMacAddress } from '../../common/utils/normalize-mac.util';

const execFileAsync = promisify(execFile);

/** Fallback CoA/Disconnect (porta 3799). Usado se o provedor nao tiver radius_coa_port. */
const DEFAULT_COA_PORT = 3799;

function mysqlAffectedRows(result: unknown): number {
  if (result && typeof result === 'object' && 'affectedRows' in result) {
    return Number((result as { affectedRows?: number }).affectedRows) || 0;
  }
  if (Array.isArray(result) && result[0] && typeof result[0] === 'object' && 'affectedRows' in result[0]) {
    return Number((result[0] as { affectedRows?: number }).affectedRows) || 0;
  }
  return 0;
}

@Injectable()
export class RadiusService {
  private readonly logger = new Logger(RadiusService.name);
  private readonly RADIUS_SCHEMA = 'provix_radius';

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private configService: ConfigService,
  ) {}

  /**
   * Espelha syncPppoeSecret do MikrotikService: DELETE+INSERT (transacao)
   * em radcheck (Cleartext-Password) + radreply (banda Huawei).
   * Sem conceito de "desabilitado" — so escreve credencial ativa.
   *
   * Idempotente: pode ser chamado de novo com seguranca. Apaga TODOS os
   * atributos do username atual (incl. Calling-Station-Id, Framed-IP-Address,
   * Framed-Pool) e recria so senha + banda do plano. Nao limpa logins
   * orfaos de troca anterior — so o username derivado do contrato atual.
   */
  async syncRadiusCredential(
    providerSlug: string,
    nasHost: string,
    pppoeUsername: string,
    pppoePassword: string,
    downloadMbps: number,
    uploadMbps: number,
  ): Promise<{
    username: string;
    downloadMbps: number;
    uploadMbps: number;
    radcheck: Array<{ attribute: string; op: string; value: string }>;
    radreply: Array<{ attribute: string; op: string; value: string }>;
  }> {
    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const s = this.RADIUS_SCHEMA;
    const attrs = buildHuaweiBandwidthAttributes(downloadMbps, uploadMbps);

    await this.dataSource.transaction(async (manager: EntityManager) => {
      await manager.query(
        `DELETE FROM \`${s}\`.\`radcheck\` WHERE username = ? AND provider_slug = ?`,
        [username, providerSlug],
      );
      await manager.query(
        `INSERT INTO \`${s}\`.\`radcheck\`
          (provider_slug, username, attribute, op, value, is_active)
         VALUES (?, ?, 'Cleartext-Password', ':=', ?, 1)`,
        [providerSlug, username, pppoePassword],
      );

      await manager.query(
        `DELETE FROM \`${s}\`.\`radreply\` WHERE username = ? AND provider_slug = ?`,
        [username, providerSlug],
      );
      for (const attr of attrs) {
        await manager.query(
          `INSERT INTO \`${s}\`.\`radreply\`
            (provider_slug, username, attribute, op, value)
           VALUES (?, ?, ?, ?, ?)`,
          [providerSlug, username, attr.attribute, attr.op, attr.value],
        );
      }
    });

    this.logger.log(
      `RADIUS sync OK user=${username} nasHost=${nasHost || '-'} down=${downloadMbps} up=${uploadMbps}`,
    );

    return this.getRadiusCredentialSnapshot(
      providerSlug,
      pppoeUsername,
      downloadMbps,
      uploadMbps,
    );
  }

  /** Le radcheck/radreply atuais do username (senha mascarada). */
  async getRadiusCredentialSnapshot(
    providerSlug: string,
    pppoeUsername: string,
    downloadMbps?: number,
    uploadMbps?: number,
  ): Promise<{
    username: string;
    downloadMbps: number;
    uploadMbps: number;
    radcheck: Array<{ attribute: string; op: string; value: string }>;
    radreply: Array<{ attribute: string; op: string; value: string }>;
  }> {
    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const s = this.RADIUS_SCHEMA;

    const checkRows: Array<{ attribute: string; op: string; value: string }> =
      await this.dataSource.query(
        `SELECT attribute, op, value FROM \`${s}\`.\`radcheck\`
         WHERE username = ? AND provider_slug = ?
         ORDER BY attribute`,
        [username, providerSlug],
      );
    const replyRows: Array<{ attribute: string; op: string; value: string }> =
      await this.dataSource.query(
        `SELECT attribute, op, value FROM \`${s}\`.\`radreply\`
         WHERE username = ? AND provider_slug = ?
         ORDER BY attribute`,
        [username, providerSlug],
      );

    return {
      username,
      downloadMbps: Number(downloadMbps || 0),
      uploadMbps: Number(uploadMbps || 0),
      radcheck: checkRows.map((r) => ({
        attribute: String(r.attribute),
        op: String(r.op),
        value: r.attribute === 'Cleartext-Password' ? '***' : String(r.value ?? ''),
      })),
      radreply: replyRows.map((r) => ({
        attribute: String(r.attribute),
        op: String(r.op),
        value: String(r.value ?? ''),
      })),
    };
  }

  /** Espelha changePppoeProfile — suspender (1/1) ou restaurar banda do plano. */
  async updateRadiusBandwidth(
    providerSlug: string,
    pppoeUsername: string,
    downloadMbps: number,
    uploadMbps: number,
  ): Promise<void> {
    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const s = this.RADIUS_SCHEMA;
    const attrs = buildHuaweiBandwidthAttributes(downloadMbps, uploadMbps);

    await this.dataSource.transaction(async (manager: EntityManager) => {
      await manager.query(
        `DELETE FROM \`${s}\`.\`radreply\` WHERE username = ? AND provider_slug = ?`,
        [username, providerSlug],
      );
      for (const attr of attrs) {
        await manager.query(
          `INSERT INTO \`${s}\`.\`radreply\`
            (provider_slug, username, attribute, op, value)
           VALUES (?, ?, ?, ?, ?)`,
          [providerSlug, username, attr.attribute, attr.op, attr.value],
        );
      }
    });

    this.logger.log(
      `RADIUS bandwidth OK user=${username} down=${downloadMbps} up=${uploadMbps}`,
    );
  }

  /**
   * Primeiro IPv4 livre na faixa de bloqueio (sessoes abertas em radacct
   * + Framed-IP-Address ja gravados em radreply). Comparacao via INET_ATON.
   */
  async findAvailableBlockedIp(
    cidr: string,
    nasHost: string,
    runner?: EntityManager | DataSource,
  ): Promise<string> {
    void nasHost;
    const db = runner ?? this.dataSource;
    const parsed = String(cidr || '')
      .trim()
      .match(/^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/);
    if (!parsed) {
      throw new Error(`CIDR de bloqueio invalido: ${cidr}`);
    }

    const baseIp = parsed[1];
    const prefix = Number(parsed[2]);
    if (!Number.isInteger(prefix) || prefix < 8 || prefix > 30) {
      throw new Error(`Prefixo CIDR de bloqueio invalido: ${cidr}`);
    }

    const hostBits = 32 - prefix;
    const totalUsable = Math.pow(2, hostBits) - 2;
    const baseParts = baseIp.split('.').map(Number);
    if (baseParts.length !== 4 || baseParts.some((n) => n < 0 || n > 255)) {
      throw new Error(`CIDR de bloqueio invalido: ${cidr}`);
    }
    const baseNum =
      ((baseParts[0] << 24) >>> 0) +
      ((baseParts[1] << 16) >>> 0) +
      ((baseParts[2] << 8) >>> 0) +
      (baseParts[3] >>> 0);

    // Pula rede (.0) e o gateway tipico (.1); ultimo usavel e o broadcast-1.
    const rangeStart = this.ipNumToString(baseNum + 2);
    const rangeEnd = this.ipNumToString(baseNum + totalUsable);

    const usedAcct: Array<{ framedipaddress: string }> = await db.query(
      `SELECT DISTINCT framedipaddress FROM \`${this.RADIUS_SCHEMA}\`.\`radacct\`
       WHERE framedipaddress IS NOT NULL AND framedipaddress != ''
         AND INET_ATON(framedipaddress) BETWEEN INET_ATON(?) AND INET_ATON(?)
         AND acctstoptime IS NULL`,
      [rangeStart, rangeEnd],
    );
    const usedReply: Array<{ value: string }> = await db.query(
      `SELECT DISTINCT value FROM \`${this.RADIUS_SCHEMA}\`.\`radreply\`
       WHERE attribute = ?
         AND value IS NOT NULL AND value != ''
         AND INET_ATON(value) BETWEEN INET_ATON(?) AND INET_ATON(?)`,
      [FRAMED_IP_ADDRESS, rangeStart, rangeEnd],
    );

    const usedIps = new Set<string>([
      ...usedAcct.map((r) => String(r.framedipaddress || '').trim()),
      ...usedReply.map((r) => String(r.value || '').trim()),
    ]);

    for (let offset = 2; offset <= totalUsable; offset++) {
      const candidate = this.ipNumToString(baseNum + offset);
      if (!usedIps.has(candidate)) {
        return candidate;
      }
    }

    throw new Error(
      `Nenhum IP disponivel na faixa de bloqueio ${cidr} -- todos os enderecos usaveis estao em uso`,
    );
  }

  private ipNumToString(ipNum: number): string {
    return [
      (ipNum >>> 24) & 255,
      (ipNum >>> 16) & 255,
      (ipNum >>> 8) & 255,
      ipNum & 255,
    ].join('.');
  }

  /**
   * Suspende/reativa no radreply.
   * Suspensao (caminho padrao, igual SGP): banda 1/1 + Framed-IP-Address
   * alocado dinamicamente na faixa do NAS. Framed-Pool fica so como fallback.
   * Reativacao: DELETE de todos os atributos e regrava so a banda do plano
   * (Framed-IP-Address some — nao fica IP fixo indevido).
   */
  async setRadiusSuspendedState(
    providerSlug: string,
    pppoeUsername: string,
    suspended: boolean,
    downloadMbps?: number,
    uploadMbps?: number,
    blockedCidr?: string,
    nasHost?: string,
  ): Promise<void> {
    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const s = this.RADIUS_SCHEMA;

    const down = suspended
      ? RADIUS_SUSPENDED_PROFILE_MBPS.download
      : Number(downloadMbps);
    const up = suspended
      ? RADIUS_SUSPENDED_PROFILE_MBPS.upload
      : Number(uploadMbps);

    if (!Number.isFinite(down) || !Number.isFinite(up)) {
      throw new Error(
        'downloadMbps/uploadMbps obrigatorios ao reativar RADIUS (suspended=false)',
      );
    }

    const attrs = buildHuaweiBandwidthAttributes(down, up);
    const cidr = String(blockedCidr || DEFAULT_BLOCKED_CIDR).trim() || DEFAULT_BLOCKED_CIDR;
    let assignedIp: string | null = null;
    let usedPoolFallback = false;

    await this.dataSource.transaction(async (manager: EntityManager) => {
      await manager.query(
        `DELETE FROM \`${s}\`.\`radreply\` WHERE username = ? AND provider_slug = ?`,
        [username, providerSlug],
      );
      for (const attr of attrs) {
        await manager.query(
          `INSERT INTO \`${s}\`.\`radreply\`
            (provider_slug, username, attribute, op, value)
           VALUES (?, ?, ?, ?, ?)`,
          [providerSlug, username, attr.attribute, attr.op, attr.value],
        );
      }
      if (suspended) {
        try {
          assignedIp = await this.findAvailableBlockedIp(
            cidr,
            nasHost || '',
            manager,
          );
          await manager.query(
            `INSERT INTO \`${s}\`.\`radreply\`
              (provider_slug, username, attribute, op, value)
             VALUES (?, ?, ?, ':=', ?)`,
            [providerSlug, username, FRAMED_IP_ADDRESS, assignedIp],
          );
        } catch (err: any) {
          usedPoolFallback = true;
          this.logger.warn(
            `RADIUS bloqueio: alocacao Framed-IP-Address falhou (${err?.message || err}); fallback ${FRAMED_POOL}=${RADIUS_BLOCKED_POOL}`,
          );
          await manager.query(
            `INSERT INTO \`${s}\`.\`radreply\`
              (provider_slug, username, attribute, op, value)
             VALUES (?, ?, ?, ':=', ?)`,
            [providerSlug, username, HUAWEI_FRAMED_POOL, RADIUS_BLOCKED_POOL],
          );
          await manager.query(
            `INSERT INTO \`${s}\`.\`radreply\`
              (provider_slug, username, attribute, op, value)
             VALUES (?, ?, ?, ':=', ?)`,
            [providerSlug, username, FRAMED_POOL, RADIUS_BLOCKED_POOL],
          );
        }
      }
    });

    this.logger.log(
      `RADIUS suspended=${suspended} user=${username} down=${down} up=${up}` +
        (suspended
          ? usedPoolFallback
            ? ` pool=${RADIUS_BLOCKED_POOL} (fallback ${HUAWEI_FRAMED_POOL}+${FRAMED_POOL})`
            : ` ${FRAMED_IP_ADDRESS}=${assignedIp} cidr=${cidr}`
          : ` (sem ${FRAMED_IP_ADDRESS}/${FRAMED_POOL})`),
    );
  }

  /** Espelha removePppoeSecret. */
  async removeRadiusCredential(providerSlug: string, pppoeUsername: string): Promise<void> {
    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const s = this.RADIUS_SCHEMA;

    await this.dataSource.query(
      `DELETE FROM \`${s}\`.\`radcheck\` WHERE username = ? AND provider_slug = ?`,
      [username, providerSlug],
    );
    await this.dataSource.query(
      `DELETE FROM \`${s}\`.\`radreply\` WHERE username = ? AND provider_slug = ?`,
      [username, providerSlug],
    );

    this.logger.log(`RADIUS credential removida user=${username}`);
  }

  /**
   * Migra radcheck/radreply (incl. Calling-Station-Id) do login antigo para o novo.
   * Prefere UPDATE da coluna username (UNIQUE(username, attribute) — v049).
   * Se o username nao mudou, atualiza Cleartext-Password. Sem radcheck
   * (contrato ainda nao ativado), nao falha: a senha fica no contrato e a
   * credencial RADIUS e criada na ativacao.
   */
  async renameRadiusUsername(
    providerSlug: string,
    oldPppoeUsername: string,
    newPppoeUsername: string,
    newPassword?: string,
    boundMac?: string | null,
  ): Promise<void> {
    const oldUser = buildRadiusUsername(oldPppoeUsername, providerSlug);
    const newUser = buildRadiusUsername(newPppoeUsername, providerSlug);
    const s = this.RADIUS_SCHEMA;

    if (!oldUser || !newUser) {
      throw new Error('RADIUS rename: username antigo ou novo vazio');
    }

    const capturedMac =
      boundMac || (await this.getBoundMac(providerSlug, oldPppoeUsername));

    if (oldUser === newUser) {
      if (newPassword) {
        const pwdResult = await this.dataSource.query(
          `UPDATE \`${s}\`.\`radcheck\`
           SET value = ?
           WHERE username = ?
             AND provider_slug = ?
             AND attribute = 'Cleartext-Password'`,
          [newPassword, newUser, providerSlug],
        );
        if (mysqlAffectedRows(pwdResult) === 0) {
          const [pwdRow] = await this.dataSource.query(
            `SELECT id FROM \`${s}\`.\`radcheck\`
             WHERE username = ?
               AND provider_slug = ?
               AND attribute = 'Cleartext-Password'
             LIMIT 1`,
            [newUser, providerSlug],
          );
          if (pwdRow) {
            this.logger.warn(
              `RADIUS senha ja conferia user=${newUser} (Alterar Login, username inalterado)`,
            );
          } else {
            const [anyCheck] = await this.dataSource.query(
              `SELECT COUNT(*) AS c FROM \`${s}\`.\`radcheck\`
               WHERE username = ? AND provider_slug = ?`,
              [newUser, providerSlug],
            );
            if (Number(anyCheck?.c || 0) === 0) {
              this.logger.warn(
                `RADIUS senha nao aplicada user=${newUser}: sem radcheck ` +
                  `(credencial sera criada na ativacao do contrato)`,
              );
            } else {
              await this.dataSource.query(
                `INSERT INTO \`${s}\`.\`radcheck\`
                  (provider_slug, username, attribute, op, value, is_active)
                 VALUES (?, ?, 'Cleartext-Password', ':=', ?, 1)`,
                [providerSlug, newUser, newPassword],
              );
              this.logger.warn(
                `RADIUS senha inserida user=${newUser} (radcheck existia sem Cleartext-Password)`,
              );
            }
          }
        } else {
          this.logger.warn(
            `RADIUS senha atualizada user=${newUser} (Alterar Login, username inalterado)`,
          );
        }
      }
      return;
    }

    const [oldCheck] = await this.dataSource.query(
      `SELECT COUNT(*) AS c FROM \`${s}\`.\`radcheck\`
       WHERE username = ? AND provider_slug = ?`,
      [oldUser, providerSlug],
    );
    if (Number(oldCheck?.c || 0) === 0) {
      this.logger.error(
        `RADIUS RENAME ABORTADO ${oldUser} -> ${newUser}: login antigo sem radcheck ` +
          `(contrato dessincronizado do RADIUS)`,
      );
      throw new Error(
        `RADIUS: login antigo '${oldUser}' nao possui credencial — rename abortado`,
      );
    }

    const [otherCheck] = await this.dataSource.query(
      `SELECT provider_slug FROM \`${s}\`.\`radcheck\`
       WHERE username = ? AND provider_slug <> ? LIMIT 1`,
      [newUser, providerSlug],
    );
    const [otherReply] = await this.dataSource.query(
      `SELECT provider_slug FROM \`${s}\`.\`radreply\`
       WHERE username = ? AND provider_slug <> ? LIMIT 1`,
      [newUser, providerSlug],
    );
    const otherSlug = otherCheck?.provider_slug || otherReply?.provider_slug;
    if (otherSlug) {
      this.logger.error(
        `RADIUS RENAME ABORTADO ${oldUser} -> ${newUser}: UNIQUE (username, attribute) ` +
          `ja usado no provedor ${otherSlug}`,
      );
      throw new Error(
        `RADIUS: login '${newUser}' ja esta em uso no provedor ${otherSlug}`,
      );
    }

    const [newCheck] = await this.dataSource.query(
      `SELECT COUNT(*) AS c FROM \`${s}\`.\`radcheck\`
       WHERE username = ? AND provider_slug = ?`,
      [newUser, providerSlug],
    );
    const [newReply] = await this.dataSource.query(
      `SELECT COUNT(*) AS c FROM \`${s}\`.\`radreply\`
       WHERE username = ? AND provider_slug = ?`,
      [newUser, providerSlug],
    );
    const newCheckCount = Number(newCheck?.c || 0);
    const newReplyCount = Number(newReply?.c || 0);

    if (newCheckCount > 0 || newReplyCount > 0) {
      this.logger.error(
        `RADIUS RENAME ABORTADO ${oldUser} -> ${newUser}: login novo ja possui ` +
          `radcheck=${newCheckCount} radreply=${newReplyCount} ` +
          `(UNIQUE username+attribute). MAC capturado=${capturedMac || 'nenhum'}`,
      );
      throw new Error(
        `RADIUS: login novo '${newUser}' ja possui credencial — rename abortado`,
      );
    }

    await this.dataSource.transaction(async (manager: EntityManager) => {
      const checkResult = await manager.query(
        `UPDATE \`${s}\`.\`radcheck\` SET username = ?
         WHERE username = ?
           AND provider_slug = ?`,
        [newUser, oldUser, providerSlug],
      );
      if (mysqlAffectedRows(checkResult) === 0) {
        throw new Error(
          `RADIUS: nenhuma credencial migrada de '${oldUser}' para '${newUser}'`,
        );
      }
      await manager.query(
        `UPDATE \`${s}\`.\`radreply\` SET username = ?
         WHERE username = ?
           AND provider_slug = ?`,
        [newUser, oldUser, providerSlug],
      );

      if (newPassword) {
        await manager.query(
          `UPDATE \`${s}\`.\`radcheck\`
           SET value = ?
           WHERE username = ?
             AND provider_slug = ?
             AND attribute = 'Cleartext-Password'`,
          [newPassword, newUser, providerSlug],
        );
      }

      if (capturedMac) {
        const [macRow] = await manager.query(
          `SELECT id FROM \`${s}\`.\`radcheck\`
           WHERE username = ?
             AND provider_slug = ?
             AND attribute = 'Calling-Station-Id'
           LIMIT 1`,
          [newUser, providerSlug],
        );
        if (!macRow) {
          await manager.query(
            `INSERT INTO \`${s}\`.\`radcheck\`
              (provider_slug, username, attribute, op, value, is_active)
             VALUES (?, ?, 'Calling-Station-Id', '==', ?, 1)`,
            [providerSlug, newUser, capturedMac],
          );
        }
      }

      await manager.query(
        `DELETE FROM \`${s}\`.\`radcheck\`
         WHERE username = ?
           AND provider_slug = ?`,
        [oldUser, providerSlug],
      );
      await manager.query(
        `DELETE FROM \`${s}\`.\`radreply\`
         WHERE username = ?
           AND provider_slug = ?`,
        [oldUser, providerSlug],
      );
    });

    this.logger.warn(
      `RADIUS RENAME ${oldUser} -> ${newUser} ` +
        `(radcheck/radreply migrados via UPDATE username; MAC=${capturedMac || 'nenhum'})`,
    );
  }

  /**
   * Tentativas de autenticacao ao vivo (radpostauth).
   * Sem pedido recente, devolve lista vazia — nao devolve historico antigo.
   */
  async getAuthLogs(
    providerSlug: string,
    pppoeUsername: string,
    limit = 100,
    sinceMinutes = 5,
  ) {
    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const safeLimit = Math.min(Math.max(1, Number(limit) || 100), 500);
    const windowMin = Math.min(Math.max(1, Number(sinceMinutes) || 5), 60);
    const rows = await this.dataSource.query(
      `SELECT authdate, reply, pass, username, callingstationid
       FROM \`${this.RADIUS_SCHEMA}\`.\`radpostauth\`
       WHERE username = ?
         AND provider_slug = ?
         AND authdate >= DATE_SUB(NOW(), INTERVAL ? MINUTE)
       ORDER BY authdate DESC
       LIMIT ${safeLimit}`,
      [username, providerSlug, windowMin],
    );
    return rows;
  }

  /**
   * Historico de sessoes RADIUS (radacct) — mesmo papel de pppoe_sessions no Mikrotik.
   * Contadores: Input = upload do cliente; Output = download (convencao NAS/UI Provix).
   */
  async getRadiusSessionHistory(
    providerSlug: string,
    pppoeUsername: string,
    limit = 50,
  ) {
    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const safeLimit = Math.min(Math.max(1, Number(limit) || 50), 500);
    return this.dataSource.query(
      `SELECT
         radacctid,
         acctstarttime,
         acctstoptime,
         acctsessiontime,
         framedipaddress,
         framedipv6prefix,
         delegatedipv6prefix,
         acctinputoctets,
         acctoutputoctets,
         acctterminatecause,
         callingstationid
       FROM \`${this.RADIUS_SCHEMA}\`.\`radacct\`
       WHERE username = ?
         AND provider_slug = ?
       ORDER BY acctstarttime DESC
       LIMIT ${safeLimit}`,
      [username, providerSlug],
    );
  }

  async getBoundMac(
    providerSlug: string,
    pppoeUsername: string,
  ): Promise<string | null> {
    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const [row] = await this.dataSource.query(
      `SELECT value FROM \`${this.RADIUS_SCHEMA}\`.\`radcheck\`
       WHERE username = ?
         AND provider_slug = ?
         AND attribute = 'Calling-Station-Id'
       LIMIT 1`,
      [username, providerSlug],
    );
    return row?.value ? String(row.value) : null;
  }

  /**
   * Auto-bind: grava Calling-Station-Id no radcheck na primeira sessao online.
   * Se ja existir bind, nao sobrescreve (retorna alreadyBound).
   */
  async ensureMacBound(
    providerSlug: string,
    pppoeUsername: string,
    callingStationId: string,
  ): Promise<{ bound: boolean; alreadyBound?: string }> {
    const mac = normalizeMacAddress(callingStationId);
    if (!mac) return { bound: false };
    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const s = this.RADIUS_SCHEMA;

    const [existing] = await this.dataSource.query(
      `SELECT value FROM \`${s}\`.\`radcheck\`
       WHERE username = ?
         AND provider_slug = ?
         AND attribute = 'Calling-Station-Id'
       LIMIT 1`,
      [username, providerSlug],
    );

    if (existing) {
      return { bound: false, alreadyBound: existing.value };
    }

    await this.dataSource.query(
      `INSERT INTO \`${s}\`.\`radcheck\`
        (provider_slug, username, attribute, op, value, is_active)
       VALUES (?, ?, 'Calling-Station-Id', '==', ?, 1)`,
      [providerSlug, username, mac],
    );
    this.logger.log(
      `MAC ${mac} vinculado automaticamente ao usuario ${username}`,
    );
    return { bound: true };
  }

  async unbindMac(providerSlug: string, pppoeUsername: string): Promise<void> {
    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const s = this.RADIUS_SCHEMA;
    await this.dataSource.query(
      `DELETE FROM \`${s}\`.\`radcheck\`
       WHERE username = ?
         AND provider_slug = ?
         AND attribute = 'Calling-Station-Id'`,
      [username, providerSlug],
    );
    this.logger.log(`MAC desvinculado do usuario ${username}`);
  }

  /**
   * Sessao RADIUS ainda aberta (acctstoptime IS NULL) para montar Disconnect preciso.
   * Ignora fantasmas: accounting parado ha mais de 3h (RADIUS_ACCT_NOT_STALE_SQL).
   *
   * Limitacao NAT: nas.host no Provix deve ser o NAS-IP-Address do accounting
   * (ex. 10.200.30.2). O destino UDP do Disconnect usa radius_incoming_host
   * (ex. 170.233.122.142 DNAT) via fallback nos call sites:
   *   coaHost = nas.radius_incoming_host || nas.host
   * Aqui o filtro por nasHost continua no host principal (IP do accounting).
   */
  async getActiveSessionForDisconnect(
    providerSlug: string,
    pppoeUsername: string,
    nasHost?: string,
  ): Promise<{ acctsessionid: string; nasipaddress: string } | null> {
    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const host = String(nasHost || '').trim();
    const s = this.RADIUS_SCHEMA;

    let rows: Array<{ acctsessionid: string; nasipaddress: string }> = [];
    if (host) {
      rows = await this.dataSource.query(
        `SELECT acctsessionid, nasipaddress FROM \`${s}\`.\`radacct\`
         WHERE username = ?
           AND provider_slug = ?
           AND acctstoptime IS NULL
           AND ${RADIUS_ACCT_NOT_STALE_SQL}
           AND nasipaddress = ?
         ORDER BY radacctid DESC LIMIT 1`,
        [username, providerSlug, host],
      );
    }

    if (!rows?.[0]?.acctsessionid) {
      if (host) {
        this.logger.warn(
          `Nenhuma sessao ativa em radacct para ${username} com nasipaddress=${host} -- tentando fallback sem filtro de NAS (NAT pode divergir de nas.host)`,
        );
      }
      rows = await this.dataSource.query(
        `SELECT acctsessionid, nasipaddress FROM \`${s}\`.\`radacct\`
         WHERE username = ?
           AND provider_slug = ?
           AND acctstoptime IS NULL
           AND ${RADIUS_ACCT_NOT_STALE_SQL}
         ORDER BY radacctid DESC LIMIT 1`,
        [username, providerSlug],
      );
    }

    const row = rows?.[0];
    if (!row?.acctsessionid) {
      this.logger.warn(
        `Nenhuma sessao ativa encontrada em radacct para ${username} -- Disconnect pode falhar ou nao ser necessario`,
      );
      return null;
    }
    return {
      acctsessionid: String(row.acctsessionid),
      nasipaddress: row.nasipaddress != null ? String(row.nasipaddress) : '',
    };
  }

  /** Porta CoA do provedor; fallback 3799 (bloco do bflink / RFC padrao). */
  resolveCoaPort(coaPort?: number | null): number {
    const port = Number(coaPort);
    if (Number.isInteger(port) && port > 0 && port <= 65535) {
      return port;
    }
    return DEFAULT_COA_PORT;
  }

  /** Porta CoA/Disconnect do provedor (`provix_core.providers.radius_coa_port`). */
  async getProviderCoaPort(providerSlug: string): Promise<number> {
    const [row] = await this.dataSource.query(
      `SELECT radius_coa_port FROM \`provix_core\`.\`providers\` WHERE slug = ? LIMIT 1`,
      [providerSlug],
    );
    return this.resolveCoaPort(row?.radius_coa_port);
  }

  /**
   * Encerra a sessao PPPoE ativa via Disconnect-Request.
   * Nao altera status do contrato nem radcheck/radreply.
   */
  async restartSession(
    providerSlug: string,
    pppoeUsername: string,
    nasHost: string,
    nasRadiusSecret: string,
    coaHost?: string | null,
    coaPort?: number | null,
  ): Promise<{ success: boolean; message: string }> {
    const session = await this.getActiveSessionForDisconnect(
      providerSlug,
      pppoeUsername,
      nasHost,
    );
    if (!session) {
      return {
        success: false,
        message: 'Cliente nao possui sessao RADIUS ativa no momento',
      };
    }

    const targetHost = String(coaHost || nasHost || '').trim();
    const port = coaPort ?? (await this.getProviderCoaPort(providerSlug));
    const result = await this.sendDisconnectRequest(
      targetHost,
      nasRadiusSecret,
      pppoeUsername,
      providerSlug,
      {
        acctSessionId: session.acctsessionid,
        nasIpAddress: session.nasipaddress || nasHost,
      },
      port,
    );

    if (!result.success) {
      return {
        success: false,
        message: `Falha ao encerrar sessao: ${result.message || result.code || 'sem resposta do NAS'}`,
      };
    }

    this.logger.warn(
      `RADIUS RESTART SESSION user=${pppoeUsername} nas=${targetHost}:${this.resolveCoaPort(port)} ` +
        `session=${session.acctsessionid} code=${result.code || 'Disconnect-ACK'}`,
    );

    return {
      success: true,
      message: 'Sessao encerrada -- cliente deve reconectar automaticamente em instantes',
    };
  }

  /**
   * CoA-Request para o NAS forcar reaplicacao de atributos.
   * Porta: radius_coa_port do provedor (fallback 3799).
   * Nao lanca excecao — loga falha (mesmo espirito do terminateSession Mikrotik).
   */
  async sendCoaRequest(
    nasHost: string,
    nasRadiusSecret: string,
    pppoeUsername: string,
    providerSlug: string,
    coaPort?: number | null,
  ): Promise<void> {
    await this.sendDynamicAuthRequest(
      'CoA-Request',
      nasHost,
      nasRadiusSecret,
      pppoeUsername,
      providerSlug,
      coaPort,
    );
  }

  /**
   * Disconnect-Request (RFC 3576/5176, code 40).
   * Porta: radius_coa_port do provedor (fallback 3799).
   * Inclui Acct-Session-Id / NAS-IP-Address quando disponiveis (radacct).
   * Nao lanca excecao — loga falha.
   */
  async sendDisconnectRequest(
    nasHost: string,
    nasRadiusSecret: string,
    pppoeUsername: string,
    providerSlug: string,
    session?: { acctSessionId?: string | null; nasIpAddress?: string | null },
    coaPort?: number | null,
  ): Promise<{ success: boolean; code?: string; message?: string }> {
    const host = String(nasHost || '').trim();
    const secret = String(nasRadiusSecret || '').trim();
    if (!host || !secret) {
      this.logger.warn(
        `Disconnect ignorado: nasHost ou radius_secret ausente (host=${host || '-'})`,
      );
      return { success: false, message: 'nasHost ou radius_secret ausente' };
    }

    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const acctSessionId = String(session?.acctSessionId || '').trim();
    const nasIpAddress = String(session?.nasIpAddress || host || '').trim();

    const attributes: Array<[string, string]> = [['User-Name', username]];
    if (nasIpAddress) {
      attributes.push(['NAS-IP-Address', nasIpAddress]);
    }
    if (acctSessionId) {
      attributes.push(['Acct-Session-Id', acctSessionId]);
    }

    try {
      const port = this.resolveCoaPort(coaPort);
      const viaRelay = this.coaRelayUrl() !== '';
      const result = await this.sendDisconnectPacket(host, secret, attributes, 4000, port);
      this.logger.log(
        `Disconnect ${result.code} user=${username} nas=${host}:${port}` +
          ` via=${viaRelay ? 'relay' : 'direto'}` +
          ` session=${acctSessionId || '-'} nasIp=${nasIpAddress || '-'} rtt=${result.rttMs}ms`,
      );
      const ack = result.code === 'Disconnect-ACK';
      return {
        success: ack,
        code: result.code,
        message: ack ? undefined : `Resposta NAS: ${result.code}`,
      };
    } catch (err: any) {
      const port = this.resolveCoaPort(coaPort);
      this.logger.warn(
        `Disconnect falhou user=${username} nas=${host}:${port}` +
          ` session=${acctSessionId || '-'}: ${err?.message || err}`,
      );
      return { success: false, message: err?.message || String(err) };
    }
  }

  /**
   * Status do NAS RADIUS via FreeRADIUS (radacct) + ping ICMP.
   * Nao depende de CoA/3799 (caminho inverso no CGNAT costuma falhar mesmo com DNAT).
   * Online = ping OK e ha sessao ativa ou accounting recente ligado a este NAS.
   */
  async checkNasViaFreeradiusSessions(params: {
    providerSlug: string;
    pingHosts: string[];
    nasIpCandidates: string[];
    usernames: string[];
    recentMinutes?: number;
  }): Promise<{
    online: boolean;
    ping: boolean;
    activeSessions: number;
    recentAccounting: number;
    detail: string;
    pingHost?: string;
  }> {
    const recentMinutes = Math.min(
      Math.max(1, Number(params.recentMinutes) || 30),
      1440,
    );
    const result = {
      online: false,
      ping: false,
      activeSessions: 0,
      recentAccounting: 0,
      detail: '',
      pingHost: undefined as string | undefined,
    };

    const pingHosts = [...new Set(params.pingHosts.map((h) => String(h || '').trim()).filter(Boolean))];
    for (const host of pingHosts) {
      try {
        await execFileAsync('ping', ['-c', '1', '-W', '2', host], { timeout: 5000 });
        result.ping = true;
        result.pingHost = host;
        break;
      } catch {
        /* try next */
      }
    }
    if (!result.ping && pingHosts.length) {
      result.detail = 'Sem resposta de ping';
    }

    const nasIps = [...new Set(params.nasIpCandidates.map((h) => String(h || '').trim()).filter(Boolean))];
    const usernames = [...new Set(params.usernames.map((u) => String(u || '').trim()).filter(Boolean))];
    const s = this.RADIUS_SCHEMA;

    if (!nasIps.length && !usernames.length) {
      result.detail = result.detail || 'Sem IP/usuarios para consultar radacct';
      return result;
    }

    const activeConds: string[] = [];
    const activeParams: any[] = [];
    if (nasIps.length) {
      activeConds.push(`nasipaddress IN (${nasIps.map(() => '?').join(',')})`);
      activeParams.push(...nasIps);
    }
    if (usernames.length) {
      activeConds.push(`username IN (${usernames.map(() => '?').join(',')})`);
      activeParams.push(...usernames);
    }

    const [activeRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS c FROM \`${s}\`.\`radacct\`
       WHERE acctstoptime IS NULL
         AND provider_slug = ?
         AND (${activeConds.join(' OR ')})`,
      [params.providerSlug, ...activeParams],
    );
    result.activeSessions = Number(activeRow?.c || 0);

    const [recentRow] = await this.dataSource.query(
      `SELECT COUNT(*) AS c FROM \`${s}\`.\`radacct\`
       WHERE provider_slug = ?
         AND (${activeConds.join(' OR ')})
         AND COALESCE(acctupdatetime, acctstarttime) >= (UTC_TIMESTAMP() - INTERVAL ${recentMinutes} MINUTE)`,
      [params.providerSlug, ...activeParams],
    );
    result.recentAccounting = Number(recentRow?.c || 0);

    const radiusAlive = result.activeSessions > 0 || result.recentAccounting > 0;
    result.online = result.ping && radiusAlive;

    if (result.online) {
      result.detail =
        result.activeSessions > 0
          ? `Online — ${result.activeSessions} sessao(oes) ativa(s) no FreeRADIUS`
          : `Online — accounting recente no FreeRADIUS (<${recentMinutes} min)`;
    } else if (result.ping && !radiusAlive) {
      result.detail = `Ping OK, mas sem sessao/accounting recente no FreeRADIUS (<${recentMinutes} min)`;
    } else if (!result.ping && radiusAlive) {
      result.online = true;
      result.detail =
        result.activeSessions > 0
          ? `Online via FreeRADIUS — ${result.activeSessions} sessao(oes) ativa(s) (ping falhou)`
          : `Online via FreeRADIUS — accounting recente (ping falhou)`;
    } else if (!result.detail) {
      result.detail = 'Offline';
    }

    return result;
  }

  /** @deprecated Preferir checkNasViaFreeradiusSessions — CoA costuma falhar atras de CGNAT. */
  async testNasConnectivity(
    host: string,
    secret: string,
  ): Promise<{
    online: boolean;
    ping: boolean;
    coaPort: boolean;
    detail: string;
    rttMs?: number;
    coaCode?: string;
  }> {
    const via = await this.checkNasViaFreeradiusSessions({
      providerSlug: '',
      pingHosts: [host],
      nasIpCandidates: [host],
      usernames: [],
    });
    return {
      online: via.online,
      ping: via.ping,
      coaPort: false,
      detail: via.detail,
    };
  }

  /**
   * O NAS so responde Disconnect vindo do IP do FreeRADIUS que ele ja confia.
   * Pacote saido do pod (app-k3s) estoura o tempo e a sessao fica no IP antigo.
   */
  private coaRelayUrl(): string {
    return String(this.configService.get<string>('COA_RELAY_URL') || '').trim();
  }

  /** Monta e envia Disconnect-Request — compartilhado por sendDisconnectRequest. */
  private sendDisconnectPacket(
    host: string,
    secret: string,
    attributes: Array<[string, string]>,
    timeoutMs: number,
    coaPort?: number | null,
  ): Promise<{ code: string; rttMs: number }> {
    const port = this.resolveCoaPort(coaPort);
    const relayUrl = this.coaRelayUrl();
    if (relayUrl) {
      return this.sendDisconnectViaRelay(relayUrl, host, port, secret, attributes, timeoutMs);
    }
    const encoded = radius.encode({
      code: 'Disconnect-Request',
      secret,
      attributes,
    });
    return this.sendUdpAndWait(host, port, encoded, secret, timeoutMs);
  }

  private sendDisconnectViaRelay(
    relayUrl: string,
    host: string,
    port: number,
    secret: string,
    attributes: Array<[string, string]>,
    timeoutMs: number,
  ): Promise<{ code: string; rttMs: number }> {
    const token = String(this.configService.get<string>('COA_RELAY_TOKEN') || '').trim();
    if (!token) {
      return Promise.reject(new Error('COA_RELAY_TOKEN ausente'));
    }

    let target: URL;
    try {
      target = new URL(relayUrl);
    } catch {
      return Promise.reject(new Error('COA_RELAY_URL invalida'));
    }

    const payload = JSON.stringify({ host, port, secret, attributes });
    const lib = target.protocol === 'https:' ? https : http;
    const started = Date.now();

    return new Promise((resolve, reject) => {
      const req = lib.request(
        {
          method: 'POST',
          protocol: target.protocol,
          hostname: target.hostname,
          port: target.port || (target.protocol === 'https:' ? 443 : 80),
          path: `${target.pathname}${target.search}`,
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
            Authorization: `Bearer ${token}`,
          },
          timeout: Math.max(timeoutMs, 8000),
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8');
            let body: { code?: string; rttMs?: number; message?: string } = {};
            try {
              body = JSON.parse(text);
            } catch {
              body = {};
            }
            const status = res.statusCode || 500;
            if (status >= 300 || !body.code) {
              reject(new Error(body.message || `Relay CoA HTTP ${status}`));
              return;
            }
            resolve({
              code: String(body.code),
              rttMs: Number(body.rttMs) || Date.now() - started,
            });
          });
        },
      );
      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Timeout relay CoA ${host}:${port}`));
      });
      req.on('error', (err) => reject(err));
      req.write(payload);
      req.end();
    });
  }

  private async sendDynamicAuthRequest(
    code: 'CoA-Request',
    nasHost: string,
    nasRadiusSecret: string,
    pppoeUsername: string,
    providerSlug: string,
    coaPort?: number | null,
  ): Promise<void> {
    const host = String(nasHost || '').trim();
    const secret = String(nasRadiusSecret || '').trim();
    if (!host || !secret) {
      this.logger.warn(
        `CoA ignorado: nasHost ou radius_secret ausente (host=${host || '-'})`,
      );
      return;
    }

    const username = buildRadiusUsername(pppoeUsername, providerSlug);
    const port = this.resolveCoaPort(coaPort);

    try {
      const encoded = radius.encode({
        code,
        secret,
        attributes: [['User-Name', username]],
      });

      const result = await this.sendUdpAndWait(
        host,
        port,
        encoded,
        secret,
        4000,
      );
      this.logger.log(
        `CoA ${result.code} user=${username} nas=${host}:${port} rtt=${result.rttMs}ms`,
      );
    } catch (err: any) {
      this.logger.warn(
        `CoA falhou user=${username} nas=${host}:${port}: ${err?.message || err}`,
      );
    }
  }

  /** Status-Server (RFC 5997) contra o FreeRADIUS — health check. */
  async testFreeradiusStatus(): Promise<{
    success: boolean;
    message: string;
    rttMs?: number;
  }> {
    const host = String(this.configService.get<string>('FREERADIUS_HOST') || '').trim();
    const port = Number(this.configService.get<string>('FREERADIUS_STATUS_PORT') || 1812);
    const secret = String(
      this.configService.get<string>('FREERADIUS_STATUS_SECRET') || '',
    ).trim();

    if (!host || !secret) {
      return {
        success: false,
        message:
          'FREERADIUS_HOST / FREERADIUS_STATUS_SECRET nao configurados no ambiente',
      };
    }

    try {
      const encoded = radius.encode({
        code: 'Status-Server',
        secret,
        attributes: [['NAS-Identifier', 'provix-status']],
      });

      const result = await this.sendUdpAndWait(host, port, encoded, secret, 4000);
      const ok = result.code === 'Access-Accept' || result.code === 'Access-Challenge';
      return {
        success: ok,
        message: ok
          ? `FreeRADIUS respondeu ${result.code}`
          : `Resposta inesperada: ${result.code}`,
        rttMs: result.rttMs,
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Falha ao consultar Status-Server',
      };
    }
  }

  private sendUdpAndWait(
    host: string,
    port: number,
    packet: Buffer,
    secret: string,
    timeoutMs: number,
  ): Promise<{ code: string; rttMs: number }> {
    return new Promise((resolve, reject) => {
      const socket = dgram.createSocket('udp4');
      const started = Date.now();
      let settled = false;

      const finish = (err?: Error, code?: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          socket.close();
        } catch {
          /* ignore */
        }
        if (err) reject(err);
        else resolve({ code: code || 'Unknown', rttMs: Date.now() - started });
      };

      const timer = setTimeout(() => {
        finish(new Error(`Timeout RADIUS UDP ${host}:${port} apos ${timeoutMs}ms`));
      }, timeoutMs);

      socket.on('message', (msg) => {
        try {
          const decoded = radius.decode({ packet: msg, secret });
          finish(undefined, String(decoded.code || 'Unknown'));
        } catch (e: any) {
          finish(e instanceof Error ? e : new Error(String(e)));
        }
      });

      socket.on('error', (err) => {
        finish(err);
      });

      socket.send(packet, 0, packet.length, port, host, (err) => {
        if (err) finish(err);
      });
    });
  }
}
