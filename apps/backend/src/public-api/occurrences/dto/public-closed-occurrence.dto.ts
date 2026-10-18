import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsString, Min, MinLength } from 'class-validator';

export class PublicClosedOccurrenceDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  contract_id: number;

  @ApiProperty({ example: 'Cliente orientado a reiniciar o roteador.' })
  @IsString()
  @MinLength(3)
  description: string;
}
