import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
} from 'typeorm';

@Entity('contract_stock_items')
export class ContractStockItem {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'contract_id', type: 'int', unsigned: true })
  contract_id: number;

  @Column({ name: 'stock_item_id', type: 'int', unsigned: true })
  stock_item_id: number;

  @Column({ name: 'installed_at', type: 'datetime', default: () => 'CURRENT_TIMESTAMP' })
  installed_at: Date;

  @Column({
    name: 'install_latitude',
    type: 'decimal',
    precision: 10,
    scale: 7,
    nullable: true,
  })
  install_latitude: string | null;

  @Column({
    name: 'install_longitude',
    type: 'decimal',
    precision: 10,
    scale: 7,
    nullable: true,
  })
  install_longitude: string | null;

  @Column({
    name: 'replacement_value',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  replacement_value: string | null;

  @Column({ name: 'removed_at', type: 'datetime', nullable: true })
  removed_at: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;
}
