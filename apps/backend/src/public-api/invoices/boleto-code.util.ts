function mod10(num: string): number {
  let sum = 0;
  let weight = 2;
  for (let i = num.length - 1; i >= 0; i -= 1) {
    let product = Number(num[i]) * weight;
    if (product > 9) product = Math.floor(product / 10) + (product % 10);
    sum += product;
    weight = weight === 2 ? 1 : 2;
  }
  const rest = sum % 10;
  return rest === 0 ? 0 : 10 - rest;
}

function formatLinha(digits: string): string {
  return `${digits.slice(0, 5)}.${digits.slice(5, 10)} ${digits.slice(10, 15)}.${digits.slice(15, 21)} ${digits.slice(21, 26)}.${digits.slice(26, 32)} ${digits.slice(32, 33)} ${digits.slice(33)}`;
}

function linhaFromBarcode(barcode: string): string {
  const free = barcode.slice(19);
  const field1 = barcode.slice(0, 4) + free.slice(0, 5);
  const field2 = free.slice(5, 15);
  const field3 = free.slice(15, 25);
  const digits = `${field1}${mod10(field1)}${field2}${mod10(field2)}${field3}${mod10(field3)}${barcode.slice(4, 5)}${barcode.slice(5, 19)}`;
  return formatLinha(digits);
}

function barcodeFromLinha(linha: string): string {
  return `${linha.slice(0, 4)}${linha.slice(32, 33)}${linha.slice(33)}${linha.slice(4, 9)}${linha.slice(10, 20)}${linha.slice(21, 31)}`;
}

export function splitBoletoCode(raw: unknown): { codigoBarras: string; linhaDigitavel: string } {
  const text = String(raw ?? '').trim();
  const digits = text.replace(/\D/g, '');
  if (digits.length === 44) {
    return { codigoBarras: digits, linhaDigitavel: linhaFromBarcode(digits) };
  }
  if (digits.length === 47) {
    return { codigoBarras: barcodeFromLinha(digits), linhaDigitavel: formatLinha(digits) };
  }
  return { codigoBarras: '', linhaDigitavel: text };
}
