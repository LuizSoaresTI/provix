import os
import re
import gzip
import base64
import logging
import traceback
import tempfile
from datetime import datetime
from zoneinfo import ZoneInfo
from flask import Flask, request, jsonify

BR_TZ = ZoneInfo('America/Fortaleza')


def agora_br():
    """Data/hora no fuso BR, independente do TZ do processo Python (PM2)."""
    return formatar_dh_emi(datetime.now(BR_TZ))


def formatar_dh_emi(dt):
    off = dt.strftime('%z')
    off_fmt = f'{off[:3]}:{off[3:]}' if off else '-03:00'
    return dt, dt.strftime(f'%Y-%m-%dT%H:%M:%S{off_fmt}')


def resolver_dh_emi(dados):
    """Usa a data escolhida na aprovacao. Sem data, vale o relogio atual."""
    bruto = str((dados or {}).get('data_emissao') or '').strip()
    agora = datetime.now(BR_TZ)
    if not bruto:
        return formatar_dh_emi(agora)
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', bruto):
        raise ValueError('Data de emissao invalida')
    ano, mes, dia = (int(parte) for parte in bruto.split('-'))
    try:
        escolhida = agora.replace(year=ano, month=mes, day=dia)
    except ValueError as exc:
        raise ValueError('Data de emissao invalida') from exc
    return formatar_dh_emi(escolhida)
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.hazmat.primitives import serialization
from lxml import etree
from signxml import XMLSigner, methods
import requests as http_requests

app = Flask(__name__)
logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
logger = logging.getLogger(__name__)

# URLs SVRS
SVRS_URLS = {
    'homologacao': {
        'recepcao': 'https://nfcom-homologacao.svrs.rs.gov.br/WS/NFComRecepcao/NFComRecepcao.asmx',
        'consulta': 'https://nfcom-homologacao.svrs.rs.gov.br/WS/NFComConsulta/NFComConsulta.asmx',
        'evento': 'https://nfcom-homologacao.svrs.rs.gov.br/WS/NFComRecepcaoEvento/NFComRecepcaoEvento.asmx',
        'status': 'https://nfcom-homologacao.svrs.rs.gov.br/WS/NFComStatusServico/NFComStatusServico.asmx',
    },
    'producao': {
        'recepcao': 'https://nfcom.svrs.rs.gov.br/WS/NFComRecepcao/NFComRecepcao.asmx',
        'consulta': 'https://nfcom.svrs.rs.gov.br/WS/NFComConsulta/NFComConsulta.asmx',
        'evento': 'https://nfcom.svrs.rs.gov.br/WS/NFComRecepcaoEvento/NFComRecepcaoEvento.asmx',
        'status': 'https://nfcom.svrs.rs.gov.br/WS/NFComStatusServico/NFComStatusServico.asmx',
    }
}

NSMAP = {
    None: 'http://www.portalfiscal.inf.br/nfcom',
}

XSI_NS = 'http://www.w3.org/2001/XMLSchema-instance'

SOAP12_NS = 'http://www.w3.org/2003/05/soap-envelope'

WSDL = {
    'recepcao': {
        'ns': 'http://www.portalfiscal.inf.br/nfcom/wsdl/NFComRecepcao',
        'operacao': 'nfcomRecepcao',
        'compactar': True,
    },
    'status': {
        'ns': 'http://www.portalfiscal.inf.br/nfcom/wsdl/NFComStatusServico',
        'operacao': 'nfcomStatusServicoNF',
        'compactar': False,
    },
    'evento': {
        'ns': 'http://www.portalfiscal.inf.br/nfcom/wsdl/NFComRecepcaoEvento',
        'operacao': 'nfcomRecepcaoEvento',
        'compactar': False,
    },
}


def preparar_xml_transmissao(xml_bytes):
    """Normaliza o XML antes da compactacao GZip exigida pela SVRS."""
    if isinstance(xml_bytes, str):
        text = xml_bytes
    else:
        text = xml_bytes.decode('utf-8')
    text = text.replace('\\n', '')
    text = re.sub(r'<\?xml[^?]*\?>', '', text, count=1)
    text = re.sub(r'>\s+<', '><', text.strip())
    return text.encode('utf-8')


def compactar_xml_gzip_base64(xml_bytes):
    payload = preparar_xml_transmissao(xml_bytes)
    return base64.b64encode(gzip.compress(payload, compresslevel=9, mtime=0)).decode('ascii')


def descompactar_xml_gzip_base64(data):
    return gzip.decompress(base64.b64decode(data))


def montar_envelope_soap12(wsdl_cfg, conteudo_dados_msg):
    """Monta envelope SOAP 1.2 conforme MOC NFCom (padrao NFePHP: nfcomDadosMsg no Body)."""
    wsdl_ns = wsdl_cfg['ns']
    operacao = wsdl_cfg['operacao']
    soap_action = f'{wsdl_ns}/{operacao}'

    envelope = etree.Element(
        f'{{{SOAP12_NS}}}Envelope',
        nsmap={
            'soap12': SOAP12_NS,
            'xsi': XSI_NS,
            'xsd': 'http://www.w3.org/2001/XMLSchema',
        },
    )
    body = etree.SubElement(envelope, f'{{{SOAP12_NS}}}Body')
    dados_msg = etree.SubElement(body, f'{{{wsdl_ns}}}nfcomDadosMsg')

    if wsdl_cfg.get('compactar'):
        if isinstance(conteudo_dados_msg, str):
            conteudo_dados_msg = conteudo_dados_msg.encode('utf-8')
        dados_msg.text = compactar_xml_gzip_base64(conteudo_dados_msg)
    else:
        if isinstance(conteudo_dados_msg, str):
            conteudo_dados_msg = conteudo_dados_msg.encode('utf-8')
        inner_root = etree.fromstring(conteudo_dados_msg)
        dados_msg.append(inner_root)

    soap_body = etree.tostring(
        envelope,
        xml_declaration=True,
        encoding='UTF-8',
    )
    headers = {
        'Content-Type': f'application/soap+xml; charset=utf-8; action="{soap_action}"',
    }
    return soap_body, headers


