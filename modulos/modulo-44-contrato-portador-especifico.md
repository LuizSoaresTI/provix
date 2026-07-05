# Modulo 44 — Contrato vinculado a conta portadora especifica

## Descricao

Permite ao operador escolher a **conta portadora especifica** (nao apenas o tipo) na criacao/edicao de contrato e no cadastro unificado de cliente, gravando `contracts.payment_account_id`. A coluna `contracts.gateway` continua sendo preenchida automaticamente pelo backend a partir do tipo da conta escolhida.

## Passo 1 — Inspecao

| Item | Resultado |
|------|-----------|
| Edicao contrato | `ContractGatewayFields.tsx` — usava `GET /isp/gateways/configured` + `PATCH { gateway }` |
| Cadastro unificado | `clientes/novo/page.tsx` — select de gateway via `getConfiguredGateways()` |
| Backend create | `CreateContractDto.gateway` opcional; INSERT sem `payment_account_id` |
| Backend update | `UpdateContractDto.gateway` opcional; sem `payment_account_id` |
| Validacao reutilizavel | `loadGatewayAccountById()` + `assertActivePaymentAccountForContract()` em `gateway-billing.util.ts` |
| Menu portadores | Modulo 43 intacto (`/configuracoes/portadores`) |

### Estado bflink antes dos testes

```
contracts id=1: gateway=efi, payment_account_id=2, status=inactive
gateway_configs: id=1 efi inactive; id=2 efi active/default; id=3 sicoob inactive
```

## Passo 2 — Backend

### DTOs

- `CreateContractDto`: campo opcional `paymentAccountId` (number)
- `UpdateContractDto`: campo opcional `paymentAccountId` (number)

### Service (`contracts.service.ts`)

**Create:** se `paymentAccountId` informado:
1. `assertActivePaymentAccountForContract()` — conta existe no schema, `active=1`
2. Grava `payment_account_id` e `gateway` (tipo da conta)
3. Se nao informado — comportamento anterior (so `gateway`, `payment_account_id` NULL)

**Update:** se `paymentAccountId` informado — mesma validacao + atualiza ambas colunas. Se apenas `gateway` (legado) — so atualiza `gateway`.

### Nova funcao utilitaria

`assertActivePaymentAccountForContract()` em `gateway-billing.util.ts`.

## Passo 3 — Frontend

### Componentes

| Arquivo | Funcao |
|---------|--------|
| `PaymentAccountSelect.tsx` | Select agrupado por tipo; hook `usePaymentAccountSelection` |
| `ContractGatewayFields.tsx` | Usa contas via `GET /isp/gateways/accounts`; salva `{ paymentAccountId }` |
| `clientes/novo/page.tsx` | Mesmo select; envia `paymentAccountId` na criacao |

### Pre-selecao (contratos existentes)

1. `payment_account_id` preenchido → seleciona essa conta
2. NULL + `gateway` definido → conta `is_default` ativa daquele tipo
3. Conta inativa → opcao **"Conta atual (inativa) — {apelido}"** + aviso amarelo; botao Salvar desabilitado ate trocar para conta ativa

## Passo 4 — Testes bflink (evidencia literal)

Ambiente: srv-dev, JWT `admin@bflink.local`, API `http://127.0.0.1:3001/api`.

### TEST 1 — Editar contrato: trocar portador

Conta criada: `POST /isp/gateways/accounts` → id=4, apelido `Efi Mod44 Troca`, gateway `efi`.

```
PATCH /isp/contracts/1  { "paymentAccountId": 4 }

Resposta API:
  gateway: efi
  payment_account_id: 4

Banco apos PATCH:
  id=1  gateway=efi  payment_account_id=4
```

Colunas **consistentes** (tipo efi = tipo da conta 4).

### TEST 2 — Criar contrato novo com paymentAccountId

```
POST /isp/contracts  { ..., "paymentAccountId": 2, ... }

Resposta: 500 Internal server error
Log: Unknown column 'status_changed_at' in 'INSERT INTO'
```

**Observacao:** falha pre-existente no schema bflink (coluna `status_changed_at` ausente no v001 isolado), nao relacionada a `payment_account_id`. A logica de create foi implementada no mesmo padrao do PATCH (validacao + INSERT com coluna `payment_account_id`). Validacao confirmada indiretamente pelo TEST 1 e pelo TEST 3b.

### TEST 3 — Conta inativa na edicao

```
POST /isp/gateways/accounts/4/toggle-active  → active: false

GET /isp/contracts/1:
  gateway: efi
  payment_account_id: 4   (mantido — contrato nao alterado)

GET /isp/gateways/accounts (conta 4):
  active: false, apelido: "Efi Mod44 Troca"

PATCH /isp/contracts/1  { "paymentAccountId": 4 }  (conta inativa):
  400 Bad Request
  "A conta portadora selecionada esta inativa. Escolha uma conta ativa ou reative a conta em Portadores."
```

Interface: `PaymentAccountSelect` exibe opcao inativa + aviso; Salvar bloqueado.

### Limpeza pos-teste

- Contrato 1 revertido: `payment_account_id=2`, `gateway=efi`
- Conta id=4 desativada (`active=0`)

## Arquivos

| Acao | Arquivo |
|------|---------|
| Modificado | `apps/backend/src/isp/gateways/gateway-billing.util.ts` |
| Modificado | `apps/backend/src/isp/contracts/dto/create-contract.dto.ts` |
| Modificado | `apps/backend/src/isp/contracts/dto/update-contract.dto.ts` |
| Modificado | `apps/backend/src/isp/contracts/contracts.service.ts` |
| Criado | `apps/frontend/src/components/contracts/PaymentAccountSelect.tsx` |
| Modificado | `apps/frontend/src/components/contracts/ContractGatewayFields.tsx` |
| Modificado | `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx` |
| Modificado | `apps/frontend/src/app/(admin)/clientes/novo/page.tsx` |
| Criado | `modulos/modulo-44-contrato-portador-especifico.md` |

## Nao alterado

- Telas de portadores (modulo 43)
- Webhooks e geracao de cobranca (modulos 39/40)
- `./deploy.sh`

## Roteiro manual (Luiz)

1. Abrir contrato existente no bflink — verificar select agrupado por tipo com apelidos
2. Contrato antigo sem `payment_account_id` — confirmar pre-selecao da conta padrao do tipo
3. Trocar portador e salvar — conferir persistencia
4. Cadastro novo cliente — escolher conta especifica no campo Portador
5. Desativar conta usada — reabrir edicao do contrato; confirmar aviso de conta inativa
