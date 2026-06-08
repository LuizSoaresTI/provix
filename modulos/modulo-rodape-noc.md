# Rodape NOC e versao dinamica

**Data:** 07/06/2026

## O que foi implementado

- Componente `Footer` com logo NOC, nome Provix, versao do `.env` e ano atual
- Variavel `NEXT_PUBLIC_APP_VERSION=1.0.0-beta` em `.env.local`
- Logo em `apps/frontend/public/logo-noc.svg`
- Rodape no layout autenticado `(admin)/layout.tsx`
- Rodape na tela de login via `login/layout.tsx`
- Variaveis CSS `--color-border-tertiary` e `--color-text-tertiary` para tema claro/escuro

## Arquivos criados

- `apps/frontend/src/components/layout/Footer.tsx`
- `apps/frontend/src/app/login/layout.tsx`
- `apps/frontend/public/logo-noc.svg`

## Arquivos modificados

- `apps/frontend/src/app/(admin)/layout.tsx`
- `apps/frontend/src/components/auth/LoginForm.tsx`
- `apps/frontend/src/app/globals.css`
- `apps/frontend/.env.local`

## Deploy

```bash
cd /var/www/provix && ./deploy.sh frontend
```

Para alterar a versao exibida, editar `NEXT_PUBLIC_APP_VERSION` no `.env.local` do frontend e redeployar.