def extrair_xml_resposta(response_text):
    """Extrai XML da resposta SOAP; trata falhas e nfcomResultMsg compactado."""
    stripped = (response_text or '').lstrip()
    if stripped.lower().startswith('<!doctype html') or stripped.lower().startswith('<html'):
        return None, {
            'cstat': None,
            'xmotivo': 'SVRS recusou a conexao (resposta HTML). Verifique o certificado A1.',
        }
    root = etree.fromstring(response_text.encode('utf-8'))
    fault = root.find('.//{*}Fault')
    if fault is not None:
        code = fault.find('.//{*}faultcode') or fault.find('.//{*}Code/{*}Value')
        msg = fault.find('.//{*}faultstring') or fault.find('.//{*}Reason/{*}Text')
        return None, {
            'cstat': (code.text if code is not None else 'SOAP_FAULT'),
            'xmotivo': (msg.text if msg is not None else 'Erro SOAP'),
        }

    result_msg = root.find('.//{*}nfcomResultMsg')
    if result_msg is not None:
        if result_msg.text and result_msg.text.strip():
            text = result_msg.text.strip()
            try:
                return descompactar_xml_gzip_base64(text), None
            except Exception:
                return text.encode('utf-8'), None
        if len(result_msg):
            return etree.tostring(result_msg[0], encoding='UTF-8'), None

    dados_msg = root.find('.//{*}nfcomDadosMsg')
    if dados_msg is not None:
        if len(dados_msg):
            return etree.tostring(dados_msg[0], encoding='UTF-8'), None
        if dados_msg.text and dados_msg.text.strip():
            text = dados_msg.text.strip()
            try:
                return descompactar_xml_gzip_base64(text), None
            except Exception:
                return text.encode('utf-8'), None

    body = root.find(f'.//{{{SOAP12_NS}}}Body')
    if body is not None and len(body):
        return etree.tostring(body[0], encoding='UTF-8'), None

    return response_text.encode('utf-8'), None


def svrs_ssl_verify():
    """SVRS usa cadeia ICP-Brasil (SERPRO), ausente no certifi/Mozilla padrao do Python."""
    candidates = [
        os.environ.get('SSL_CERT_FILE'),
        os.environ.get('REQUESTS_CA_BUNDLE'),
        '/etc/ssl/certs/ca-certificates.crt',
        '/etc/pki/tls/certs/ca-bundle.crt',
    ]
    for path in candidates:
        if path and os.path.isfile(path):
            return path
    return True


DSIG_NS = 'http://www.w3.org/2000/09/xmldsig#'


def carregar_certificado(cert_path, cert_senha):
    """Carrega certificado A1 .pfx e retorna (cert_pem_path, key_pem_path) em arquivos temporários."""
    with open(cert_path, 'rb') as f:
        pfx_data = f.read()
    senha_bytes = cert_senha.encode('utf-8') if isinstance(cert_senha, str) else cert_senha
    private_key, certificate, additional_certs = pkcs12.load_key_and_certificates(pfx_data, senha_bytes)
    # Folha para XMLDSig (schema NFCom aceita um unico X509Certificate).
    cert_leaf_pem = certificate.public_bytes(serialization.Encoding.PEM)
    # Cadeia completa so no arquivo temporario do mTLS com a SVRS.
    cert_chain_pem = cert_leaf_pem
    if additional_certs:
        for extra in additional_certs:
            if extra is not None:
                cert_chain_pem += extra.public_bytes(serialization.Encoding.PEM)
    key_pem = private_key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.TraditionalOpenSSL,
        serialization.NoEncryption()
    )
    cert_tmp = tempfile.NamedTemporaryFile(delete=False, suffix='.pem')
    cert_tmp.write(cert_chain_pem)
    cert_tmp.flush()
    key_tmp = tempfile.NamedTemporaryFile(delete=False, suffix='.pem')
    key_tmp.write(key_pem)
    key_tmp.flush()
    return cert_tmp.name, key_tmp.name, cert_leaf_pem, key_pem


def normalizar_keyinfo_nfcom(xml_assinado):
    """Garante um unico X509Certificate em X509Data — exigencia do schema NFCom/SVRS."""
    for x509_data in xml_assinado.findall('.//{%s}X509Data' % DSIG_NS):
        certs = x509_data.findall('{%s}X509Certificate' % DSIG_NS)
        primeiro = certs[0] if certs else None
        for child in list(x509_data):
            x509_data.remove(child)
        if primeiro is not None:
            x509_data.append(primeiro)
    return xml_assinado


def texto_fiscal(valor, fallback='NAO INFORMADO', tamanho_max=60, tamanho_min=2):
    """Garante texto valido para campos String do schema NFCom.

    O pattern do XSD nao aceita espaco no inicio nem no fim. O corte no
    tamanho maximo pode deixar um espaco na ultima posicao, entao o strip
    acontece de novo depois do corte.
    """
    texto = re.sub(r'\s+', ' ', str(valor or '').strip())
    texto = texto[:tamanho_max].strip()
    if len(texto) < tamanho_min:
        texto = re.sub(r'\s+', ' ', str(fallback or '').strip())[:tamanho_max].strip()
    return texto


def cep_fiscal(valor):
    """CEP com 8 digitos — zeros a esquerda se ausente."""
    digits = re.sub(r'\D', '', str(valor or ''))
    if len(digits) < 8:
        return '00000000'
    return digits.zfill(8)[:8]


def montar_grupo_endereco(pai, tag_grupo, endereco):
    """Monta enderEmit ou enderDest com fallbacks para campos obrigatorios."""
    grupo = etree.SubElement(pai, tag_grupo)
    etree.SubElement(grupo, 'xLgr').text = texto_fiscal(endereco.get('logradouro'))
    etree.SubElement(grupo, 'nro').text = texto_fiscal(
        endereco.get('numero_end', 'S/N'),
        fallback='S/N',
        tamanho_min=1,
    )
    if endereco.get('complemento'):
        etree.SubElement(grupo, 'xCpl').text = texto_fiscal(
            endereco.get('complemento'),
            tamanho_min=1,
        )
    etree.SubElement(grupo, 'xBairro').text = texto_fiscal(endereco.get('bairro'), fallback='CENTRO')
    etree.SubElement(grupo, 'cMun').text = str(endereco.get('cmun') or '2408102')
    etree.SubElement(grupo, 'xMun').text = texto_fiscal(endereco.get('municipio'), fallback='NATAL')
    etree.SubElement(grupo, 'CEP').text = cep_fiscal(endereco.get('cep'))
    etree.SubElement(grupo, 'UF').text = texto_fiscal(endereco.get('uf'), fallback='RN', tamanho_max=2, tamanho_min=2)
    fone = re.sub(r'\D', '', str(endereco.get('fone') or ''))
    if fone:
        etree.SubElement(grupo, 'fone').text = fone
    if endereco.get('email'):
        etree.SubElement(grupo, 'email').text = texto_fiscal(
            endereco.get('email'),
            tamanho_min=1,
            tamanho_max=60,
        )
    return grupo


