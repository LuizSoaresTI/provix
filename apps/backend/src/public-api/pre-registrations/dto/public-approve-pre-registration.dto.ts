import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { parseFormBoolean } from '../../../common/utils/parse-form-boolean';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' || value === null ? undefined : value;

const emptyToNumber = ({ value }: { value: unknown }) => {
  if (value === '' || value === null || value === undefined) return undefined;
  const n = Number(value);
  return Number.isNaN(n) ? undefined : n;
};

export class PublicApprovePreRegistrationDto {
  @ApiProperty({ description: 'POP cuja cidade e a mesma do pre-cadastro.', example: 1 })
  @Type(() => Number)
  @IsInt()
  pop_id: number;

  @ApiProperty({ description: 'NAS ligado a esse POP.', example: 2 })
  @Type(() => Number)
  @IsInt()
  nas_id: number;

  @ApiProperty({ description: 'Login PPPoE do contrato.', example: 'maria.silva', maxLength: 64 })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  pppoe_username: string;

  @ApiProperty({ description: 'Senha PPPoE do contrato. Nao volta na resposta.', example: 'senha-pppoe', maxLength: 64 })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  pppoe_password: string;

  @ApiPropertyOptional({ description: 'MAC do equipamento.', example: 'AA:BB:CC:DD:EE:FF', maxLength: 32 })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(32)
  mac_address?: string;

  @ApiPropertyOptional({ description: 'Portador de cobranca. Opcional.', example: 4 })
  @IsOptional()
  @Transform(emptyToNumber)
  @IsInt()
  payment_account_id?: number;

  @ApiPropertyOptional({
    description: 'Forma de pagamento do contrato. Sem este campo, fica carne.',
    enum: ['boleto', 'carne'],
    example: 'carne',
  })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(['boleto', 'carne'])
  payment_method?: 'boleto' | 'carne';

  @ApiPropertyOptional({
    description: 'Quando true ou omitido, a instalacao usa o endereco da ficha. Quando false, a rua de instalacao e obrigatoria.',
    example: true,
    default: true,
  })
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : parseFormBoolean(value)))
  @IsBoolean()
  install_address_same_as_client?: boolean;

  @ApiPropertyOptional({ description: 'Rua da instalacao. Obrigatoria se install_address_same_as_client for false.', example: 'Rua da Instalacao', maxLength: 200 })
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(200)
  install_address_street?: string;

  @ApiPropertyOptional({ example: '50', maxLength: 20 })
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(20)
  install_address_number?: string;

  @ApiPropertyOptional({ example: 'Casa', maxLength: 100 })
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100)
  install_address_complement?: string;

  @ApiPropertyOptional({ example: 'Centro', maxLength: 100 })
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100)
  install_address_neighborhood?: string;

  @ApiPropertyOptional({ example: 'Joao Camara', maxLength: 100 })
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100)
  install_address_city?: string;

  @ApiPropertyOptional({ example: 'RN', minLength: 2, maxLength: 2 })
  @IsOptional() @Transform(emptyToUndefined) @IsString() @Length(2, 2) @Matches(/^[A-Za-z]{2}$/)
  install_address_state?: string;

  @ApiPropertyOptional({ example: '2405801', maxLength: 7 })
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(7)
  install_address_ibge_code?: string;

  @ApiPropertyOptional({ enum: ['urbana', 'rural'], example: 'urbana' })
  @IsOptional() @Transform(emptyToUndefined) @IsEnum(['urbana', 'rural'])
  install_address_zone?: 'urbana' | 'rural';

  @ApiPropertyOptional({ description: 'CEP da instalacao, 00000-000 ou 8 numeros.', example: '59550-000', maxLength: 9 })
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(9) @Matches(/^\d{5}-?\d{3}$/)
  install_address_zip?: string;

  @ApiPropertyOptional({ description: 'Latitude da instalacao.', example: -5.538, minimum: -90, maximum: 90 })
  @IsOptional() @Transform(emptyToNumber) @IsNumber() @Min(-90) @Max(90)
  install_address_lat?: number;

  @ApiPropertyOptional({ description: 'Longitude da instalacao.', example: -35.812, minimum: -180, maximum: 180 })
  @IsOptional() @Transform(emptyToNumber) @IsNumber() @Min(-180) @Max(180)
  install_address_lng?: number;
}
