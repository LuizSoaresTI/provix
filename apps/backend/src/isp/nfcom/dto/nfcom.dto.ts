import { Type } from 'class-transformer';
import { IsString, IsOptional, IsEnum, IsArray, IsInt, IsBoolean, Matches, Min } from 'class-validator';

export class EmitirNfcomDto {
  @IsString()
  invoice_id: string;
}

export class EmitirLoteDto {
  @IsString()
  competencia: string; // formato YYYY-MM
}

export class AprovarNfcomDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  data_emissao?: string;
}

export class AprovarLoteDto {
  @IsArray()
  @IsInt({ each: true })
  ids: number[];

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  data_emissao?: string;
}

export class CancelarNfcomDto {
  @IsString()
  motivo: string;
}

export class ExcluirRejeitadasSemFaturaDto {
  @IsString()
  @Matches(/^\d{4}-\d{2}$/)
  competencia: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pop_id?: number;
}

export class SubstituirNfcomDto {
  @IsString()
  invoice_id: string;

  @IsString()
  motivo_substituicao: string;
}

export class UpdateNfcomSettingsDto {
  @IsOptional()
  nfcom_ativo?: boolean;

  @IsOptional()
  @IsBoolean()
  nfcom_aprovacao_automatica?: boolean;

  @IsOptional()
  @IsEnum(['homologacao', 'producao'])
  nfcom_ambiente?: string;

  @IsOptional()
  nfcom_serie?: string;

  @IsOptional()
  @IsEnum(['simples', 'presumido', 'real'])
  nfcom_regime?: string;

  @IsOptional()
  nfcom_aliquota_icms?: number;

  @IsOptional()
  nfcom_aliquota_pis?: number;

  @IsOptional()
  nfcom_aliquota_cofins?: number;

  @IsOptional()
  nfcom_cclass?: string;

  @IsOptional()
  nfcom_cfop?: string;

  @IsOptional()
  nfcom_inscricao_estadual?: string;

  @IsOptional()
  nfcom_cert_senha?: string;

  @IsOptional()
  nfcom_mensagem_contribuinte?: string;
}