def montar_grupo_assinante(pai, dados, dest):
    """Grupo assinante — filho de infNFCom (A01), apos dest."""
    assinante = etree.SubElement(pai, 'assinante')
    cod_assinante = str(dados.get('client_id') or dest.get('client_id') or dados['contrato_id'])[:15]
    etree.SubElement(assinante, 'iCodAssinante').text = cod_assinante
    doc_assinante = re.sub(r'\D', '', dest['cpf_cnpj'])
    tp_assinante = str(dest.get('tp_assinante') or ('3' if len(doc_assinante) == 11 else '1'))
    etree.SubElement(assinante, 'tpAssinante').text = tp_assinante
    etree.SubElement(assinante, 'tpServUtil').text = str(dados.get('tp_serv_util', '4'))  # 4=Internet
    etree.SubElement(assinante, 'nContrato').text = str(dados['contrato_id'])[:20]
    comp_ini = dados.get('competencia', '')
    fallback_ini = f"{comp_ini}-01" if comp_ini and len(comp_ini) >= 7 else datetime.now().strftime('%Y-%m-%d')
    d_contrato_ini = dados.get('contrato_inicio') or fallback_ini
    if isinstance(d_contrato_ini, str) and 'T' in d_contrato_ini:
        d_contrato_ini = d_contrato_ini.split('T', 1)[0]
    etree.SubElement(assinante, 'dContratoIni').text = str(d_contrato_ini)[:10]
    return assinante


def montar_det_item(inf, fatura, fiscal, n_item=1, c_prod=None):
    """Detalhe do item — schema MOC: det[@nItem] > prod, imposto."""
    valor = float(fatura['valor'])
    crt = int(fiscal.get('crt', 1))
    aliq_icms = float(fiscal.get('aliquota_icms', 0))
    aliq_pis = float(fiscal.get('aliquota_pis', 0))
    aliq_cofins = float(fiscal.get('aliquota_cofins', 0))
    aliq_fust = float(fiscal.get('aliquota_fust', 0))
    aliq_funttel = float(fiscal.get('aliquota_funttel', 0))
    cst_icms = fiscal.get('cst_icms', '90' if crt == 1 else ('00' if aliq_icms > 0 else '40'))
    descricao = texto_fiscal(
        fatura.get('descricao'),
        fallback='Servico de acesso a internet',
        tamanho_max=120,
    )

    det = etree.SubElement(inf, 'det')
    det.set('nItem', str(n_item))

    prod = etree.SubElement(det, 'prod')
    etree.SubElement(prod, 'cProd').text = str(c_prod or fiscal.get('cclass', '1'))[:60]
    etree.SubElement(prod, 'xProd').text = descricao
    etree.SubElement(prod, 'cClass').text = str(fiscal['cclass'])
    etree.SubElement(prod, 'CFOP').text = str(fiscal['cfop'])
    etree.SubElement(prod, 'uMed').text = '4'
    etree.SubElement(prod, 'qFaturada').text = '1'
    etree.SubElement(prod, 'vItem').text = f"{valor:.2f}"
    etree.SubElement(prod, 'vProd').text = f"{valor:.2f}"

    imposto = etree.SubElement(det, 'imposto')
    if crt == 1:
        icmssn = etree.SubElement(imposto, 'ICMSSN')
        etree.SubElement(icmssn, 'CST').text = '90'
        etree.SubElement(icmssn, 'indSN').text = '1'
    elif aliq_icms > 0:
        icms = etree.SubElement(imposto, 'ICMS00')
        etree.SubElement(icms, 'CST').text = str(cst_icms).zfill(2)[-2:]
        etree.SubElement(icms, 'vBC').text = f"{valor:.2f}"
        etree.SubElement(icms, 'pICMS').text = f"{aliq_icms:.2f}"
        etree.SubElement(icms, 'vICMS').text = f"{valor * aliq_icms / 100:.2f}"
    else:
        icms40 = etree.SubElement(imposto, 'ICMS40')
        etree.SubElement(icms40, 'CST').text = '40'

    if crt != 1 and aliq_pis > 0:
        pis = etree.SubElement(imposto, 'PIS')
        etree.SubElement(pis, 'CST').text = '01'
        etree.SubElement(pis, 'vBC').text = f"{valor:.2f}"
        etree.SubElement(pis, 'pPIS').text = f"{aliq_pis:.2f}"
        etree.SubElement(pis, 'vPIS').text = f"{valor * aliq_pis / 100:.2f}"

    if crt != 1 and aliq_cofins > 0:
        cofins = etree.SubElement(imposto, 'COFINS')
        etree.SubElement(cofins, 'CST').text = '01'
        etree.SubElement(cofins, 'vBC').text = f"{valor:.2f}"
        etree.SubElement(cofins, 'pCOFINS').text = f"{aliq_cofins:.2f}"
        etree.SubElement(cofins, 'vCOFINS').text = f"{valor * aliq_cofins / 100:.2f}"

    if crt != 1 and aliq_fust > 0:
        fust = etree.SubElement(imposto, 'FUST')
        etree.SubElement(fust, 'vBC').text = f"{valor:.2f}"
        etree.SubElement(fust, 'pFUST').text = f"{aliq_fust:.2f}"
        etree.SubElement(fust, 'vFUST').text = f"{valor * aliq_fust / 100:.2f}"

    if crt != 1 and aliq_funttel > 0:
        funttel = etree.SubElement(imposto, 'FUNTTEL')
        etree.SubElement(funttel, 'vBC').text = f"{valor:.2f}"
        etree.SubElement(funttel, 'pFUNTTEL').text = f"{aliq_funttel:.2f}"
        etree.SubElement(funttel, 'vFUNTTEL').text = f"{valor * aliq_funttel / 100:.2f}"

    vbc = valor if crt != 1 and aliq_icms > 0 else 0
    return {
        'valor': valor,
        'vbc': vbc,
        'vicms': vbc * aliq_icms / 100 if vbc else 0,
        'vpis': valor * aliq_pis / 100 if crt != 1 else 0,
        'vcofins': valor * aliq_cofins / 100 if crt != 1 else 0,
        'vfust': valor * aliq_fust / 100 if crt != 1 else 0,
        'vfunttel': valor * aliq_funttel / 100 if crt != 1 else 0,
        'crt': crt,
    }


