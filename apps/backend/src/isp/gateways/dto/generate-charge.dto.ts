import { IsEnum, IsNotEmpty, IsString } from 'class-validator';

export class GenerateChargeDto {
  @IsString()
  @IsNotEmpty()
  invoice_id: string;

  @IsEnum(['pix', 'boleto'])
  payment_method: 'pix' | 'boleto';

  @IsEnum(['efi', 'asaas', 'internal', 'sicoob', 'lytex', 'sicredi'])
  gateway: 'efi' | 'asaas' | 'internal' | 'sicoob' | 'lytex' | 'sicredi';
}
