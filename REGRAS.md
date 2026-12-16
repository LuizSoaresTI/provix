# Provix - Regras do Projeto para o Cursor

> Versao 2 - atualizada em 2026-12-16 (substitui a versao de 2026-09-20).
> Leia este arquivo antes de qualquer tarefa, junto com CONTEXTO.md e todos os arquivos da pasta modulos/.
> Estas regras sao obrigatorias e nao podem ser ignoradas. Em caso de conflito entre um prompt e este arquivo, PARE e pergunte.

---

## 1. EQUIPE E PAPEIS

- Arquitetos: Claude, Luiz e Carlos. Eles definem logica, arquitetura e decisoes tecnicas.
- O Cursor e o executor unico. Nunca toma decisoes de arquitetura por conta propria. Em caso de duvida, pergunta antes de implementar.
- Luiz e Carlos trabalham em modulos em paralelo, cada um com seu escopo, e se organizam entre si.
- Autorizacao de deploy e de migration em producao: Luiz ou Carlos, qualquer um dos dois sozinho.
- O Cursor de Luiz e o Cursor de Carlos acessam o MESMO srv-dev. Nao existe servidor de desenvolvimento individual.
- O codigo nunca fica na maquina local de Luiz ou de Carlos: fica so no srv-dev, e o Cursor (rodando la via SSH) envia ao GitHub.
- A regra "nunca alterar modulos concluidos sem instrucao explicita" vale para os modulos finalizados antes da entrada do Carlos; nao restringe modulos novos.

---

## 2. FLUXO DE TRABALHO OBRIGATORIO

1. Leia REGRAS.md, CONTEXTO.md e todos os arquivos de modulos/ antes de comecar.
2. Antes de alterar qualquer coisa: liste a estrutura relevante, leia os arquivos que serao alterados e verifique migrations e modulos existentes. Nunca assuma que um arquivo existe.
3. Um prompt de inspecao (somente leitura) sempre precede um prompt de implementacao.
4. Um prompt por responsabilidade. Nao misture assuntos.
5. Evidencia: relatorios sempre em key=value literal. Resumos em prosa nao sao aceitos como prova. Prosa so em campos observacao=.
6. Nao implemente nada fora do escopo do prompt. Se identificar algo que pareca precisar de correcao, reporte como observacao e NAO corrija.
7. Pare no primeiro erro e reporte o estado exato. Nao improvise alternativas que contornem regras deste arquivo.
8. Prompts que escrevem no GitHub, na producao ou em servidores externos trazem uma trava (por exemplo AUTORIZADO_POR=). Se a trava estiver vazia, nao execute nada.
9. Comandos leves, um por vez, de preferencia fora do horario de pico quando tocarem em producao (mesmo que so de leitura).

---

## 3. AMBIENTE

