# Correcao — Busca na tela /suporte (Modulo 79)

## Problema

1. A correcao anterior listava clientes ao buscar slug do provedor — confundia cadastro interno com suporte.
2. O botao "Abrir portal" abria a **Central do Cliente** (`/{slug}/central/login`), mas a NOC precisa do **painel administrativo do provedor** (`/dashboard` com contexto do ISP).

## Correcao aplicada

### Backend

- `GET /api/super-admin/support/clients/search?q=` retorna `{ providers[], clients[] }`.
- Novo `POST /api/super-admin/support/provider-access/generate` — gera JWT de sessao admin (2h) com `nocSupport: true`, `providerSlug` e permissoes de admin.
- Auditoria em `activity_logs` do provedor (`application: provix-suporte-noc-painel`).

### Frontend

- Secao **Painel administrativo do provedor** — modal com motivo → entra no `/dashboard` com sidebar do provedor.
- Banner amarelo no painel: "Encerrar e voltar ao Super Admin".
- Sessao Super Admin salva em `sessionStorage` para restauracao.
- Secao **Portal do cliente** — impersonation inalterada (link `/{slug}/central/suporte-acesso`).

## Arquivos modificados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/backend/src/super-admin/noc-support/noc-support.service.ts` | `generateProviderAccess()` |
| `apps/backend/src/super-admin/noc-support/noc-support.controller.ts` | Rota `provider-access/generate` |
| `apps/backend/src/super-admin/noc-support/dto/generate-provider-access.dto.ts` | DTO |
| `apps/backend/src/auth/jwt.strategy.ts` | Campos `nocSupport`, `nocUserName`, `name` |
| `apps/frontend/src/lib/noc-support-api.ts` | `generateNocProviderAccess()` |
| `apps/frontend/src/lib/noc-provider-support.ts` | Salvar/restaurar sessao Super Admin |
| `apps/frontend/src/components/layout/NocProviderSupportBanner.tsx` | Banner sessao NOC no painel |
| `apps/frontend/src/app/(admin)/layout.tsx` | Banner no layout admin |
| `apps/frontend/src/app/(admin)/suporte/page.tsx` | UI painel vs portal cliente |
| `apps/frontend/src/hooks/useAuth.ts` | Logout restaura Super Admin se em sessao NOC |

## Uso

1. Buscar `hi-digital` → **Acessar painel** → informar motivo → painel administrativo do provedor.
2. Buscar CPF/nome do cliente → **Gerar acesso** → portal do cliente (impersonation).