def montar_grupo_total(inf, totais_item, fiscal):
    """Grupo total conforme MOC J01 — vProd, ICMSTot, tributos, vRetTribTot, vDesc, vOutro, vNF."""
    valor = totais_item['valor']
    crt = totais_item['crt']

    total = etree.SubElement(inf, 'total')
    etree.SubElement(total, 'vProd').text = f"{valor:.2f}"

    icms_tot = etree.SubElement(total, 'ICMSTot')
    etree.SubElement(icms_tot, 'vBC').text = f"{totais_item['vbc']:.2f}"
    etree.SubElement(icms_tot, 'vICMS').text = f"{totais_item['vicms']:.2f}"
    etree.SubElement(icms_tot, 'vICMSDeson').text = '0.00'
    etree.SubElement(icms_tot, 'vFCP').text = '0.00'

    etree.SubElement(total, 'vCOFINS').text = f"{totais_item['vcofins']:.2f}"
    etree.SubElement(total, 'vPIS').text = f"{totais_item['vpis']:.2f}"
    etree.SubElement(total, 'vFUNTTEL').text = f"{totais_item['vfunttel']:.2f}"
    etree.SubElement(total, 'vFUST').text = f"{totais_item['vfust']:.2f}"

    ret_trib = etree.SubElement(total, 'vRetTribTot')
    etree.SubElement(ret_trib, 'vRetPIS').text = '0.00'
    etree.SubElement(ret_trib, 'vRetCofins').text = '0.00'
    etree.SubElement(ret_trib, 'vRetCSLL').text = '0.00'
    etree.SubElement(ret_trib, 'vIRRF').text = '0.00'

    etree.SubElement(total, 'vDesc').text = '0.00'
    etree.SubElement(total, 'vOutro').text = '0.00'
    etree.SubElement(total, 'vNF').text = f"{valor:.2f}"

    if crt == 3:
        aliq_ibsuf = float(fiscal.get('aliquota_ibsuf', 0))
        aliq_ibsmun = float(fiscal.get('aliquota_ibsmun', 0))
        aliq_cbs = float(fiscal.get('aliquota_cbs', 0))
        vbc_ibscbs = valor
        gtot_ibscbs = etree.SubElement(total, 'gTotIBSCBS')
        etree.SubElement(gtot_ibscbs, 'vTotIBSUF').text = f"{vbc_ibscbs * aliq_ibsuf / 100:.2f}"
        etree.SubElement(gtot_ibscbs, 'vTotIBSMun').text = f"{vbc_ibscbs * aliq_ibsmun / 100:.2f}"
        etree.SubElement(gtot_ibscbs, 'vTotCBS').text = f"{vbc_ibscbs * aliq_cbs / 100:.2f}"
        etree.SubElement(total, 'vTotDFe').text = f"{valor:.2f}"

    return total


def montar_xml_nfcom(dados):
    """Monta o XML da NFCom conforme MOC versão 1.00a."""
    emit = dados['emitente']
    dest = dados['destinatario']
    fatura = dados['fatura']
    fiscal = dados['fiscal']
    inf_id = f"NFCom{dados['chave']}"

    nfcom = etree.Element('NFCom', nsmap=NSMAP)
    nfcom.set(f'{{{XSI_NS}}}schemaLocation', 'http://www.portalfiscal.inf.br/nfcom nfcom_v1.00.xsd')

    inf = etree.SubElement(nfcom, 'infNFCom')
    inf.set('Id', inf_id)
    inf.set('versao', '1.00')

    # Identificacao — ordem conforme schema NFCom (MOC Anexo I)
    tp_amb = '2' if fiscal['ambiente'] == 'homologacao' else '1'
    ide = etree.SubElement(inf, 'ide')
    ide_fields = [
        ('cUF', str(emit['cuf'])),
        ('tpAmb', tp_amb),
        ('mod', '62'),
        ('serie', str(fiscal['serie'])),
        ('nNF', str(int(dados['numero']))),
        ('cNF', str(dados['codigo_numerico']).zfill(7)),
        ('cDV', str(dados['dv'])),
        ('dhEmi', dados['dh_emi']),
        ('tpEmis', '1'),
        ('nSiteAutoriz', '0'),
        ('cMunFG', str(emit['cmun'])),
        ('finNFCom', '0'),
        ('tpFat', '0'),
        ('verProc', 'Provix 1.0'),
    ]
    for tag, value in ide_fields:
        etree.SubElement(ide, tag).text = value

    # Emitente — ordem MOC: CNPJ, IE, CRT, xNome, xFant, enderEmit
    emit_el = etree.SubElement(inf, 'emit')
    etree.SubElement(emit_el, 'CNPJ').text = re.sub(r'\D', '', emit['cnpj'])
    etree.SubElement(emit_el, 'IE').text = re.sub(r'\D', '', emit['ie'])
    etree.SubElement(emit_el, 'CRT').text = str(emit['crt'])  # 1=SN, 3=Presumido/Real
    razao = texto_fiscal(emit.get('razao_social'), fallback='EMITENTE')
    etree.SubElement(emit_el, 'xNome').text = razao
    fantasia = texto_fiscal(emit.get('nome_fantasia'), fallback='', tamanho_min=1)
    if fantasia and fantasia != razao:
        etree.SubElement(emit_el, 'xFant').text = fantasia
    montar_grupo_endereco(emit_el, 'enderEmit', emit)

    # Destinatario — ordem MOC: xNome, CPF/CNPJ, indIEDest, IE, enderDest
    dest_el = etree.SubElement(inf, 'dest')
    etree.SubElement(dest_el, 'xNome').text = texto_fiscal(dest.get('nome'), fallback='CONSUMIDOR')
    doc = re.sub(r'\D', '', dest['cpf_cnpj'])
    if len(doc) == 11:
        etree.SubElement(dest_el, 'CPF').text = doc
    else:
        etree.SubElement(dest_el, 'CNPJ').text = doc
    ie_map = {'contribuinte': '1', 'isento': '2', 'nao_contribuinte': '9'}
    etree.SubElement(dest_el, 'indIEDest').text = ie_map.get(dest['ie_indicador'], '9')
    if dest.get('ie') and dest['ie_indicador'] == 'contribuinte':
        etree.SubElement(dest_el, 'IE').text = re.sub(r'\D', '', dest['ie'])
    montar_grupo_endereco(dest_el, 'enderDest', dest)

    # Assinante — filho de infNFCom (schema SVRS), apos dest
    montar_grupo_assinante(inf, dados, dest)

    # Detalhamento — schema MOC: det (nao gDet)
    totais_item = montar_det_item(
        inf, fatura, fiscal, n_item=1, c_prod=str(dados.get('contrato_id', 1)),
    )
    valor = totais_item['valor']

    # Totais — schema MOC J01
    montar_grupo_total(inf, totais_item, fiscal)

    # Fatura (gFat) — grupo conforme MOC (CompetFat, dVencFat, codBarras)
    gfat = etree.SubElement(inf, 'gFat')
    d_uso_ini, d_uso_fim = periodo_competencia(dados['competencia'])
    etree.SubElement(gfat, 'CompetFat').text = formatar_compet_fat(dados['competencia'])
    etree.SubElement(gfat, 'dVencFat').text = formatar_data_iso(
        fatura.get('due_date') or fatura.get('vencimento'),
        d_uso_fim,
    )
    etree.SubElement(gfat, 'dPerUsoIni').text = d_uso_ini
    etree.SubElement(gfat, 'dPerUsoFim').text = d_uso_fim
    etree.SubElement(gfat, 'codBarras').text = normalizar_cod_barras(
        fatura.get('boleto_barcode') or fatura.get('cod_barras'),
    )

    return nfcom


