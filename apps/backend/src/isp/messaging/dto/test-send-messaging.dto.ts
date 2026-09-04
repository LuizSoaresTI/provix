import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class TestSendMessagingDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  to: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  message: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  contract_id?: number;
}
