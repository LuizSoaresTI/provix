import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

function asOptionalBool(value: unknown): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (value === true || value === 1 || value === '1' || value === 'true') return true;
  if (value === false || value === 0 || value === '0' || value === 'false') return false;
  return value as boolean;
}

export class PublicCreateMaintenanceDto {
  @ApiProperty({ example: 'Instabilidade no link IX', minLength: 3, maxLength: 200 })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  description: string;

  @ApiProperty({
    example: '2026-10-23 15:21:52',
    description: 'Horario local, AAAA-MM-DD HH:MM ou AAAA-MM-DD HH:MM:SS',
  })
  @IsString()
  @MinLength(16)
  @MaxLength(19)
  starts_at: string;

  @ApiProperty({
    example: '2026-10-24 15:20:00',
    description: 'Horario local, AAAA-MM-DD HH:MM ou AAAA-MM-DD HH:MM:SS',
  })
  @IsString()
  @MinLength(16)
  @MaxLength(19)
  ends_at: string;

  @ApiPropertyOptional({ description: 'Mensagem da central do assinante, gravada como foi enviada' })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  central_text?: string;

  @ApiPropertyOptional({ description: 'Mensagem de URA, gravada como foi enviada' })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  ura_text?: string;

  @ApiPropertyOptional({ description: '0 desconhecido, 1 operacional, 2 performance, 3 parcial, 4 total' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(4)
  severity?: number;

  @ApiPropertyOptional({ description: '0 desconhecido, 1 investigando, 2 identificado, 3 observando, 4 resolvido' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(4)
  status?: number;

  @ApiPropertyOptional({ type: [Number], description: 'Lista vazia vale para todo o provedor' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @Type(() => Number)
  @IsInt({ each: true })
  pop_ids?: number[];

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @Type(() => Number)
  @IsInt({ each: true })
  nas_ids?: number[];

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @Type(() => Number)
  @IsInt({ each: true })
  olt_ids?: number[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Cidades atingidas. Vazio nao restringe por cidade. Cidade, bairro e rua preenchidos precisam bater juntos.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  cities?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Bairros atingidos. Vazio nao restringe por bairro.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  neighborhoods?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Ruas atingidas. Vazio nao restringe por rua.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  streets?: string[];

  @ApiPropertyOptional({ description: 'Fica gravado. Esta versao nao dispara SMS' })
  @IsOptional()
  @Transform(({ value }) => asOptionalBool(value))
  @IsBoolean()
  send_sms?: boolean;

  @ApiPropertyOptional({ description: 'Default ativo' })
  @IsOptional()
  @Transform(({ value }) => asOptionalBool(value))
  @IsBoolean()
  is_active?: boolean;
}
