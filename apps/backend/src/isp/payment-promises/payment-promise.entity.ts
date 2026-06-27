import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
} from 'typeorm';

export type PaymentPromiseStatus = 'active' | 'fulfilled' | 'expired' | 'cancelled';

@Entity('payment_promises')
export class PaymentPromise {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'contract_id', type: 'int', unsigned: true })
  contract_id: number;

  @Column({ name: 'invoice_id', type: 'int', unsigned: true })
  invoice_id: number;

  @Column({ name: 'client_id', type: 'int', unsigned: true, nullable: true })
  client_id: number | null;

  @Column({ name: 'promised_date', type: 'date' })
  promised_date: string;

  @Column({
    type: 'enum',
    enum: ['active', 'fulfilled', 'expired', 'cancelled'],
    default: 'active',
  })
  status: PaymentPromiseStatus;

  @Column({ name: 'created_by_id', type: 'int', unsigned: true, nullable: true })
  created_by_id: number | null;

  @Column({ name: 'created_by_name', type: 'varchar', length: 150, nullable: true })
  created_by_name: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @Column({ name: 'fulfilled_at', type: 'datetime', nullable: true })
  fulfilled_at: Date | null;

  @Column({ name: 'expired_at', type: 'datetime', nullable: true })
  expired_at: Date | null;

  @Column({ name: 'cancelled_at', type: 'datetime', nullable: true })
  cancelled_at: Date | null;

  @Column({ name: 'cancelled_by_id', type: 'int', unsigned: true, nullable: true })
  cancelled_by_id: number | null;

  @Column({ name: 'cancelled_by_name', type: 'varchar', length: 150, nullable: true })
  cancelled_by_name: string | null;
}
