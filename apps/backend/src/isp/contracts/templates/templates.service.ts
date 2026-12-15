import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PdfService } from '../../../shared/pdf/pdf.service';

@Injectable()
export class TemplatesService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private pdfService: PdfService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  async getTemplate(slug: string, planId: string) {
    const s = this.schema(slug);
    const [plan] = await this.dataSource.query(
      `SELECT id, name, contract_template, is_active
       FROM \`${s}\`.service_plans WHERE id = ?`,
      [planId],
    );
    if (!plan) throw new NotFoundException('Plano nao encontrado');
    return {
      id: plan.id,
      name: plan.name,
      contract_template: plan.contract_template || '',
      is_active: plan.is_active,
    };
  }

  async saveTemplate(slug: string, planId: string, template: string) {
    const s = this.schema(slug);
    const [plan] = await this.dataSource.query(
      `SELECT id FROM \`${s}\`.service_plans WHERE id = ?`,
      [planId],
    );
    if (!plan) throw new NotFoundException('Plano nao encontrado');

    await this.dataSource.query(
      `UPDATE \`${s}\`.service_plans SET contract_template = ?, updated_at = NOW() WHERE id = ?`,
      [template, planId],
    );

    return { message: 'Modelo de contrato salvo com sucesso' };
  }

  async getContractData(slug: string, contractId: string) {
    const s = this.schema(slug);
    const [rgColumn] = await this.dataSource.query(
      `SELECT 1 AS ok FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'clients' AND COLUMN_NAME = 'rg' LIMIT 1`,
      [s],
    );
    const clienteRgSql = rgColumn ? 'cl.rg' : "''";
    const [data] = await this.dataSource.query(
      `SELECT
        ct.id                     AS contrato_numero,
        ct.start_date             AS contrato_data_inicio,
        ct.end_date               AS contrato_data_fim,
        ct.start_date             AS contrato_data_instalacao,
        ct.status                 AS contrato_status,
        ct.type                   AS contrato_tipo,
        ct.due_day                AS plano_vencimento,
        ct.pppoe_username         AS pppoe_login,
        ct.pppoe_password         AS pppoe_senha,
        ct.price                  AS contrato_preco,

        sp.id                     AS plano_id,
        sp.name                   AS plano_nome,
        sp.price                  AS plano_valor,
        sp.download_mbps          AS plano_download,
        sp.upload_mbps            AS plano_upload,
        sp.contract_template      AS template,

        cl.name                   AS cliente_nome,
        cl.cpf_cnpj               AS cliente_cpf_cnpj,
        ${clienteRgSql}           AS cliente_rg,
        cl.email                  AS cliente_email,
        cl.phone                  AS cliente_telefone,
        cl.address_street         AS cliente_endereco,
        cl.address_number         AS cliente_numero,
        cl.address_complement     AS cliente_complemento,
        cl.address_neighborhood   AS cliente_bairro,
        cl.address_city           AS cliente_cidade,
        cl.address_state          AS cliente_estado,
        cl.address_zip            AS cliente_cep,
        cl.notes                  AS cliente_ponto_referencia,

        n.name                    AS nas_nome,

        p.company_name            AS provedor_nome,
        p.trade_name              AS provedor_nome_fantasia,
        p.cnpj                    AS provedor_cnpj,
        p.phone                   AS provedor_telefone,
        p.whatsapp                AS provedor_whatsapp,
        p.email                   AS provedor_email,
        p.street                  AS provedor_rua,
        p.number                  AS provedor_numero,
        p.complement              AS provedor_complemento,
        p.neighborhood            AS provedor_bairro,
        p.city                    AS provedor_cidade,
        p.state                   AS provedor_estado,
        p.zip_code                AS provedor_cep

      FROM \`${s}\`.contracts ct
      JOIN \`${s}\`.clients cl ON cl.id = ct.client_id
      JOIN \`${s}\`.service_plans sp ON sp.id = ct.service_plan_id
      LEFT JOIN \`${s}\`.nas n ON n.id = ct.nas_id
      JOIN provix_core.providers p ON p.slug = ?
      WHERE ct.id = ?`,
      [slug, contractId],
    );

    if (!data) throw new NotFoundException('Contrato nao encontrado');
    if (!data.template) {
      throw new BadRequestException('Este plano nao possui modelo de contrato cadastrado');
    }

    const enderecoParts = [data.provedor_rua, data.provedor_numero].filter(Boolean);
    data.provedor_endereco = enderecoParts.join(', ');
    if (data.provedor_complemento) {
      data.provedor_endereco += ` - ${data.provedor_complemento}`;
    }

    return data;
  }

  private formatDate(value: string | Date | null): string {
    if (!value) return '';
    return new Date(value).toLocaleDateString('pt-BR');
  }

  private fillTemplate(template: string, data: any): string {
    const now = new Date();
    const meses = [
      'janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho',
      'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
    ];
    const dataExtenso = `${now.getDate()} de ${meses[now.getMonth()]} de ${now.getFullYear()}`;
    const cidade = data.provedor_cidade || data.cliente_cidade || '';
    const cidadeData = cidade ? `${cidade}, ${dataExtenso}` : dataExtenso;

    const valorNum = parseFloat(data.plano_valor ?? data.contrato_preco ?? 0);
    const valorFormatado = valorNum.toFixed(2).replace('.', ',');

    const variaveis: Record<string, string> = {
      '{{provedor_nome}}': data.provedor_nome || '',
      '{{provedor_nome_fantasia}}': data.provedor_nome_fantasia || data.provedor_nome || '',
      '{{provedor_cnpj}}': data.provedor_cnpj || '',
      '{{provedor_telefone}}': data.provedor_telefone || '',
      '{{provedor_whatsapp}}': data.provedor_whatsapp || '',
      '{{provedor_email}}': data.provedor_email || '',
      '{{provedor_endereco}}': data.provedor_endereco || '',
      '{{provedor_cidade}}': data.provedor_cidade || '',
      '{{provedor_estado}}': data.provedor_estado || '',
      '{{provedor_cep}}': data.provedor_cep || '',

      '{{cliente_nome}}': data.cliente_nome || '',
      '{{cliente_cpf_cnpj}}': data.cliente_cpf_cnpj || '',
      '{{cliente_rg}}': data.cliente_rg || '',
      '{{cliente_email}}': data.cliente_email || '',
      '{{cliente_telefone}}': data.cliente_telefone || '',
      '{{cliente_endereco}}': data.cliente_endereco || '',
      '{{cliente_numero}}': data.cliente_numero || '',
      '{{cliente_complemento}}': data.cliente_complemento || '',
      '{{cliente_bairro}}': data.cliente_bairro || '',
      '{{cliente_cidade}}': data.cliente_cidade || '',
      '{{cliente_estado}}': data.cliente_estado || '',
      '{{cliente_cep}}': data.cliente_cep || '',
      '{{cliente_ponto_referencia}}': data.cliente_ponto_referencia || '',

      '{{contrato_numero}}': String(data.contrato_numero || '').slice(0, 8).toUpperCase(),
      '{{contrato_data_inicio}}': this.formatDate(data.contrato_data_inicio),
      '{{contrato_data_fim}}': this.formatDate(data.contrato_data_fim),
      '{{contrato_data_instalacao}}': this.formatDate(data.contrato_data_instalacao),
      '{{contrato_status}}': data.contrato_status || '',
      '{{contrato_tipo}}': data.contrato_tipo || '',

      '{{plano_nome}}': data.plano_nome || '',
      '{{plano_valor}}': `R$ ${valorFormatado}`,
      '{{plano_valor_por_extenso}}': valorFormatado,
      '{{plano_download}}': data.plano_download ? `${data.plano_download} Mbps` : '',
      '{{plano_upload}}': data.plano_upload ? `${data.plano_upload} Mbps` : '',
      '{{plano_vencimento}}': data.plano_vencimento ? `dia ${data.plano_vencimento}` : '',

      '{{pppoe_login}}': data.pppoe_login || '',
      '{{pppoe_senha}}': data.pppoe_senha || '',
      '{{nas_nome}}': data.nas_nome || '',

      '{{data_atual}}': now.toLocaleDateString('pt-BR'),
      '{{hora_atual}}': now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      '{{data_extenso}}': dataExtenso,
      '{{cidade_data}}': cidadeData,
    };

    let filled = template;
    for (const [variavel, valor] of Object.entries(variaveis)) {
      filled = filled.split(variavel).join(valor);
    }
    return filled;
  }

  /** Tira o recuo de espaços do editor e os parágrafos vazios que esticam a página. */
  private normalizeTemplate(html: string): string {
    return String(html || '')
      .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_match, level: string, inner: string) => {
        const text = inner.replace(/(&nbsp;|\u00a0)+/gi, ' ').replace(/\s+/g, ' ').trim();
        return `<h${level}>${text}</h${level}>`;
      })
      .replace(/<p>(?:\s|&nbsp;|\u00a0|<br\s*\/?>)*<\/p>/gi, '');
  }

  private layoutSignatureColumns(html: string): string {
    const signature =
      /<p>(?:\s|&nbsp;)*_{10,}(?:\s|&nbsp;)+_{10,}<\/p>\s*<p>(?:\s|&nbsp;)*\{\{cliente_nome\}\}(?:\s|&nbsp;)+\{\{provedor_nome_fantasia\}\}<\/p>\s*<p><i>(?:\s|&nbsp;)*Contratante(?:\s|&nbsp;)+Contratada<\/i><\/p>/i;

    return html.replace(
      signature,
      `<table class="assinaturas"><tr>` +
        `<td><div class="linha"></div><div class="nome">{{cliente_nome}}</div><div class="papel">Contratante</div></td>` +
        `<td><div class="linha"></div><div class="nome">{{provedor_nome_fantasia}}</div><div class="papel">Contratada</div></td>` +
        `</tr></table>`,
    );
  }

  async generateHtml(slug: string, contractId: string): Promise<string> {
    const data = await this.getContractData(slug, contractId);
    const body = this.fillTemplate(this.layoutSignatureColumns(this.normalizeTemplate(data.template)), data);
    const shortId = String(contractId).slice(0, 8).toUpperCase();

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Contrato #${shortId}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Arial, sans-serif;
      font-size: 10pt;
      line-height: 1.35;
      color: #000;
      background: #fff;
    }
    .page {
      width: auto;
      margin: 0;
      padding: 0;
    }
    h1, h2, h3, h4 {
      font-size: 11pt;
      font-weight: 700;
      line-height: 1.3;
      text-align: left;
      margin: 11pt 0 4pt;
      page-break-after: avoid;
    }
    h1:first-child, h2:first-child, h3:first-child {
      font-size: 12pt;
      text-align: center;
      margin-top: 0;
    }
    p {
      margin: 0 0 6pt;
      text-align: justify;
    }
    table.assinaturas {
      width: 100%;
      border-collapse: collapse;
      margin-top: 28px;
      page-break-inside: avoid;
    }
    table.assinaturas td {
      width: 50%;
      vertical-align: top;
      text-align: center;
      padding: 0 14px;
    }
    table.assinaturas .linha {
      border-top: 1px solid #000;
      margin: 0 8px 10px;
    }
    table.assinaturas .nome {
      font-size: 10pt;
      line-height: 1.3;
      overflow-wrap: break-word;
    }
    table.assinaturas .papel {
      font-style: italic;
      margin-top: 2px;
    }
    ol, ul {
      list-style: none;
      margin: 0 0 8px;
      padding: 0;
    }
    li {
      list-style: none;
      display: block;
      margin: 0 0 6px;
      padding: 0;
    }
    @media print {
      body { display: block; }
      .page { width: auto; padding: 0; margin: 0; }
    }
  </style>
</head>
<body>
  <div class="page">
    ${body}
  </div>
</body>
</html>`;
  }

  async generatePdf(slug: string, contractId: string): Promise<Buffer> {
    const html = await this.generateHtml(slug, contractId);
    return this.pdfService.htmlToPdfSized(html, {
      format: 'A4',
      margin: { top: '1.4cm', bottom: '1.4cm', left: '1.5cm', right: '1.5cm' },
    });
  }
}
