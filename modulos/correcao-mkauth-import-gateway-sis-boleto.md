# Correcao — MK-Auth import gateway via sis_boleto

**Data:** 25/06/2026  
**Tipo:** Correcao de mapeamento (modulo 66/67)

## Descricao

Faturas importadas do MK-Auth nao liam `sis_boleto.sql` (configuracao de gateway) e gravavam `invoices.gateway` como NULL. A especificacao original omitiu essa tabela.

## Causa raiz

- `mapper.js` / `import-service.js` **nunca definiram** `gateway` nem `gateway_charge_id` no INSERT de `invoices`.
- Nao havia valor hardcoded `sicoob` no codigo de importacao — o campo ficava NULL no banco.
- `sis_boleto.sql` nao era parseado.

## O que foi implementado

| Arquivo | Alteracao |
|---------|-----------|
| `gateway-resolver.js` | Novo — resolve gateway Provix a partir de `sis_boleto` + `numconta` em `sis_lanc` |
| `parser.js` | Leitura de `sis_boleto.sql` |
| `mapper.js` | `gateway`, `gateway_charge_id` por fatura; previa com `provider_gateway` |
| `import-service.js` | INSERT com `gateway` e `gateway_charge_id`; API sanitizada |
| `fix-imported-gateway.js` | Corrige faturas ja importadas via UPDATE casado com `sis_lanc` |
| `test-fixtures/sis_boleto.sql` | Fixture Efi |
| Frontend mkauth-import | Exibe gateway resolvido na previa |

## Mapeamento gateway

- `sis_boleto.gateway=gnet` / `cliente_id_gnet` / `token_gnet` → `efi`
- Conta dominante via `sis_lanc.numconta` (maior volume)
- `gateway_charge_id` = `chave_gnet` (prioridade), depois `chave_gnet2`, `gwt_numero`, `nossonum` — **nao** `codigo_barras`/`linhadig`

## Endpoints

Nenhum novo — mesma API Super Admin `/super-admin/mkauth-import`.

## Observacoes

- `codigo_barras`/`linhadig` sao dados de boleto impresso, nao ID de cobranca Efi para webhook.
- Galax/Iugu/PagSeguro sem equivalente Provix → gateway NULL + informacao na previa.
