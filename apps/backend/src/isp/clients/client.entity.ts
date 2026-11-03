import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export type ClientStatus = 'active' | 'inactive' | 'suspended' | 'cancelled';
export type ClientPersonType = 'pf' | 'pj' | 'uso_proprio';
export type ClientAddressZone = 'urbana' | 'rural';
export type ClientIeIndicador = 'contribuinte' | 'nao_contribuinte' | 'isento';

@Entity('clients')
export class Client {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ name: 'cpf_cnpj', type: 'varchar', length: 18, nullable: true })
  cpf_cnpj: string | null;

  @Column({
    name: 'person_type',
    type: 'enum',
    enum: ['pf', 'pj', 'uso_proprio'],
    nullable: true,
  })
  person_type: ClientPersonType | null;

  @Column({ type: 'varchar', length: 180, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  whatsapp: string | null;

  @Column({ name: 'birth_date', type: 'date', nullable: true })
  birth_date: string | null;

  @Column({
    type: 'enum',
    enum: ['active', 'inactive', 'suspended', 'cancelled'],
    default: 'active',
  })
  status: ClientStatus;

  @Column({ name: 'address_street', type: 'varchar', length: 200, nullable: true })
  address_street: string | null;

  @Column({ name: 'address_number', type: 'varchar', length: 20, nullable: true })
  address_number: string | null;

  @Column({ name: 'address_complement', type: 'varchar', length: 100, nullable: true })
  address_complement: string | null;

  @Column({ name: 'address_neighborhood', type: 'varchar', length: 100, nullable: true })
  address_neighborhood: string | null;

  @Column({ name: 'address_city', type: 'varchar', length: 100, nullable: true })
  address_city: string | null;

  @Column({ name: 'address_state', type: 'char', length: 2, nullable: true })
  address_state: string | null;

  @Column({ name: 'address_ibge_code', type: 'varchar', length: 7, nullable: true })
  address_ibge_code: string | null;

  @Column({
    name: 'address_zone',
    type: 'enum',
    enum: ['urbana', 'rural'],
    nullable: true,
  })
  address_zone: ClientAddressZone | null;

  @Column({ name: 'address_zip', type: 'varchar', length: 9, nullable: true })
  address_zip: string | null;

  @Column({ name: 'address_lat', type: 'decimal', precision: 10, scale: 7, nullable: true })
  address_lat: string | null;

  @Column({ name: 'address_lng', type: 'decimal', precision: 10, scale: 7, nullable: true })
  address_lng: string | null;

  @Column({ name: 'asaas_customer_id', type: 'varchar', length: 50, nullable: true })
  asaas_customer_id: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({
    name: 'ie_indicador',
    type: 'enum',
    enum: ['contribuinte', 'nao_contribuinte', 'isento'],
    default: 'nao_contribuinte',
  })
  ie_indicador: ClientIeIndicador;

  @Column({ name: 'inscricao_estadual', type: 'varchar', length: 20, nullable: true })
  inscricao_estadual: string | null;

  @Column({ name: 'nfcom_automatica', type: 'boolean', default: true })
  nfcom_automatica: boolean;

  @Column({ name: 'created_by', type: 'int', unsigned: true, nullable: true })
  created_by: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updated_at: Date;
}
