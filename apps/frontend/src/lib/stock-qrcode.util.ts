import { fetchStockItemQrCode } from './stock-api';

export type StockLabelData = {
  itemId: number;
  tombamentoCode: string;
  productName?: string;
  serialNumber?: string | null;
};

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Erro ao ler imagem do QR Code'));
    reader.readAsDataURL(blob);
  });
}

function renderLabelHtml(
  data: StockLabelData & { qrDataUrl: string },
): string {
  const serial = data.serialNumber?.trim();
  return `
    <div class="label">
      <img src="${data.qrDataUrl}" alt="QR ${data.tombamentoCode}" />
      <p class="code">${data.tombamentoCode}</p>
      ${data.productName ? `<p class="product">${data.productName}</p>` : ''}
      ${serial ? `<p class="serial">SN: ${serial}</p>` : ''}
    </div>
  `;
}

export async function downloadStockItemQrCode(
  itemId: number,
  tombamentoCode: string,
): Promise<void> {
  const { data } = await fetchStockItemQrCode(itemId);
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `qr-${tombamentoCode}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function printStockTombamentoLabels(labels: StockLabelData[]): Promise<void> {
  if (labels.length === 0) return;

  const win = window.open('', '_blank');
  if (!win) {
    alert('Permita pop-ups para imprimir as etiquetas');
    return;
  }

  try {
    const enriched = await Promise.all(
      labels.map(async (label) => {
        const { data } = await fetchStockItemQrCode(label.itemId);
        const qrDataUrl = await blobToDataUrl(data);
        return { ...label, qrDataUrl };
      }),
    );

    const pages = enriched
      .map(
        (label, index) =>
          `<div class="${index < enriched.length - 1 ? 'page-break' : ''}">${renderLabelHtml(label)}</div>`,
      )
      .join('');

    win.document.write(`
      <html>
      <head>
        <title>Etiquetas de tombamento</title>
        <style>
          @page { size: 60mm 40mm; margin: 4mm; }
          @media print {
            .page-break { page-break-after: always; }
            body { margin: 0; }
          }
          body {
            font-family: Arial, sans-serif;
            margin: 0;
            padding: 8px;
          }
          .label {
            width: 52mm;
            text-align: center;
          }
          .label img {
            width: 32mm;
            height: 32mm;
            display: block;
            margin: 0 auto 2mm;
          }
          .code {
            font-family: monospace;
            font-size: 11pt;
            font-weight: bold;
            margin: 0 0 1mm;
          }
          .product {
            font-size: 8pt;
            margin: 0 0 1mm;
            line-height: 1.2;
          }
          .serial {
            font-size: 7pt;
            margin: 0;
            color: #333;
          }
        </style>
      </head>
      <body>${pages}</body>
      </html>
    `);

    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 500);
  } catch {
    win.close();
    alert('Nao foi possivel gerar as etiquetas para impressao.');
  }
}
