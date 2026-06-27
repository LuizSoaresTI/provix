import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
} from 'typeorm';

export type StockMovementType =
  | 'entrada_compra'
  | 'entrada_correcao'
  | 'entrada_devolucao_cliente'
  | 'entrada_devolucao_tecnico'
  | 'saida_correcao'
  | 'saida_tecnico'
  | 'saida_cliente'
  | 'saida_baixa'
  | 'transferencia';

@Entity('stock_movements')
export class StockMovement {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({
    name: 'movement_type',
    type: 'enum',
    enum: [
      'entrada_compra',
      'entrada_correcao',
      'entrada_devolucao_cliente',
      'entrada_devolucao_tecnico',
      'saida_correcao',
      'saida_tecnico',
      'saida_cliente',
      'saida_baixa',
      'transferencia',
    ],
  })
  movement_type: StockMovementType;

  @Column({ name: 'item_id', type: 'int', unsigned: true, nullable: true })
  item_id: number | null;

  @Column({ name: 'product_id', type: 'int', unsigned: true, nullable: true })
  product_id: number | null;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  quantity: string | null;

  @Column({ name: 'origin_location_id', type: 'int', unsigned: true, nullable: true })
  origin_location_id: number | null;

  @Column({ name: 'destination_location_id', type: 'int', unsigned: true, nullable: true })
  destination_location_id: number | null;

  @Column({ name: 'destination_technician_id', type: 'int', unsigned: true, nullable: true })
  destination_technician_id: number | null;

  @Column({ name: 'contract_id', type: 'int', unsigned: true, nullable: true })
  contract_id: number | null;

  @Column({ name: 'performed_by_user_id', type: 'int', unsigned: true, nullable: true })
  performed_by_user_id: number | null;

  @Column({ name: 'occurred_at', type: 'datetime', default: () => 'CURRENT_TIMESTAMP' })
  occurred_at: Date;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;
}
