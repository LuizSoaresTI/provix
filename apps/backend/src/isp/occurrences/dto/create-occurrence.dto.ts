import { IsEnum, IsIn, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { OCCURRENCE_CATEGORIES, OCCURRENCE_SECTORS, OccurrenceCategory, OccurrenceSector } from '../occurrence-options';

export class CreateOccurrenceDto {
  @IsString()
  @MinLength(3)
  title: string;

  @IsString()
  @MinLength(3)
  description: string;

  @IsEnum(['remote', 'presential'])
  type: 'remote' | 'presential';

  @IsOptional()
  @IsIn(OCCURRENCE_CATEGORIES)
  category?: OccurrenceCategory;

  @IsOptional()
  @IsIn(OCCURRENCE_SECTORS)
  sector?: OccurrenceSector;

  @IsOptional()
  @IsInt()
  @Min(1)
  responsibleUserId?: number;
}
