# modulo-159 — Certificado Let's Encrypt real para app.provixisp.com.br no app-k3s (PROMPT AA)

data=2026-09-22
prompt=PROMPT AA
status=completo
executado_via=k3s-dev → app-k3s (kubectl via KUBECONFIG + SSH Host app-k3s); validacao publica a partir do srv-dev
servidores_de_producao_contatados=nenhum (so app-k3s; validacao ACME via Let's Encrypt publico; leitura read-only de /etc/letsencrypt em VPS-APP so para achar e-mail ACME documentado — sem alterar producao)
autorizado_por=Luiz (PROMPT AA nesta conversa)
prioridade=maxima (site em producao com ERR_CERT_AUTHORITY_INVALID)

## Problema

Apos o PROMPT R, o Traefik do app-k3s servia o certificado auto-assinado padrao (`CN=TRAEFIK DEFAULT CERT`). Com o DNS A de `app.provixisp.com.br` ja apontando para o app-k3s, usuarios reais viam aviso de seguranca / `ERR_CERT_AUTHORITY_INVALID`.

## DNS no momento da emissao (PASSO 1)

| tipo | valor | alinhado com app-k3s eth0 |
|------|-------|---------------------------|
| A | `2.25.197.150` | sim |
| AAAA | `2a02:4780:75:9a5c::1` | sim (mesmo host; sem desalinhamento) |

Consequencia: nao foi necessario forcar IPv4-only no desafio ACME (PASSO 3.3).

## Traefik (PASSO 2)

- Deployment: `kube-system/traefik` (HelmChart k3s chart `traefik-40.1.4+up40.1.0`, imagem `rancher/mirrored-library-traefik:3.7.8`)
- Entrypoints: `web` (:8000 → NodePort/publico 80), `websecure` (:8443 → 443)
- Volume `/data` antes: `emptyDir` — inadequado para `acme.json` (perderia conta/certs a cada restart e arriscaria rate limit LE)
- StorageClass: `local-path` (padrao k3s)

## O que foi feito (PASSOS 3–4)

### 1) HelmChartConfig ACME + PVC

Arquivo: `/root/provix/infra/app-k3s/traefik-helmchartconfig-acme.yaml` (no k3s-dev)

- `persistence.enabled=true`, PVC `kube-system/traefik` 128Mi RWO → montado em `/data`
- `certificatesResolvers.letsencrypt` com:
  - `acme.email=luiz@nocti.com.br` (mesmo e-mail documentado em `modulo-dominio-ssl.md` na emissao original via certbot)
  - `acme.storage=/data/acme.json`
  - `acme.httpChallenge.entryPoint=web`
- Redirect HTTP→HTTPS no entrypoint `web` (`ports.web.http.redirections.entryPoint.to=websecure`) + `allowACMEByPass=true` para nao quebrar renovacao HTTP-01
- `service.spec.type: ClusterIP` + `ipFamilyPolicy: PreferDualStack` (obrigatorio neste chart 40.x: o default do chart e LoadBalancer; sem isso o upgrade do HelmChartConfig reverteria o Service `traefik` para LoadBalancer com NodePorts aleatorios, quebrando a decisao dos PROMPTs M/O/R)

Aplicado via: `kubectl apply -f .../traefik-helmchartconfig-acme.yaml`

**NAO alterado:** Service `traefik-wg` (NodePort 30080/30443/80/443), manifesto `traefik-nodeport.yaml`. Service `traefik` permanece ClusterIP (restaurado explicitamente no HelmChartConfig apos o primeiro apply ter puxado o default LoadBalancer do chart).

### 2) Ingress com certresolver

Arquivo: `/root/provix/infra/app-k3s/ingress-provix.yaml` (+ backup `.bak-prompt-aa-*`)

- Annotation: `traefik.ingress.kubernetes.io/router.tls.certresolver: letsencrypt`
- Rule com `host: app.provixisp.com.br` (necessario para o Traefik solicitar o certificado ACME)
- Rule catch-all sem host mantida (acesso por IP continua servindo a app; HTTPS por IP segue com cert auto-assinado Traefik — esperado)
- Sem `secretName` no `spec.tls` (com `secretName` o provider kubernetes tentava carregar Secret inexistente e bloqueava o fluxo; storage e o `acme.json` no PVC)

## Validacao (PASSO 5)

Logs Traefik (resumo):
- `Register...` / `Obtaining bundled SAN certificate` / `http-01`
- `The server validated our request`
- `Validations succeeded; requesting certificates`
- `Server responded with a certificate` (domains=`app.provixisp.com.br`)
- `acme.json` persistido no PVC (~15987 bytes; sobreviveu a restart do Deployment apos redirect)

Testes de fora (srv-dev):

| teste | resultado |
|-------|-----------|
| `curl -sI https://app.provixisp.com.br/` | HTTP/2 307 → `/login` |
| issuer TLS dominio | `C=US, O=Let's Encrypt, CN=YR2` |
| subject | `CN=app.provixisp.com.br` |
| validade | 2026-09-22 → 2026-12-21 |
| `curl -sI http://app.provixisp.com.br/` | 308 → `https://app.provixisp.com.br/` |
| `curl -skI https://2.25.197.150/` | HTTP/2 307 (app ok); issuer=`CN=TRAEFIK DEFAULT CERT` (esperado sem SNI de dominio) |

## Arquivos

| caminho | onde |
|---------|------|
| `/root/provix/infra/app-k3s/traefik-helmchartconfig-acme.yaml` | k3s-dev |
| `/root/provix/infra/app-k3s/ingress-provix.yaml` (+ bak) | k3s-dev |
| PVC `kube-system/traefik` + PV local-path | app-k3s |
| este modulo | srv-dev `/var/www/provix/modulos/` (local, sem commit) |

## Relatorio key=value

dns_a_aponta_app_k3s=sim (2.25.197.150)
dns_aaaa_alinhado=sim (2a02:4780:75:9a5c::1)
traefik_versao=3.7.8 (chart 40.1.4+up40.1.0)
pvc_acme_criado=sim (kube-system/traefik 128Mi local-path)
resolver_acme_configurado=sim (letsencrypt /data/acme.json httpChallenge entryPoint=web)
ingress_atualizado_com_certresolver=sim
certificado_emitido_com_sucesso=sim
issuer_confirmado=C=US, O=Let's Encrypt, CN=YR2
site_sem_aviso_seguranca=sim (certificado LE valido no dominio)
acesso_por_ip_direto_ainda_funciona=sim (HTTPS com aviso de cert auto-assinado Traefik, esperado)
servidores_de_producao_contatados=nenhum
desvios=1) e-mail ACME tirado de modulo-dominio-ssl.md (luiz@nocti.com.br); conta LE antiga na VPS-APP estava sem contact no regr.json. 2) Ingress precisou de rule com host=app.provixisp.com.br para disparar ACME; catch-all sem host mantido para IP. 3) secretName removido do tls (bloqueava com erro de Secret inexistente). 4) redirect HTTP→HTTPS adicionado no entrypoint web (sintaxe chart: ports.web.http.redirections, nao redirectTo) + allowACMEByPass. 5) HelmChartConfig sem service.spec.type reverteu traefik para LoadBalancer (default do chart); corrigido com service.spec.type=ClusterIP — traefik-wg intacto.

segredo_impresso=nao
deploy_aplicacao=nao
tipo_loadbalancer=nao
