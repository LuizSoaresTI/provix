import { IsIn, IsInt, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const REASONS = [
  'Instalação',
  'Corretiva',
  'Manutenção',
  'Mudança de Endereço',
  'Recolhimento',
  'Outros',
] as const;

export class PublicCreateServiceOrderDto {
  @ApiProperty({ description: 'ID do cliente' })
  @IsInt()
  @Type(() => Number)
  client_id: number;

  @ApiProperty({ description: 'ID do contrato' })
  @IsInt()
  @Type(() => Number)
  contract_id: number;

  @ApiProperty({ description: 'Titulo da ocorrencia', minLength: 3 })
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  title: string;

  @ApiProperty({ description: 'Relato da ocorrencia', minLength: 3 })
  @IsString()
  @MinLength(3)
  description: string;

  @ApiPropertyOptional({ enum: REASONS, default: 'Corretiva' })
  @IsOptional()
  @Transform(({ value }) => {
    const raw = String(value || '').trim();
    return REASONS.find((item) => item.toLocaleUpperCase('pt-BR') === raw.toLocaleUpperCase('pt-BR')) || value;
  })
  @IsIn(REASONS)
  reason?: (typeof REASONS)[number];

  @ApiPropertyOptional({ description: 'ID do tecnico' })
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  technician_id?: number;

  @ApiPropertyOptional({ description: 'Data e hora previstas' })
  @IsOptional()
  @IsString()
  scheduled_at?: string;
}
