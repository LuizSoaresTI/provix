import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
} from 'typeorm';

export type MessagingLogStatus = 'queued' | 'sent' | 'failed';

export type MessagingPurpose =
  | 'billing'
  | 'occurrence'
  | 'manual'
  | 'bulk'
  | 'password_recovery';

@Entity('messaging_logs')
export class MessagingLog {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'messaging_config_id', type: 'int', unsigned: true, nullable: true })
  messaging_config_id: number | null;

  @Column({ name: 'alert_rule_id', type: 'int', unsigned: true, nullable: true })
  alert_rule_id: number | null;

  @Column({ type: 'varchar', length: 30 })
  purpose: string;

  @Column({ name: 'contract_id', type: 'int', unsigned: true, nullable: true })
  contract_id: number | null;

  @Column({ name: 'invoice_id', type: 'int', unsigned: true, nullable: true })
  invoice_id: number | null;

  @Column({ name: 'client_id', type: 'int', unsigned: true, nullable: true })
  client_id: number | null;

  @Column({ type: 'varchar', length: 20 })
  destination: string;

  @Column({ type: 'text' })
  message: string;

  @Column({ type: 'enum', enum: ['queued', 'sent', 'failed'], default: 'queued' })
  status: MessagingLogStatus;

  @Column({ name: 'provider_response', type: 'text', nullable: true })
  provider_response: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;
}
