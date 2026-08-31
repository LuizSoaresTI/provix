# Provix — Collection Postman da API publica

Collection no formato Postman Collection v2.1.0 com todos os endpoints de `/api/v1/...`. Os nomes de campo de body, query e resposta foram lidos dos DTOs e allow-lists do backend (nao sao inventados). Os valores de exemplo sao ficticios.

Arquivo: `docs/postman/provix-public-api.postman_collection.json`

## Alternativa: Swagger UI

A mesma API publica tambem tem documentacao interativa no navegador (sem Postman):

- UI: `https://app.provixisp.com.br/api/v1/docs` (em srv-dev: `http://127.0.0.1:3001/api/v1/docs`)
- Spec OpenAPI JSON: `/api/v1/docs-json`

Use o botao **Authorize** e cole a API Key (Bearer). O Swagger documenta **somente** `/api/v1/...` — rotas internas `/api/isp/...` nao aparecem. A UI so entra no ar em cada ambiente apos o deploy do backend correspondente.

## Como importar

1. Abra o Postman (app desktop ou web).
2. **Import** > **File** > selecione `provix-public-api.postman_collection.json`.
3. A collection **Provix API Publica** aparece com as pastas Clientes, Contratos, Faturas e Ocorrencias.
4. Em **Variables** da collection, confirme:
   - `base_url` = `https://app.provixisp.com.br/api/v1`
   - `api_key` = (vazio ate voce colar o token)
5. Preencha `client_id`, `contract_id`, `invoice_id` e `occurrence_id` com IDs reais do seu provedor antes de disparar requests de detalhe.

A autenticacao Bearer (`Authorization: Bearer {{api_key}}`) esta no nivel da collection e vale para todos os requests de `/api/v1`, exceto o item de referencia do painel.

## Como gerar a API Key

A chave **nao** e criada por um endpoint publico. Gere no painel do provedor:

1. Entre no Provix como usuario **admin** do provedor.
2. Va em **Configuracoes > Chaves de API** (`/configuracoes/api-keys`).
3. Crie uma chave com um nome identificavel.
4. Copie o token completo **na hora** — ele nao e reexibido depois.
5. Cole o token na variavel `api_key` da collection (nao no `base_url`).

Revogue a chave na mesma tela quando nao for mais usar.

## Rate limit

A API publica limita **60 requisicoes por minuto por IP**. Acima disso o backend responde com HTTP 429 e a mensagem *Limite de requisicoes excedido. Tente novamente em instantes.*

## Observacoes

- `GET /api/v1/clients` devolve envelope `{ data, total, page, limit, totalPages }`. Listagens de faturas e ocorrencias devolvem array.
- `GET /api/v1/contracts/:id` e `GET /api/v1/clients/:clientId/contracts` incluem `is_online` (`true` / `false` / `null`). O detalhe do contrato tambem inclui `notes`; a listagem por cliente nao.
- `POST /contracts/:id/suspend` e `POST /contracts/:id/reactivate` nao tem body.
- `GET /invoices/:id/pix` exige Gateway Interno configurado; caso contrario retorna HTTP 424.
- Em schemas antigos, `person_type` e `address_zone` podem nao aparecer na resposta de clientes.
