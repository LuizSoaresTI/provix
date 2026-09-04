import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export type MessagingChannel = 'sms' | 'whatsapp';

@Entity('messaging_configs')
export class MessagingConfig {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'enum', enum: ['sms', 'whatsapp'], default: 'sms' })
  channel: MessagingChannel;

  @Column({ type: 'varchar', length: 50 })
  driver: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  apelido: string | null;

  @Column({ type: 'text' })
  config: string;

  @Column({ name: 'interval_seconds', type: 'smallint', unsigned: true, default: 5 })
  interval_seconds: number;

  @Column({ type: 'tinyint', width: 1, default: 1 })
  active: number;

  @Column({ name: 'is_default', type: 'tinyint', width: 1, default: 0 })
  is_default: number;

  @Column({ name: 'is_default_fallback', type: 'tinyint', width: 1, default: 0 })
  is_default_fallback: number;

  @Column({ name: 'purpose_billing', type: 'tinyint', width: 1, default: 1 })
  purpose_billing: number;

  @Column({ name: 'purpose_occurrence', type: 'tinyint', width: 1, default: 0 })
  purpose_occurrence: number;

  @Column({ name: 'purpose_password_recovery', type: 'tinyint', width: 1, default: 0 })
  purpose_password_recovery: number;

  @Column({ name: 'normalize_message', type: 'tinyint', width: 1, default: 1 })
  normalize_message: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updated_at: Date;

  @Column({ name: 'deleted_at', type: 'datetime', nullable: true })
  deleted_at: Date | null;
}

/** Linha crua de messaging_configs como retornada pelas queries dos services. */
export type MessagingConfigRow = {
  id: number;
  channel: MessagingChannel;
  driver: string;
  apelido: string | null;
  config: string;
  interval_seconds: number;
  active: number;
  is_default: number;
  is_default_fallback: number;
  purpose_billing: number;
  purpose_occurrence: number;
  purpose_password_recovery: number;
  normalize_message: number;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
};

/** Config serializada para a API — `config` volta como objeto, nao como string JSON. */
export type MessagingConfigDetail = {
  id: number;
  channel: MessagingChannel;
  driver: string;
  apelido: string | null;
  config: Record<string, any>;
  interval_seconds: number;
  active: boolean;
  is_default: boolean;
  is_default_fallback: boolean;
  purpose_billing: boolean;
  purpose_occurrence: boolean;
  purpose_password_recovery: boolean;
  normalize_message: boolean;
  created_at: Date;
  updated_at: Date;
};
