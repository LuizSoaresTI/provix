import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
} from 'typeorm';

export type MessagingBulkRecipientStatus =
  | 'pending'
  | 'sent'
  | 'failed'
  | 'skipped';

@Entity('messaging_bulk_recipients')
export class MessagingBulkRecipient {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'campaign_id', type: 'int', unsigned: true })
  campaign_id: number;

  @Column({ name: 'contract_id', type: 'int', unsigned: true })
  contract_id: number;

  @Column({ name: 'client_id', type: 'int', unsigned: true })
  client_id: number;

  /** Snapshot do telefone no momento da criacao da campanha. */
  @Column({ type: 'varchar', length: 20 })
  destination: string;

  @Column({ name: 'client_name', type: 'varchar', length: 150 })
  client_name: string;

  @Column({
    type: 'enum',
    enum: ['pending', 'sent', 'failed', 'skipped'],
    default: 'pending',
  })
  status: MessagingBulkRecipientStatus;

  @Column({ name: 'skip_reason', type: 'varchar', length: 100, nullable: true })
  skip_reason: string | null;

  @Column({ name: 'messaging_log_id', type: 'int', unsigned: true, nullable: true })
  messaging_log_id: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @Column({ name: 'processed_at', type: 'datetime', nullable: true })
  processed_at: Date | null;
}
