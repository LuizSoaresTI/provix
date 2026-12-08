import { PDFDocument, PDFFont, StandardFonts, rgb } from 'pdf-lib';
import { ConsultaClientRow, ConsultaResult } from './consulta.types';

const PAGE_WIDTH = 841.89;
const PAGE_HEIGHT = 595.28;
const MARGIN = 16;
const FONT_SIZE = 6.5;
const LINE = 8;

const COLUMNS: Array<{ title: string; width: number; value: (row: ConsultaClientRow, index: number) => string }> = [
  { title: 'Contrato', width: 40, value: (row, index) => String(row.contracts[index]?.id ?? '-') },
  { title: 'Cliente', width: 86, value: (row) => row.name },
  { title: 'CPF/CNPJ', width: 64, value: (row) => row.cpf_cnpj },
  { title: 'Contato', width: 68, value: (row) => row.contact },
  { title: 'Endereco', width: 90, value: (row) => row.address },
  { title: 'Cidade', width: 48, value: (row) => row.city },
  { title: 'Plano', width: 56, value: (row, index) => row.contracts[index]?.plan_name || '-' },
  { title: 'Status', width: 42, value: (row, index) => row.contracts[index]?.status_label || '-' },
  { title: 'Conexao', width: 54, value: (row, index) => row.contracts[index]?.connection_label || '-' },
  { title: 'POP', width: 42, value: (row, index) => row.contracts[index]?.pop_name || '-' },
  { title: 'NAS', width: 42, value: (row, index) => row.contracts[index]?.nas_name || '-' },
  { title: 'OLT', width: 40, value: (row, index) => row.contracts[index]?.olt_name || '-' },
  { title: 'Slot/PON', width: 36, value: (row, index) => row.contracts[index]?.slot_pon || '-' },
  { title: 'Portador', width: 52, value: (row, index) => row.contracts[index]?.portador || '-' },
  { title: 'Cadastro', width: 42, value: (row, index) => row.contracts[index]?.created_at || '-' },
];

export async function renderConsultaPdf(result: ConsultaResult): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN;

  const drawHeader = () => {
    page.drawText('Consulta de clientes', { x: MARGIN, y: y - 10, size: 12, font: bold, color: rgb(0.1, 0.1, 0.1) });
    page.drawText(
      `${result.total_clients} cliente(s), ${result.total_contracts} contrato(s)`,
      { x: MARGIN + 150, y: y - 8, size: 8, font, color: rgb(0.3, 0.3, 0.3) },
    );
    y -= 22;
    drawColumnTitles();
  };

  const drawColumnTitles = () => {
    let x = MARGIN;
    page.drawRectangle({
      x: MARGIN,
      y: y - 12,
      width: PAGE_WIDTH - MARGIN * 2,
      height: 14,
      color: rgb(0.93, 0.93, 0.93),
    });
    for (const column of COLUMNS) {
      page.drawText(column.title, { x: x + 2, y: y - 8, size: FONT_SIZE, font: bold, color: rgb(0.15, 0.15, 0.15) });
      x += column.width;
    }
    y -= 16;
  };

  drawHeader();

  for (const row of result.rows) {
    const lines = Math.max(row.contracts.length, 1);
    const rowHeight = lines * LINE + 4;
    if (y - rowHeight < MARGIN) {
      page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - MARGIN;
      drawColumnTitles();
    }
    let x = MARGIN;
    for (const column of COLUMNS) {
      const clientColumn = column.title === 'Cliente' || column.title === 'CPF/CNPJ' || column.title === 'Contato' || column.title === 'Endereco' || column.title === 'Cidade';
      const count = clientColumn ? 1 : lines;
      for (let index = 0; index < count; index += 1) {
        const text = fit(column.value(row, index), font, FONT_SIZE, column.width - 4);
        page.drawText(text, {
          x: x + 2,
          y: y - LINE - index * LINE,
          size: FONT_SIZE,
          font,
          color: rgb(0.1, 0.1, 0.1),
        });
      }
      x += column.width;
    }
    y -= rowHeight;
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_WIDTH - MARGIN, y },
      thickness: 0.3,
      color: rgb(0.85, 0.85, 0.85),
    });
  }

  if (!result.rows.length) {
    page.drawText('Nenhum cliente encontrado', { x: MARGIN, y: y - 12, size: 9, font, color: rgb(0.3, 0.3, 0.3) });
  }

  return Buffer.from(await doc.save());
}

function fit(text: string, font: PDFFont, size: number, width: number): string {
  const value = (text || '-').replace(/[^\t\n\r\x20-\x7E\xA0-\xFF]/g, '');
  if (font.widthOfTextAtSize(value, size) <= width) return value;
  let out = value;
  while (out.length > 1 && font.widthOfTextAtSize(`${out}...`, size) > width) {
    out = out.slice(0, -1);
  }
  return `${out}...`;
}
