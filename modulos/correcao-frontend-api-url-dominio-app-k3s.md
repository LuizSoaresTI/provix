# Correcao — NEXT_PUBLIC_API_URL no frontend do app-k3s (dominio LE)

data=2026-09-22
motivo=Login em https://app.provixisp.com.br falhava com ERR_CERT_AUTHORITY_INVALID porque o JS do frontend chamava https://2.25.197.150/api (imagem test-99eb7ec do PROMPT S, excecao temporaria de IP).

## Correcao
- Secret `provix-frontend-env`: NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api
- Rebuild imagem `provix-frontend:domain-le2-99eb7ec` com build-arg dominio (Next embute a URL no bundle)
- Deployment `provix-test/frontend` apontando para a nova tag
- JS live: `resolveApiBaseUrl` → `https://app.provixisp.com.br/api` (chunk 8652-* novo hash para invalidar cache do browser)

## Validacao
- curl /api/health no dominio = 200
- grep nos chunks publicos: sem 2.25.197.150; com app.provixisp.com.br/api

servidores_de_producao_contatados=nenhum
