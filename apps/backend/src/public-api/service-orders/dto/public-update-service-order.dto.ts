import { IsEnum, IsIn, IsInt, IsOptional, IsString } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

const REASONS = [
  'Instalação',
  'Corretiva',
  'Manutenção',
  'Mudança de Endereço',
  'Recolhimento',
  'Outros',
] as const;

export class PublicUpdateServiceOrderDto {
  @ApiPropertyOptional({ enum: ['open', 'in_progress', 'closed'] })
  @IsOptional()
  @IsEnum(['open', 'in_progress', 'closed'])
  status?: 'open' | 'in_progress' | 'closed';

  @ApiPropertyOptional({ enum: REASONS })
  @IsOptional()
  @Transform(({ value }) => {
    const raw = String(value || '').trim();
    return REASONS.find((item) => item.toLocaleUpperCase('pt-BR') === raw.toLocaleUpperCase('pt-BR')) || value;
  })
  @IsIn(REASONS)
  reason?: (typeof REASONS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  complaint?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  technician_id?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scheduled_at?: string;
}
