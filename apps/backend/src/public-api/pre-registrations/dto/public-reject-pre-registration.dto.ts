import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class PublicRejectPreRegistrationDto {
  @ApiPropertyOptional({
    description: 'Motivo da recusa. Ate 500 caracteres. Pode ser omitido.',
    example: 'Documento ilegivel',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
