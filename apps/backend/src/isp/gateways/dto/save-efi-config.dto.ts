import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { GatewayBillingOptionsDto } from './gateway-billing-options.dto';

export class SaveEfiConfigDto extends GatewayBillingOptionsDto {
  @IsBoolean() @Type(() => Boolean) sandbox: boolean;
  @IsString() client_id: string;
  @IsString() client_secret: string;
  @IsOptional() @IsString() pix_key?: string;
}
