import {
  IsString,
  IsEmail,
  IsOptional,
  IsEnum,
  IsDateString,
  MinLength,
  MaxLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class PublicUpdateClientDto {
  @ApiPropertyOptional({
    description: 'Nome completo (minimo 3 caracteres se enviado)',
    minLength: 3,
    example: 'Cliente Exemplo API Atualizado',
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  name?: string;

  @ApiPropertyOptional({
    description: 'CPF ou CNPJ',
    example: '00000000191',
  })
  @IsOptional()
  @IsString()
  cpf_cnpj?: string;

  @ApiPropertyOptional({
    description: 'Tipo de pessoa',
    enum: ['pf', 'pj'],
    example: 'pf',
  })
  @IsOptional()
  @IsEnum(['pf', 'pj'])
  person_type?: 'pf' | 'pj';

  @ApiPropertyOptional({
    description: 'E-mail',
    example: 'cliente.exemplo@invalid.test',
  })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ description: 'Telefone', example: '84900000003' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ description: 'WhatsApp', example: '84900000002' })
  @IsOptional()
  @IsString()
  whatsapp?: string;

  @ApiPropertyOptional({
    description: 'Data de nascimento (ISO date)',
    example: '1990-05-20',
  })
  @IsOptional()
  @IsDateString()
  birth_date?: string;

  @ApiPropertyOptional({ description: 'Logradouro', example: 'Rua Exemplo' })
  @IsOptional()
  @IsString()
  address_street?: string;

  @ApiPropertyOptional({ description: 'Numero', example: '100' })
  @IsOptional()
  @IsString()
  address_number?: string;

  @ApiPropertyOptional({ description: 'Complemento', example: 'Apto 1' })
  @IsOptional()
  @IsString()
  address_complement?: string;

  @ApiPropertyOptional({ description: 'Bairro', example: 'Centro' })
  @IsOptional()
  @IsString()
  address_neighborhood?: string;

  @ApiPropertyOptional({ description: 'Cidade', example: 'Natal' })
  @IsOptional()
  @IsString()
  address_city?: string;

  @ApiPropertyOptional({
    description: 'UF (2 letras)',
    maxLength: 2,
    example: 'RN',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2)
  address_state?: string;

  @ApiPropertyOptional({ description: 'CEP', example: '59000000' })
  @IsOptional()
  @IsString()
  address_zip?: string;

  @ApiPropertyOptional({
    description: 'Observacoes internas do cadastro',
    example: 'Atualizacao ficticia via PATCH',
  })
  @IsOptional()
  @IsString()
  notes?: string;
}
