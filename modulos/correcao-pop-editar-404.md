# Correcao — 404 ao editar POP

## Problema

A URL `/rede/pops/:id/editar` retornava 404. O botao **Editar** na listagem de POPs apontava para uma rota que nao existia no frontend.

## Causa

Existiam apenas as paginas `/rede/pops` (listagem) e `/rede/pops/novo` (cadastro). A pagina de edicao nunca foi criada.

## Correcao

Criada a pagina `apps/frontend/src/app/(admin)/rede/pops/[id]/editar/page.tsx`:

- Carrega dados via `GET /isp/pops/:id`
- Salva via `PATCH /isp/pops/:id`
- Campos: nome, descricao, endereco, cidade (mesmo padrao do cadastro)

## Arquivos

| Arquivo | Acao |
|---------|------|
| `apps/frontend/src/app/(admin)/rede/pops/[id]/editar/page.tsx` | Criado |

## Deploy

```bash
./deploy.sh frontend
```

Na VPS-APP (187.77.237.188).
