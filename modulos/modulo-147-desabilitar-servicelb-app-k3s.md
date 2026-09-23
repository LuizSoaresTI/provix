# Módulo 147 — Desabilitar ServiceLB no app-k3s (PROMPT M)

STATUS: concluído. ServiceLB (klipper) desabilitado. Traefik segue rodando como ClusterIP, sem EXTERNAL-IP. 80/443 no IP público 2.25.197.150 não respondem mais. API 6443 via WireGuard intacta. Nenhum deploy de aplicação. ATENÇÃO: nenhum HelmChartConfig foi criado — um re-apply futuro do chart padrão do Traefik pode reverter o Service para LoadBalancer; tratar isso no prompt de deploy.

data=2026-09-21
git=nao (modulos/*.md fica local)
referencia=modulo-145 (instalação K3s; achado 80/443 públicos via iptables/nft do ServiceLB), modulo-146 (k3s-dev na malha, kubectl remoto)

## Achado original (PROMPT K)

K3s default no app-k3s subiu Traefik tipo LoadBalancer com EXTERNAL-IP=2.25.197.150. O ServiceLB/klipper (e, depois, o kube-proxy) publicou 80/443 no IP público via nft (KUBE-EXT), mesmo sem regra UFW. Cluster vazio (404 do Traefik). Luiz autorizou fechar agora, antes do deploy.

Baseline imediatamente antes deste prompt (do k3s-dev):
- nc 2.25.197.150:80 = sucesso (exit 0)
- nc 2.25.197.150:443 = sucesso (exit 0)
- svc traefik = LoadBalancer EXTERNAL-IP=2.25.197.150 80:30655/TCP,443:31338/TCP
- k3s.service ExecStart = server --cluster-init --tls-san 10.10.10.3 (sem --disable)

Host confirmado: srv1996026 / 2.25.197.150 / 10.10.10.3 — não é VPS-APP.

## Correção

1. Backup /etc/systemd/system/k3s.service.bak-prompt-m.
2. Acrescentadas só as linhas '--disable' \ e 'servicelb' \ depois de --tls-san 10.10.10.3. Diff não mexeu no restante da unit.
3. systemctl daemon-reload && systemctl restart k3s. Serviço active. Nó srv1996026 Ready.
4. ExecStart efetivo: /usr/local/bin/k3s server --cluster-init --tls-san 10.10.10.3 --disable servicelb.

Só --disable servicelb NÃO converteu o Service: o Traefik Helm chart já estava instalado como LoadBalancer. Sem os pods svclb, o kube-proxy ainda fazia DNAT ip daddr 2.25.197.150 dport 80/443 -> KUBE-EXT. nc 80/443 continuava exit 0. ss não escutava :80/:443 (não era bind local; era nft).

5. kubectl patch svc traefik -n kube-system -p '{"spec":{"type":"ClusterIP"}}' — necessário para o estado pedido no passo 2 (ClusterIP, sem EXTERNAL-IP) e para as portas públicas fecharem de fato.

## Estado final

```
svc traefik  ClusterIP  10.43.187.26  <none>  80/TCP,443/TCP
pods kube-system: coredns, traefik, metrics-server, local-path-provisioner Running; helm-install-traefik* Completed
pods svclb-traefik: ausentes
```

Validação a partir do k3s-dev:

```
nc -z -w 3 2.25.197.150 80   -> nc80=1 (fechada)
nc -z -w 3 2.25.197.150 443  -> nc443=1 (fechada)
kubectl --kubeconfig=/root/.kube/config-app-k3s get nodes
  srv1996026  Ready  control-plane,etcd  v1.36.4+k3s1
nft list ruleset | grep "daddr 2.25.197.150" -> vazio
```

## Persistência

Não foi criado HelmChartConfig do Traefik. Um re-apply futuro do chart padrão do K3s pode voltar o Service para LoadBalancer. Tratar no prompt de deploy (exposição deliberada / values ClusterIP).

## Arquivos

No app-k3s:
- /etc/systemd/system/k3s.service.bak-prompt-m
- /etc/systemd/system/k3s.service (flag --disable servicelb)
- Service kube-system/traefik (tipo ClusterIP)

No k3s-dev:
- este modulo (local, sem git)

servidores_de_producao_contatados_neste_prompt=nenhum
aplicacao_redirecionada=nao
deploy_aplicacao=nao
segredo_impresso_no_relatorio=nao
