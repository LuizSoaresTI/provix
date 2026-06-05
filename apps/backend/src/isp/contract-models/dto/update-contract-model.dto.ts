import { IsString, IsEnum, IsOptional, MinLength } from 'class-validator';

export class UpdateContractModelDto {
  @IsOptional() @IsString() @MinLength(3) name?: string;
  @IsOptional() @IsEnum(['residencial', 'empresarial', 'rural', 'outros']) type?: string;
  @IsOptional() @IsString() contractContent?: string;
  @IsOptional() @IsString() adhesionContent?: string;
}