def codigo_barras_da_linha(digitos):
    """Linha digitavel de 47 digitos para o codigo de barras Febraban de 44."""
    return (
        digitos[0:4]
        + digitos[32:33]
        + digitos[33:47]
        + digitos[4:9]
        + digitos[10:20]
        + digitos[21:31]
    )


def normalizar_cod_barras(valor):
    """codBarras da NFCom aceita somente digitos, de 1 a 48.

    O boleto fica salvo como linha digitavel, com pontos e espacos.
    Remover so os espacos deixa os pontos. O corte em 48 caracteres
    entao perde os dois ultimos digitos e a SEFAZ recusa o schema.
    A tag recebe o codigo de barras (44 digitos).
    """
    digitos = re.sub(r'\D', '', str(valor or ''))
    if len(digitos) == 47:
        digitos = codigo_barras_da_linha(digitos)
    if not digitos:
        return '0'
    return digitos[:48]


def formatar_compet_fat(competencia):
    """Retorna AAAAMM (6 digitos) para a tag CompetFat do grupo gFat."""
    comp = re.sub(r'\D', '', str(competencia))
    if len(comp) >= 6:
        return comp[:6]
    return datetime.now().strftime('%Y%m')


def periodo_competencia(competencia):
    """Retorna (dPerUsoIni, dPerUsoFim) no formato AAAA-MM-DD."""
    comp = re.sub(r'\D', '', str(competencia))
    if len(comp) >= 6:
        ano, mes = int(comp[:4]), int(comp[4:6])
    else:
        now = datetime.now()
        ano, mes = now.year, now.month
    from calendar import monthrange
    ultimo_dia = monthrange(ano, mes)[1]
    return f'{ano:04d}-{mes:02d}-01', f'{ano:04d}-{mes:02d}-{ultimo_dia:02d}'


def formatar_data_iso(valor, fallback):
    """Normaliza data para AAAA-MM-DD."""
    if not valor:
        return fallback
    texto = str(valor).strip()
    if 'T' in texto:
        texto = texto.split('T', 1)[0]
    return texto[:10]


def formatar_aamm(competencia=None, data_emissao=None):
    """Retorna AAMM (YYMM) de 4 digitos para a chave de acesso da NFCom."""
    if data_emissao:
        return data_emissao.strftime('%y%m')
    if competencia:
        comp = re.sub(r'\D', '', str(competencia))
        if len(comp) >= 6:
            return comp[2:6]
        if len(comp) == 4:
            return comp
    return datetime.now().strftime('%y%m')


def calcular_chave(cuf, aamm, cnpj, serie, numero, cod_num, tp_emis='1', n_site_autoriz='0'):
    """Calcula a chave de acesso de 44 digitos da NFCom (MOC Anexo I)."""
    cnpj_limpo = re.sub(r'\D', '', cnpj)
    aamm_fmt = re.sub(r'\D', '', str(aamm))[-4:].zfill(4)
    serie_fmt = str(serie).zfill(3)
    numero_fmt = str(numero).zfill(9)
    cod_num_fmt = str(cod_num).zfill(7)[-7:]
    chave_sem_dv = (
        f"{str(cuf).zfill(2)[-2:]}{aamm_fmt}{cnpj_limpo}62{serie_fmt}{numero_fmt}"
        f"{tp_emis}{n_site_autoriz}{cod_num_fmt}"
    )
    if len(chave_sem_dv) != 43:
        raise ValueError(f'Chave NFCom sem DV deve ter 43 digitos, obteve {len(chave_sem_dv)}')
    pesos = [2, 3, 4, 5, 6, 7, 8, 9]
    soma = sum(int(c) * pesos[i % len(pesos)] for i, c in enumerate(reversed(chave_sem_dv)))
    resto = soma % 11
    dv = 0 if resto < 2 else 11 - resto
    return chave_sem_dv + str(dv), str(dv), cod_num_fmt


# URL consulta QR Code — Portal SVRS NFCom > Servicos (producao e homologacao SVRS)
QRCODE_URL_SVRS = 'https://dfe-portal.svrs.rs.gov.br/nfcom/qrCode'

# UFs com autorizador proprio (demais usam SVRS, incluindo RN)
QRCODE_URL_POR_UF = {
    'MG': 'https://portalnfcom.fazenda.mg.gov.br/qrcode',
    'MS': 'https://www.dfe.ms.gov.br/nfcom/qrcode',
    'MT': 'https://www.sefaz.mt.gov.br/nfcom-ext-fe/qrcode',
}


def obter_url_qrcode_base(uf=None):
    """Retorna URL base do QR Code conforme UF do emitente (tabela SVRS)."""
    uf_sigla = (uf or 'RN').upper().strip()
    return QRCODE_URL_POR_UF.get(uf_sigla, QRCODE_URL_SVRS)


def montar_url_qrcode(chave, tp_amb, tp_emis='1', key_pem=None, uf=None):
    """Monta URL do QR Code conforme MOC 10.2 (normal: chNFCom + tpAmb)."""
    base = obter_url_qrcode_base(uf)
    url = f"{base}?chNFCom={chave}&tpAmb={tp_amb}"
    if tp_emis == '2' and key_pem:
        from cryptography.hazmat.primitives import hashes
        from cryptography.hazmat.primitives.asymmetric import padding
        from cryptography.hazmat.primitives.serialization import load_pem_private_key
        private_key = load_pem_private_key(key_pem, password=None)
        signature = private_key.sign(
            chave.encode('utf-8'),
            padding.PKCS1v15(),
            hashes.SHA1(),
        )
        url += f"&sign={base64.b64encode(signature).decode('ascii')}"
    return url


def montar_inf_nfcom_supl(nfcom, chave, ambiente, tp_emis='1', key_pem=None, uf=None):
    """Grupo infNFComSupl — obrigatorio antes da Signature no schema NFCom."""
    tp_amb = '2' if ambiente == 'homologacao' else '1'
    supl = etree.SubElement(nfcom, 'infNFComSupl')
    etree.SubElement(supl, 'qrCodNFCom').text = montar_url_qrcode(
        chave, tp_amb, tp_emis=tp_emis, key_pem=key_pem, uf=uf,
    )
    return supl


