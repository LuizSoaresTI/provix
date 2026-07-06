import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class GenerateProviderAccessDto {
  @IsString()
  @IsNotEmpty()
  providerSlug: string;

  @IsString()
  @MinLength(10)
  reason: string;
}
