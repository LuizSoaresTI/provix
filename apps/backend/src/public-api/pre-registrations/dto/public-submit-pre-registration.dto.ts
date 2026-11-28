import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' || value === null ? undefined : value;

export class PublicSubmitPreRegistrationDto {
  @ApiProperty({ description: 'Nome completo. Minimo 3 caracteres. Gravado em maiusculas.', example: 'Maria Silva', minLength: 3, maxLength: 150 })
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  name: string;

  @ApiProperty({ description: 'CPF ou CNPJ, com ou sem pontuacao. Vira o usuario da central.', example: '123.456.789-09', minLength: 11, maxLength: 18 })
  @IsString()
  @MinLength(11)
  @MaxLength(18)
  cpf_cnpj: string;

  @ApiPropertyOptional({ description: 'Se omitido, PF para CPF e PJ para CNPJ.', enum: ['pf', 'pj', 'uso_proprio'], example: 'pf' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(['pf', 'pj', 'uso_proprio'])
  person_type?: 'pf' | 'pj' | 'uso_proprio';

  @ApiPropertyOptional({ description: 'RG. Ate 30 caracteres.', example: '1234567', maxLength: 30 })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  rg?: string;

  @ApiPropertyOptional({ description: 'Inscricao estadual. Usada somente quando person_type e pj.', example: '200000000', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  inscricao_estadual?: string;

  @ApiPropertyOptional({ example: 'maria@email.com', maxLength: 180 })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEmail()
  @MaxLength(180)
  email?: string;

  @ApiPropertyOptional({ example: '84900000001', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({ example: '84900000001', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  whatsapp?: string;

  @ApiPropertyOptional({ description: 'Data de nascimento, AAAA-MM-DD.', example: '1990-05-20' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString()
  birth_date?: string;

  @ApiProperty({ description: 'Rua. Obrigatoria. Gravada em maiusculas.', example: 'Rua das Flores', maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  address_street: string;

  @ApiPropertyOptional({ example: '100', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  address_number?: string;

  @ApiPropertyOptional({ example: 'Apto 1', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  address_complement?: string;

  @ApiPropertyOptional({ example: 'Centro', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  address_neighborhood?: string;

  @ApiProperty({ description: 'Cidade. Tem de ser a cidade de um POP do provedor. A comparacao ignora maiusculas e acentos.', example: 'Joao Camara', maxLength: 100 })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  address_city: string;

  @ApiPropertyOptional({ description: 'UF com 2 letras.', example: 'RN', maxLength: 2 })
  @IsOptional()
  @IsString()
  @MaxLength(2)
  address_state?: string;

  @ApiPropertyOptional({ description: 'Codigo IBGE do municipio, ate 7 digitos.', example: '2405801', maxLength: 7 })
  @IsOptional()
  @IsString()
  @MaxLength(7)
  address_ibge_code?: string;

  @ApiPropertyOptional({ enum: ['urbana', 'rural'], example: 'urbana' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(['urbana', 'rural'])
  address_zone?: 'urbana' | 'rural';

  @ApiProperty({ description: 'CEP com 8 numeros, com ou sem hifen.', example: '59550-000', maxLength: 9 })
  @IsString()
  @MinLength(8)
  @MaxLength(9)
  address_zip: string;

  @ApiPropertyOptional({ description: 'Latitude do endereco, entre -90 e 90.', example: -5.8311562 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  address_lat?: number;

  @ApiPropertyOptional({ description: 'Longitude do endereco, entre -180 e 180.', example: -35.2463506 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  address_lng?: number;

  @ApiPropertyOptional({
    description: 'Observacao livre. O app do cliente pode enviar texto automatico, como a origem do cadastro ou uma indicacao.',
    example: 'Cadastro pelo app do cliente. Programa de indique e ganhe. Indicacao de fulano de tal, 50,00 reais.',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    description: 'Alias de notes. O app pode enviar a observacao neste campo.',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observacao?: string;

  @ApiProperty({ description: 'Id de um plano retornado por GET /api/v1/pre-cadastro/opcoes para esta cidade.', example: 3 })
  @Type(() => Number)
  @IsInt()
  service_plan_id: number;

  @ApiProperty({ description: 'Dia de vencimento permitido pelo provedor. Veja due_days em GET /api/v1/pre-cadastro/opcoes.', example: 10, minimum: 1, maximum: 31 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  due_day: number;
}
