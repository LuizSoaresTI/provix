# Relatório: Correção — Modelo de Emissão Boleto Sicoob (Sedente)

## Data da alteração
17/06/2026

## Resumo

O banco Sicoob solicitou que os boletos deixem de ser emitidos/distribuídos pelo banco (envio pelos Correios) e passem a usar o modelo **cedente emite e distribui** (sedente), com entrega digital pelo próprio sistema Provix. A correção foi aplicada no payload da API Cobrança Bancária V3, alterando dois campos numéricos no método `buildBoletoBody()`.

## Motivação

| Modelo anterior | Modelo atual |
|-----------------|--------------|
| `identificacaoEmissaoBoleto: 1` — banco emite | `identificacaoEmissaoBoleto: 2` — cedente emite |
| `identificacaoDistribuicaoBoleto: 1` — banco distribui (Correios) | `identificacaoDistribuicaoBoleto: 2` — cedente distribui |

**Impacto financeiro:** elimina a tarifa de postagem pelos Correios por boleto (valor varia por cooperativa; ver `relatorio_emissao_boleto_sedente.md`).

**Impacto operacional:** o Provix já gera PDF (`gerarPdf: true`) e entrega ao cliente pela aba financeiro — compatível com o modelo sedente.

## O que foi alterado

### Arquivo modificado

| Arquivo | Alteração |
|---------|-----------|
| `apps/backend/src/isp/gateways/sicoob/sicoob.service.ts` | Método `buildBoletoBody()` — linhas 401-402 |

### Trecho antes

```typescript
identificacaoEmissaoBoleto: 1,
identificacaoDistribuicaoBoleto: 1,
```

### Trecho depois

```typescript
identificacaoEmissaoBoleto: 2,
identificacaoDistribuicaoBoleto: 2,
```

### O que NÃO foi alterado

- Demais campos do payload (`gerarPdf`, `codigoCadastrarPIX`, multa, juros, pagador, etc.)
- Frontend
- Banco de dados / migrations
- Webhooks PIX e boleto
- `carne.service.ts` (herda automaticamente via `generateBoleto()`)

## Endpoint afetado

- **API Sicoob:** `POST https://api.sicoob.com.br/cobranca-bancaria/v3/boletos`
- **Método Provix:** `SicoobService.generateBoleto()`

## Deploy

| Item | Resultado |
|------|-----------|
| Comando | `cd /var/www/provix && ./deploy.sh` |
| Data | 17/06/2026 |
| Backend | Build OK — PM2 `provix-backend` online |
| Frontend | Build OK — PM2 `provix-frontend` online |
| Verificação | HTTP 200 em `/login` |
| Exit code | 0 |

## Escopo da correção

| Cenário | Afetado? |
|---------|----------|
| Novos boletos gerados após o deploy | Sim — modelo sedente |
| Boletos já emitidos antes da correção | Não — mantêm modelo original |
| PIX avulso Sicoob | Não |
| Carnê automático | Sim — usa o mesmo `generateBoleto()` |
| Cancelamento / baixa de título | Não |

## Validação recomendada

1. Gerar um boleto Sicoob em produção (provedor com gateway ativo).
2. Confirmar com a cooperativa que o título foi registrado sem tarifa de postagem Correios.
3. Verificar PDF, linha digitável e QR Code PIX híbrido na fatura.
4. Confirmar baixa automática via webhook após pagamento (fluxo existente).

## Referências

| Documento | Conteúdo |
|-----------|----------|
| `relatorios/relatorio_emissao_boleto_sedente.md` | Pesquisa API Sicoob — campos e valores |
| `relatorios/relatorio_api_sicoob_atual.md` | Varredura da integração antes da correção |
| `modulos/correcao-sicoob-modelo-emissao-sedente.md` | Registro oficial da correção no projeto |

## Observações

- Não foi criada coluna em `gateway_configs` — valores fixos no código.
- Sandbox Sicoob não processa `POST /boletos`; teste real do modelo sedente depende de ambiente de produção ou homologação da cooperativa.
- Confirmar com o gerente Sicoob se o contrato de cobrança está habilitado para emissão/distribuição pelo cedente (valor `2`).
