import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Provider } from '../../providers/provider.entity';

@Entity('saas_invoices')
export class SaasInvoice {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ name: 'provider_id', type: 'char', length: 36 })
  provider_id: string;

  @ManyToOne(() => Provider, { eager: true })
  @JoinColumn({ name: 'provider_id' })
  provider: Provider;

  @Column({ name: 'reference_month', type: 'char', length: 7 })
  reference_month: string;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  amount: number;

  @Column({ type: 'enum', enum: ['pending', 'paid', 'overdue', 'cancelled'], default: 'pending' })
  status: string;

  @Column({ name: 'due_date', type: 'date' })
  due_date: string;

  @Column({ name: 'paid_at', type: 'datetime', nullable: true })
  paid_at: Date;

  @Column({ name: 'payment_method', type: 'varchar', length: 50, nullable: true })
  payment_method: string;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updated_at: Date;
}
