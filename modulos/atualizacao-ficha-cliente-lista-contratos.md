# Ficha do cliente — lista de contratos (endereco, badge, copiar resumo)

**Data:** 22/08/2026  
**Ambito:** backend + frontend.

## Descricao

Na aba Contratos da ficha do cliente (`/clientes/[id]`), cada linha passa a mostrar o endereco de instalacao resolvido, o badge **Nao cobra / Nao suspende** quando `skip_auto_billing` estiver ativo, e um botao para copiar um resumo (nome, login, senha, plano, endereco) para atendimento.

## O que foi implementado

### Backend

- `findByClient` agora faz o mesmo join de `clients.address_*` usado em `findOne` e aplica `attachResolvedInstallation` em cada linha.
- `findOne` nao foi alterado.

### Frontend

- Endereco abaixo do nome do plano (`formatContractInstallAddress`)
- Badge igual ao da ficha do contrato
- Botao Copiar resumo / Copiado com `e.stopPropagation()` (nao abre o contrato)
- Senha PPPoE so no texto copiado, nao visivel na tabela

## Arquivos

- `apps/backend/src/isp/contracts/contracts.service.ts`
- `apps/frontend/src/app/(admin)/clientes/[id]/page.tsx`
- `modulos/atualizacao-ficha-cliente-lista-contratos.md`
