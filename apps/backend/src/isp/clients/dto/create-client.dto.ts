import { IsString, IsEmail, IsOptional, IsEnum, IsDateString, MinLength } from 'class-validator';

export class CreateClientDto {
  @IsString()
  @MinLength(3)
  name: string;

  @IsOptional() @IsString() cpfCnpj?: string;
  @IsOptional() @IsEnum(['pf', 'pj', 'uso_proprio']) personType?: string;
  @IsOptional() @IsString() rg?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() whatsapp?: string;
  @IsOptional() @IsDateString() birthDate?: string;
  @IsOptional() @IsEnum(['active', 'inactive', 'suspended', 'cancelled']) status?: string;
  @IsOptional() @IsString() addressStreet?: string;
  @IsOptional() @IsString() addressNumber?: string;
  @IsOptional() @IsString() addressComplement?: string;
  @IsOptional() @IsString() addressNeighborhood?: string;
  @IsOptional() @IsString() addressCity?: string;
  @IsOptional() @IsString() addressState?: string;
  @IsOptional() @IsString() addressIbgeCode?: string;
  @IsOptional() @IsEnum(['urbana', 'rural']) addressZone?: string;
  @IsOptional() @IsString() addressZip?: string;
  @IsOptional() @IsString() notes?: string;
}
