# Provix — Regras do Projeto para o Cursor

> Este arquivo define as regras obrigatórias de trabalho no projeto Provix.
> Leia este arquivo antes de qualquer tarefa, junto com o CONTEXTO.md e os arquivos da pasta modulos/.

---

## 1. PAPEIS NO PROJETO

- Claude e Luiz sao os programadores do projeto. Eles definem a logica, a arquitetura e as decisoes do sistema.
- Cursor e o executor. Recebe os prompts com instrucoes detalhadas e implementa o codigo.
- O Cursor nao deve tomar decisoes de arquitetura por conta propria. Se houver duvida, perguntar antes de implementar.
- Bugs e problemas encontrados em atualizacoes serao mostrados por Luiz ao Cursor para correcao.

---

## 2. CORRECAO DE BUGS

- Se uma atualizacao causar bug ou problema, Luiz ira descrever o problema ao Cursor.
- O Cursor deve corrigir apenas o que foi apontado — nao alterar outros arquivos que nao tenham relacao com o problema.
- Nunca reverter implementacoes anteriores que estejam funcionando para corrigir um bug.
- Sempre confirmar apos a correcao que o restante do sistema continua funcionando.

---

## 3. ICONES E VISUAL

- Nao usar emojis em nenhuma parte do codigo — nem no frontend, nem em mensagens, nem em logs.
- Icones devem vir exclusivamente da pasta `/icones` do projeto.
- A identidade visual do Provix e:
  - Vermelho principal: #DC2626
  - Tema escuro por padrao
  - Sidebar preta: #0a0a0a
  - Hover laranja (modo claro): #F97316

---

## 4. CUIDADO COM O PROJETO

- Nunca alterar arquivos de modulos ja concluidos sem instrucao explicita.
- Nunca rodar `synchronize: true` no TypeORM.
- Nunca rodar `DROP TABLE`, `DROP DATABASE` ou `DROP SCHEMA` sem confirmacao explicita de Luiz.
- Sempre usar `ADD COLUMN IF NOT EXISTS` e `CREATE TABLE IF NOT EXISTS`.
- Soft delete em todos os registros — nunca `DELETE FROM` em clientes, usuarios ou contratos.
- O `providerSlug` sempre vem do JWT via `@ProviderSlug()` decorator — nunca aceitar do body ou query param.
- Antes de qualquer alteracao em arquivo existente, ler o arquivo completo para entender o contexto.
- Em caso de duvida sobre o impacto de uma mudanca, perguntar antes de implementar.

### Exclusao de tabelas ou colunas

Se for necessario excluir uma tabela, coluna ou dado permanentemente:
1. Informar qual tabela ou coluna precisa ser excluida
2. Explicar o motivo da exclusao
3. Aguardar confirmacao de Luiz antes de executar qualquer comando
4. Nunca executar DROP sem confirmacao explicita

---

## 5. DOCUMENTACAO OBRIGATORIA

- Toda atualizacao ou alteracao deve gerar um arquivo `.md` de documentacao.
- O arquivo deve ficar na pasta `/var/www/html/provix/modulos/` (ambiente local).
- Nomenclatura obrigatoria:
  - Novo modulo: `modulo-10.md`, `modulo-09-2.md`
  - Atualizacao de modulo existente: `modulo-10-atualizacao.md`, `modulo-05-correcao-suspensao.md`
  - Correcao pontual: `correcao-badge-suspenso.md`, `correcao-status-contrato.md`
- O arquivo `.md` deve conter obrigatoriamente:
  - Nome e descricao do modulo/atualizacao
  - O que foi implementado ou alterado
  - Arquivos criados e arquivos modificados
  - Endpoints criados (se houver)
  - Observacoes importantes
- Os arquivos `.md` sao apenas para documentacao local — nao precisam ser enviados ao servidor.

---

## 6. DEPLOY — REGRAS OBRIGATORIAS

### Upload para o servidor

- Todo codigo novo deve ser enviado ao servidor via SCP antes do build.
- O build nunca roda na maquina local — apenas no servidor remoto.
- Nunca rodar `npm install`, `npm run build` ou `pm2 restart` localmente.

