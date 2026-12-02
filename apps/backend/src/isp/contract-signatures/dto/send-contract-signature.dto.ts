import { IsIn } from 'class-validator';

export class SendContractSignatureDto {
  @IsIn(['whatsapp', 'email'])
  channel: 'whatsapp' | 'email';
}
