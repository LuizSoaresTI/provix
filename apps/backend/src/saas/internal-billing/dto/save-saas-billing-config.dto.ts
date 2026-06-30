import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class SaveSaasBillingConfigDto {
  @IsString()
  @IsNotEmpty()
  pix_key: string;

  @IsEnum(['cpf', 'cnpj', 'email', 'telefone', 'aleatoria'])
  pix_key_type: 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria';

  @IsString()
  @IsNotEmpty()
  @MaxLength(25)
  merchant_name: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(15)
  merchant_city: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  merchant_address?: string;
}
