import {
  IsString,
  IsOptional,
  IsEnum,
  IsIn,
  IsInt,
  Min,
  MinLength,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OCCURRENCE_CATEGORIES, OCCURRENCE_SECTORS } from '../../../isp/occurrences/occurrence-options';

export class PublicCreateOccurrenceDto {
  @ApiProperty({
    description: 'ID do contrato',
    example: '1',
  })
  @IsString()
  contract_id: string;

  @ApiProperty({
    description: 'Titulo (3 a 255 caracteres)',
    minLength: 3,
    maxLength: 255,
    example: 'Chamado de exemplo via API',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  title: string;

  @ApiProperty({
    description: 'Descricao (minimo 3 caracteres)',
    minLength: 3,
    example: 'Descricao ficticia para teste de abertura de ocorrencia.',
  })
  @IsString()
  @MinLength(3)
  description: string;

  @ApiPropertyOptional({
    description: 'Tipo do atendimento. Default: remote',
    enum: ['remote', 'presential'],
    example: 'remote',
  })
  @IsOptional()
  @IsEnum(['remote', 'presential'])
  type?: 'remote' | 'presential';

  @ApiPropertyOptional({
    description: 'Tipo da ocorrencia',
    enum: OCCURRENCE_CATEGORIES,
    example: 'sem_acesso',
  })
  @IsOptional()
  @IsIn(OCCURRENCE_CATEGORIES)
  occurrence_category?: (typeof OCCURRENCE_CATEGORIES)[number];

  @ApiPropertyOptional({
    description: 'Setor',
    enum: OCCURRENCE_SECTORS,
    example: 'suporte',
  })
  @IsOptional()
  @IsIn(OCCURRENCE_SECTORS)
  sector?: (typeof OCCURRENCE_SECTORS)[number];

  @ApiPropertyOptional({ description: 'ID do usuario responsavel', example: 4 })
  @IsOptional()
  @IsInt()
  @Min(1)
  responsible_user_id?: number;
}
