import { IsEnum, IsString, MinLength } from 'class-validator';

export class CreateOccurrenceDto {
  @IsString()
  @MinLength(3)
  title: string;

  @IsString()
  @MinLength(3)
  description: string;

  @IsEnum(['remote', 'presential'])
  type: 'remote' | 'presential';
}
