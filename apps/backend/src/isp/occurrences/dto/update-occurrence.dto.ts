import { IsEnum, IsOptional, IsString } from 'class-validator';

export class UpdateOccurrenceDto {
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsEnum(['open', 'in_progress', 'closed']) status?: string;
  @IsOptional() @IsString() resolution?: string;
}
