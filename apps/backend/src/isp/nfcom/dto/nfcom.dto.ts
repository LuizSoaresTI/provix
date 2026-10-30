import { IsString, IsOptional, IsEnum, IsArray, IsInt, IsBoolean } from 'class-validator';

export class EmitirNfcomDto {
  @IsString()
  invoice_id: string;
}

export class EmitirLoteDto {
  @IsString()
  competencia: string; // formato YYYY-MM
}

export class AprovarLoteDto {
  @IsArray()
  @IsInt({ each: true })
  ids: number[];
}

export class CancelarNfcomDto {
  @IsString()
  motivo: string;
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
