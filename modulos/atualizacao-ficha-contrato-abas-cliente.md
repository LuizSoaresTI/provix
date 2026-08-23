# Ficha do contrato — abas da ficha do cliente

**Data:** 22/08/2026  
**Ambito:** frontend (ficha).

## Descricao

A tela `/clientes/[id]/contratos/[contractId]` passa a exibir as mesmas abas da ficha do cliente (Dados, Contratos, Equipamentos, Titulos, Extrato, Ocorrencias, Documentos, Anotacoes, Historico), com **Contratos** ativa. Abaixo continuam as abas do contrato (Servico, Equipamentos, Informacoes Tecnicas).

Clicar numa aba do cliente navega para `/clientes/[id]?tab=...` (Dados sem query). A ficha do cliente passa a respeitar `?tab=`.

Header da ficha do contrato permanece: avatar do plano, titulo do plano, nome do cliente, badges e acoes.

## Arquivos

**Criados:**
- `apps/frontend/src/lib/client-ficha-tabs.ts`
- `modulos/atualizacao-ficha-contrato-abas-cliente.md`

**Modificados:**
- `apps/frontend/src/app/(admin)/clientes/[id]/contratos/[contractId]/page.tsx`
- `apps/frontend/src/app/(admin)/clientes/[id]/page.tsx`
- `apps/frontend/src/components/layout/ChangelogModal.tsx`
- `apps/frontend/src/data/operation-manual.ts`
