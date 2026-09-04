import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
} from 'typeorm';

export type MessagingBulkCampaignStatus =
  | 'draft'
  | 'queued'
  | 'processing'
  | 'completed'
  | 'cancelled';

@Entity('messaging_bulk_campaigns')
export class MessagingBulkCampaign {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'messaging_config_id', type: 'int', unsigned: true })
  messaging_config_id: number;

  @Column({ type: 'varchar', length: 150 })
  description: string;

  @Column({ name: 'message_template', type: 'text' })
  message_template: string;

  /** CSV de status de contrato. */
  @Column({ name: 'contract_statuses', type: 'varchar', length: 100, default: 'active' })
  contract_statuses: string;

  /** CSV de pop_id, NULL = todos os POPs. */
  @Column({ name: 'pop_ids', type: 'text', nullable: true })
  pop_ids: string | null;

  @Column({
    type: 'enum',
    enum: ['draft', 'queued', 'processing', 'completed', 'cancelled'],
    default: 'draft',
  })
  status: MessagingBulkCampaignStatus;

  @Column({ name: 'total_recipients', type: 'int', unsigned: true, default: 0 })
  total_recipients: number;

  @Column({ name: 'sent_count', type: 'int', unsigned: true, default: 0 })
  sent_count: number;

  @Column({ name: 'failed_count', type: 'int', unsigned: true, default: 0 })
  failed_count: number;

  @Column({ name: 'skipped_count', type: 'int', unsigned: true, default: 0 })
  skipped_count: number;

  @Column({ name: 'created_by_id', type: 'int', unsigned: true, nullable: true })
  created_by_id: number | null;

  @Column({ name: 'created_by_name', type: 'varchar', length: 150, nullable: true })
  created_by_name: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @Column({ name: 'started_at', type: 'datetime', nullable: true })
  started_at: Date | null;

  @Column({ name: 'completed_at', type: 'datetime', nullable: true })
  completed_at: Date | null;

  @Column({ name: 'cancelled_at', type: 'datetime', nullable: true })
  cancelled_at: Date | null;
}
