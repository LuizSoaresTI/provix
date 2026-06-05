import { IsString, IsEnum, IsOptional, MinLength } from 'class-validator';

export class CreateContractModelDto {
  @IsString() @MinLength(3) name: string;
  @IsEnum(['residencial', 'empresarial', 'rural', 'outros']) type: string;
  @IsOptional() @IsString() contractContent?: string;
  @IsOptional() @IsString() adhesionContent?: string;
}
