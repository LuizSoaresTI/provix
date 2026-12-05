# Aviso no dia do vencimento as 09:00 — producao

Publicacao autorizada por Luiz em 04/12/2026. Backend e frontend. Sem migration.

## Trava

- dns_app: 2.25.197.150
- destino_deploy: app-k3s, namespace provix-test
- commit_main: 4d0d458f4516f54a2eb3e369432c6881db5c274c
- AUTORIZADO_POR: Luiz
- escopo: cron 09:00 America/Sao_Paulo + textos RD-Nexus `#fatura_vencimento`
- SuperGet (dado): regra `#fatura_vencimento` weekdays 1–7 (inclui sabado)

## Imagens

| Servico | imagem_anterior | imagem_nova |
|---------|-----------------|-------------|
| backend | docker.io/library/provix-backend:e05f468 | docker.io/library/provix-backend:4d0d458 |
| frontend | docker.io/library/provix-frontend:e05f468 | docker.io/library/provix-frontend:4d0d458 |

Checkout em /root/provix-deploy-4d0d458 no app-k3s: 4d0d458. Backend e frontend com 1 replica. Pods novos Running, restarts=0. Cron confirmado no dist: `0 9 * * *` com `America/Sao_Paulo`.

GET https://app.provixisp.com.br/api/health → 200, database=connected. /login → 200.

## Rollback

```bash
ssh root@2.25.197.150
k3s kubectl -n provix-test set image deploy/backend backend=docker.io/library/provix-backend:e05f468
k3s kubectl -n provix-test set image deploy/frontend frontend=docker.io/library/provix-frontend:e05f468
k3s kubectl -n provix-test rollout status deploy/backend --timeout=180s
k3s kubectl -n provix-test rollout status deploy/frontend --timeout=180s
```
