import { IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { StockItemAction } from '../stock-item-actions.constants';

const STOCK_ACTIONS: StockItemAction[] = [
  'enviar_tecnico',
  'transferir_local',
  'instalar_cliente',
  'devolver_estoque',
  'marcar_defeito',
  'baixar',
];

export class StockAcaoDto {
  @IsOptional()
  @IsString()
  tombamento_code?: string;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  item_id?: number;

  @IsEnum(STOCK_ACTIONS)
  action: StockItemAction;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  destination_location_id?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  destination_technician_id?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  contract_id?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  latitude?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  longitude?: number;
}
