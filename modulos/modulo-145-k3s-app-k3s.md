# Módulo 145 — K3s single-node no app-k3s (PROMPT K)

STATUS: cluster instalado e nó Ready. Nenhum manifesto/aplicação Provix implantado. API 6443 liberada no UFW só para 10.10.10.0/24; kubeconfig copiado para o k3s-dev. kubectl direto do k3s-dev via WireGuard NÃO funciona porque o k3s-dev não é peer da malha (sem wg0) — corrigido no modulo-146 (k3s-dev entra na malha). ATENÇÃO: ServiceLB publicou 80/443 no IP público via iptables, furando o UFW — corrigido no modulo-147 (desabilitar servicelb).

data=2026-09-21
git=nao (modulos/*.md fica local)
referencia=modulo-132 (K3s no k3s-dev), modulo-138 (inventario VPS), modulo-139 (malha WireGuard newtier)

## Escopo

Só o cluster K3s vazio no app-k3s (10.10.10.3 / 2.25.197.150, hostname srv1996026). Sem deploy de backend/frontend/olt-service/nfcom-service. Sem redirecionar cliente. Sem tocar em VPS-APP, VPS-BANCO, FreeRADIUS.

Executado a partir do k3s-dev (170.233.123.28) via ssh app-k3s.

## Identidade confirmada antes da instalação

```
hostname=srv1996026
publico=2.25.197.150
wireguard=10.10.10.3/24
os=Debian GNU/Linux 13 (trixie)
vcpus=2
mem=7.8Gi
nao_e_producao=sim (IP diferente de 187.77.237.188)
k3s_antes=nao instalado
```

## Instalação (passo 1)

Script oficial https://get.k3s.io canal stable. Mesmo padrão do k3s-dev (modulo-132):

```
curl -sfL https://get.k3s.io | sh -s - server --cluster-init --tls-san 10.10.10.3
```

Flags além do sh - literal do prompt:
- --cluster-init: etcd embutido, igual k3s-dev (crescer a 3 nós depois sem reinstalar)
- --tls-san 10.10.10.3: certificado da API inclui o IP WireGuard (obrigatório para kubectl remoto na malha)

Resultado:
- k3s=v1.36.4+k3s1 (igual ao k3s-dev)
- go=go1.26.7
- servico=k3s active enabled
- no=srv1996026 Ready control-plane,etcd

kubeconfig local: /etc/rancher/k3s/k3s.yaml permissão 600. Conteúdo não registrado (contém token).

## API 6443 só na malha WireGuard (passo 2)

O instalador deixou o server do kubeconfig em https://127.0.0.1:6443. Ajustado para https://10.10.10.3:6443. A API escuta em *:6443. SAN do serving cert inclui 10.10.10.3 (e também o IP público, comportamento padrão do K3s — o firewall é que impede o acesso público).

UFW no app-k3s após o prompt:

```
22/tcp                     ALLOW IN    Anywhere
51820/udp                  ALLOW IN    2.25.197.18
51820/udp                  ALLOW IN    2.25.198.121
51820/udp                  ALLOW IN    45.169.83.187
6443/tcp                   ALLOW IN    10.10.10.0/24   # k3s-api-wireguard-only
```

Provas:
- do k3s-dev para 2.25.197.150:6443 = fechado (nc timeout)
- do balanceador-k3s (10.10.10.1, peer WG) para 10.10.10.3:6443 = tcp_ok, HTTPS /healthz HTTP 401 (API responde, sem token)
- kubectl local no app-k3s com o kubeconfig apontando para 10.10.10.3 = nó Ready

## Kubeconfig centralizado no k3s-dev (passo 3)

Caminho: /root/.kube/config-app-k3s permissão 600. Isolado do kubeconfig do próprio k3s-dev (não existe /root/.kube/config misturando os dois). Server no arquivo: https://10.10.10.3:6443. Conteúdo não colado.

Teste pedido pelo prompt:

```
kubectl --kubeconfig=/root/.kube/config-app-k3s get nodes
```

Falhou: timeout em https://10.10.10.3:6443. Causa: k3s-dev NÃO tem interface wg0 e NÃO é peer da malha 10.10.10.0/24 (modulo-139: malha só entre os 4 servidores newtier). ping 10.10.10.3 a partir do k3s-dev = 100% loss.

NÃO foi aberto 6443 para 170.233.123.28 (seria acesso fora da malha). NÃO foi adicionado o k3s-dev à malha WireGuard (fora do escopo deste prompt) — decisão tomada depois: adicionar (ver modulo-146).

Acesso operacional atual: ssh app-k3s e KUBECONFIG=/etc/rancher/k3s/k3s.yaml kubectl ... . Quando o k3s-dev entrar na malha, o arquivo /root/.kube/config-app-k3s já está pronto.

## Levantamento (passo 4) — cluster vazio

Pods de sistema (todos kube-system; nenhum namespace de aplicação):

```
coredns                     1/1 Running
local-path-provisioner      1/1 Running
metrics-server              1/1 Running
svclb-traefik               2/2 Running
traefik                     1/1 Running
helm-install-traefik-crd    0/1 Completed
helm-install-traefik        0/1 Completed
```

Traefik: SUBIU (ingress padrão do K3s + ServiceLB/klipper). Service traefik tipo LoadBalancer, EXTERNAL-IP=2.25.197.150, portas 80:30655 e 443:31338. Decisão tomada depois: desabilitar servicelb (ver modulo-147) — Traefik continua rodando, só sem exposição pública automática.

Atenção: 80/443 no IP público 2.25.197.150 responderam ao nc a partir do k3s-dev, mesmo sem regra UFW — o ServiceLB injeta iptables que passam à frente do UFW. Cluster vazio (Traefik default 404), nenhum cliente redirecionado, nenhum app implantado. Corrigido no modulo-147.

Runtime:
- containerd_k3s=v2.3.4-k3s1.36 (embutido; não usa Docker como CRI)
- cri=containerd://2.3.4-k3s1.36
- kubelet=v1.36.4+k3s1

Recursos do nó srv1996026:

```
capacity_cpu=2
capacity_memory=8136532Ki
allocatable_cpu=2
allocatable_memory=8136532Ki
os=Debian GNU/Linux 13 (trixie)
kernel=6.12.107+deb13-amd64
```

## Arquivos criados ou alterados

No app-k3s:
- /usr/local/bin/k3s e symlinks kubectl/crictl
- /etc/systemd/system/k3s.service (server --cluster-init --tls-san 10.10.10.3)
- /etc/rancher/k3s/k3s.yaml (server=https://10.10.10.3:6443, 600)
- /var/lib/rancher/k3s/ (dados; node-token existe, conteúdo não registrado)
- UFW: regra 6443/tcp from 10.10.10.0/24

No k3s-dev:
- /root/.kube/config-app-k3s (600)
- este modulo (local, sem git)

## Não feito (proposital, tratado em prompts seguintes)

- nenhum deploy de aplicação
- 80/443 não abertos no UFW (mas ServiceLB as publicou via iptables — corrigido no modulo-147)
- k3s-dev não entrou na malha WireGuard — corrigido no modulo-146
- VPS-APP / VPS-BANCO / FreeRADIUS não contatados

servidores_de_producao_contatados_neste_prompt=nenhum
aplicacao_redirecionada=nao
segredo_impresso_no_relatorio=nao
