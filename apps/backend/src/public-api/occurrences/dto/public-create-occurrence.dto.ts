import {
  IsString,
  IsOptional,
  IsEnum,
  MinLength,
  MaxLength,
} from 'class-validator';

export class PublicCreateOccurrenceDto {
  @IsString()
  contract_id: string;

  @IsString()
  @MinLength(3)
  @MaxLength(255)
  title: string;

  @IsString()
  @MinLength(3)
  description: string;

  @IsOptional()
  @IsEnum(['remote', 'presential'])
  type?: 'remote' | 'presential';
}
