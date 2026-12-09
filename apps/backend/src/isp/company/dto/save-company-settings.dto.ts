import { ArrayMinSize, IsArray, IsEmail, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class SaveCompanySettingsDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() tradeName?: string;
  @IsOptional() @IsString() cnpj?: string;
  @IsOptional() @IsString() street?: string;
  @IsOptional() @IsString() number?: string;
  @IsOptional() @IsString() complement?: string;
  @IsOptional() @IsString() neighborhood?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() state?: string;
  @IsOptional() @IsString() zipCode?: string;
  @IsOptional() @IsString() contactPhone?: string;
  @IsOptional() @IsString() whatsapp?: string;
  @IsOptional() @IsEmail() contactEmail?: string;
  @IsOptional() @IsString() website?: string;
  @IsOptional() @IsString() boletoFooterMessage?: string;
  @IsOptional() @IsString() boletoAddress?: string;
  @IsOptional() @IsString() osDefaultNote?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @IsInt({ each: true }) @Min(1, { each: true }) @Max(31, { each: true })
  allowedDueDays?: number[];
}
