# Módulo 149 — Traefik do app-k3s só via WireGuard (PROMPT O)

STATUS: concluído. Service adicional NodePort `traefik-wg` (30080/30443), sem EXTERNAL-IP. UFW só 10.10.10.0/24. kube-proxy restrito a `nodeport-addresses=10.10.10.3/32` porque o UFW sozinho não fecha NodePort no IP público. De dentro da malha: HTTP/HTTPS 404 do Traefik. No IP público 2.25.197.150: 30080, 30443, 80 e 443 fechados. Nenhum deploy de aplicação.

data=2026-09-21
git=nao (manifesto e modulo ficam locais por enquanto)
referencia=modulo-145 (K3s), modulo-146 (malha), modulo-147 (ServiceLB off, Traefik ClusterIP)

## Por que ClusterIP sozinho não bastava

PROMPT M deixou o Traefik em ClusterIP (sem EXTERNAL-IP). Isso fechou 80/443 no mundo, mas ClusterIP só é alcançável de dentro do cluster. Sem um caminho estável na malha (port-forward cai com a sessão), testes futuros da aplicação não teriam entrada HTTP.

Padrão escolhido (igual 6443): NodePort fixo + UFW origem 10.10.10.0/24. Sem LoadBalancer, sem IP público, sem domínio.

## Estado antes

```
traefik  ClusterIP  10.43.187.26  <none>  80/TCP,443/TCP
nenhum NodePort no cluster
ss no node: só *:6443
30080/30443 livres
UFW [5] 6443/tcp from 10.10.10.0/24 intacta
host=srv1996026 2.25.197.150 / 10.10.10.3 (nao e VPS-APP)
```

## Solução

1. Manifesto `/root/provix/infra/app-k3s/traefik-nodeport.yaml` — Service `kube-system/traefik-wg` tipo **NodePort**, mesmos labels do Traefik (`app.kubernetes.io/instance=traefik-kube-system`, `app.kubernetes.io/name=traefik`). Portas 80→nodePort 30080 e 443→nodePort 30443. O Service ClusterIP `traefik` **não foi alterado**.
2. `kubectl apply -f` com kubeconfig `/root/.kube/config-app-k3s`.
3. UFW no app-k3s: 30080/tcp e 30443/tcp ALLOW IN somente 10.10.10.0/24. Regras novas [7] e [8]. Regra [5] 6443 inalterada. Diff = só acréscimo.

Estado dos Services depois:

```
traefik     ClusterIP  10.43.187.26   <none>  80/TCP,443/TCP
traefik-wg  NodePort   10.43.70.177   <none>  80:30080/TCP,443:30443/TCP
```

## UFW não bastou no IP público (mesmo mecanismo do PROMPT M)

Após o NodePort+UFW, `curl http://10.10.10.3:30080/` e `https://10.10.10.3:30443/` da malha = 404 Traefik. Mas `nc 2.25.197.150 30080` e `30443` = sucesso (exit 0). 80/443 públicos continuavam fechados.

Causa: kube-proxy DNAT de NodePort em PREROUTING (nft KUBE-NODEPORTS) atende qualquer IP do node, inclusive o público, antes/à parte do filtro UFW.

Correção (não LoadBalancer): backup `/etc/systemd/system/k3s.service.bak-prompt-o`, flag `--kube-proxy-arg=nodeport-addresses=10.10.10.3/32`, `daemon-reload && restart k3s`. Flags anteriores mantidas (`--cluster-init --tls-san 10.10.10.3 --disable servicelb`). Nó Ready.

## Validação final (k3s-dev)

```
curl http://10.10.10.3:30080/           -> http_code=404  body=404 page not found
curl -sk https://10.10.10.3:30443/      -> http_code=404  body=404 page not found
nc -z -w 3 2.25.197.150 30080           -> nc30080=1 (fechada)
nc -z -w 3 2.25.197.150 30443           -> nc30443=1 (fechada)
nc -z -w 3 2.25.197.150 80              -> nc80=1 (fechada)
nc -z -w 3 2.25.197.150 443             -> nc443=1 (fechada)
kubectl get nodes                       -> srv1996026 Ready
```

Acesso estável: `http://10.10.10.3:30080` e `https://10.10.10.3:30443` a partir de qualquer peer 10.10.10.0/24.

## Arquivos

- /root/provix/infra/app-k3s/traefik-nodeport.yaml (k3s-dev; não commitado)
- Service kube-system/traefik-wg no cluster
- /etc/systemd/system/k3s.service.bak-prompt-o e unit com nodeport-addresses
- UFW 30080/30443 from 10.10.10.0/24
- este modulo (local, sem git)

servidores_de_producao_contatados_neste_prompt=nenhum
aplicacao_redirecionada=nao
deploy_aplicacao=nao
tipo_loadbalancer=nao
segredo_impresso_no_relatorio=nao
