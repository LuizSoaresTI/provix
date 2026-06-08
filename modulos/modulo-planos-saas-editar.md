# Correcao — Editar Plano SaaS (Super Admin)

## Problema

Link "Editar plano" em `/planos` apontava para `/planos/{id}` (404). Pagina de edicao inexistente.

## Solucao

- Link corrigido para `/planos/{id}/editar`
- Pagina de edicao criada com formulario completo
- Backend: campo `isActive` adicionado ao PATCH existente `/api/providers/plans/:id`

## Arquivos

**Frontend:**
- `apps/frontend/src/app/(admin)/planos/page.tsx`
- `apps/frontend/src/app/(admin)/planos/[id]/editar/page.tsx`

**Backend:**
- `apps/backend/src/providers/dto/update-plan.dto.ts`
- `apps/backend/src/providers/providers.service.ts`

## Endpoints (ja existentes)

```
GET   /api/providers/plans/:id
PATCH /api/providers/plans/:id
```

Body PATCH (camelCase): `name`, `priceMonthly`, `priceYearly`, `maxClients`, `maxUsers`, `isActive`
