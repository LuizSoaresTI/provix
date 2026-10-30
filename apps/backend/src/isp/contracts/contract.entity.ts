import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export type ContractType = 'residencial' | 'residencial_comodato' | 'empresarial';
export type ContractStatus = 'inactive' | 'active' | 'suspended' | 'cancelled';
export type ContractGateway = 'efi' | 'asaas' | 'internal' | 'sicoob' | 'lytex' | 'sicredi';
export type ContractPaymentMethod = 'boleto' | 'carne';
export type ContractAcquisitionMode = 'comodato' | 'proprio' | 'aluguel';
export type ContractDeviceType =
  | 'ont_huawei'
  | 'router_mikrotik'
  | 'router_tplink'
  | 'router_other';

@Entity('contracts')
export class Contract {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({
    type: 'enum',
    enum: ['residencial', 'residencial_comodato', 'empresarial'],
    default: 'residencial',
  })
  type: ContractType;

  @Column({ name: 'contract_model_id', type: 'int', unsigned: true, nullable: true })
  contract_model_id: number | null;

  @Column({ name: 'client_id', type: 'int', unsigned: true })
  client_id: number;

  @Column({ name: 'service_plan_id', type: 'int', unsigned: true })
  service_plan_id: number;

  @Column({ name: 'pop_id', type: 'int', unsigned: true, nullable: true })
  pop_id: number | null;

  @Column({ name: 'nas_id', type: 'int', unsigned: true, nullable: true })
  nas_id: number | null;

  @Column({
    type: 'enum',
    enum: ['inactive', 'active', 'suspended', 'cancelled'],
    default: 'inactive',
  })
  status: ContractStatus;

  @Column({ name: 'due_day', type: 'tinyint' })
  due_day: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  price: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  portador: string | null;

  @Column({
    type: 'enum',
    enum: ['efi', 'asaas', 'internal', 'sicoob', 'lytex', 'sicredi'],
    nullable: true,
  })
  gateway: ContractGateway | null;

  @Column({
    name: 'payment_method',
    type: 'enum',
    enum: ['boleto', 'carne'],
    default: 'boleto',
  })
  payment_method: ContractPaymentMethod;

  @Column({
    name: 'payment_type',
    type: 'enum',
    enum: ['boleto', 'carne'],
    nullable: true,
  })
  payment_type: ContractPaymentMethod | null;

  @Column({ name: 'start_date', type: 'date' })
  start_date: string;

  @Column({ name: 'end_date', type: 'date', nullable: true })
  end_date: string | null;

  @Column({ name: 'pppoe_username', type: 'varchar', length: 100, nullable: true })
  pppoe_username: string | null;

  @Column({ name: 'pppoe_password', type: 'varchar', length: 100, nullable: true })
  pppoe_password: string | null;

  @Column({ name: 'ip_address', type: 'varchar', length: 45, nullable: true })
  ip_address: string | null;

  @Column({ name: 'mac_address', type: 'varchar', length: 17, nullable: true })
  mac_address: string | null;

  @Column({ name: 'installation_address', type: 'varchar', length: 500, nullable: true })
  installation_address: string | null;

  @Column({ name: 'install_address_street', type: 'varchar', length: 200, nullable: true })
  install_address_street: string | null;

  @Column({ name: 'install_address_number', type: 'varchar', length: 20, nullable: true })
  install_address_number: string | null;

  @Column({ name: 'install_address_complement', type: 'varchar', length: 100, nullable: true })
  install_address_complement: string | null;

  @Column({ name: 'install_address_neighborhood', type: 'varchar', length: 100, nullable: true })
  install_address_neighborhood: string | null;

  @Column({ name: 'install_address_city', type: 'varchar', length: 100, nullable: true })
  install_address_city: string | null;

  @Column({ name: 'install_address_state', type: 'char', length: 2, nullable: true })
  install_address_state: string | null;

  @Column({ name: 'install_address_ibge_code', type: 'varchar', length: 7, nullable: true })
  install_address_ibge_code: string | null;

  @Column({
    name: 'install_address_zone',
    type: 'enum',
    enum: ['urbana', 'rural'],
    nullable: true,
  })
  install_address_zone: 'urbana' | 'rural' | null;

  @Column({ name: 'install_address_zip', type: 'varchar', length: 9, nullable: true })
  install_address_zip: string | null;

  @Column({ name: 'install_address_lat', type: 'decimal', precision: 10, scale: 7, nullable: true })
  install_address_lat: string | null;

  @Column({ name: 'install_address_lng', type: 'decimal', precision: 10, scale: 7, nullable: true })
  install_address_lng: string | null;

  @Column({ name: 'install_address_same_as_client', type: 'boolean', default: true })
  install_address_same_as_client: boolean;

  @Column({ name: 'reference_point', type: 'varchar', length: 200, nullable: true })
  reference_point: string | null;

  @Column({ name: 'installation_fee', type: 'decimal', precision: 10, scale: 2, default: '0.00' })
  installation_fee: string;

  @Column({
    name: 'acquisition_mode',
    type: 'enum',
    enum: ['comodato', 'proprio', 'aluguel'],
    default: 'comodato',
  })
  acquisition_mode: ContractAcquisitionMode;

  @Column({ name: 'billing_address', type: 'varchar', length: 500, nullable: true })
  billing_address: string | null;

  @Column({ name: 'skip_auto_billing', type: 'boolean', default: false })
  skip_auto_billing: boolean;

  @Column({ name: 'unified_billing_parent_id', type: 'int', unsigned: true, nullable: true })
  unified_billing_parent_id: number | null;

  @Column({ name: 'mikrotik_synced', type: 'boolean', default: false })
  mikrotik_synced: boolean;

  @Column({ name: 'mikrotik_sync_error', type: 'text', nullable: true })
  mikrotik_sync_error: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'nfcom_grupo_fiscal_id', type: 'int', unsigned: true, nullable: true })
  nfcom_grupo_fiscal_id: number | null;

  @Column({
    name: 'device_type',
    type: 'enum',
    enum: ['ont_huawei', 'router_mikrotik', 'router_tplink', 'router_other'],
    nullable: true,
  })
  device_type: ContractDeviceType | null;

  @Column({ name: 'device_access_port', type: 'smallint', unsigned: true, nullable: true })
  device_access_port: number | null;

  @Column({ name: 'access_medium', type: 'varchar', length: 40, nullable: true })
  access_medium: string | null;

  @Column({ name: 'access_technology', type: 'varchar', length: 40, nullable: true })
  access_technology: string | null;

  @Column({ name: 'portal_password_hash', type: 'varchar', length: 255, nullable: true })
  portal_password_hash: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updated_at: Date;

  @Column({ name: 'status_changed_at', type: 'datetime', nullable: true })
  status_changed_at: Date | null;

  @Column({ name: 'deleted_at', type: 'datetime', nullable: true })
  deleted_at: Date | null;
}