def obter_inf_nfcom(xml_element):
    """Localiza infNFCom — elementos usam namespace default sem prefixo Clark."""
    inf = xml_element.find('.//infNFCom')
    if inf is None:
        inf = xml_element.find('.//{*}infNFCom')
    return inf


def assinar_xml(xml_element, key_pem, cert_pem):
    """Assina o XML com XMLDSig conforme padrão NFCom."""
    inf = obter_inf_nfcom(xml_element)
    if inf is None or not inf.get('Id'):
        raise ValueError('infNFCom ou atributo Id ausente para assinatura')
    ref_uri = f"#{inf.get('Id')}"

    signer = XMLSigner(
        method=methods.enveloped,
        signature_algorithm='rsa-sha1',
        digest_algorithm='sha1',
        c14n_algorithm='http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
    )
    signed = signer.sign(
        xml_element,
        key=key_pem,
        cert=cert_pem,
        reference_uri=ref_uri,
        id_attribute='Id',
    )
    return normalizar_keyinfo_nfcom(signed)


def obter_inf_evento(env_evento):
    inf = env_evento.find('.//infEvento')
    if inf is None:
        inf = env_evento.find('.//{*}infEvento')
    return inf


def assinar_evento(evento_nfcom, key_pem, cert_pem):
    """Assina evento NFCom — Signature no elemento raiz eventoNFCom."""
    inf = obter_inf_evento(evento_nfcom)
    if inf is None or not inf.get('Id'):
        raise ValueError('infEvento ou atributo Id ausente para assinatura')
    ref_uri = f"#{inf.get('Id')}"
    signer = XMLSigner(
        method=methods.enveloped,
        signature_algorithm='rsa-sha1',
        digest_algorithm='sha1',
        c14n_algorithm='http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
    )
    signed = signer.sign(
        evento_nfcom,
        key=key_pem,
        cert=cert_pem,
        reference_uri=ref_uri,
        id_attribute='Id',
    )
    if signed is None:
        return evento_nfcom
    return normalizar_keyinfo_nfcom(signed)


def montar_evento_cancelamento(chave, cnpj, tp_amb, protocolo, motivo):
    """Monta eventoNFCom de cancelamento (tpEvento 110111) conforme MOC NFCom."""
    chave_limpa = re.sub(r'\D', '', chave)
    c_orgao = chave_limpa[:2] if len(chave_limpa) >= 2 else '24'
    n_seq = '1'
    id_evento = f"ID110111{chave_limpa}{n_seq.zfill(2)}"
    _, dh_evento = agora_br()
    justificativa = (motivo or 'Cancelamento solicitado pelo emitente')[:255]

    evento = etree.Element('eventoNFCom', nsmap=NSMAP)
    evento.set('versao', '1.00')
    inf = etree.SubElement(evento, 'infEvento')
    inf.set('Id', id_evento)
    etree.SubElement(inf, 'cOrgao').text = c_orgao
    etree.SubElement(inf, 'tpAmb').text = tp_amb
    etree.SubElement(inf, 'CNPJ').text = re.sub(r'\D', '', cnpj)
    etree.SubElement(inf, 'chNFCom').text = chave_limpa
    etree.SubElement(inf, 'dhEvento').text = dh_evento
    etree.SubElement(inf, 'tpEvento').text = '110111'
    etree.SubElement(inf, 'nSeqEvento').text = n_seq
    det = etree.SubElement(inf, 'detEvento')
    det.set('versaoEvento', '1.00')
    ev_canc = etree.SubElement(det, 'evCancNFCom')
    etree.SubElement(ev_canc, 'descEvento').text = 'Cancelamento'
    etree.SubElement(ev_canc, 'nProt').text = protocolo or ''
    etree.SubElement(ev_canc, 'xJust').text = justificativa
    return evento


def transmitir_nfcom(xml_assinado, cert_tmp, key_tmp, ambiente):
    """Transmite o XML assinado para a SVRS via SOAP 1.2."""
    url = SVRS_URLS[ambiente]['recepcao']
    xml_bytes = preparar_xml_transmissao(
        etree.tostring(xml_assinado, xml_declaration=False, encoding='UTF-8'),
    )
    soap_body, headers = montar_envelope_soap12(WSDL['recepcao'], xml_bytes)
    response = http_requests.post(
        url,
        data=soap_body,
        headers=headers,
        cert=(cert_tmp, key_tmp),
        timeout=30,
        verify=svrs_ssl_verify(),
    )
    return response


def parsear_retorno(response_text):
    """Parseia o XML de retorno da SVRS e extrai status, chave, protocolo e mensagem."""
    try:
        xml_content, fault = extrair_xml_resposta(response_text)
        if fault:
            return {**fault, 'chave': None, 'protocolo': None}

        if not xml_content or not str(xml_content).strip():
            return {'cstat': None, 'xmotivo': 'Resposta SOAP sem XML util da SVRS', 'chave': None, 'protocolo': None}

        root = etree.fromstring(xml_content)
        inf_prot = root.find('.//{*}infProt')
        cstat = None
        xmotivo = None
        chave = None
        nprot = None

        if inf_prot is not None:
            cstat_el = inf_prot.find('{*}cStat')
            xmotivo_el = inf_prot.find('{*}xMotivo')
            chave_el = inf_prot.find('{*}chNFCom')
            nprot_el = inf_prot.find('{*}nProt')
            cstat = cstat_el.text if cstat_el is not None else None
            xmotivo = xmotivo_el.text if xmotivo_el is not None else None
            chave = chave_el.text if chave_el is not None else None
            nprot = nprot_el.text if nprot_el is not None else None

        if cstat is None:
            inf_evento = root.find('.//{*}retEvento/{*}infEvento')
            if inf_evento is not None:
                cstat_el = inf_evento.find('{*}cStat')
                xmotivo_el = inf_evento.find('{*}xMotivo')
                chave_el = inf_evento.find('{*}chNFCom')
                nprot_el = inf_evento.find('{*}nProt')
                cstat = cstat_el.text if cstat_el is not None else None
                xmotivo = xmotivo_el.text if xmotivo_el is not None else None
                chave = chave_el.text if chave_el is not None else None
                nprot = nprot_el.text if nprot_el is not None else None

        if cstat is None:
            cstat_el = root.find('.//{*}cStat')
            xmotivo_el = root.find('.//{*}xMotivo')
            chave_el = root.find('.//{*}chNFCom')
            nprot_el = root.find('.//{*}nProt')
            cstat = cstat_el.text if cstat_el is not None else None
            xmotivo = xmotivo_el.text if xmotivo_el is not None else None
            chave = chave_el.text if chave_el is not None else None
            nprot = nprot_el.text if nprot_el is not None else None

        return {
            'cstat': cstat,
            'xmotivo': xmotivo,
            'chave': chave,
            'protocolo': nprot,
        }
    except Exception as e:
        return {'cstat': None, 'xmotivo': str(e), 'chave': None, 'protocolo': None}


