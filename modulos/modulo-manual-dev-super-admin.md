# Modulo — Manual do Desenvolvedor no Super Admin

**Data:** 08/06/2026  
**Status:** Concluido

## O que foi implementado

Pagina de leitura do Manual do Desenvolvedor no painel Super Admin, acessivel apenas para `super_admin`.

- Rota: `/super-admin/configuracoes/manual`
- Conteudo em Markdown renderizado com `react-markdown` + `remark-gfm`
- Botao Imprimir
- Link **Manual Dev** na sidebar do Super Admin

## Arquivos criados

- `apps/frontend/src/data/developer-manual.ts`
- `apps/frontend/src/app/(admin)/super-admin/configuracoes/manual/page.tsx`

## Arquivos modificados

- `apps/frontend/src/components/layout/SuperAdminSidebar.tsx`
- `apps/frontend/src/app/globals.css` (estilos `.markdown-content`)
- `apps/frontend/package.json` (`react-markdown`, `remark-gfm`)

## Seguranca

- Pagina redireciona para `/dashboard` se o usuario nao for `super_admin`
- Sidebar do Super Admin so aparece para super_admin no layout admin
