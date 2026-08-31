import { IsString, IsDateString, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PublicPayInvoiceDto {
  @ApiProperty({
    description: 'Data do pagamento (ISO date)',
    example: '2026-08-30',
  })
  @IsDateString()
  paid_at: string;

  @ApiProperty({
    description: 'Forma de pagamento',
    example: 'pix',
  })
  @IsString()
  payment_method: string;

  @ApiPropertyOptional({
    description: 'Observacao da baixa manual',
    example: 'Baixa manual ficticia via API publica',
  })
  @IsOptional()
  @IsString()
  notes?: string;
}
