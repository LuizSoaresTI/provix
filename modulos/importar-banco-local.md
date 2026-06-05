# Importar banco Provix no MariaDB local

## Por que o dump completo do phpMyAdmin falhou

O arquivo exportado inclui o banco **`phpmyadmin`** (tabelas `pma__*`). O phpMyAdmin não conseguiu exportar os dados e gravou linhas como:

```text
-- Erro ao ler dados para tabela phpmyadmin.pma__bookmark: #1064 ...
```

Essas linhas **não são SQL válido** para importar. O Provix só precisa de:

- `provix_core`
- `provix_isp_bflink` (e outros `provix_isp_*` se existirem)

**Não importe** o banco `phpmyadmin` no ambiente de desenvolvimento.

---

## Opção 1 — Exportar de novo (recomendado)

No phpMyAdmin:

1. Aba **Exportar**
2. Método: **Personalizado**
3. Bancos: marque **somente** `provix_core` e `provix_isp_bflink`
4. Marque **Estrutura** e **Dados**
5. Desmarque `phpmyadmin`
6. Salve como `provix-backup.sql`

Depois no terminal:

```bash
cd /var/www/html/provix/apps/backend

# Se pedir senha do root do MariaDB, use a do seu sistema
sudo bash scripts/import-provix-dump.sh /caminho/para/provix-backup.sql
```

---

## Opção 2 — Limpar o dump “completo” que você já tem

Se o arquivo ainda contém `phpmyadmin` no início:

```bash
cd /var/www/html/provix/apps/backend
bash scripts/extract-provix-dump.sh /caminho/backup-completo.sql
sudo bash scripts/import-provix-dump.sh /caminho/provix-only.sql
```

O script `extract-provix-dump.sh` corta tudo **a partir de** `CREATE DATABASE ... provix_core` e remove linhas de erro do phpMyAdmin.

---

## Alinhar com o `.env`

O backend usa (`apps/backend/.env`):

```env
DB_HOST=localhost
DB_USER=provix
DB_PASS=<mesma senha configurada no MariaDB>
DB_NAME=provix_core
```

O script `import-provix-dump.sh` cria o usuário `provix@localhost` com a senha do `.env` e importa o SQL.

Teste manual:

```bash
mysql -u provix -p -h localhost provix_core -e "SELECT email FROM users LIMIT 1;"
```

Deve retornar `admin@provix.com.br`.

---

## Depois da importação

```bash
export PATH="$HOME/.local/node-v22/bin:$PATH"
cd /var/www/html/provix/apps/backend
npm run start:dev
```

Login Super Admin (do dump): `admin@provix.com.br` (senha é a que estava no servidor de origem).

---

## Erro `Access denied for user 'provix'@'localhost'`

Significa que o usuário ainda não existe ou a senha do `.env` não confere. Rode:

```bash
sudo bash scripts/setup-local-mariadb.sh
# ou
sudo bash scripts/import-provix-dump.sh seu-arquivo.sql
```
