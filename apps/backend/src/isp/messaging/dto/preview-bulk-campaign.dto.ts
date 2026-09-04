import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class PreviewBulkCampaignDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  contract_statuses: string;

  @IsOptional()
  @IsString()
  pop_ids?: string;
}
