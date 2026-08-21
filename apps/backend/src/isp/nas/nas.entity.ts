import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export type NasType = 'mikrotik_api' | 'mikrotik_radius' | 'huawei' | 'cisco' | 'juniper' | 'radius_nas';
export type NasConnectionType = 'direct' | 'vpn';
export type NasCheckStatus = 'online' | 'offline' | 'error';

@Entity('nas')
export class Nas {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'pop_id', type: 'int', unsigned: true, nullable: true })
  pop_id: number | null;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({
    type: 'enum',
    enum: ['mikrotik_api', 'mikrotik_radius', 'huawei', 'cisco', 'juniper', 'radius_nas'],
    default: 'mikrotik_api',
  })
  type: NasType;

  @Column({ type: 'varchar', length: 100 })
  host: string;

  /** IP para CoA/Disconnect quando diferente do host (NAT/DNAT). */
  @Column({ name: 'radius_incoming_host', type: 'varchar', length: 100, nullable: true })
  radius_incoming_host: string | null;

  /** Se true, trava MAC (Calling-Station-Id) na primeira conexao. */
  @Column({ name: 'radius_mac_check', type: 'boolean', default: false })
  radius_mac_check: boolean;

  @Column({ type: 'smallint', unsigned: true, default: 8728 })
  port: number;

  @Column({ type: 'varchar', length: 100, nullable: true })
  username: string | null;

  @Column({ name: 'password_encrypted', type: 'varchar', length: 500, nullable: true })
  password_encrypted: string | null;

  @Column({ name: 'radius_secret', type: 'varchar', length: 255, nullable: true })
  radius_secret: string | null;

  @Column({ name: 'radius_port', type: 'smallint', unsigned: true, default: 1812 })
  radius_port: number;

  @Column({ name: 'blocking_profile', type: 'varchar', length: 100, default: 'bloqueio' })
  blocking_profile: string;

  @Column({ name: 'blocking_pool', type: 'varchar', length: 45, default: '10.24.0.0/22' })
  blocking_pool: string;

  /** Faixa para alocar Framed-IP-Address na suspensao RADIUS (padrao SGP). */
  @Column({ name: 'radius_bloqueio_cidr', type: 'varchar', length: 20, nullable: true, default: '10.24.0.0/22' })
  radius_bloqueio_cidr: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  is_active: boolean;

  @Column({ name: 'last_sync_at', type: 'datetime', nullable: true })
  last_sync_at: Date | null;

  @Column({ name: 'last_check_at', type: 'datetime', nullable: true })
  last_check_at: Date | null;

  @Column({
    name: 'last_check_status',
    type: 'enum',
    enum: ['online', 'offline', 'error'],
    nullable: true,
  })
  last_check_status: NasCheckStatus | null;

  /** Ultimo .id de /log/print processado (cursor, evita reprocessar). */
  @Column({ name: 'mikrotik_last_log_id', type: 'varchar', length: 50, nullable: true })
  mikrotik_last_log_id: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({
    name: 'connection_type',
    type: 'enum',
    enum: ['direct', 'vpn'],
    default: 'direct',
  })
  connection_type: NasConnectionType;

  @Column({ name: 'vpn_tunnel_ip', type: 'varchar', length: 15, nullable: true })
  vpn_tunnel_ip: string | null;

  @Column({ name: 'fixed_ip_range_start', type: 'varchar', length: 15, nullable: true })
  fixed_ip_range_start: string | null;

  @Column({ name: 'fixed_ip_range_end', type: 'varchar', length: 15, nullable: true })
  fixed_ip_range_end: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updated_at: Date;
}
