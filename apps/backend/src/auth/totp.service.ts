import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { authenticator } from 'otplib';
import * as QRCode from 'qrcode';
import { encryptTotpSecret, decryptTotpSecret } from './totp-crypto.util';
import { UsersService } from '../users/users.service';
import { UsersService as IspUsersService } from '../isp/users/users.service';
import { PROVIDER_SLUG_RE } from '../common/provider-slug';
import { isIspTotpRolledOut } from './isp-totp-rollout.util';

const ISSUER = 'Provix';
const BACKUP_COUNT = 10;
const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOTP_WINDOW = 1;

type BackupEntry = { hash: string; used: boolean };

type TotpTarget = {
  schema: string;
  table: string;
  userId: string;
  bump: () => Promise<void>;
};

authenticator.options = { ...authenticator.options, window: TOTP_WINDOW };

@Injectable()
export class TotpService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private usersService: UsersService,
    private ispUsersService: IspUsersService,
  ) {}

  private coreTarget(userId: string): TotpTarget {
    return {
      schema: 'provix_core',
      table: 'users',
      userId,
      bump: () => this.usersService.bumpTokenVersion(userId),
    };
  }

  private ispTarget(slug: string, userId: string): TotpTarget {
    if (!slug || !PROVIDER_SLUG_RE.test(slug)) {
      throw new UnauthorizedException('Acesso nao autorizado');
    }
    return {
      schema: `provix_isp_${slug}`,
      table: 'isp_users',
      userId,
      bump: () => this.ispUsersService.bumpTokenVersion(slug, userId),
    };
  }

  private qualify(t: TotpTarget): string {
    return `\`${t.schema}\`.\`${t.table}\``;
  }

  async assertIspRolledOut(slug: string): Promise<void> {
    if (!(await isIspTotpRolledOut(this.dataSource, slug))) {
      throw new NotFoundException('2FA nao disponivel neste provedor');
    }
  }

  private async loadRow(t: TotpTarget): Promise<{
    totp_enabled: number;
    totp_secret_encrypted: string | null;
    totp_pending_secret_encrypted: string | null;
    totp_pending_expires_at: Date | string | null;
    totp_backup_codes_hashed: string | null;
    token_version: number;
    email: string;
  } | null> {
    const [row] = await this.dataSource.query(
      `
      SELECT totp_enabled, totp_secret_encrypted, totp_pending_secret_encrypted,
             totp_pending_expires_at, totp_backup_codes_hashed, token_version, email
      FROM ${this.qualify(t)}
      WHERE id = ?
      LIMIT 1
    `,
      [t.userId],
    );
    return row || null;
  }

  private parseBackup(raw: string | null): BackupEntry[] {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private generateBackupCodes(): string[] {
    const codes: string[] = [];
    while (codes.length < BACKUP_COUNT) {
      const bytes = crypto.randomBytes(8);
      let code = '';
      for (let i = 0; i < 8; i++) {
        code += BACKUP_ALPHABET[bytes[i] % BACKUP_ALPHABET.length];
      }
      if (!codes.includes(code)) codes.push(code);
    }
    return codes;
  }

  private normalizeCode(code: string): string {
    return String(code || '').trim().replace(/\s+/g, '');
  }

  private verifyTotp(secret: string, code: string): boolean {
    try {
      return authenticator.verify({ token: this.normalizeCode(code), secret });
    } catch {
      return false;
    }
  }

  async status(userId: string) {
    const row = await this.loadRow(this.coreTarget(userId));
    return { enabled: Number(row?.totp_enabled) === 1 };
  }

  async statusIsp(slug: string, userId: string) {
    await this.assertIspRolledOut(slug);
    const row = await this.loadRow(this.ispTarget(slug, userId));
    return { enabled: Number(row?.totp_enabled) === 1 };
  }

  async setup(userId: string) {
    return this.setupOn(this.coreTarget(userId));
  }

  async setupIsp(slug: string, userId: string) {
    await this.assertIspRolledOut(slug);
    return this.setupOn(this.ispTarget(slug, userId));
  }

  private async setupOn(t: TotpTarget) {
    const row = await this.loadRow(t);
    if (!row) throw new UnauthorizedException('Acesso nao autorizado');
    if (Number(row.totp_enabled) === 1) {
      throw new BadRequestException('2FA ja esta ativo. Desative antes de configurar de novo.');
    }

    const secret = authenticator.generateSecret();
    const otpauthUrl = authenticator.keyuri(row.email, ISSUER, secret);
    const encrypted = encryptTotpSecret(secret);

    await this.dataSource.query(
      `
      UPDATE ${this.qualify(t)}
      SET totp_pending_secret_encrypted = ?,
          totp_pending_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE)
      WHERE id = ?
    `,
      [encrypted, t.userId],
    );

    const qr_code_data_uri = await QRCode.toDataURL(otpauthUrl, {
      margin: 1,
      width: 256,
      errorCorrectionLevel: 'M',
    });

    return {
      otpauth_url: otpauthUrl,
      qr_code_data_uri,
      secret_manual_entry: secret,
    };
  }

  async activate(userId: string, code: string) {
    return this.activateOn(this.coreTarget(userId), code);
  }

  async activateIsp(slug: string, userId: string, code: string) {
    await this.assertIspRolledOut(slug);
    return this.activateOn(this.ispTarget(slug, userId), code);
  }

  private async activateOn(t: TotpTarget, code: string) {
    const row = await this.loadRow(t);
    if (!row) throw new UnauthorizedException('Acesso nao autorizado');
    if (Number(row.totp_enabled) === 1) {
      throw new BadRequestException('2FA ja esta ativo');
    }
    if (!row.totp_pending_secret_encrypted || !row.totp_pending_expires_at) {
      throw new BadRequestException('Inicie o setup do 2FA primeiro');
    }
    const expires = new Date(row.totp_pending_expires_at);
    if (Number.isNaN(expires.getTime()) || expires.getTime() < Date.now()) {
      throw new BadRequestException('Setup expirado. Gere um novo QR.');
    }

    const pendingSecret = decryptTotpSecret(row.totp_pending_secret_encrypted);
    if (!this.verifyTotp(pendingSecret, code)) {
      throw new UnauthorizedException('Codigo invalido');
    }

    const backupCodes = this.generateBackupCodes();
    const hashed: BackupEntry[] = [];
    for (const plain of backupCodes) {
      hashed.push({ hash: await bcrypt.hash(plain, 10), used: false });
    }

    await this.dataSource.query(
      `
      UPDATE ${this.qualify(t)}
      SET totp_secret_encrypted = ?,
          totp_enabled = 1,
          totp_pending_secret_encrypted = NULL,
          totp_pending_expires_at = NULL,
          totp_backup_codes_hashed = ?
      WHERE id = ?
    `,
      [encryptTotpSecret(pendingSecret), JSON.stringify(hashed), t.userId],
    );

    await t.bump();

    return { enabled: true, backup_codes: backupCodes };
  }

  private async consumeBackup(
    t: TotpTarget,
    entries: BackupEntry[],
    code: string,
  ): Promise<boolean> {
    const normalized = this.normalizeCode(code).toUpperCase();
    for (const entry of entries) {
      if (entry.used) continue;
      const ok = await bcrypt.compare(normalized, entry.hash);
      if (!ok) continue;
      entry.used = true;
      await this.dataSource.query(
        `
        UPDATE ${this.qualify(t)}
        SET totp_backup_codes_hashed = ?
        WHERE id = ?
      `,
        [JSON.stringify(entries), t.userId],
      );
      return true;
    }
    return false;
  }

  async assertTotpOrBackup(userId: string, code: string, opts?: { totpOnly?: boolean }) {
    return this.assertTotpOrBackupOn(this.coreTarget(userId), code, opts);
  }

  private async assertTotpOrBackupOn(
    t: TotpTarget,
    code: string,
    opts?: { totpOnly?: boolean },
  ) {
    const row = await this.loadRow(t);
    if (!row || Number(row.totp_enabled) !== 1 || !row.totp_secret_encrypted) {
      throw new BadRequestException('2FA nao esta ativo');
    }
    const secret = decryptTotpSecret(row.totp_secret_encrypted);
    if (this.verifyTotp(secret, code)) return;
    if (opts?.totpOnly) {
      throw new UnauthorizedException('Codigo invalido');
    }
    const entries = this.parseBackup(row.totp_backup_codes_hashed);
    if (await this.consumeBackup(t, entries, code)) return;
    throw new UnauthorizedException('Codigo invalido');
  }

  async disable(userId: string, code: string) {
    return this.disableOn(this.coreTarget(userId), code);
  }

  async disableIsp(slug: string, userId: string, code: string) {
    await this.assertIspRolledOut(slug);
    return this.disableOn(this.ispTarget(slug, userId), code);
  }

  private async disableOn(t: TotpTarget, code: string) {
    await this.assertTotpOrBackupOn(t, code);
    await this.dataSource.query(
      `
      UPDATE ${this.qualify(t)}
      SET totp_enabled = 0,
          totp_secret_encrypted = NULL,
          totp_pending_secret_encrypted = NULL,
          totp_pending_expires_at = NULL,
          totp_backup_codes_hashed = NULL
      WHERE id = ?
    `,
      [t.userId],
    );
    await t.bump();
    return { enabled: false };
  }

  async regenerateBackupCodes(userId: string, code: string) {
    return this.regenerateOn(this.coreTarget(userId), code, false);
  }

  async regenerateBackupCodesIsp(slug: string, userId: string, code: string) {
    await this.assertIspRolledOut(slug);
    return this.regenerateOn(this.ispTarget(slug, userId), code, true);
  }

  private async regenerateOn(t: TotpTarget, code: string, bump: boolean) {
    await this.assertTotpOrBackupOn(t, code, { totpOnly: true });
    const backupCodes = this.generateBackupCodes();
    const hashed: BackupEntry[] = [];
    for (const plain of backupCodes) {
      hashed.push({ hash: await bcrypt.hash(plain, 10), used: false });
    }
    await this.dataSource.query(
      `
      UPDATE ${this.qualify(t)}
      SET totp_backup_codes_hashed = ?
      WHERE id = ?
    `,
      [JSON.stringify(hashed), t.userId],
    );
    if (bump) await t.bump();
    return { backup_codes: backupCodes };
  }

  async consumeForLogin(userId: string, code: string): Promise<void> {
    await this.assertTotpOrBackupOn(this.coreTarget(userId), code);
  }

  async consumeForLoginIsp(slug: string, userId: string, code: string): Promise<void> {
    await this.assertIspRolledOut(slug);
    await this.assertTotpOrBackupOn(this.ispTarget(slug, userId), code);
  }
}
