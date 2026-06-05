import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('saas_plans')
export class SaasPlan {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 80 })
  name: string;

  @Column({ type: 'varchar', length: 80, unique: true })
  slug: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price_monthly: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price_yearly: number;

  @Column({ type: 'int', default: 100 })
  max_clients: number;

  @Column({ type: 'int', default: 3 })
  max_users: number;

  @Column({ type: 'int', default: 100 })
  max_connections: number;

  @Column({ type: 'longtext', nullable: true })
  features: string;

  @Column({ type: 'tinyint', width: 1, default: 1 })
  is_active: number;

  @CreateDateColumn({ type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updated_at: Date;
}
