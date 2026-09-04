import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateBulkCampaignDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  messaging_config_id: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  description: string;

  @IsString()
  @IsNotEmpty()
  message_template: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  contract_statuses: string;

  @IsOptional()
  @IsString()
  pop_ids?: string;
}
