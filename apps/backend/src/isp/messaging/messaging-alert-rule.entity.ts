import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('messaging_alert_rules')
export class MessagingAlertRule {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'messaging_config_id', type: 'int', unsigned: true })
  messaging_config_id: number;

  @Column({ type: 'varchar', length: 150 })
  description: string;

  /** Negativo = antes do vencimento, positivo = depois. */
  @Column({ name: 'days_offset', type: 'smallint' })
  days_offset: number;

  @Column({ name: 'message_template', type: 'text' })
  message_template: string;

  /** CSV de status de contrato. */
  @Column({ name: 'contract_statuses', type: 'varchar', length: 100, default: 'active' })
  contract_statuses: string;

  /** CSV 1-7, NULL = todos os dias. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  weekdays: string | null;

  /** CSV de pop_id, NULL = todos os POPs. */
  @Column({ name: 'pop_ids', type: 'text', nullable: true })
  pop_ids: string | null;

  /** Opt-in: gera e envia PDF do boleto no webhook quando ativo. */
  @Column({ name: 'attach_boleto', type: 'tinyint', width: 1, default: 0 })
  attach_boleto: number;

  @Column({ type: 'tinyint', width: 1, default: 1 })
  active: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updated_at: Date;
}
