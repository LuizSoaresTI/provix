# Modulo — Troca de Plano

**Data:** 08/06/2026  
**Status:** Concluido

---

## Objetivo

Permitir que o operador troque o plano de um contrato ativo com:

1. Cancelamento opcional das faturas pendentes do plano anterior
2. Geracao de novas faturas com proporcional do novo plano (mesma logica do carne)
3. Atualizacao automatica do profile PPPoE no Mikrotik

---

## Fluxo

1. Operador clica **Trocar Plano** na aba Servico do contrato (somente `status = active`)
2. Modal: seleciona novo plano e clica **Ver Preview**
3. Preview exibe faturas pendentes e simulacao das novas parcelas
4. Operador escolhe:
   - **Cancelar faturas e gerar novas** — cancela `pending`/`overdue`, gera N faturas com proporcional
   - **Manter faturas e trocar plano** — apenas altera plano e Mikrotik
   - **Confirmar Troca** — quando nao ha faturas pendentes
5. Registro em `activity_logs` e tela de sucesso

---

## Backend

### `ContractsService`

| Metodo | Descricao |
|--------|-----------|
| `getChangePlanPreview()` | Preview de faturas atuais e novas |
| `changePlan()` | Executa troca, faturas e Mikrotik |

- Usa `CarneService.calculateProportional()` para 1a parcela
- Usa `applyMikrotik()` + `changePppoeProfile()` + `terminateSession()`
- Gera PIX via `InternalBillingService` quando `gateway = internal`
- Atualiza `service_plan_id` e `price` no contrato
- Filtro de plano: `is_active = 1` (nao `active`)

### Endpoints

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/isp/contracts/:contractId/change-plan/preview?new_plan_id=` | Preview |
| POST | `/api/isp/contracts/:contractId/change-plan` | Confirmar troca |

Body POST:
```json
{
  "new_plan_id": 2,
  "cancel_pending_invoices": true
}
```

---

## Frontend

| Arquivo | Funcao |
|---------|--------|
| `ChangePlanModal.tsx` | Modal em 3 passos: selecionar, preview, sucesso |
| `clientes/.../contratos/[contractId]/page.tsx` | Botao Trocar Plano na aba Servico |
| `api.ts` | `getChangePlanPreview`, `changePlan` |

---

## Arquivos criados

- `apps/frontend/src/components/contracts/ChangePlanModal.tsx`
- `modulos/modulo-troca-plano.md`

## Arquivos modificados

- `apps/backend/src/isp/contracts/contracts.service.ts`
- `apps/backend/src/isp/contracts/contracts.controller.ts`
- `apps/frontend/src/lib/api.ts`
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`

---

## Validacao

1. Contrato ativo com faturas pendentes — preview correto
2. Cancelar faturas — antigas com `status = cancelled`, novas `pending`
3. Proporcional na 1a parcela conforme regras do carne
4. Profile PPPoE atualizado no Mikrotik (contrato com NAS)
5. Historico do cliente registrado na aba Historico

---

## Observacoes

- Somente contratos **ativos** podem trocar plano
- `providerSlug` vem do JWT via `@ProviderSlug()`
- Se Mikrotik offline, troca de plano no sistema nao e bloqueada — aviso em `mikrotik_warning`
