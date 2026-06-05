import api from './api';

export const getPlanTemplate = (planId: string) =>
  api.get(`/isp/plans/${planId}/template`);

export const savePlanTemplate = (planId: string, template: string) =>
  api.post(`/isp/plans/${planId}/template`, { template });

export const getContractHtml = (contractId: string) =>
  api.get(`/isp/contracts/${contractId}/contract-html`);

export const downloadContractPdf = (contractId: string) =>
  api.get(`/isp/contracts/${contractId}/contract-pdf`, { responseType: 'blob' });

export const CONTRACT_TEMPLATE_VARIABLES = [
  { group: 'Provedor', vars: ['{{provedor_nome}}', '{{provedor_nome_fantasia}}', '{{provedor_cnpj}}', '{{provedor_telefone}}', '{{provedor_whatsapp}}', '{{provedor_email}}', '{{provedor_endereco}}', '{{provedor_cidade}}', '{{provedor_estado}}', '{{provedor_cep}}'] },
  { group: 'Cliente', vars: ['{{cliente_nome}}', '{{cliente_cpf_cnpj}}', '{{cliente_rg}}', '{{cliente_email}}', '{{cliente_telefone}}', '{{cliente_endereco}}', '{{cliente_numero}}', '{{cliente_complemento}}', '{{cliente_bairro}}', '{{cliente_cidade}}', '{{cliente_estado}}', '{{cliente_cep}}', '{{cliente_ponto_referencia}}'] },
  { group: 'Contrato', vars: ['{{contrato_numero}}', '{{contrato_data_inicio}}', '{{contrato_data_fim}}', '{{contrato_data_instalacao}}', '{{contrato_status}}', '{{contrato_tipo}}'] },
  { group: 'Plano', vars: ['{{plano_nome}}', '{{plano_valor}}', '{{plano_valor_por_extenso}}', '{{plano_download}}', '{{plano_upload}}', '{{plano_vencimento}}'] },
  { group: 'Tecnico', vars: ['{{pppoe_login}}', '{{pppoe_senha}}', '{{nas_nome}}'] },
  { group: 'Data/Hora', vars: ['{{data_atual}}', '{{hora_atual}}', '{{data_extenso}}', '{{cidade_data}}'] },
];

export async function openContractPreview(contractId: string) {
  const { data } = await getContractHtml(contractId);
  const win = window.open('', '_blank');
  if (!win) {
    alert('Permita pop-ups para visualizar o contrato');
    return;
  }

  win.document.write(data.html);
  win.document.write(`
    <div id="provix-contract-actions" style="position:fixed;top:10px;right:10px;display:flex;gap:8px;z-index:9999">
      <button id="provix-print-btn" type="button"
        style="padding:8px 16px;background:#DC2626;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:14px">
        Imprimir
      </button>
      <button id="provix-pdf-btn" type="button"
        style="padding:8px 16px;background:#1d4ed8;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:14px">
        Baixar PDF
      </button>
    </div>
  `);
  win.document.close();

  win.document.getElementById('provix-print-btn')?.addEventListener('click', () => win.print());

  win.document.getElementById('provix-pdf-btn')?.addEventListener('click', async () => {
    try {
      const response = await downloadContractPdf(contractId);
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = win.document.createElement('a');
      a.href = url;
      a.download = `contrato-${contractId.slice(0, 8)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert('Erro ao baixar PDF');
    }
  });
}
