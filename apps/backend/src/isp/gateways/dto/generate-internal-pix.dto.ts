import { IsNotEmpty, IsString } from 'class-validator';

export class GenerateInternalPixDto {
  @IsString()
  @IsNotEmpty()
  invoice_id: string;
}
