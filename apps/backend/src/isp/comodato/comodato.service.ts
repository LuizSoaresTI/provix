import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PdfService } from '../contract-models/pdf.service';
import { ComodatoContractType } from '../stock/comodato-template.entity';
import {
  COMODATO_CONTRACT_TYPES,
  isComodatoContractType,
} from './comodato.constants';

type ActiveEquipmentRow = {
  category: string | null;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  replacement_value: string | number | null;
};

@Injectable()
export class ComodatoService {
  private readonly logger = new Logger(ComodatoService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly pdfService: PdfService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  assertContractType(contractType: string): ComodatoContractType {
    if (!isComodatoContractType(contractType)) {
      throw new BadRequestException(
        'contractType invalido. Use: residencial, residencial_comodato ou empresarial',
      );
    }
    return contractType;
  }

  async findAllTemplates(slug: string) {
    const schema = this.schema(slug);
    try {
      const rows = await this.dataSource.query(
        `SELECT ct.id, ct.contract_type, ct.template_content
         FROM \`${schema}\`.\`comodato_templates\` ct
         ORDER BY ct.id`,
      );
      return rows;
    } catch (error) {
      this.logger.error(
        `Erro ao listar comodato_templates (slug=${slug}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new BadRequestException('Erro ao buscar modelos de Termo de Comodato');
    }
  }

  async findTemplateByType(slug: string, contractType: string) {
    const type = this.assertContractType(contractType);
    const schema = this.schema(slug);

    try {
      const [row] = await this.dataSource.query(
        `SELECT ct.id, ct.contract_type, ct.template_content
         FROM \`${schema}\`.\`comodato_templates\` ct
         WHERE ct.contract_type = ?`,
        [type],
      );

      if (!row) {
        throw new NotFoundException(
          `Modelo de Termo de Comodato nao encontrado para o tipo "${type}"`,
        );
      }

      return row;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.logger.error(
        `Erro ao buscar comodato_template (slug=${slug}, type=${type}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new BadRequestException('Erro ao buscar modelo de Termo de Comodato');
    }
  }

  async updateTemplateContent(
    slug: string,
    contractType: string,
    templateContent: string,
  ) {
    const type = this.assertContractType(contractType);
    const schema = this.schema(slug);

    try {
      const result = await this.dataSource.query(
        `UPDATE \`${schema}\`.\`comodato_templates\`
         SET template_content = ?, updated_at = NOW()
         WHERE contract_type = ?`,
        [templateContent, type],
      );

      if (!result.affectedRows) {
        throw new NotFoundException(
          `Modelo de Termo de Comodato nao encontrado para o tipo "${type}"`,
        );
      }

      return this.findTemplateByType(slug, type);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.logger.error(
        `Erro ao atualizar comodato_template (slug=${slug}, type=${type}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new BadRequestException('Erro ao salvar modelo de Termo de Comodato');
    }
  }

  private formatCurrency(value: string | number | null | undefined): string {
    if (value == null || value === '') return '-';
    const numeric = typeof value === 'string' ? parseFloat(value) : value;
    if (Number.isNaN(numeric)) return '-';
    return numeric.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });
  }

  private buildEquipmentTableHtml(rows: ActiveEquipmentRow[]): string {
    const bodyRows = rows
      .map((row) => {
        const tipo = row.category || '-';
        const marca = row.manufacturer || '-';
        const modelo = row.model || '-';
        const serial = row.serial_number || '-';
        const valor = this.formatCurrency(row.replacement_value);

        return `<tr>
  <td>${this.escapeHtml(tipo)}</td>
  <td>${this.escapeHtml(marca)}</td>
  <td>${this.escapeHtml(modelo)}</td>
  <td>${this.escapeHtml(serial)}</td>
  <td>${this.escapeHtml(valor)}</td>
</tr>`;
      })
      .join('\n');

    return `<table border="1" cellpadding="6" cellspacing="0" style="width:100%; border-collapse:collapse;">
  <thead>
    <tr>
      <th>Tipo</th>
      <th>Marca</th>
      <th>Modelo</th>
      <th>Numero de Serie</th>
      <th>Valor de Reposicao</th>
    </tr>
  </thead>
  <tbody>
${bodyRows}
  </tbody>
</table>`;
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private buildCidadeData(city: string | null | undefined): string {
    const now = new Date();
    const meses = [
      'janeiro',
      'fevereiro',
      'marco',
      'abril',
      'maio',
      'junho',
      'julho',
      'agosto',
      'setembro',
      'outubro',
      'novembro',
      'dezembro',
    ];
    const dataExtenso = `${now.getDate()} de ${meses[now.getMonth()]} de ${now.getFullYear()}`;
    const cidade = (city || '').trim();
    return cidade ? `${cidade}, ${dataExtenso}` : dataExtenso;
  }

  private buildProviderAddress(provider: {
    street: string | null;
    number: string | null;
    complement: string | null;
    neighborhood: string | null;
    city: string | null;
    state: string | null;
    zip_code: string | null;
  }): string {
    const parts: string[] = [];
    const line1 = [provider.street, provider.number].filter(Boolean).join(', ');
    if (line1) parts.push(line1);
    if (provider.complement) parts.push(provider.complement);
    if (provider.neighborhood) parts.push(provider.neighborhood);
    const cityState = [provider.city, provider.state].filter(Boolean).join(' - ');
    if (cityState) parts.push(cityState);
    if (provider.zip_code) parts.push(`CEP ${provider.zip_code}`);
    return parts.join(', ');
  }

  fillTemplate(template: string, variables: Record<string, string>): string {
    let filled = template;
    for (const [key, value] of Object.entries(variables)) {
      const token = key.startsWith('{{') ? key : `{{${key}}}`;
      filled = filled.split(token).join(value);
    }
    return filled;
  }

  private async buildVariables(
    slug: string,
    contractId: number,
  ): Promise<Record<string, string>> {
    const schema = this.schema(slug);

    try {
      const [contract] = await this.dataSource.query(
        `SELECT ct.id, ct.type, cl.name AS cliente_nome, cl.cpf_cnpj AS cliente_cpf_cnpj
         FROM \`${schema}\`.\`contracts\` ct
         INNER JOIN \`${schema}\`.\`clients\` cl ON cl.id = ct.client_id
         WHERE ct.id = ?`,
        [contractId],
      );

      if (!contract) {
        throw new NotFoundException('Contrato nao encontrado');
      }

      const [provider] = await this.dataSource.query(
        `SELECT p.company_name, p.cnpj, p.street, p.number, p.complement,
                p.neighborhood, p.city, p.state, p.zip_code
         FROM provix_core.providers p
         WHERE p.slug = ?`,
        [slug],
      );

      if (!provider) {
        throw new NotFoundException('Dados do provedor nao encontrados');
      }

      const equipmentRows: ActiveEquipmentRow[] = await this.dataSource.query(
        `SELECT sp.category, sp.manufacturer, sp.model, si.serial_number,
                csi.replacement_value
         FROM \`${schema}\`.\`contract_stock_items\` csi
         INNER JOIN \`${schema}\`.\`stock_items\` si ON si.id = csi.stock_item_id
         INNER JOIN \`${schema}\`.\`stock_products\` sp ON sp.id = si.product_id
         WHERE csi.contract_id = ? AND csi.removed_at IS NULL
         ORDER BY csi.id`,
        [contractId],
      );

      if (!equipmentRows.length) {
        throw new BadRequestException(
          'Este contrato nao possui equipamento em comodato vinculado.',
        );
      }

      let totalReplacement = 0;
      for (const row of equipmentRows) {
        if (row.replacement_value == null || row.replacement_value === '') continue;
        const numeric =
          typeof row.replacement_value === 'string'
            ? parseFloat(row.replacement_value)
            : row.replacement_value;
        if (!Number.isNaN(numeric)) totalReplacement += numeric;
      }

      const now = new Date();
      const variables: Record<string, string> = {
        provedor_nome: provider.company_name || '',
        provedor_cnpj: provider.cnpj || '',
        provedor_endereco: this.buildProviderAddress(provider),
        cliente_nome: contract.cliente_nome || '',
        cliente_cpf_cnpj: contract.cliente_cpf_cnpj || '',
        contrato_numero: String(contract.id),
        data_atual: now.toLocaleDateString('pt-BR'),
        cidade_data: this.buildCidadeData(provider.city),
        lista_equipamentos: this.buildEquipmentTableHtml(equipmentRows),
        valor_total_equipamentos: this.formatCurrency(totalReplacement),
      };

      return variables;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error(
        `Erro ao montar variaveis do comodato (slug=${slug}, contractId=${contractId}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new BadRequestException('Erro ao montar dados do Termo de Comodato');
    }
  }

  private async resolveTemplateForContract(
    slug: string,
    contractId: number,
  ): Promise<{ contractType: ComodatoContractType; templateContent: string }> {
    const schema = this.schema(slug);

    try {
      const [contract] = await this.dataSource.query(
        `SELECT ct.id, ct.type
         FROM \`${schema}\`.\`contracts\` ct
         WHERE ct.id = ?`,
        [contractId],
      );

      if (!contract) {
        throw new NotFoundException('Contrato nao encontrado');
      }

      const contractType = contract.type as ComodatoContractType;
      if (!isComodatoContractType(contractType)) {
        throw new BadRequestException(
          `Tipo de contrato "${contract.type}" nao possui Termo de Comodato configurado`,
        );
      }

      const [template] = await this.dataSource.query(
        `SELECT ct.contract_type, ct.template_content
         FROM \`${schema}\`.\`comodato_templates\` ct
         WHERE ct.contract_type = ?`,
        [contractType],
      );

      if (!template?.template_content?.trim()) {
        throw new BadRequestException(
          `Nao ha modelo de Termo de Comodato cadastrado para contratos do tipo ${contractType}.`,
        );
      }

      return {
        contractType,
        templateContent: template.template_content,
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      this.logger.error(
        `Erro ao resolver template do comodato (slug=${slug}, contractId=${contractId}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new BadRequestException('Erro ao buscar modelo de Termo de Comodato');
    }
  }

  private wrapHtmlDocument(body: string, contractId: number): string {
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Termo de Comodato #${contractId}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: Arial, sans-serif;
      font-size: 12pt;
      color: #000;
      background: #fff;
      margin: 0;
      padding: 0;
    }
    .page {
      width: 210mm;
      min-height: 297mm;
      padding: 20mm 15mm;
      margin: 0 auto;
    }
    table { font-size: 10pt; }
    @media print {
      .page { width: 100%; padding: 15mm; margin: 0; }
    }
  </style>
</head>
<body>
  <div class="page">${body}</div>
</body>
</html>`;
  }

  async generateHtml(slug: string, contractId: number): Promise<string> {
    const { templateContent } = await this.resolveTemplateForContract(
      slug,
      contractId,
    );
    const variables = await this.buildVariables(slug, contractId);
    const filled = this.fillTemplate(templateContent, variables);
    return this.wrapHtmlDocument(filled, contractId);
  }

  async generatePdf(slug: string, contractId: number): Promise<Buffer> {
    const html = await this.generateHtml(slug, contractId);
    return this.pdfService.htmlToPdf(html);
  }

  listSupportedContractTypes(): ComodatoContractType[] {
    return [...COMODATO_CONTRACT_TYPES];
  }
}
