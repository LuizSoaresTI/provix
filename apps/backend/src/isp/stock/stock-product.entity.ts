import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('stock_products')
export class StockProduct {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'internal_code', type: 'varchar', length: 50, nullable: true })
  internal_code: string | null;

  @Column({ type: 'varchar', length: 200 })
  name: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  barcode: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  category: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  manufacturer: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  model: string | null;

  @Column({ name: 'unit_cost', type: 'decimal', precision: 10, scale: 2, nullable: true })
  unit_cost: string | null;

  @Column({ name: 'unit_price', type: 'decimal', precision: 10, scale: 2, nullable: true })
  unit_price: string | null;

  @Column({ name: 'unit_of_measure', type: 'varchar', length: 20, default: 'unidade' })
  unit_of_measure: string;

  @Column({ name: 'tracks_serial', type: 'boolean', default: false })
  tracks_serial: boolean;

  @Column({ name: 'min_stock_alert', type: 'int', unsigned: true, nullable: true })
  min_stock_alert: number | null;

  @Column({ name: 'default_location_id', type: 'int', unsigned: true, nullable: true })
  default_location_id: number | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  is_active: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updated_at: Date;
}
