import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export type VpnPeerStatus = 'pending' | 'active' | 'revoked';
export type RouterOsVersion = '6' | '7';

@Entity('vpn_peers')
export class VpnPeer {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'provider_slug', type: 'varchar', length: 100 })
  provider_slug: string;

  /** NAS ao qual este peer VPN pertence (unico por provedor+NAS). */
  @Column({ name: 'nas_id', type: 'int', unsigned: true, nullable: true })
  nas_id: number | null;

  @Column({ name: 'tunnel_ip', type: 'varchar', length: 15, unique: true })
  tunnel_ip: string;

  @Column({ name: 'public_key', type: 'varchar', length: 44, unique: true })
  public_key: string;

  @Column({
    name: 'routeros_version',
    type: 'enum',
    enum: ['6', '7'],
    default: '7',
  })
  routeros_version: RouterOsVersion;

  @Column({ name: 'private_key_encrypted', type: 'varchar', length: 500, nullable: true })
  private_key_encrypted: string | null;

  @Column({ name: 'ovpn_password_encrypted', type: 'varchar', length: 500, nullable: true })
  ovpn_password_encrypted: string | null;

  @Column({
    type: 'enum',
    enum: ['pending', 'active', 'revoked'],
    default: 'pending',
  })
  status: VpnPeerStatus;

  @Column({ name: 'provisioning_token', type: 'varchar', length: 64, nullable: true })
  provisioning_token: string | null;

  @Column({ name: 'provisioning_token_expires_at', type: 'datetime', nullable: true })
  provisioning_token_expires_at: Date | null;

  @Column({ name: 'provisioning_token_used_at', type: 'datetime', nullable: true })
  provisioning_token_used_at: Date | null;

  @Column({ name: 'last_handshake_at', type: 'datetime', nullable: true })
  last_handshake_at: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updated_at: Date;
}
