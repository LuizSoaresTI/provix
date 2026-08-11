# Relatório: Modelo de Emissão Boleto Sicoob — Sedente/Sacado

## Data da pesquisa
16/06/2026

## Resumo Executivo

O modelo **sedente** (também chamado **cedente** ou **cliente emite/distribui**) significa que o próprio cooperado — no caso o Provix — é responsável pela emissão e entrega digital do boleto ao pagador (sacado), sem envio físico pelos Correios pela cooperativa. Na API Sicoob Cobrança Bancária V3, isso é controlado pelos campos `identificacaoEmissaoBoleto` e `identificacaoDistribuicaoBoleto`, ambos com valor **2** para o modelo sedente.

Atualmente o Provix envia **1** em ambos os campos, o que indica emissão e distribuição pelo banco/cooperativa (incluindo postagem pelos Correios quando o serviço está contratado). A mudança para **2** elimina a tarifa de postagem/distribuição bancária, pois o sistema gera o PDF (`gerarPdf: true`) e entrega o boleto digitalmente ao cliente.

## Campo na API Sicoob

A API não utiliza um único campo textual como "sedente" ou "correios". O controle é feito por **dois campos numéricos** no payload de inclusão de boleto:

### Campo 1 — Emissão

- **Nome do campo:** `identificacaoEmissaoBoleto`
- **Localização no payload:** `POST /boletos` (API Cobrança Bancária V3), corpo JSON raiz
- **Tipo de dado:** `integer` (enum)
- **Valor atual no Provix (banco emite):** `1`
- **Valor desejado (sedente/cliente emite):** `2`
- **Todos os valores possíveis:**
  | Valor | Constante (SDK) | Significado |
  |-------|-----------------|-------------|
  | `1` | `BANCO_EMITE` | Banco/cooperativa emite o boleto |
  | `2` | `CLIENTE_EMITE` | Cliente/cedente emite o boleto (sedente) |

### Campo 2 — Distribuição

- **Nome do campo:** `identificacaoDistribuicaoBoleto`
- **Localização no payload:** `POST /boletos` (API Cobrança Bancária V3), corpo JSON raiz
- **Tipo de dado:** `integer` (enum)
- **Valor atual no Provix (pelos correios/banco distribui):** `1`
- **Valor desejado (sedente/cliente distribui):** `2`
- **Todos os valores possíveis:**
  | Valor | Constante (SDK) | Significado |
  |-------|-----------------|-------------|
  | `1` | `BANCO_DISTRIBUI` | Banco/cooperativa distribui ao pagador (Correios, e-mail ou SMS, conforme contrato) |
  | `2` | `CLIENTE_DISTRIBUI` | Cliente/cedente distribui ao pagador (entrega digital pelo próprio sistema) |

### Equivalência de nomenclatura

| Termo comercial / Sicoobnet | Campo API | Valor |
|-----------------------------|-----------|-------|
| Cooperativa emite | `identificacaoEmissaoBoleto` | `1` |
| Cedente emite (sedente) | `identificacaoEmissaoBoleto` | `2` |
| Cooperativa distribui (Correios) | `identificacaoDistribuicaoBoleto` | `1` |
| Cedente distribui (sedente/sacado) | `identificacaoDistribuicaoBoleto` | `2` |

> **Nota:** O Manual Operacional do Sicoobnet Empresarial usa "Tipo Impressão" e "Tipo Distribuição" com opções **Cedente** e **Cooperativa**, que correspondem respectivamente aos valores `2` e `1` na API.

## Payload de Exemplo

Trecho do JSON de criação conforme documentação SoftenDocs (API V3) e implementação atual do Provix:

```json
{
  "numeroCliente": 25546454,
  "codigoModalidade": 1,
  "numeroContaCorrente": 0,
  "codigoEspecieDocumento": "DM",
  "dataEmissao": "2026-06-16",
  "dataVencimento": "2026-06-23",
  "valor": 99.90,
  "seuNumero": "12345",
  "identificacaoEmissaoBoleto": 2,
  "identificacaoDistribuicaoBoleto": 2,
  "numeroParcela": 1,
  "aceite": true,
  "gerarPdf": true,
  "codigoCadastrarPIX": 1,
  "pagador": {
    "numeroCpfCnpj": "12345678901",
    "nome": "Cliente Exemplo",
    "endereco": "Rua Exemplo, 100",
    "bairro": "Centro",
    "cidade": "Cidade",
    "cep": "30000000",
    "uf": "MG",
    "email": "cliente@email.com"
  }
}
```

**Campos destacados para modelo sedente:**
- `"identificacaoEmissaoBoleto": 2` — cliente/cedente emite
- `"identificacaoDistribuicaoBoleto": 2` — cliente/cedente distribui (sem Correios)

**Valores atuais no Provix (modelo correios/banco):**
- `"identificacaoEmissaoBoleto": 1`
- `"identificacaoDistribuicaoBoleto": 1`

## Impacto Financeiro

A documentação oficial da API **não detalha valores tarifários** por campo. Porém, materiais do Sicoob e tabelas de tarifas de cooperativas indicam:

| Modalidade | Tarifa típica | Fonte |
|------------|---------------|-------|
| Postagem pelo Correios (banco distribui) | R$ 2,40 a R$ 2,60 por título | Tabelas Sicoob Credicom/Credinova |
| Distribuição via e-mail pelo banco | R$ 0,25 por boleto | Tabela Sicoob Credicom 2022 |
| Cedente emite e distribui (sedente) | Sem tarifa de postagem/distribuição bancária | Manual Emissão Boleto Sicoob + solicitação do banco |

