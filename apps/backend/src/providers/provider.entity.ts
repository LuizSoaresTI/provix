import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { SaasPlan } from './saas-plan.entity';

@Entity('providers')
export class Provider {
  @PrimaryColumn({ type: 'char', length: 36 })
  id: string;

  @Column({ type: 'char', length: 36 })
  saas_plan_id: string;

  @ManyToOne(() => SaasPlan, { eager: true, nullable: true })
  @JoinColumn({ name: 'saas_plan_id' })
  saasPlan: SaasPlan;

  @Column({ type: 'varchar', length: 150 })
  company_name: string;

  @Column({ type: 'varchar', length: 150, nullable: true })
  trade_name: string;

  @Column({ type: 'varchar', length: 20 })
  cnpj: string;

  @Column({ type: 'varchar', length: 80, unique: true })
  slug: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  zip_code: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  street: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  number: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  complement: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  neighborhood: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  city: string;

  @Column({ type: 'char', length: 2, nullable: true })
  state: string;

  @Column({ type: 'varchar', length: 180 })
  email: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  whatsapp: string;

  @Column({ type: 'varchar', length: 300, nullable: true })
  website: string;

  @Column({ type: 'varchar', length: 80 })
  db_schema: string;

  @Column({ type: 'enum', enum: ['trial', 'active', 'suspended', 'cancelled'] })
  status: string;

  @Column({ type: 'datetime', nullable: true })
  trial_ends_at: Date;

  @Column({ type: 'datetime', nullable: true })
  contract_starts_at: Date;

  @Column({ type: 'datetime', nullable: true })
  contract_ends_at: Date;

  @Column({ type: 'varchar', length: 500, nullable: true })
  logo_url: string;

  @Column({ type: 'varchar', length: 60, default: 'America/Fortaleza' })
  timezone: string;

  @Column({ type: 'char', length: 3, default: 'BRL' })
  currency: string;

  @Column({ type: 'int', nullable: true })
  radius_auth_port: number | null;

  @Column({ type: 'int', nullable: true })
  radius_acct_port: number | null;

  @Column({ type: 'int', nullable: true })
  radius_coa_port: number | null;

  @CreateDateColumn({ type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updated_at: Date;
}
