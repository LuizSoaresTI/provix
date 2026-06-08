# Modulo — Manual de Operacao do Provedor

**Data:** 08/06/2026  
**Status:** Concluido

## O que foi implementado

Pagina de Manual de Operacao no painel do provedor, acessivel por todos os usuarios autenticados (admin, operador, tecnico, financeiro).

- Rota: `/configuracoes/manual`
- Menu: **Configuracoes → Manual de Operacao**
- Conteudo em Markdown com `react-markdown` + `remark-gfm`
- Botao Imprimir
- Estilos reutilizam `.markdown-content` do globals.css

## Arquivos criados

- `apps/frontend/src/data/operation-manual.ts`
- `apps/frontend/src/app/(admin)/configuracoes/manual/page.tsx`

## Arquivos modificados

- `apps/frontend/src/components/layout/ProviderSidebar.tsx`

## Observacao

Super Admin usa sidebar propria e nao exibe este item; o manual do provedor e exclusivo do portal ISP.
