# Provix — Regras do Projeto para o Cursor

> Leia este arquivo antes de qualquer tarefa, junto com CONTEXTO.md e todos os arquivos da pasta modulos/.
> Estas regras sao obrigatorias e nao podem ser ignoradas.

---

## 1. PAPEIS NO PROJETO

- Claude e Luiz sao os arquitetos do sistema — definem logica, arquitetura e decisoes tecnicas.
- O Cursor e o executor — recebe os prompts e implementa o codigo.
- O Cursor nao toma decisoes de arquitetura por conta propria. Em caso de duvida, perguntar antes de implementar.
- Bugs e problemas encontrados serao descritos por Luiz ao Cursor para correcao.

---

## 2. CONSCIENCIA SITUACIONAL — OBRIGATORIO ANTES DE QUALQUER TAREFA

O Cursor esta conectado ao servidor de desenvolvimento via SSH remoto (perfil: srv-dev).
Nao existe etapa de upload ou SCP. O Cursor edita e executa tudo diretamente no servidor.

Antes de escrever ou alterar qualquer arquivo:

1. Ler REGRAS.md, CONTEXTO.md e todos os arquivos em modulos/
2. Listar a estrutura de diretorios relevante para a tarefa
3. Ler os arquivos que serao alterados antes de modifica-los
4. Verificar migrations existentes antes de criar novas
5. Verificar modulos existentes no backend e frontend antes de criar novos
6. So entao comecar a implementar

Nunca assumir que um arquivo existe ou tem determinado conteudo — sempre verificar primeiro.

---

## 3. AMBIENTE DO SERVIDOR