### Script de deploy (usar sempre)

Apos enviar os arquivos via SCP, executar no servidor:

```bash
cd /var/www/provix

# Apenas frontend:
./deploy.sh frontend

# Apenas backend:
./deploy.sh backend

# Backend + frontend:
./deploy.sh all
```

### Frontend — regras criticas

- Sempre rodar `rm -rf .next` antes de buildar o frontend.
- Nunca dar apenas `pm2 restart` sem rebuildar — o build antigo causara erros.
- Apos deploy do frontend, limpar o cache do navegador (Ctrl+Shift+R).

### Variavel de ambiente

- `NEXT_PUBLIC_API_URL` deve sempre apontar para `http://45.169.83.155/api` (via Apache).
- Nunca apontar diretamente para a porta `3001`.
- Alterar o `.env.local` exige rebuild obrigatorio do frontend.

---

## 7. CONEXAO SSH

### Acesso padrao

```bash
ssh root@45.169.83.155
```

Aguardar Luiz digitar a senha — nunca automatizar.

### Se a conexao SSH falhar

Executar a importacao da chave SSH antes de tentar novamente:

```bash
ssh-copy-id root@45.169.83.155
```

---

## 8. BANCO DE DADOS

- Senha do MariaDB: Pr0v1x2026SecureDB
- Schema central: provix_core
- Schema por provedor: provix_isp_{slug} (ex: provix_isp_bflink)
- Migrations sempre via script `.js` em `apps/backend/scripts/`
- Nunca executar migrations direto no MySQL sem script versionado
- Sempre executar migrations para todos os provedores ativos em `provix_core.providers`

---

## 9. ESTRUTURA DO SERVIDOR

```
/var/www/provix/
├── apps/
│   ├── backend/     → NestJS porta 3001
│   └── frontend/    → Next.js porta 3000
├── modulos/         → documentacao .md de cada modulo
├── certs/           → certificados .p12 dos gateways
└── deploy.sh        → script de deploy
```

- Apache faz proxy: `/api` → `127.0.0.1:3001` e `/` → `127.0.0.1:3000`
- Acesso externo sempre pela porta 80: `http://45.169.83.155`

---

## 10. BOAS PRATICAS GERAIS

- Ler todos os arquivos relevantes antes de escrever codigo.
- Nao criar arquivos desnecessarios — cada arquivo deve ter uma responsabilidade clara.
- Nao deixar `console.log` de debug no codigo de producao.
- Erros do Mikrotik nao devem travar o sistema — tratar com try/catch e logar.
- Sempre usar `--legacy-peer-deps` no `npm install` do backend.
- Queries SQL sempre com backticks nas tabelas.
- Nunca usar `SELECT *` em queries de producao — sempre especificar as colunas.

---

## 11. MODULOS CONCLUIDOS (nao alterar sem instrucao)

| Modulo | Descricao |
|--------|-----------|
| 01 | Base NestJS + Next.js + JWT + autenticacao |
| 02 | Gestao de provedores e planos SaaS |
| 03 | Clientes e contratos |
| 04 | Financeiro — faturas |
| 05 | Rede — POP, NAS, Mikrotik RouterOS |
| 06 | Formulario unificado cliente + contrato + OS |
| 08 | Planos de servico com promocao |
| 09.1 | Integracao Gerencianet Efi — PIX + Boleto + Webhook |
| 10 | Gestao de usuarios e permissoes |
| Corr. | Suspensao PPPoE + perfil suspenso no Mikrotik |
| Corr. | Badge SUSPENSO + logs de conexao |
| Corr. | Ocorrencias + Ordem de Servico + impressao OS |
| Corr. | Deploy script + anti-cache + NEXT_PUBLIC_API_URL |

---

## 12. PROXIMOS MODULOS

| Modulo | Descricao | Status |
|--------|-----------|--------|
| 07 | Contrato PDF com CKEditor | Pendente |
| 09.2 | Integracao Asaas | Prompt pronto |
| 09.3 | Scheduler de cobrancas automaticas | Pendente |

---

*Provix — Arquivo de regras para o Cursor — atualizado em 04/06/2026*
