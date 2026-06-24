import { IsString } from 'class-validator';

export class UpdateComodatoTemplateDto {
  @IsString()
  template_content: string;
}