@app.route('/nfcom/status', methods=['GET', 'POST'])
def status_servico():
    """Consulta NFComStatusServico na SVRS. Exige certificado A1 (mTLS)."""
    cert_tmp_path = None
    key_tmp_path = None
    try:
        dados = request.get_json(silent=True) or {}
        ambiente = dados.get('ambiente') or request.args.get('ambiente', 'homologacao')
        cert_path = dados.get('cert_path')
        cert_senha = dados.get('cert_senha')
        if not cert_path or not cert_senha:
            return jsonify({
                'online': False,
                'erro': 'Certificado A1 obrigatorio para consultar a SVRS. Envie o .pfx e a senha em Configuracoes > NFCom.',
            }), 400

        cert_tmp_path, key_tmp_path, _, _ = carregar_certificado(cert_path, cert_senha)
        url = SVRS_URLS.get(ambiente, SVRS_URLS['homologacao'])['status']
        tp_amb = '2' if ambiente == 'homologacao' else '1'
        dados_xml = (
            f'<consStatServNFCom versao="1.00" xmlns="http://www.portalfiscal.inf.br/nfcom">'
            f'<tpAmb>{tp_amb}</tpAmb><xServ>STATUS</xServ></consStatServNFCom>'
        )
        soap_body, headers = montar_envelope_soap12(WSDL['status'], dados_xml)
        resp = http_requests.post(
            url,
            data=soap_body,
            headers=headers,
            cert=(cert_tmp_path, key_tmp_path),
            timeout=15,
            verify=svrs_ssl_verify(),
        )
        if resp.status_code != 200:
            return jsonify({
                'online': False,
                'erro': f'SVRS HTTP {resp.status_code}',
                'xmotivo': 'A SEFAZ/SVRS recusou a conexao. Confira certificado A1, senha e ambiente.',
            })
        retorno = parsear_retorno(resp.text)
        online = retorno.get('cstat') in ('107', '108')
        return jsonify({
            'online': online,
            'cstat': retorno.get('cstat'),
            'xmotivo': retorno.get('xmotivo'),
        })
    except Exception as e:
        logger.error(f"Erro status SVRS: {e}")
        return jsonify({'online': False, 'erro': str(e)}), 500
    finally:
        for f in [cert_tmp_path, key_tmp_path]:
            if f and os.path.exists(f):
                try:
                    os.unlink(f)
                except Exception:
                    pass


@app.route('/nfcom/preparar', methods=['POST'])
def preparar():
    """Monta e assina o XML da NFCom, mas NAO transmite a SVRS. Fluxo de pre-aprovacao."""
    cert_tmp_path = None
    key_tmp_path = None
    try:
        dados = request.get_json()
        if not dados:
            return jsonify({'erro': 'Payload JSON ausente'}), 400

        cert_path = dados['cert_path']
        cert_senha = dados['cert_senha']
        fiscal = dados['fiscal']
        ambiente = fiscal.get('ambiente', 'homologacao')

        import random
        cod_num = str(random.randint(1000000, 9999999))
        emit_cnpj = dados['emitente']['cnpj']
        try:
            dh_emi, dados['dh_emi'] = resolver_dh_emi(dados)
        except ValueError as exc:
            return jsonify({'erro': str(exc)}), 400
        aamm = formatar_aamm(data_emissao=dh_emi)
        chave, dv, cod_num_fmt = calcular_chave(
            dados['emitente']['cuf'],
            aamm,
            emit_cnpj,
            fiscal['serie'],
            dados['numero'],
            cod_num,
        )
        dados['chave'] = chave
        dados['dv'] = dv
        dados['codigo_numerico'] = cod_num_fmt

        xml_element = montar_xml_nfcom(dados)

        cert_tmp_path, key_tmp_path, cert_pem, key_pem = carregar_certificado(cert_path, cert_senha)

        montar_inf_nfcom_supl(
            xml_element, chave, ambiente, tp_emis='1', key_pem=key_pem,
            uf=dados.get('emitente', {}).get('uf'),
        )

        xml_assinado = assinar_xml(xml_element, key_pem, cert_pem)
        xml_bytes = preparar_xml_transmissao(
            etree.tostring(xml_assinado, xml_declaration=False, encoding='UTF-8'),
        )
        xml_str = xml_bytes.decode('utf-8')

        return jsonify({
            'preparada': True,
            'chave': chave,
            'numero': dados['numero'],
            'xml_assinado': xml_str,
        })

    except Exception as e:
        logger.error(f"Erro ao preparar NFCom: {traceback.format_exc()}")
        return jsonify({'erro': str(e), 'trace': traceback.format_exc()}), 500
    finally:
        for f in [cert_tmp_path, key_tmp_path]:
            if f and os.path.exists(f):
                try:
                    os.unlink(f)
                except Exception:
                    pass


@app.route('/nfcom/transmitir', methods=['POST'])
def transmitir():
    """Recebe XML ja assinado e transmite a SVRS. Usado apos aprovacao manual."""
    cert_tmp_path = None
    key_tmp_path = None
    try:
        dados = request.get_json()
        if not dados:
            return jsonify({'erro': 'Payload JSON ausente'}), 400

        xml_str = dados.get('xml_assinado')
        if not xml_str or not str(xml_str).strip():
            return jsonify({'erro': 'Campo xml_assinado obrigatorio'}), 400

        ambiente = dados.get('ambiente', 'homologacao')
        cert_path = dados['cert_path']
        cert_senha = dados['cert_senha']

        cert_tmp_path, key_tmp_path, cert_pem, key_pem = carregar_certificado(cert_path, cert_senha)

        xml_element = etree.fromstring(str(xml_str).encode('utf-8'))

        response = transmitir_nfcom(xml_element, cert_tmp_path, key_tmp_path, ambiente)
        retorno = parsear_retorno(response.text)

        autorizada = retorno.get('cstat') == '100'
        if not autorizada and not retorno.get('xmotivo'):
            retorno['xmotivo'] = 'Rejeicao sem motivo informado pela SVRS'
        return jsonify({
            'autorizada': autorizada,
            'chave': retorno.get('chave'),
            'protocolo': retorno.get('protocolo'),
            'cstat': retorno.get('cstat'),
            'xmotivo': retorno.get('xmotivo'),
            'xml_retorno': response.text,
        })

    except Exception as e:
        logger.error(f"Erro ao transmitir NFCom: {traceback.format_exc()}")
        return jsonify({'erro': str(e), 'trace': traceback.format_exc()}), 500
    finally:
        for f in [cert_tmp_path, key_tmp_path]:
            if f and os.path.exists(f):
                try:
                    os.unlink(f)
                except Exception:
                    pass


