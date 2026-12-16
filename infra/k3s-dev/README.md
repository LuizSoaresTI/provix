# infra/k3s-dev

Ambiente de **desenvolvimento/teste** do Provix no cluster K3s (`k3s-dev`, 170.233.123.28), namespace `provix-dev`.

Nao e producao. A aplicacao em producao roda no app-k3s (2.25.197.150). Os Services deste cluster sao ClusterIP; o acesso e por port-forward (ver modulo-137).

## Manifestos

| Arquivo | Conteudo |
|---------|----------|
| `mariadb.yaml` | PVC, Deployment e Service do MariaDB 11.8 de teste |
| `apps.yaml` | Deployments/Services de backend, olt-service e nfcom-service |
| `frontend.yaml` | Deployment e Service do frontend |
| `migrate-pod.yaml` | Pod temporario de migracao (nao fica rodando; apply sob demanda) |

Imagens apontam para o registry local `127.0.0.1:5000/provix/*`.

## Como aplicar (no k3s-dev)

```
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
kubectl apply -f mariadb.yaml
kubectl apply -f apps.yaml
kubectl apply -f frontend.yaml
```

`migrate-pod.yaml` so sob demanda. Nao reaplicar o pod `migrate` se ele ja tiver sido removido, a menos que uma migracao nova precise dele.

## Secrets

Os Secrets reais **nao estao neste diretorio**. Ficam somente no cluster (`mariadb-root`, `mariadb-app`, `backend-env`, `provix-test-admin`). Os YAMLs referenciam via `secretKeyRef`.

Nao commitar senha, token nem valor de Secret.

## Copia de trabalho no servidor

`/root/provix-dev/` no k3s-dev e a copia de trabalho usada ate o cluster clonar este repositorio. A fonte da verdade passa a ser este diretorio no git.
