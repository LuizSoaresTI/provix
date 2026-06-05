import { IsEmail, IsEnum, IsOptional, IsString, MinLength } from 'class-validator';

export class CreateUserDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  cpf?: string;

  @IsEmail()
  email: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  zip_code?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  address_number?: string;

  @IsOptional()
  @IsString()
  neighborhood?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  state?: string;

  @IsEnum(['admin', 'attendant', 'technician', 'financial'])
  role: string;

  @IsOptional()
  @IsString()
  job_title?: string;

  @IsString()
  login: string;

  @IsString()
  @MinLength(6)
  password: string;

  @IsOptional()
  permissions?: Record<string, unknown>;
}