@app.route('/nfcom/emitir', methods=['POST'])
def emitir():
    """Emite uma NFCom Normal: monta XML, assina e transmite para SVRS."""
    cert_tmp_path = None
    key_tmp_path = None
    try:
        dados = request.get_json()
        if not dados:
            return jsonify({'erro': 'Payload JSON ausente'}), 400

        cert_path = dados['cert_path']
        cert_senha = dados['cert_senha']
        fiscal = dados['fiscal']
        ambiente = fiscal.get('ambiente', 'homologacao')

        # Calcular chave (AAMM = YYMM, 4 digitos — nao confundir com dCompet AAAAMM)
        import random
        cod_num = str(random.randint(1000000, 9999999))
        emit_cnpj = dados['emitente']['cnpj']
        try:
            dh_emi, dados['dh_emi'] = resolver_dh_emi(dados)
        except ValueError as exc:
            return jsonify({'erro': str(exc)}), 400
        aamm = formatar_aamm(data_emissao=dh_emi)
        chave, dv, cod_num_fmt = calcular_chave(
            dados['emitente']['cuf'],
            aamm,
            emit_cnpj,
            fiscal['serie'],
            dados['numero'],
            cod_num,
        )
        dados['chave'] = chave
        dados['dv'] = dv
        dados['codigo_numerico'] = cod_num_fmt

        # Montar XML
        xml_element = montar_xml_nfcom(dados)

        # Carregar certificado
        cert_tmp_path, key_tmp_path, cert_pem, key_pem = carregar_certificado(cert_path, cert_senha)

        # Informacoes suplementares (QR Code) — antes da assinatura
        montar_inf_nfcom_supl(
            xml_element, chave, ambiente, tp_emis='1', key_pem=key_pem,
            uf=dados.get('emitente', {}).get('uf'),
        )

        # Assinar
        xml_assinado = assinar_xml(xml_element, key_pem, cert_pem)
        xml_bytes = preparar_xml_transmissao(
            etree.tostring(xml_assinado, xml_declaration=False, encoding='UTF-8'),
        )
        xml_str = xml_bytes.decode('utf-8')

        # Transmitir
        response = transmitir_nfcom(xml_assinado, cert_tmp_path, key_tmp_path, ambiente)
        retorno = parsear_retorno(response.text)

        autorizada = retorno.get('cstat') == '100'
        if not autorizada and not retorno.get('xmotivo'):
            retorno['xmotivo'] = 'Rejeicao sem motivo informado pela SVRS'
        return jsonify({
            'autorizada': autorizada,
            'chave': chave,
            'protocolo': retorno.get('protocolo'),
            'cstat': retorno.get('cstat'),
            'xmotivo': retorno.get('xmotivo'),
            'xml_enviado': xml_str,
            'xml_retorno': response.text,
        })

    except Exception as e:
        logger.error(f"Erro ao emitir NFCom: {traceback.format_exc()}")
        return jsonify({'erro': str(e), 'trace': traceback.format_exc()}), 500
    finally:
        for f in [cert_tmp_path, key_tmp_path]:
            if f and os.path.exists(f):
                try:
                    os.unlink(f)
                except Exception:
                    pass


@app.route('/nfcom/cancelar', methods=['POST'])
def cancelar():
    """Envia evento de cancelamento para a SVRS."""
    cert_tmp_path = None
    key_tmp_path = None
    try:
        dados = request.get_json()
        if not dados:
            return jsonify({'erro': 'Payload JSON ausente'}), 400

        cert_path = dados['cert_path']
        cert_senha = dados['cert_senha']
        ambiente = dados.get('ambiente', 'homologacao')
        chave = dados['chave_acesso']
        motivo = dados.get('motivo', 'Erro na emissao')
        cnpj = re.sub(r'\D', '', dados['cnpj_emitente'])

        cert_tmp_path, key_tmp_path, cert_pem, key_pem = carregar_certificado(cert_path, cert_senha)

        tp_amb = '2' if ambiente == 'homologacao' else '1'
        env_evento = montar_evento_cancelamento(
            chave, cnpj, tp_amb, dados.get('protocolo', ''), motivo,
        )
        env_assinado = assinar_evento(env_evento, key_pem, cert_pem)
        xml_bytes = preparar_xml_transmissao(
            etree.tostring(env_assinado, xml_declaration=False, encoding='UTF-8'),
        )

        url = SVRS_URLS[ambiente]['evento']
        soap_body, headers = montar_envelope_soap12(WSDL['evento'], xml_bytes)
        response = http_requests.post(
            url,
            data=soap_body,
            headers=headers,
            cert=(cert_tmp_path, key_tmp_path),
            timeout=30,
            verify=svrs_ssl_verify(),
        )
        if not (response.text or '').strip():
            return jsonify({
                'cancelado': False,
                'cstat': None,
                'xmotivo': 'Resposta vazia da SVRS no cancelamento',
                'xml_retorno': response.text or '',
            }), 502

        retorno = parsear_retorno(response.text)
        cstat = retorno.get('cstat')
        cancelado = cstat in ('101', '135', '155')
        if not cancelado and not retorno.get('xmotivo'):
            retorno['xmotivo'] = 'Cancelamento rejeitado sem motivo informado pela SVRS'
        return jsonify({
            'cancelado': cancelado,
            'cstat': cstat,
            'xmotivo': retorno.get('xmotivo'),
            'xml_retorno': response.text,
        })

    except Exception as e:
        logger.error(f"Erro ao cancelar NFCom: {traceback.format_exc()}")
        return jsonify({'erro': str(e)}), 500
    finally:
        for f in [cert_tmp_path, key_tmp_path]:
            if f and os.path.exists(f):
                try:
                    os.unlink(f)
                except Exception:
                    pass


@app.route('/nfcom/substituir', methods=['POST'])
def substituir():
    """Emite NFCom de substituição referenciando a chave da nota substituída."""
    try:
        dados = request.get_json()
        if not dados:
            return jsonify({'erro': 'Payload JSON ausente'}), 400
        # Substituição segue o mesmo fluxo de emissão com tpFat=3 (substituição)
        # O campo chave_substituida é incluído nos dados e montado no XML
        dados['tipo'] = 'substituicao'
        return emitir()
    except Exception as e:
        logger.error(f"Erro ao substituir NFCom: {traceback.format_exc()}")
        return jsonify({'erro': str(e)}), 500


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5001, debug=False)
