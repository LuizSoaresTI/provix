# Correcao — Formulario Novo Cliente + Gateway no Contrato

## O que foi implementado

### Banco de dados
- Colunas `gateway` (ENUM efi/asaas/internal) e `payment_type` (ENUM boleto/carne) em `contracts`
- Script `apps/backend/scripts/migrate-contract-gateway.js`
- Schema base atualizado em `create-schema.js` para novos provedores

### Backend
- `GET /api/isp/gateways/configured` — lista gateways ativos do provedor
- `ContractsService.create()` — persiste `gateway` e `payment_type` no INSERT
- `UpdateContractDto` — aceita `gateway` e `paymentType`
- `contracts.service update()` — permite alterar gateway e tipo de pagamento

### Frontend
- `/clientes/novo` — valor preenche ao selecionar plano (comparacao String id)
- Campo Portador virou select com gateways configurados
- Aba Servico do contrato exibe Gateway e Tipo de Pagamento (abaixo de Valor)

## Arquivos criados
- `apps/backend/scripts/migrate-contract-gateway.js`

## Arquivos modificados
- `apps/backend/scripts/migrations/lib/create-schema.js`
- `apps/backend/src/isp/gateways/gateways.service.ts`
- `apps/backend/src/isp/gateways/gateways.controller.ts`
- `apps/backend/src/isp/contracts/contracts.service.ts`
- `apps/backend/src/isp/contracts/dto/create-contract.dto.ts`
- `apps/backend/src/isp/contracts/dto/update-contract.dto.ts`
- `apps/frontend/src/lib/api.ts`
- `apps/frontend/src/app/(admin)/clientes/novo/page.tsx`
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`

## Endpoints
- `GET /api/isp/gateways/configured`

## Deploy
- Migration executada em producao (45.169.83.155)
- `./deploy.sh all`

## Atualizacao — gateway ausente em contratos antigos

- `ContractsService.enrichGateway()` resolve gateway via ultima fatura ou gateway unico do provedor
- Persiste automaticamente no contrato ao abrir a ficha
- Cadastro auto-seleciona gateway quando o provedor tem apenas um configurado

- `payment_method` existente continua sendo preenchido junto com `payment_type`
- Contratos antigos sem gateway exibem `—` na aba Servico
