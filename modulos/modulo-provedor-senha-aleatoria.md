# Credenciais aleatorias no cadastro de provedor

**Status:** Concluido  
**Data:** 06/06/2026

---

## O que foi implementado

- Senha aleatoria de 12 caracteres gerada no backend ao cadastrar provedor
- Senha repassada ao script de migration via `PROVIX_ADMIN_PASSWORD`
- API `POST /api/providers` retorna `adminAccess` com login, e-mail e senha (exibida uma unica vez)
- Tela `/provedores/novo` exibe painel com credenciais e botoes de copiar apos cadastro

---

## Arquivos criados

- `apps/backend/src/common/generate-password.ts`
- `apps/frontend/src/components/providers/ProviderAdminCredentials.tsx`

## Arquivos modificados

- `apps/backend/scripts/migrations/lib/create-schema.js`
- `apps/backend/src/database/schema.service.ts`
- `apps/backend/src/providers/providers.service.ts`
- `apps/frontend/src/lib/providers-api.ts`
- `apps/frontend/src/app/(admin)/provedores/novo/page.tsx`

---

## Comportamento

| Campo | Valor |
|-------|-------|
| Login | `admin.{slug}` |
| E-mail | `admin@{slug}.local` |
| Senha | 12 caracteres aleatorios (A-Z, a-z, 2-9, @#$) |

A senha nao e persistida em texto claro — apenas o hash bcrypt fica no banco.

---

## Endpoint

`POST /api/providers` — resposta estendida:

```json
{
  "provider": { "...": "..." },
  "adminAccess": {
    "login": "admin.novoisp",
    "email": "admin@novoisp.local",
    "password": "xY7@kP2mNqR4"
  }
}
```
