import api from './api';

export type ComodatoContractType =
  | 'residencial'
  | 'residencial_comodato'
  | 'empresarial';

export type ComodatoTemplateRow = {
  id: number;
  contract_type: ComodatoContractType;
  template_content: string | null;
};

export const COMODATO_CONTRACT_TYPE_LABELS: Record<ComodatoContractType, string> = {
  residencial: 'Residencial',
  residencial_comodato: 'Residencial + Comodato',
  empresarial: 'Empresarial',
};

export const COMODATO_TEMPLATE_VARIABLES = [
  {
    group: 'Provedor',
    vars: ['{{provedor_nome}}', '{{provedor_cnpj}}', '{{provedor_endereco}}'],
  },
  {
    group: 'Cliente',
    vars: ['{{cliente_nome}}', '{{cliente_cpf_cnpj}}'],
  },
  {
    group: 'Contrato',
    vars: ['{{contrato_numero}}', '{{data_atual}}', '{{cidade_data}}'],
  },
  {
    group: 'Equipamentos (automatico)',
    vars: ['{{lista_equipamentos}}', '{{valor_total_equipamentos}}'],
    note:
      'Montados automaticamente pelo sistema a partir dos equipamentos em comodato do contrato. Posicione no texto onde fizer sentido; nao edite o conteudo manualmente.',
  },
];

export function extractComodatoApiMessage(error: unknown): string {
  const data = (error as { response?: { data?: { message?: string | string[] } } })
    ?.response?.data;
  if (!data?.message) return 'Erro ao processar solicitacao';
  return Array.isArray(data.message) ? data.message.join(', ') : data.message;
}

export const getComodatoTemplates = () =>
  api.get<ComodatoTemplateRow[]>('/isp/comodato-templates');

export const getComodatoTemplate = (contractType: ComodatoContractType) =>
  api.get<ComodatoTemplateRow>(`/isp/comodato-templates/${contractType}`);

export const saveComodatoTemplate = (
  contractType: ComodatoContractType,
  template_content: string,
) =>
  api.patch<ComodatoTemplateRow>(`/isp/comodato-templates/${contractType}`, {
    template_content,
  });

export const getComodatoHtml = (contractId: number | string) =>
  api.get<{ html: string }>(`/isp/contracts/${contractId}/comodato-html`);

export const downloadComodatoPdf = (contractId: number | string) =>
  api.get(`/isp/contracts/${contractId}/comodato-pdf`, { responseType: 'blob' });

export async function openComodatoPreview(contractId: number | string) {
  const { data } = await getComodatoHtml(contractId);
  const win = window.open('', '_blank');
  if (!win) {
    alert('Permita pop-ups para visualizar o Termo de Comodato');
    return;
  }

  win.document.write(data.html);
  win.document.write(`
    <div id="provix-comodato-actions" style="position:fixed;top:10px;right:10px;display:flex;gap:8px;z-index:9999">
      <button id="provix-comodato-print-btn" type="button"
        style="padding:8px 16px;background:#DC2626;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:14px">
        Imprimir
      </button>
      <button id="provix-comodato-pdf-btn" type="button"
        style="padding:8px 16px;background:#1d4ed8;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:14px">
        Baixar PDF
      </button>
    </div>
  `);
  win.document.close();

  win.document
    .getElementById('provix-comodato-print-btn')
    ?.addEventListener('click', () => win.print());

  win.document
    .getElementById('provix-comodato-pdf-btn')
    ?.addEventListener('click', async () => {
      try {
        const response = await downloadComodatoPdf(contractId);
        const blob = new Blob([response.data], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = win.document.createElement('a');
        a.href = url;
        a.download = `termo-comodato-${contractId}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (error) {
        alert(extractComodatoApiMessage(error));
      }
    });
}
