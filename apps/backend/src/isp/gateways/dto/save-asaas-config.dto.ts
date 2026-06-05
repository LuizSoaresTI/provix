import { IsBoolean, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { GatewayBillingOptionsDto } from './gateway-billing-options.dto';

export class SaveAsaasConfigDto extends GatewayBillingOptionsDto {
  @IsBoolean()
  @Type(() => Boolean)
  sandbox: boolean;

  @IsString()
  api_key: string;
}
