import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('users')
export class User {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 180, unique: true })
  email: string;

  @Column({ type: 'varchar', length: 255 })
  password_hash: string;

  @Column({ type: 'enum', enum: ['super_admin'] })
  role: string;

  @Column({ type: 'tinyint', width: 1, default: 1 })
  is_active: number;

  @Column({ type: 'int', unsigned: true, default: 1 })
  token_version: number;

  @Column({ type: 'text', nullable: true })
  totp_secret_encrypted: string | null;

  @Column({ type: 'text', nullable: true })
  totp_pending_secret_encrypted: string | null;

  @Column({ type: 'datetime', nullable: true })
  totp_pending_expires_at: Date | null;

  @Column({ type: 'tinyint', width: 1, default: 0 })
  totp_enabled: number;

  @Column({ type: 'text', nullable: true })
  totp_backup_codes_hashed: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  avatar_url: string;

  @Column({ type: 'datetime', nullable: true })
  last_login_at: Date;

  @CreateDateColumn({ type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updated_at: Date;
}
