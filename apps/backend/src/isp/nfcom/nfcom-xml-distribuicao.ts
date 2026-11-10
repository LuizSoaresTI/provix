const NFCOM_NS = 'http://www.portalfiscal.inf.br/nfcom';

function extrairElemento(xml: string, tag: string): string | null {
  const re = new RegExp(
    `<(?:[\\w.-]+:)?${tag}\\b[^>]*>[\\s\\S]*?</(?:[\\w.-]+:)?${tag}>`,
    'i',
  );
  const encontrado = xml.match(re);
  return encontrado ? encontrado[0] : null;
}

function garantirDeclaracao(xml: string): string {
  const texto = xml.trim().replace(/^\uFEFF/, '');
  if (texto.startsWith('<?xml')) return texto;
  return `<?xml version="1.0" encoding="UTF-8"?>\n${texto}`;
}

function jaTemProtocolo(xml: string): boolean {
  return /<(?:[\w.-]+:)?(?:nfcomProc|protNFCom)\b/i.test(xml);
}

/**
 * Monta o XML de distribuicao (nfcomProc) sem reescrever a NFCom assinada.
 * O protocolo nasce na resposta da SEFAZ e precisa ser anexado depois da autorizacao.
 * Notas antigas continuam com a NFCom em xml_enviado e o protNFCom dentro do SOAP em xml_retorno.
 */
export function montarXmlDistribuicaoNfcom(
  xmlEnviado: string | null | undefined,
  xmlRetorno?: string | null,
): string {
  const enviado = String(xmlEnviado || '').trim();
  if (!enviado) return '';
  if (jaTemProtocolo(enviado)) return garantirDeclaracao(enviado);

  const nfcom = extrairElemento(enviado, 'NFCom');
  const prot = extrairElemento(String(xmlRetorno || ''), 'protNFCom');
  if (!nfcom || !prot) return garantirDeclaracao(enviado);

  const proc =
    `<nfcomProc versao="1.00" xmlns="${NFCOM_NS}">` +
    nfcom +
    prot +
    '</nfcomProc>';
  return garantirDeclaracao(proc);
}
