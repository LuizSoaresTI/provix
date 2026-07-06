import { IsNotEmpty, IsString } from 'class-validator';

export class ExchangeSupportTokenDto {
  @IsString()
  @IsNotEmpty()
  token: string;
}
