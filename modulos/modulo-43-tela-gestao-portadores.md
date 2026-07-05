# Modulo 43 — Tela de gestao de portadores (frontend)

## Descricao

Tela nova e **aditiva** para o operador do provider gerenciar multiplas contas portadoras (`gateway_configs`) via API dos modulos 38, 40 e 41. A pagina legada **Gateway de Pagamento** (`/configuracoes/gateway`) permanece intacta.

## Passo 1 — Inspecao

| Item | Resultado |
|------|-----------|
| Pagina legada | `apps/frontend/src/app/(admin)/configuracoes/gateway/page.tsx` + `GatewayConfigModal.tsx` |
| HTTP client | `axios` via `@/lib/api` (JWT interceptor, redirect 401) |
| Erros | `error.response?.data?.message` (string ou array) — padrao replicado em `extractApiError()` |
| Tabela visual | `provix-table` / `provix-table-wrap` (ex.: `configuracoes/api-keys/page.tsx`) |
| Tema | dark mode, primaria `#DC2626`, cards `#111111`, badges Tailwind |
| Menu | Submenu **Configuracoes** — item novo abaixo de Gateway de Pagamento |

### Contrato API (backend modulos 38/40/41)

**GET `/isp/gateways/accounts`** — array:
```json
{ "id": 2, "gateway": "efi", "apelido": "...", "sandbox": true, "active": true, "is_default": false, "created_at": "...", "updated_at": "..." }
```

**GET `/isp/gateways/accounts/:id`** — detalhe + `webhook_urls` quando aplicavel:
```json
{
  "id": 3,
  "gateway": "sicoob",
  "apelido": "...",
  "sandbox": true,
  "active": false,
  "is_default": true,
  "client_id": "...",
  "cert_configured": true,
  "webhook_urls": {
    "pix": "https://app.provixisp.com.br/api/webhooks/sicoob/pix/bflink/3",
    "boleto": "https://app.provixisp.com.br/api/webhooks/sicoob/boleto/bflink/3"
  }
}
```

**POST `/isp/gateways/accounts`** — multipart (`cert` opcional/obrigatorio por tipo), retorna detalhe.

**PUT `/isp/gateways/accounts/:id`** — multipart ou JSON; secret/senha vazio mantem valor.

**POST `.../set-default`** — retorna detalhe atualizado.

**POST `.../toggle-active`** — retorna detalhe; pode incluir `warning` ao desativar conta padrao com vinculos.

## Passo 2 — Implementacao

### Rota nova

`/configuracoes/portadores` — `apps/frontend/src/app/(admin)/configuracoes/portadores/page.tsx`

### Funcionalidades

1. Listagem agrupada por tipo (Efi, Asaas, Sicoob, Interno): apelido, sandbox/producao, ativo/inativo, badge **Padrao**
2. **Nova conta** — menu por tipo; modal com campos condicionais e upload `.p12`/`.pfx`
3. **Editar** — GET detalhe, PUT ao salvar; segredos vazios = mantem atual (texto de ajuda no formulario)
4. **Definir como padrao** — confirmacao explicando impacto em novos contratos
5. **Ativar/Desativar** — confirmacao com aviso extra se conta padrao; apos resposta, exibe `warning` da API se presente
6. **Webhook URLs** — secao no modal de edicao com botao copiar e texto orientando cadastro no painel do gateway
7. Erros do backend (ex.: trava multi-conta ativa modulo 39) exibidos literalmente via `extractApiError`

### Arquivos

| Acao | Arquivo |
|------|---------|
| Criado | `apps/frontend/src/lib/gateway-accounts.ts` |
| Criado | `apps/frontend/src/components/gateways/GatewayAccountModal.tsx` |
| Criado | `apps/frontend/src/app/(admin)/configuracoes/portadores/page.tsx` |
| Modificado | `apps/frontend/src/components/layout/ProviderSidebar.tsx` |
| Criado | `modulos/modulo-43-tela-gestao-portadores.md` |

### Nao alterado

- `configuracoes/gateway/page.tsx` e `GatewayConfigModal.tsx`
- Backend
- `./deploy.sh`

## Passo 3 — Validacao tecnica

```bash
cd /var/www/provix/apps/frontend && rm -rf .next && npm run build
```

**Resultado:** build concluido com sucesso (exit 0).

**Lint:** nao configurado no `package.json` do frontend (apenas scripts `dev`, `build`, `start`).

## Passo 4 — Roteiro de teste manual (Luiz)

Ambiente: srv-dev, login provider **bflink** (`admin@bflink.local`), frontend em `http://170.233.123.26` ou dominio dev.

1. **Menu** — Configuracoes > **Contas Portadoras** (item novo). Confirmar que **Gateway de Pagamento** ainda abre a tela antiga.
2. **Listagem** — Ver contas existentes agrupadas (ex.: Efi id=1 inativa, Efi id=2 ativa/padrao). Badges Sandbox/Producao, Ativa/Inativa e **Padrao** corretos.
3. **Criar conta teste Efi** — Nova conta > Gerencianet Efi; apelido `Efi Teste UI`; sandbox ligado; client_id/secret fake; salvar. Conta aparece na secao Efi.
4. **Editar** — Menu (...) > Editar; alterar apelido; deixar Client Secret vazio; salvar. Apelido muda; conta continua funcional (secret mantido).
5. **Definir padrao** — Em conta Efi ativa nao-padrao, (...) > Definir como padrao; confirmar. Badge **Padrao** migra; conta anterior perde padrao.
6. **Desativar** — (...) > Desativar conta nao-padrao; confirmar. Status muda para Inativa.
7. **Reativar** — (...) > Ativar; confirmar. Status volta para Ativa.
8. **Sicoob (opcional)** — Criar conta sandbox com .pfx de teste; ao editar, verificar URLs de webhook com botao copiar.
9. **Trava multi-conta (se aplicavel)** — Com duas contas Efi ativas, tentar operacao que dispare erro do backend; mensagem deve aparecer integralmente na tela/modal.
10. **Limpeza** — Desativar ou remover contas de teste criadas no passo 3, se desejado.

## Observacoes

- Icones via `lucide-react` (mesmo padrao das demais telas admin).
- Upload usa campo multipart `cert` identico ao backend (modulo 41).
