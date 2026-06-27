import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export type StockItemStatus =
  | 'em_estoque'
  | 'com_tecnico'
  | 'instalado_cliente'
  | 'com_defeito'
  | 'devolvido_fornecedor'
  | 'baixado';

@Entity('stock_items')
export class StockItem {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'product_id', type: 'int', unsigned: true })
  product_id: number;

  @Column({ name: 'serial_number', type: 'varchar', length: 100, nullable: true })
  serial_number: string | null;

  @Column({ name: 'tombamento_code', type: 'varchar', length: 20, unique: true })
  tombamento_code: string;

  @Column({
    type: 'enum',
    enum: [
      'em_estoque',
      'com_tecnico',
      'instalado_cliente',
      'com_defeito',
      'devolvido_fornecedor',
      'baixado',
    ],
    default: 'em_estoque',
  })
  status: StockItemStatus;

  @Column({ name: 'current_location_id', type: 'int', unsigned: true, nullable: true })
  current_location_id: number | null;

  @Column({ name: 'current_technician_id', type: 'int', unsigned: true, nullable: true })
  current_technician_id: number | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updated_at: Date;
}
