# Modulo 137 — Ambiente de teste k3s-dev

**Nome:** Cluster K3s de desenvolvimento/teste e clone versionado no k3s-dev  
**Data:** 21/09/2026  
**Ambito:** infra (k3s-dev). Sem alteracao de codigo de aplicacao.

---

## Descricao

Ambiente de **desenvolvimento/teste** do Provix no cluster K3s (`k3s-dev`, 170.233.123.28), namespace `provix-dev`. Nao e producao. Nao substitui VPS-APP, VPS-BANCO nem FreeRADIUS.

Os manifestos do ambiente de teste passaram a ser versionados em `infra/k3s-dev/` (PROMPT A). O k3s-dev tem um clone proprio do repositorio `LuizSoaresTI/provisx` para buildar imagens localmente e, no futuro, commitar/pushar direto de la.

## Clone no k3s-dev

- Path: `/root/provix`
- Remote: `git@github.com-provix:LuizSoaresTI/provisx.git`
- Alias SSH: `github.com-provix` (HostName github.com, User git)
- Chave dedicada: `/root/.ssh/id_ed25519_github_provix_k3sdev` (Deploy Key com escrita no repositorio, nao chave da conta)
- Branch: `main`
- Pull e push validados neste host (teste de conectividade revertido; repositorio limpo)

## Fonte dos manifestos

A fonte versionada dos manifestos e `/root/provix/infra/k3s-dev/` (`kubectl apply -f` a partir desse diretorio).

`/root/provix-dev/` no k3s-dev continua sendo o que esta de fato aplicado no cluster ate uma migracao formal de caminho (prompt futuro, se Luiz confirmar). Qualquer atualizacao nova de manifesto deve ser feita em `/root/provix/infra/k3s-dev/` e commitada, nao mais direto em `/root/provix-dev/`.

Secrets reais nao estao no git. Ficam so no cluster (`mariadb-root`, `mariadb-app`, `backend-env`, `provix-test-admin`), referenciados via `secretKeyRef`.

## Arquivos em infra/k3s-dev/

| Arquivo | Conteudo |
|---------|----------|
| `mariadb.yaml` | PVC, Deployment e Service do MariaDB 11.8 de teste |
| `apps.yaml` | Deployments/Services de backend, olt-service e nfcom-service |
| `frontend.yaml` | Deployment e Service do frontend |
| `migrate-pod.yaml` | Pod temporario de migracao (apply sob demanda) |
| `README.md` | Como aplicar e avisos sobre Secrets |

Imagens apontam para o registry local `127.0.0.1:5000/provix/*`. Services sao ClusterIP; acesso por port-forward.

## Arquivos criados e modificados nesta etapa (k3s-dev)

**Criados no servidor:**
- `/root/.ssh/id_ed25519_github_provix_k3sdev` (par ED25519, uso exclusivo GitHub)
- bloco `Host github.com-provix` em `/root/.ssh/config`
- clone `/root/provix` (remote correto `LuizSoaresTI/provisx`)

**Criados no repositorio:**
- `modulos/modulo-137.md` (este arquivo)

**Nao alterados:**
- `/root/provix-dev/*.yaml` (copia de trabalho ainda aplicada no cluster)
- codigo em `apps/backend`, `apps/frontend`, `apps/olt-service`, `apps/nfcom-service`
- UFW, Deployments/Services ja existentes no namespace `provix-dev`

## Endpoints

Nenhum endpoint novo. Nenhum pod/Deployment/Service novo criado neste passo.

## Observacoes

- Um clone anterior em `/root/provix` apontava para o repositorio errado `LuizSoaresTI/provix` (snapshot antigo, sem `infra/k3s-dev/`). Esse diretorio foi removido e o clone foi refeito do zero em `LuizSoaresTI/provisx`.
- `modulos/*.md` esta no `.gitignore` da pasta; este arquivo precisa de `git add -f` para versionar, no mesmo padrao dos outros `.md` ja rastreados.
- Migracao dos scripts/servicos que ainda leem `/root/provix-dev/` fica para prompt futuro.
