import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export type ComodatoContractType =
  | 'residencial'
  | 'residencial_comodato'
  | 'empresarial';

@Entity('comodato_templates')
export class ComodatoTemplate {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({
    name: 'contract_type',
    type: 'enum',
    enum: ['residencial', 'residencial_comodato', 'empresarial'],
    unique: true,
  })
  contract_type: ComodatoContractType;

  @Column({ name: 'template_content', type: 'longtext', nullable: true })
  template_content: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime' })
  updated_at: Date;
}
