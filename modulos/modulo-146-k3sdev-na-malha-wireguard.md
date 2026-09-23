# Módulo 146 — k3s-dev na malha WireGuard do novo tier (PROMPT L)

STATUS: concluído. k3s-dev é peer da malha 10.10.10.0/24 com IP 10.10.10.5. Ping ok para os 4. kubectl remoto contra app-k3s funciona. Nenhuma porta de banco (3306/4006) foi aberta para o k3s-dev neste prompt.

data=2026-09-21
git=nao (modulos/*.md fica local)
referencia=modulo-139 (malha original dos 4), modulo-145 (K3s no app-k3s; kubectl remoto falhava sem wg0)

## Motivo

O k3s-dev (170.233.123.28) centraliza SSH e kubectl dos 4 servidores novos, mas não era peer WireGuard. Luiz autorizou a entrada na malha só para gestão remota (kubectl e automações futuras), sem acesso a banco.

## Mapeamento atual (5 pontos)

| Alias | IP publico | IP WireGuard | pubkey |
|-------|------------|--------------|--------|
| balanceador-k3s | 2.25.197.18 | 10.10.10.1 | aT0hg/T5sm5xmjmKISaiLGrNzxjY38HO8U6HDgV31Ro= |
| banco-1-k3s | 2.25.198.121 | 10.10.10.2 | UZHDBn4+b+a1/GyBIQh4jel5xzfzW+xxyvmxIyiB9gA= |
| app-k3s | 2.25.197.150 | 10.10.10.3 | D3SKLX9X199312ZTbC7lYBz8yAewaW+j9dWPHvXnAHw= |
| banco-2-k3s | 45.169.83.187 | 10.10.10.4 | XvGQMu+uBEjAK8uMXMWG+pw9Kc7T5R3tQbHGBKFjPFc= |
| k3s-dev | 170.233.123.28 | 10.10.10.5 | gQCTXCOi5NJZLJk7kwsg4UADeXOMYoT1Q63PEehvQws= |

porta_udp=51820
keepalive=25
chave_privada_k3s_dev=/etc/wireguard/privatekey (600)
wg0_conf_k3s_dev=/etc/wireguard/wg0.conf (600)
systemd_k3s_dev=wg-quick@wg0 enabled active

## O que foi feito no k3s-dev

1. Instalado wireguard-tools 1.0.20210914-3 (não estava presente).
2. Par de chaves gerado; privada 600.
3. /etc/wireguard/wg0.conf: Address=10.10.10.5/24, ListenPort=51820, 4 blocos [Peer] com as pubkeys do modulo-139, Endpoint=IP publico:51820, AllowedIPs=/32, PersistentKeepalive=25.
4. systemctl enable --now wg-quick@wg0 — interface UP, inet 10.10.10.5/24.
5. UFW: 51820/udp somente dos 4 IPs publicos do tier (regras 21-24). Sem regra 3306/4006.

## O que foi feito nos 4 servidores

Em cada um, nesta ordem: backup /etc/wireguard/wg0.conf.bak-prompt-l, append de UM bloco [Peer] k3s-dev (pubkey acima, Endpoint=170.233.123.28:51820, AllowedIPs=10.10.10.5/32, PersistentKeepalive=25), diff -u mostrando só essas linhas novas, wg syncconf wg0 <(wg-quick strip wg0) (4 peers ativos, sem derrubar a malha entre eles).

UFW em cada um: acrescentado 51820/udp ALLOW IN 170.233.123.28. Regras 51820 entre os 4 intactas. Nenhuma regra nova de 3306 ou 4006.

- balanceador-k3s: peer acrescentado; 51820 from 170.233.123.28 = regra [6]
- banco-1-k3s: peer acrescentado; 51820 from 170.233.123.28 = regra [5]
- app-k3s: peer acrescentado; 51820 from 170.233.123.28 = regra [6] (regra [5] continua 6443/tcp from 10.10.10.0/24)
- banco-2-k3s: peer acrescentado; 51820 from 170.233.123.28 = regra [5]

blocos_existentes_inalterados=sim (diff só o bloco novo nos 4)

## Validação

Ping k3s-dev (10.10.10.5) → os 4, 3 pacotes, 0% loss:

```
10.10.10.1 balanceador-k3s  ok rtt_avg=127.980ms
10.10.10.2 banco-1-k3s      ok rtt_avg=128.966ms
10.10.10.3 app-k3s          ok rtt_avg=128.581ms
10.10.10.4 banco-2-k3s      ok rtt_avg=0.822ms
```

Handshake recente nos 4 peers (wg show). Malha original permanece: balanceador → banco-1/app/banco-2 ping ok após o syncconf.

kubectl remoto:

```
kubectl --kubeconfig=/root/.kube/config-app-k3s get nodes
NAME         STATUS   ROLES                AGE   VERSION
srv1996026   Ready    control-plane,etcd   10m   v1.36.4+k3s1
```

6443 no app-k3s já estava liberada para 10.10.10.0/24 (PROMPT K); nada mudou lá.

## Observacao sobre 4006

No balanceador-k3s a regra MaxScale 4006/tcp from 10.10.10.0/24 (PROMPT I) já existia. Ao entrar como 10.10.10.5, o k3s-dev passa a estar nessa faixa. NÃO foi aberta regra nova, NÃO foi testada conexão de banco, NÃO foi alterada a regra existente (fora do escopo; reportar e não corrigir). 3306 não foi aberto para o k3s-dev.

## Arquivos

No k3s-dev:
- /etc/wireguard/privatekey, publickey, wg0.conf
- systemd wg-quick@wg0
- UFW 51820/udp dos 4 IPs publicos
- este modulo (local, sem git)

Nos 4:
- /etc/wireguard/wg0.conf.bak-prompt-l
- /etc/wireguard/wg0.conf (só bloco [Peer] k3s-dev no final)
- UFW 51820/udp from 170.233.123.28

servidores_de_producao_contatados_neste_prompt=nenhum
aplicacao_redirecionada=nao
porta_banco_aberta_para_k3s_dev=nao (nenhuma regra nova 3306/4006)
segredo_impresso_no_relatorio=nao
chave_privada_nao_impressa=sim
