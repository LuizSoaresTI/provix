# Modulo 64 — Importacao de boletos Efi/Gerencianet (Frontend)

## Descricao

Interface em duas etapas para importar boletos historicos do Relatorio Expresso (XLS) da Efi: previa com matching de cliente/contrato e confirmacao seletiva.

Depende do backend **modulo 63** (`modulo-63-importacao-boletos-efi-backend.md`).

---

## O que foi implementado

### Tela `/financeiro/importar-efi`

1. Area de upload XLS (drag-and-drop ou selecionar arquivo)
2. Chamada automatica a `POST /isp/invoices/import-efi/preview` com spinner
3. Tabela com todas as linhas: nome, cliente, contrato, status, valor, vencimento, avisos
4. Checkbox "Importar esta linha" — desmarcado quando cliente ausente ou status `revisar`; habilitado apos correcoes manuais
5. Linhas com problema em destaque laranja
6. Seletor de contrato quando o cliente tem mais de um (`GET /isp/contracts/client/:id`)
7. Seletor de status quando Efi retorna `revisar`
8. Botao **Confirmar Importacao (N)** — `POST /isp/invoices/import-efi/commit`
9. Resultado final: importadas, puladas (duplicidade), erros

### Acesso

- Botao **Importar Boletos Efi** na tela `/financeiro` (Titulos)
- Visivel apenas para `admin` e `financial` (mesma regra do backend)
- Usuarios sem permissao sao redirecionados para `/financeiro`

---

## Arquivos criados

| Arquivo |
|---------|
| `apps/frontend/src/app/(admin)/financeiro/importar-efi/page.tsx` |
| `modulos/modulo-64-importacao-boletos-efi-frontend.md` |

## Arquivos modificados

| Arquivo | Alteracao |
|---------|-----------|
| `apps/frontend/src/lib/invoices-api.ts` | Tipos + `previewEfiImport` + `commitEfiImport` |
| `apps/frontend/src/app/(admin)/financeiro/page.tsx` | Botao Importar Boletos Efi |

---

## Endpoints utilizados

| Metodo | Rota |
|--------|------|
| POST | `/isp/invoices/import-efi/preview` |
| POST | `/isp/invoices/import-efi/commit` |
| GET | `/isp/contracts/client/:clientId` |

---

## Testes (bflink — 26/06/2026)

Arquivo XLS de teste (modulo 63): 3 linhas — cliente encontrado, cliente inexistente, status desconhecido.

| Cenario | Comportamento na UI |
|---------|---------------------|
| Cliente encontrado (CPF 075.252.974-95) | Nome + ID cliente, contrato sugerido, checkbox habilitado |
| Cliente nao encontrado | Destaque laranja, "Cliente nao encontrado", checkbox desabilitado |
| Status STATUS_DESCONHECIDO_XYZ | Aviso "Revisar", seletor de status manual |

Commit de teste com linha valida marcada (`imported_count: 1`, invoice id 30); segunda execucao nao duplica (`skipped_count: 1`, motivo "Cobranca Efi ja importada"). Invoice `TEST-EFI-IMPORT-63-001` removida apos validacao.

Credenciais de teste UI: `admin@bflink.local` / `Admin@2026` (provedor bflink).

---

## Deploy

```bash
./deploy.sh frontend
```

VPS-APP `187.77.237.188`.

**Modulo 64 — frontend concluido.** Prompt 2 de 2 (este modulo) finalizado.
