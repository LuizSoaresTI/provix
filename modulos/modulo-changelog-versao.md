# Modulo — Botao Changelog de Versao

## O que foi implementado

Botao de changelog no cabecalho (TopBar), ao lado do botao de tema, visivel para provedor e Super Admin. Ao clicar, abre modal com versao atual e lista de funcionalidades.

## Arquivos criados

- `apps/frontend/src/components/layout/ChangelogModal.tsx` — componente `ChangelogButton` + dados `CHANGELOG`

## Arquivos modificados

- `apps/frontend/src/components/layout/TopBar.tsx` — import e render de `<ChangelogButton />` antes do tema

## Como atualizar o changelog

Editar o array `CHANGELOG` em `ChangelogModal.tsx`, adicionando a versao mais recente no topo:

```typescript
const CHANGELOG = [
  { version: '1.1.0', date: '01/07/2026', features: ['...'] },
  { version: '1.0.0-beta', date: '08/06/2026', features: ['...'] },
];
```

## Validacao

1. Login como usuario do provedor — botao com badge "beta" ao lado da lua
2. Login como Super Admin — mesmo botao no TopBar
3. Clique abre modal com v1.0.0-beta e 27 funcionalidades
4. Clique fora ou no X fecha o modal
