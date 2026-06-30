# Modulo 68 — Tabela de precos por faixas de clientes ativos (SaaS)

**Data:** 29/06/2026  
**Status:** Implementado

---

## Descricao

Substituicao operacional do modelo de planos nomeados (`saas_plans`) por faixas de preco baseadas na quantidade de clientes com **contrato ativo** (`contracts.status = 'active'`). A tabela `saas_plans` foi **mantida intacta** (sem DROP, sem alteracao de dados).

---

## O que foi implementado

### Banco de dados (provix_core)

- Migration **v033** — `apps/backend/scripts/migrations/v033_saas_pricing_tiers.js`
- Tabela `saas_pricing_tiers` (INT UNSIGNED AUTO_INCREMENT)
- Seed das 11 faixas: 0-99 (R$100) ate 501-600 (R$600) + faixa 600+ (negociado, price NULL)

### Backend

| Arquivo | Funcao |
|---------|--------|
| `src/saas/pricing-tiers/saas-pricing-tier.entity.ts` | Entity TypeORM |
| `src/saas/pricing-tiers/saas-pricing-tiers.service.ts` | list, create, update, calculateTierForClientCount, getActiveClientCount, getBillingSuggestion |
| `src/saas/pricing-tiers/saas-pricing-tiers.controller.ts` | CRUD faixas |
| `src/saas/pricing-tiers/saas-providers-billing.controller.ts` | Sugestao de cobranca |
| `src/saas/pricing-tiers/saas-pricing-tiers.module.ts` | Modulo NestJS |
| `src/app.module.ts` | Import do modulo |

### Endpoints (super_admin)

| Metodo | Rota | Descricao |
|--------|------|-----------|
| GET | `/api/saas/pricing-tiers` | Lista faixas |
| GET | `/api/saas/pricing-tiers/:id` | Detalhe da faixa |
| PATCH | `/api/saas/pricing-tiers/:id` | Atualiza label, price, is_active, min/max |
| POST | `/api/saas/pricing-tiers` | Nova faixa acima do teto |
| GET | `/api/saas/providers/:id/billing-suggestion` | `{ activeClients, tierLabel, price, negotiated }` |

### Frontend

| Rota | Alteracao |
|------|-----------|
| `/planos` | Tabela de faixas + modal editar preco + toggle ativo |
| `/planos/novo` | Formulario para nova faixa (acima do teto) |
| `/planos/[id]/editar` | Edicao completa da faixa (id INT) |
| `/faturamento/gerar` | Usa billing-suggestion em vez de `saasPlan.price_monthly` |

### Nao alterado (fora do escopo)

- `saas_plans` e CRUD legado em `providers.service.ts`
- `ProviderForm.tsx` (onboarding ainda permite `saasPlanId`)
- Telas de provedores que exibem plano antigo
- Nenhum bloqueio de `max_clients` existia no backend — nada a desativar

---

## Definicao de contrato ativo

Reaproveitada de `contract.entity.ts`:

```typescript
export type ContractStatus = 'inactive' | 'active' | 'suspended' | 'cancelled';
```

Contagem: `COUNT(DISTINCT client_id) FROM contracts WHERE status = 'active'`.

---

## Como aplicar a migration

```bash
cd /var/www/provix/apps/backend
node scripts/migrations/v033_saas_pricing_tiers.js
```

---

## Testes realizados (servidor dev 170.233.123.26)

```bash
GET /api/saas/pricing-tiers → 11 faixas retornadas
GET /api/saas/providers/{bflink-id}/billing-suggestion
→ {"activeClients":1,"tierLabel":"0-99","price":100,"negotiated":false}
```

Deploy: `./deploy.sh all` — backend e frontend OK.
