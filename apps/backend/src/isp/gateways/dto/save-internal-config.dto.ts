import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export class SaveInternalConfigDto {
  @IsString()
  @IsNotEmpty()
  pix_key: string;

  @IsOptional()
  @IsEnum(['cpf', 'cnpj', 'email', 'phone', 'evp'])
  pix_key_type?: 'cpf' | 'cnpj' | 'email' | 'phone' | 'evp';

  @IsString()
  @IsNotEmpty()
  @MaxLength(25)
  merchant_name: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(15)
  merchant_city: string;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  fine_percent?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  daily_interest_percent?: number;
}
