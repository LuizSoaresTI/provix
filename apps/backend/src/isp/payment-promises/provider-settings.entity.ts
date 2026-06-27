import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('provider_settings')
export class ProviderSettings {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'promise_max_days', type: 'int', unsigned: true, default: 5 })
  promise_max_days: number;

  @Column({ name: 'promise_max_per_month', type: 'int', unsigned: true, default: 2 })
  promise_max_per_month: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updated_at: Date;
}