| Item | Valor |
|------|-------|
| Conexao | SSH remoto — perfil: srv-dev |
| IP (dev) | 170.233.123.26 |
| VPS-APP (producao) | 187.77.237.188 (vps-app-provix) |
| Usuario SSH | root |
| Pasta do projeto | /var/www/provix/ |
| Backend | /var/www/provix/apps/backend (porta 3001) |
| Frontend | /var/www/provix/apps/frontend (porta 3000) |
| OLT Huawei | NestJS SSH direto — apps/backend/src/isp/olt/ |
| Microservico NFCom | /var/www/provix/nfcom-service (porta 5001) |
| Dominio | app.provixisp.com.br (SSL Let's Encrypt) |
| Proxy reverso | Apache2 |
| Processos | PM2 + systemd |
| Banco de dados | MariaDB 11.8 |

Estrutura do projeto:

```
/var/www/provix/
├── apps/backend/    -> NestJS porta 3001
├── apps/frontend/   -> Next.js porta 3000
├── nfcom-service/   -> Python Flask porta 5001 (NFCom)
├── modulos/         -> documentacao .md de cada modulo
├── certs/           -> certificados .p12 dos gateways
└── deploy.sh        -> script de deploy
```

Apache faz proxy: /api -> 127.0.0.1:3001 e / -> 127.0.0.1:3000

---

## 4. DEPLOY

- O Cursor esta no servidor — nao existe upload via SCP.
- Apos finalizar as alteracoes, rodar ./deploy.sh no terminal.
- Opcoes do script:

```bash
./deploy.sh frontend   # apenas frontend
./deploy.sh backend    # apenas backend
./deploy.sh all        # backend + frontend
```

- Sempre rodar rm -rf .next antes de buildar o frontend.
- Nunca dar pm2 restart sem rebuildar — o build antigo causara erros.
- Se o deploy.sh falhar, reportar ao Luiz antes de tentar alternativa.
- NEXT_PUBLIC_API_URL deve sempre apontar para https://app.provixisp.com.br/api — nunca direto para porta 3001.

### DEPLOY EM PRODUCAO (rsync)

NUNCA copiar `.env.local` do srv-dev para producao (frontend).
NUNCA copiar `.env` do backend entre ambientes — o de producao tem `DB_HOST` do banco remoto.

Comando correto para sincronizar o **backend**:

```bash
rsync -az --exclude node_modules --exclude dist --exclude .env \
  /var/www/provix/apps/backend/ \
  root@187.77.237.188:/var/www/provix/apps/backend/
```

Comando correto para sincronizar o **frontend**:

```bash
rsync -az --exclude node_modules --exclude .next --exclude .env.local \
  /var/www/provix/apps/frontend/ \
  root@187.77.237.188:/var/www/provix/apps/frontend/
```

Checklist obrigatorio apos rsync e antes de buildar em producao:

1. Conferir `.env` do backend: `grep DB_HOST /var/www/provix/apps/backend/.env` — em producao deve ser `187.77.238.94`, nunca `localhost`
2. Conferir `.env.local` do frontend: `cat /var/www/provix/apps/frontend/.env.local`
3. Confirmar que o valor e exatamente: `NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api`
4. Nunca usar IP direto, HTTP ou URL do srv-dev em producao
5. Rodar `./deploy.sh` no servidor de producao — o script valida API + banco via `GET /api/health`
6. Verificar no DevTools que chamadas vao para `https://app.provixisp.com.br/api`

---

## 5. CONEXAO SSH

Se a conexao SSH falhar, executar antes de tentar novamente:

```bash
ssh-copy-id root@170.233.123.26    # srv-dev (Cursor)
ssh-copy-id root@187.77.237.188    # VPS-APP (producao)
```

---

## 6. BANCO DE DADOS

- NUNCA usar synchronize: true no TypeORM — sempre false.
- NUNCA executar DROP TABLE, DROP DATABASE ou DROP SCHEMA sem confirmacao explicita de Luiz.
- Sempre usar ADD COLUMN IF NOT EXISTS e CREATE TABLE IF NOT EXISTS.
- Alteracoes de schema: exclusivamente via migrations versionadas.
- Migrations existentes (v001 a v005): nunca alterar.
- Novas migrations: v006_descricao.sql, v007_descricao.sql, etc.
- Executar migrations para todos os provedores ativos em provix_core.providers.
- Chaves primarias: INT UNSIGNED AUTO_INCREMENT — nunca UUID.
- Schema central: provix_core
- Schema por provedor: provix_isp_{slug} (ex: provix_isp_bflink, provix_isp_superget)

| Item | Valor |
|------|-------|
| Usuario | provix |
| Senha | Pr0v1x2026SecureDB |

---

## 7. REGRAS DE CODIGO

- Nunca usar emojis — icones vem exclusivamente da pasta /icones do projeto.
- Nunca alterar modulos concluidos sem instrucao explicita dos arquitetos.
- providerSlug sempre via @ProviderSlug() decorator do JWT — nunca via body ou query param.
- Nunca usar SELECT * — sempre especificar os campos.
- Nunca deixar console.log em codigo de producao.
- Sempre usar try/catch em operacoes com Mikrotik, OLT e servicos externos.
- Soft delete em todos os registros — nunca DELETE FROM em clientes, usuarios ou contratos.
- Dependencias com conflito: usar --legacy-peer-deps.
- Queries SQL sempre com backticks nas tabelas.
- Antes de alterar qualquer arquivo existente, ler o arquivo completo primeiro.

---

## 8. CORRECAO DE BUGS

- Corrigir apenas o que foi apontado — nao alterar arquivos sem relacao com o problema.
- Nunca reverter implementacoes anteriores que estejam funcionando.
- Confirmar apos a correcao que o restante do sistema continua funcionando.

---

## 9. EXCLUSAO DE TABELAS OU COLUNAS

Se for necessario excluir tabela, coluna ou dado permanentemente:

1. Informar qual tabela ou coluna precisa ser excluida
2. Explicar o motivo
3. Aguardar confirmacao explicita de Luiz
4. Nunca executar DROP sem confirmacao

---

## 10. MIKROTIK

- Suspensao: alterar perfil PPPoE para "bloqueado" — NUNCA desabilitar o usuario.
- Mikrotik offline nao bloqueia cadastro — salvar com mikrotik_sync = false.
- Erros do Mikrotik nao devem travar o sistema — tratar com try/catch e logar.

---

## 11. OLT HUAWEI

OLT Huawei, via NestJS direto por SSH:

- Comunicacao via SSH direto do NestJS usando a biblioteca ssh2, atraves do SshExecutorService.
- Nao existe microservico Python separado para OLT, diferente do NFCom, que usa microservico na porta 5001.
- Modulo em apps/backend/src/isp/olt/
- Componentes: OltService, OnuService, SshExecutorService, OltTemplatesService, AuthorizedOnusService
- Apache tem ProxyTimeout 300 configurado para operacoes longas de SSH/OLT.

---

## 12. IDENTIDADE VISUAL

- Cor primaria: #DC2626 (vermelho)
- Sidebar: fundo preto (#0a0a0a claro / #111111 escuro), hover laranja #F97316
- Modo padrao: escuro (dark mode)

---

## 13. DOCUMENTACAO OBRIGATORIA

Toda atualizacao ou alteracao deve gerar um arquivo .md em modulos/:

- Novo modulo: modulo-10.md
- Atualizacao: modulo-10-atualizacao.md
- Correcao: correcao-badge-suspenso.md

O arquivo deve conter:
- Nome e descricao do modulo/atualizacao
- O que foi implementado ou alterado
- Arquivos criados e arquivos modificados
- Endpoints criados (se houver)
- Observacoes importantes

Os arquivos .md nao precisam ser enviados ao servidor — ficam apenas no repositorio.

---

## 14. MODULOS CONCLUIDOS — NAO ALTERAR SEM INSTRUCAO

| Modulo | Descricao |
|--------|-----------|
| 01 | Base NestJS + Next.js + JWT + autenticacao |
| 02 | Gestao de provedores e planos SaaS |
| 03 | Clientes e contratos |
| 04 | Financeiro — faturas |
| 05 | Rede — POP, NAS, Mikrotik RouterOS |
| 06 | Formulario unificado cliente + contrato + OS |
| 07 | OLT Huawei GPON via NestJS SSH (SshExecutorService) |
| 08 | Planos de servico com promocao |
| 09.1 | Integracao Gerencianet Efi — PIX + Boleto + Webhook |
| 10 | Gestao de usuarios e permissoes |
| Corr. | Suspensao PPPoE + perfil suspenso no Mikrotik |
| Corr. | Badge SUSPENSO + logs de conexao |
| Corr. | Ocorrencias + Ordem de Servico + impressao OS |
| Corr. | Deploy script + anti-cache + NEXT_PUBLIC_API_URL |

---

## 15. PROXIMOS MODULOS

| Modulo | Descricao | Status |
|--------|-----------|--------|
| 09.2 | Integracao Asaas | Prompt pronto |
| 09.3 | Scheduler de cobrancas automaticas | Pendente |
| 11 | API Publica | Pendente |

---

## 16. PROVEDORES ATIVOS

| Provedor | Slug | Observacao |
|----------|------|------------|
| bflink | bflink | Provedor de teste — admin: Ramon@bflink.com.br |
| SuperGet | superget | Primeiro provedor real |

---

*Provix — REGRAS.md — atualizado em 11/06/2026*

---

## 17. REGRA CRITICA — NEXT_PUBLIC_API_URL

NUNCA usar IP direto ou HTTP no NEXT_PUBLIC_API_URL.

O valor correto e SEMPRE:
```
NEXT_PUBLIC_API_URL=https://app.provixisp.com.br/api
```

NUNCA usar:
- http://170.233.123.26/api
- http://187.77.237.188/api
- http://localhost:3001/api
- Qualquer URL com HTTP (sem S)
- Qualquer URL com IP diretamente

Antes de qualquer deploy do frontend, verificar o arquivo .env.local ou .env.production:
```bash
cat /var/www/provix/apps/frontend/.env.local
cat /var/www/provix/apps/frontend/.env.production
```

Se o valor nao for exatamente https://app.provixisp.com.br/api, CORRIGIR ANTES de buildar.

Mixed Content (HTTP em pagina HTTPS) bloqueia todas as requisicoes do sistema.
Esta regra nao pode ser ignorada sob nenhuma circunstancia.