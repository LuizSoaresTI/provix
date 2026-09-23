# Módulo 150 — Investigação e build das imagens Provix no app-k3s (PROMPT P)

STATUS: concluído. origin/main clonado em /root/provix no app-k3s (99eb7eca). Os 4 serviços já tinham Dockerfile completo no repo. Os 4 buildaram e foram importados no containerd do K3s. Nenhum deploy. Nenhum commit. Nenhum Dockerfile novo. Bloqueio para o próximo prompt de deploy: NEXT_PUBLIC_API_URL baked-in aponta para produção.

data=2026-09-21
git=nao (modulo local; clone no app-k3s não foi modificado)
referencia=modulo-135 (Dockerfiles originais no srv-dev), modulo-140 (Docker no newtier)

## Clone

```
host=app-k3s srv1996026 2.25.197.150 / 10.10.10.3 (nao e VPS-APP)
path=/root/provix
antes=caminho livre
remote=git@github.com-provix:LuizSoaresTI/provisx.git
branch=main (origin/main, working tree clean)
commit=99eb7eca523a0104ee6017eae1df5a80c1373604
short=99eb7ec
subject=Merge branch 'main' of github.com:LuizSoaresTI/provisx
chave=copia de /root/.ssh/id_ed25519_github_provix_k3sdev do k3s-dev (deploy key do projeto, 600)
```

## Dockerfiles encontrados

Nenhum docker-compose*.yml.

```
./apps/backend/Dockerfile
./apps/frontend/Dockerfile
./olt-service/Dockerfile
./nfcom-service/Dockerfile
```

Também .dockerignore em cada um dos 4.

## Avaliação (não inventei Dockerfile)

### backend — completo

- multi-stage node:20-bookworm-slim; npm ci via package-lock + --legacy-peer-deps; npm run build; runner com poppler-utils; USER 1001; EXPOSE 3001; CMD node dist/main.js
- copia scripts/mkauth-import e scripts/migrations/lib
- sem path absoluto de VPS-APP
- tag=provix-backend:local-99eb7ec build_ok

### frontend — completo (com bloqueio de URL de teste)

- multi-stage node:20-bookworm-slim; npm install; npm run build; EXPOSE 3000; CMD npx next start -p 3000
- **ARG/ENV NEXT_PUBLIC_API_URL default = https://app.provixisp.com.br/api** (REGRAS.md seção 18). Build deste prompt usou o default (não passei --build-arg; não alterei Dockerfile).
- sem path de VPS-APP
- tag=provix-frontend:local-99eb7ec build_ok
- bloqueio_deploy=essa imagem conversa com a API de PRODUÇÃO se um browser a abrir. Teste no app-k3s via WireGuard precisa de decisão de arquitetura (build-arg apontando para o Traefik de teste). REGRAS proíbem HTTP/IP nesse valor — não é trivial.

### olt-service — completo

- python:3.13-slim-bookworm; pip requirements (Flask==3.0.3); EXPOSE 5000; ENV OLT_SERVICE_HOST=0.0.0.0 OLT_SERVICE_PORT=5000
- tag=provix-olt-service:local-99eb7ec build_ok

### nfcom-service — completo

- python:3.12-slim-bookworm; libxml2/libxslt; pip requirements; EXPOSE 5001; CMD python app.py
- tag=provix-nfcom-service:local-99eb7ec build_ok

## Import containerd (k3s ctr -n k8s.io)

Confirmado em `k3s crictl images`:

```
docker.io/library/provix-backend:local-99eb7ec         ea14b383b4cd6  185MB
docker.io/library/provix-frontend:local-99eb7ec        065f14d27ddd8  282MB
docker.io/library/provix-nfcom-service:local-99eb7ec   4aab889fd0507  80.9MB
docker.io/library/provix-olt-service:local-99eb7ec     f712702446404  49.5MB
```

Tamanhos `docker images` (camadas Docker): frontend 1.57GB, backend 737MB, nfcom 317MB, olt 203MB.

## Variáveis (só nomes)

backend (.env.example): PORT NODE_ENV DB_HOST DB_PORT DB_USER DB_PASS DB_NAME JWT_SECRET JWT_EXPIRES_IN TOTP_ENCRYPTION_KEY ASAAS_SANDBOX ASAAS_API_KEY PUBLIC_API_MODULE_ENABLED SWAGGER_ENABLED OLT_SERVICE_URL FREERADIUS_HOST FREERADIUS_STATUS_PORT FREERADIUS_STATUS_SECRET GOOGLE_GEOCODING_API_KEY
backend (Dockerfile também define): NODE_ENV PROVIX_ROOT
backend (opcionais modulo-135): MKAUTH_IMPORT_DIR

frontend (.env.example): NEXT_PUBLIC_API_URL NEXT_PUBLIC_APP_VERSION NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
frontend (Dockerfile): NEXT_PUBLIC_API_URL NEXT_PUBLIC_APP_VERSION NODE_ENV NEXT_TELEMETRY_DISABLED

olt-service: OLT_SERVICE_HOST OLT_SERVICE_PORT

nfcom-service: SSL_CERT_FILE REQUESTS_CA_BUNDLE (opcionais no app.py); porta 5001 no EXPOSE, sem ENV de porta no Dockerfile

## NEXT_PUBLIC_API_URL hardcoded=sim

- apps/frontend/Dockerfile ARG/ENV default https://app.provixisp.com.br/api
- apps/frontend/.env.example
- REGRAS.md seção 18 (obrigatório esse valor em produção)
- código usa process.env.NEXT_PUBLIC_API_URL (apps/frontend/src/lib/api.ts e outros)

Esta imagem `provix-frontend:local-99eb7ec` foi buildada COM esse default. Não serve para teste isolado no app-k3s sem rebuild com outro ARG — decisão de arquitetura (Claude), não deste prompt.

## Não feito (proposital)

- nenhum kubectl apply de Deployment/Pod da aplicação
- nenhum Dockerfile criado/alterado
- nenhum git commit/push
- VPS-APP / VPS-BANCO / FreeRADIUS não contatados

servicos_pendentes_dockerfile=nenhum
servicos_pendentes_decisao_arquitetura=frontend NEXT_PUBLIC_API_URL para o ambiente de teste WireGuard (não criar Dockerfile; decidir URL/build-arg)
segredo_impresso_no_relatorio=nao