O manual de emissão do Sicoob orienta selecionar **"Cedente"** em "Tipo Impressão" e "Tipo Distribuição" quando a empresa é responsável pela entrega — exatamente o cenário do Provix, que já gera PDF via API (`gerarPdf: true`) e armazena em `invoices.boleto_pdf`.

**Impacto estimado:** eliminação da tarifa de postagem pelos Correios por boleto emitido (valor exato depende do contrato da cooperativa do provedor — confirmar com o gerente Sicoob).

A tarifa de **registro eletrônico** do boleto (ex.: R$ 3,80 por boleto registrado) permanece independente do modelo de distribuição.

## O que precisa ser alterado no Provix

| Item | Detalhe |
|------|---------|
| **Arquivo** | `apps/backend/src/isp/gateways/sicoob/sicoob.service.ts` |
| **Método** | `buildBoletoBody()` (aprox. linhas 401-402) |
| **Endpoint** | `POST {baseUrl}/boletos` chamado em `generateBoleto()` |
| **Alteração** | Trocar `identificacaoEmissaoBoleto: 1` → `2` |
| **Alteração** | Trocar `identificacaoDistribuicaoBoleto: 1` → `2` |

Código atual:

```typescript
identificacaoEmissaoBoleto: 1,
identificacaoDistribuicaoBoleto: 1,
```

Código desejado:

```typescript
identificacaoEmissaoBoleto: 2,
identificacaoDistribuicaoBoleto: 2,
```

**Observações para implementação futura:**
- O campo `gerarPdf: true` já está correto para o modelo sedente.
- Confirmar com a cooperativa se o contrato de cobrança está habilitado para emissão/distribuição pelo cedente (modalidade API).
- Testar em sandbox pode ser limitado — o serviço atual usa `GET /boletos/segunda-via` no sandbox porque `POST /boletos` retorna 400 genérico.
- Nenhuma alteração de frontend é necessária — a entrega digital já ocorre via PDF/linha digitável/PIX armazenados na fatura.

## Observações

### Acessibilidade dos links oficiais solicitados

| URL | Status | Observação |
|-----|--------|------------|
| https://documenter.getpostman.com/view/20565799/Uzs6yNhe | Parcialmente inacessível | Página SPA retorna apenas "Loading Collection..." via fetch automatizado; conteúdo não carregou |
| https://developers.sicoob.com.br/portal/documentacao | Parcialmente inacessível | Portal SPA — retornou apenas título "Portal Developers - Sicoob" |
| https://developers.sicoob.com.br/portal/apis | Inacessível | Timeout na requisição automatizada |

### Fontes complementares utilizadas

Como os portais oficiais são SPAs que não renderizaram via automação, a pesquisa complementou com:

1. **SoftenDocs** — documentação de integração Sicoob API V3 com exemplos JSON oficiais do endpoint `POST /boletos`, incluindo os campos `identificacaoEmissaoBoleto` e `identificacaoDistribuicaoBoleto`
2. **Manual Operacional Sicoobnet Empresarial** — define "Tipo Distribuição: Cedente" vs "Cooperativa"
3. **Manual Emissão Boleto Sicoob** — orienta selecionar "Cedente" em Tipo Impressão e Tipo Distribuição
4. **SDK PHP `romeugodoi/sicoob-php-sdk`** — enums `IdentificacaoEmissaoBoleto` e `IdentificacaoDistribuicaoBoleto` com mapeamento 1/2
5. **Tabelas de tarifas Sicoob** — valores de postagem Correios por cooperativa

### Requisitos contratuais

- Para `identificacaoDistribuicaoBoleto: 1` (banco distribui), o serviço de distribuição (Correios, e-mail ou SMS) deve estar **contratado e ativo** junto à cooperativa.
- Para `identificacaoDistribuicaoBoleto: 2` (cliente distribui), não há necessidade de serviço postal — o cooperado entrega por meios próprios (sistema, e-mail, portal do cliente, etc.).

### API utilizada pelo Provix

- **Versão:** Cobrança Bancária V3
- **Base URL produção:** `https://api.sicoob.com.br/cobranca-bancaria/v3`
- **Endpoint criação:** `POST /boletos`
- **Autenticação:** OAuth2 + certificado digital (.p12)

## Fontes consultadas

1. https://documenter.getpostman.com/view/20565799/Uzs6yNhe — API Cobrança Bancária Sicoob (Postman) — *acesso limitado*
2. https://developers.sicoob.com.br/portal/documentacao — Portal Developers Sicoob — *acesso limitado*
3. https://developers.sicoob.com.br/portal/apis — Portal APIs Sicoob — *timeout*
4. https://docs.softensistemas.com.br/books/integracao-banco-sicoob-via-api/page/endpoints-producao-exemplos-json — SoftenDocs: Endpoints Produção (Exemplos JSON) API V3
5. https://github.com/romeugodoi/sicoob-php-sdk — Enums `IdentificacaoEmissaoBoleto` e `IdentificacaoDistribuicaoBoleto`
6. Manual Operacional Sicoobnet Empresarial (PDF Sicoob) — Tipo Distribuição Cedente/Cooperativa
7. https://www.sicoob.com.br/documents/2336207/80517581/Emissao+Boleto+ATUALIZADO+%281%29.pdf — Manual Emissão Boleto
8. Tabelas de tarifas Sicoob (Credicom/Credinova) — postagem Correios
9. Código Provix: `apps/backend/src/isp/gateways/sicoob/sicoob.service.ts`