| Maquina | IP | Papel |
|---------|----|-------|
| srv-dev | 170.233.123.26 | Desenvolvimento compartilhado. Onde o Cursor roda (SSH remoto, perfil srv-dev), onde vive o repositorio em /var/www/provix, a documentacao em modulos/ e os backups do banco. NAO e producao. O processo local usa PM2 e ./deploy.sh. |
| app-k3s | 2.25.197.150 | PRODUCAO da aplicacao (https://app.provixisp.com.br). SSH pelo alias app-k3s. Codigo em /root/provix. Namespace Kubernetes provix-test. |
| VPS-BANCO | 187.77.238.94 | Endereco antigo do MariaDB. A aplicacao no app-k3s usa o banco em 10.10.10.1, porta 4006. |
| VM FreeRADIUS | 170.233.123.29 | Containers Docker do FreeRADIUS, um por provedor que usa RADIUS. |
| k3s-dev | 170.233.123.28 | Maquina nova para o K3s de desenvolvimento (Debian 13). Nenhum servico do Provix roda la sem prompt especifico. |

- NUNCA usar 45.169.83.155 (descomissionado).
- Nao confundir 170.233.123.28 (k3s-dev) com 170.233.123.29 (FreeRADIUS). Havia um alias antigo "freeradius" no ssh config do srv-dev apontando para .28: nao usar esse alias.
- Usuario SSH: root. Pasta do projeto: /var/www/provix/.

Estrutura do projeto:

```
/var/www/provix/
  apps/backend/     NestJS, porta 3001
  apps/frontend/    Next.js 14, porta 3000
  olt-service/      Python Flask, porta 5000 (OLTs Parks, ZTE e 2Flex)
  nfcom-service/    Python Flask, porta 5001 (NFCom)
  infra/            configuracoes de infraestrutura
  modulos/          documentacao .md de cada modulo (NAO vai ao git)
  certs/            certificados dos gateways (NAO vai ao git)
  deploy.sh         script de deploy
```

Apache faz proxy: /api para 127.0.0.1:3001/api, / para 127.0.0.1:3000 e /uploads para 127.0.0.1:3001/uploads.
Processos: PM2 (backend, frontend, olt-service, nfcom-service). Stack: NestJS/TypeScript, Next.js 14 com Tailwind e shadcn/ui, MariaDB com TypeORM multi-schema.

---

## 4. GIT E CODIGO EM PRODUCAO

- O repositorio https://github.com/LuizSoaresTI/provix e a fonte da verdade. A branch main e o codigo publicado. O remoto antigo LuizSoaresTI/provisx nao e este sistema.
- Nunca git add . nem git add -A nem git commit -a. Sempre caminhos explicitos.
- Commits pequenos, por tema, com mensagem no formato tipo(escopo): descricao.
- Push, avanco do main, reset, checkout, restore, stash, clean, rebase, merge e cherry-pick so quando o prompt mandar explicitamente. Force push e PROIBIDO. git reset --hard, git clean e apagar stash sao proibidos sem autorizacao explicita.
- NADA de codigo pode existir so no disco de um servidor. Proibido deixar trabalho sem commit rodando em producao.
- PROIBIDO copiar arquivos para a producao (rsync, scp, cp, editar direto). A producao recebe codigo pelo git pull da main em /root/provix no app-k3s, seguido do build das imagens e do rollout.
- A VPS 187.77.237.188 nao hospeda mais a aplicacao. Nao usar esse IP como producao.
- Nunca commitar segredos, .env, .env.local, certificados, dumps, backups, arquivos .bak ou logs.
- Arquivos que ficam so no srv-dev e nunca vao ao git: modulos/*.md, certs/, backups/.
- Compilacao de verificacao: tsc --noEmit --incremental false, para nao gerar arquivos .tsbuildinfo. Antes de nest build, remover dist e os tsbuildinfo (o script de build ja faz isso).

---

## 5. DEPLOY

- Fluxo unico: srv-dev, GitHub (https://github.com/LuizSoaresTI/provix, branch main) e app-k3s.
- No srv-dev, ./deploy.sh backend, ./deploy.sh frontend e ./deploy.sh all atualizam o PM2 local. O "all" NAO reinicia olt-service nem nfcom-service. Nunca dar pm2 restart sem rebuildar. Esse script nao publica a producao.
- Na producao, no app-k3s, com autorizacao de Luiz ou Carlos: git pull --ff-only origin main em /root/provix; docker build das imagens alteradas (backend, frontend, olt-service, nfcom-service); docker save | k3s ctr -n k8s.io images import; k3s kubectl -n provix-test set image. O frontend usa --build-arg NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api.
- Migrations em producao exigem autorizacao explicita e sempre comecam pelo schema bflink (homologacao). Nunca rodar migration em todos os provedores sem autorizacao.
- O deploy valida API e banco por GET https://app.provixisp.com.br/api/health. Se o rollout falhar, reporte antes de tentar qualquer alternativa.
- NEXT_PUBLIC_API_URL: ver secao 18.

---

## 6. CONEXAO SSH

- O Cursor acessa o srv-dev por SSH remoto (perfil srv-dev). Se a conexao falhar, importe a chave SSH primeiro (ssh-copy-id) antes de tentar de novo.
- O srv-dev acessa a producao pelo alias app-k3s (2.25.197.150), SOMENTE para as tarefas que o prompt mandar.
- O acesso ao k3s-dev usa a chave dedicada /root/.ssh/id_ed25519_k3sdev (alias k3s-dev). Nunca reutilizar a chave da producao para outros hosts.
- Nunca criar acesso novo nem usar chaves encontradas em outros lugares sem instrucao explicita.

---

## 7. BANCO DE DADOS

- NUNCA synchronize: true no TypeORM. Sempre false.
- NUNCA DROP TABLE, DROP DATABASE ou DROP SCHEMA sem confirmacao explicita de Luiz ou Carlos.
- Alteracoes de schema: exclusivamente por migrations versionadas em apps/backend/scripts/migrations/ (arquivos v0XX_descricao.js). Ja existem migrations ate v080. Novas migrations continuam a numeracao. Nunca alterar migrations existentes (v001 a v005 em particular).
- Sempre ADD COLUMN IF NOT EXISTS e CREATE TABLE IF NOT EXISTS (migrations idempotentes).
- Chaves primarias: INT UNSIGNED AUTO_INCREMENT. Nunca UUID.
- Schema central: provix_core. Schema por provedor: provix_isp_{slug}. Tabelas do RADIUS: provix_radius, multi-tenant por provider_slug.
- Queries SQL sempre com crases nas tabelas. Nunca SELECT *: campos explicitos.
- As credenciais do banco ficam SOMENTE nos arquivos .env (permissao 600). Nunca em documentacao, prompts, relatorios ou git (ver secao 8).
- O srv-dev usa um MariaDB LOCAL de desenvolvimento (DB_HOST=localhost). Nunca apontar o backend do srv-dev para o banco de producao.

---

## 8. SEGREDOS

- Nenhuma senha, token, chave de API, chave privada ou certificado pode aparecer neste arquivo, no CONTEXTO.md, em prompts, em relatorios, em modulos/*.md ou no git.
- Segredos vivem em .env e em arquivos protegidos (permissao 600, diretorios 700). Relatorios mostram apenas NOMES de variaveis, nunca valores.
- Se encontrar um segredo em texto puro em qualquer documentacao, reporte o arquivo e a linha SEM copiar o valor.
- Nunca copiar .env ou .env.local entre ambientes.
- OLTs: as senhas em olts.password e olts.enable_password estao em texto puro no banco, aceito conscientemente por Luiz. Nao alterar sem instrucao explicita.

---

## 9. REGRAS DE CODIGO

- Nunca usar emojis. Icones vem exclusivamente de lucide-react (nao existe pasta /icones).
- providerSlug sempre via decorator @ProviderSlug() do JWT, nunca por body ou query.
- Nunca console.log em codigo de producao.
- Sempre try/catch em operacoes com Mikrotik, OLT e servicos externos.
- Soft delete: nunca DELETE FROM em clientes, usuarios ou contratos.
- Dependencias com conflito: usar --legacy-peer-deps.
- Antes de alterar um arquivo existente, leia o arquivo completo.
- Nunca reverter implementacoes anteriores que estejam funcionando.

---

## 10. CORRECAO DE BUGS

- Corrija apenas o que foi apontado. Nao altere arquivos sem relacao com o problema.
- Depois da correcao, confirme que o restante do sistema continua funcionando.
- Se precisar excluir tabela, coluna ou dado permanentemente: informe o que e por que, e aguarde confirmacao explicita de Luiz ou Carlos. Nunca execute DROP sem ela.

---

## 11. MIKROTIK

- Suspensao: alterar o perfil PPPoE para "bloqueado". NUNCA desabilitar o usuario.
- Mikrotik offline nao bloqueia cadastro: salvar com mikrotik_sync = false.
- Erros do Mikrotik nao podem travar o sistema: try/catch e log.

---

## 12. OLT E RADIUS

- OLT Huawei: NestJS por SSH direto (biblioteca ssh2, SshExecutorService) em apps/backend/src/isp/olt/.
- OLTs Parks, ZTE e 2Flex: pelo microservico Python olt-service, porta 5000 (telnet).
- Nao criar novas conexoes diretas do Node para OLTs que ja tem driver no olt-service, e vice-versa. Qualquer mudanca nessa divisao e decisao dos arquitetos.
- Apache tem ProxyTimeout 300 para operacoes longas de OLT.
- RADIUS: FreeRADIUS em containers Docker na VM 170.233.123.29. As regras DOCKER-USER do firewall devem filtrar pelo IP interno do container, nunca pela porta do host, senao o isolamento entre provedores quebra.

---

## 13. BACKUP DO BANCO

- O backup automatico roda no srv-dev: timer do systemd provix-backup.timer, a cada 6 horas (00h, 06h, 12h e 18h), dump de cada schema por SSH a partir da VPS-BANCO, compressao zstd e criptografia GPG SOMENTE com a chave publica.
- Arquivos em /root/backup-provix/: bin/ (scripts), dumps/ (backups criptografados, retencao de 28 execucoes), recuperacao/ (chave privada, senha e kit de recuperacao), keys/ e gnupg-publico/ (chave publica).
- NAO alterar scripts, timer, service, dumps nem chaves sem instrucao explicita. NUNCA imprimir, copiar para outro lugar, versionar ou enviar ao armazenamento externo o conteudo de recuperacao/. Um envio externo futuro copia SOMENTE dumps/.
- Nenhum dado do banco em texto puro em disco durante backup ou teste de restauracao. Testes de restauracao rodam numa instancia descartavel em memoria (/dev/shm), nunca na instancia de desenvolvimento.
- A verificacao periodica usa o prompt de verificacao do backup.

---

## 14. INFRAESTRUTURA NOVA (DECISOES REGISTRADAS)

Estas decisoes orientam o planejamento, mas NADA delas e implementado sem prompt especifico.

- Orquestracao: K3s (Kubernetes leve), com etcd embutido para crescer a 3 nos sem reinstalar. O k3s-dev (170.233.123.28) e o cluster de desenvolvimento de 1 no.
- Banco isolado em servidores proprios (MariaDB primario e replica, com arbitro para failover), nunca no mesmo servidor da aplicacao.
- Aplicacao em containers, um container atendendo um grupo de ate 10 provedores.
- A aplicacao em producao roda no app-k3s (2.25.197.150), namespace provix-test, a partir da main.
- Antes de rodar mais de uma instancia da aplicacao, os 7 crons do backend precisam de um papel de scheduler (senao duplicam cobranca, multa e suspensao). O PIX do Lytex usa o binario pdftoppm (poppler-utils), que a imagem precisa incluir.

---

## 15. IDENTIDADE VISUAL

- Cor primaria: #DC2626 (vermelho).
- Sidebar: fundo preto (#0a0a0a claro, #111111 escuro), hover laranja #F97316.
- Modo padrao: escuro.

---

## 16. DOCUMENTACAO OBRIGATORIA

Toda alteracao gera um arquivo .md em modulos/ no srv-dev, no formato modulo-XX-descricao.md (a numeracao continua; o ultimo numero conhecido no momento desta versao e 131).
- Os arquivos .md de modulos/ NAO vao ao git nem ao servidor de producao: ficam so no srv-dev.
- O arquivo contem: nome e descricao, o que foi implementado ou alterado, arquivos criados e modificados, endpoints criados e observacoes importantes.
- Documentacao tecnica de referencia (colecoes Postman, manuais de hardware) fica em docs/ e essa SIM e versionada.
- Nunca colocar segredos na documentacao.

---

## 17. PROVEDORES ATIVOS

| Provedor | Slug | Observacao |
|----------|------|------------|
| bflink | bflink | Homologacao e teste. Sempre o primeiro em migrations e deploys de teste. |
| SuperGet | superget | Producao real, cobranca real, gateway Sicoob. |
| Hi Digital | hi-digital | Cliente real. |
| LV Telecom | lv-telecom | Ativo. |
| Carlos Net | carlos-net | Usa FreeRADIUS e Lytex como gateway ativo. |
| MK-Auth import | mkauth-import-test | Teste de importacao. |

Gateways em uso: Sicoob, Efi, Asaas, Lytex e Interno. Integracao com WhatsApp: n8n e a camada de integracao com a Evolution API (decisao consciente, nao e gambiarra).

---

## 18. REGRA CRITICA - NEXT_PUBLIC_API_URL

NUNCA usar IP direto ou HTTP no NEXT_PUBLIC_API_URL. O valor correto e SEMPRE:

```
NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api
```

Nunca usar http://170.233.123.26/api, http://2.25.197.150/api, http://187.77.237.188/api, http://localhost:3001/api ou qualquer URL com HTTP ou com IP.
Antes de qualquer deploy do frontend, verifique .env.local e .env.production. Se o valor nao for exatamente o acima, corrija ANTES de buildar. Mixed Content (HTTP em pagina HTTPS) bloqueia todas as requisicoes do sistema.

---

## 19. LICOES REGISTRADAS

- Codigo rodando em producao fora do git ja causou perda de rastreabilidade (cerca de 75 arquivos). Regra: tudo passa por commit e pelo main.
- O Cursor ja implementou funcionalidades fora do escopo do prompt, causando regressao. Regra: pare e reporte qualquer coisa fora do escopo.
- Lytex nao documenta assinatura de webhook: sempre confirmar pagamento por consulta autenticada (consultarFatura) antes de baixar.
- Bug do boleto Sicoob (404 intermitente do gateway) esta encerrado: nao reabrir sem novo sintoma.
- O TypeORM nao usa pool por schema: as consultas trocam de schema na mesma conexao.

---

*Provix - REGRAS.md v2 - atualizado em 2026-12-16*
