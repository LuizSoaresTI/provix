export const OPERATION_MANUAL = `# Provix — Manual de Operacao
## Portal do Provedor

**Versao:** v1.0.0-beta  
**Data:** 08/06/2026

---

## 1. ACESSO AO SISTEMA

Acesse o sistema pelo navegador. Na tela de login:
- Selecione **Provedor**
- Informe seu **email** e **senha**
- Clique em **Entrar**

---

## 2. DASHBOARD

A tela inicial exibe:
- **Total de Clientes** — quantidade total cadastrada
- **Clientes Ativos** — clientes com contrato ativo
- **Contratos Ativos** — contratos em vigor
- **Receita do Mes** — total recebido no mes atual
- **Faturas Pendentes** — faturas aguardando pagamento
- **Faturas Vencidas** — faturas em atraso
- **Ocorrencias Abertas** — chamados em aberto
- **Ultimos Clientes** — lista dos ultimos cadastrados
- **Atividade Recente** — ultimas acoes do sistema

---

## 3. CLIENTES

### 3.1 Cadastrar novo cliente

1. Clique em **Novo Cliente** no dashboard ou menu Clientes
2. Preencha os dados pessoais (nome, CPF/CNPJ, telefone, endereco)
3. Preencha os dados do contrato (POP, NAS, plano, login PPPoE, senha PPPoE)
4. Informe o **portador** (gateway de pagamento) e tipo (**Boleto** ou **Carne**)
5. Selecione o **dia de vencimento** e a **data de inicio**
6. Marque **Gerar Ocorrencia de instalacao** se desejar criar uma OS automaticamente
7. Clique em **Salvar**

### 3.2 Abas do cadastro do cliente

| Aba | Conteudo |
|-----|----------|
| Dados | Informacoes pessoais e endereco |
| Contratos | Lista de contratos do cliente |
| Financeiro | Faturas, PIX, boleto, comprovantes |
| Ocorrencias | Chamados de atendimento |
| Documentos | Arquivos anexados |
| Anotacoes | Notas internas |
| Historico | Log de todas as acoes |

### 3.3 Pesquisa rapida

Use a caixa de pesquisa na sidebar para buscar por:
- Nome do cliente
- ID do contrato (ex: 1 ou #1)
- Telefone
- Login PPPoE

---

## 4. CONTRATOS

### 4.1 Abas do contrato

| Aba | Conteudo |
|-----|----------|
| Servico | Dados do plano, PPPoE, gateway |
| Informacoes Tecnicas | Conexao PPPoE, logs, FTTx/ONU |

### 4.2 Acoes do contrato

| Acao | Quando usar |
|------|-------------|
| **Ativar** | Contrato inativo — habilita PPPoE no Mikrotik |
| **Suspender** | Cliente inadimplente — muda profile para suspenso |
| **Reativar** | Contrato suspenso — restaura profile original |
| **Cancelar** | Encerrar o contrato |
| **Reativar** (cancelado) | Retorna como inativo para reprocessamento |
| **Gerar Contrato** | Gera PDF do contrato para assinatura |
| **Trocar Plano** | Altera o plano do cliente com proporcional |

### 4.3 Trocar login ou senha PPPoE

Na aba Servico, clique em **Alterar Login** ou **Alterar Senha**. O sistema atualiza automaticamente no banco e no Mikrotik. O cliente sera desconectado e precisara reconectar.

### 4.4 Acesso remoto ao equipamento

Na aba Informacoes Tecnicas, clique no **IP do cliente**.
- **Sim, estou na mesma rede** → abre diretamente o equipamento
- **Nao** → cria redirecionamento NAT no Mikrotik com tempo limite

---

## 5. FINANCEIRO

### 5.1 Gerar PIX

1. Acesse o cliente → aba Financeiro
2. Selecione o gateway e clique em **Gerar PIX**
3. O QR Code aparece para o cliente escanear
4. Quando pago via Asaas ou Efi → baixa automatica via webhook
5. Quando pago via Cobranca Interna → baixa manual pelo operador

### 5.2 Gerar Boleto

1. Acesse o cliente → aba Financeiro
2. Selecione o gateway e clique em **Gerar Boleto PIX**
3. O boleto e gerado com QR Code PIX embutido
4. Envie para o cliente por WhatsApp ou email

### 5.3 Gerar Carne

1. Ao ativar um contrato com gateway=Cobranca Interna e tipo=Carne
2. O sistema pergunta se deseja gerar o carne automaticamente
3. Selecione a quantidade de meses (6, 12 ou personalizado)
4. O sistema calcula o proporcional da primeira parcela
5. Confirme e imprima a capa + boletos

Use **Imprimir Carne (com capa)** para reimprimir faturas ja geradas sem criar novas.

### 5.4 Baixa manual

1. Acesse o cliente → aba Financeiro
2. Clique em **Baixa Manual** na fatura desejada
3. Informe a data do pagamento
4. Confirme — o comprovante fica disponivel para impressao

### 5.5 Trocar plano com faturas pendentes

1. Acesse o contrato → aba Servico → **Trocar Plano**
2. Selecione o novo plano
3. O sistema mostra as faturas pendentes e o preview do novo plano
4. Escolha cancelar as faturas antigas ou manter
5. O profile PPPoE e atualizado automaticamente no Mikrotik

---

## 6. OCORRENCIAS E ORDENS DE SERVICO

### 6.1 Abrir ocorrencia

1. Acesse o cliente → aba Ocorrencias
2. Clique em **Nova Ocorrencia**
3. Selecione o contrato, tipo (remota ou presencial), titulo e descricao
4. Clique em **Cadastrar**

### 6.2 Ordem de Servico dentro da Ocorrencia

1. Acesse a ocorrencia
2. Clique em **Nova OS**
3. Preencha motivo, tecnico responsavel, data agendada
4. Imprima a OS para o tecnico levar a campo

---

## 7. REDE — MIKROTIK

### 7.1 Suspensao automatica

O sistema pode verificar clientes inadimplentes conforme configuracao do gateway. Clientes com fatura vencida alem da tolerancia configurada podem ser suspensos automaticamente. O profile PPPoE e alterado para suspenso no Mikrotik.

### 7.2 Configurar tolerancia de bloqueio

Acesse **Configuracoes → Gateway** e ajuste o campo **Dias de tolerancia apos vencimento**.

---

## 8. OLT — FIBRA GPON

### 8.1 Provisionar ONU

1. Acesse o contrato do cliente → aba **FTTx / ONU**
2. Clique em **Buscar ONU** na OLT desejada
3. Aguarde a lista de ONUs em auto-find
4. Clique em **Selecionar** na ONU do cliente
5. Preencha os dados adicionais (lineprofile, srvprofile, VLAN)
6. Selecione o **template** de provisionamento
7. Clique em **Ver Preview** para conferir o script
8. Clique em **Provisionar**

### 8.2 ONUs Autorizadas

Acesse **Configuracoes → OLTs → ONU Autorizadas** para ver todas as ONUs provisionadas.

---

## 9. RELATORIOS

Acesse o menu **Relatorios** na sidebar.

| Categoria | Relatorios disponiveis |
|-----------|----------------------|
| Financeiro | Boletos Recebidos, Cancelados, Baixados |
| Contratos | Ativacoes, Cancelamentos |
| Atendimento | Ocorrencias, Ordens de Servico |
| Tecnico | Logs PPPoE, Clientes Conectados, IP Fixo |
| FTTH | ONU, ONU Sinal |

Para gerar um relatorio:
1. Selecione o tipo no menu
2. Informe a data de inicio e fim
3. Clique em **Gerar Relatorio**
4. Exporte em **PDF** ou **Excel**

---

## 10. CONFIGURACOES

| Item | Funcao |
|------|--------|
| Planos de Servico | Cadastrar e editar planos de internet |
| Gateway de Pagamento | Configurar Efi, Asaas ou Cobranca Interna |
| Usuarios | Cadastrar operadores, tecnicos, financeiro |
| Empresa | Logo, dados e textos para documentos |
| OLTs | Cadastrar OLTs e templates de provisionamento |
| Manual de Operacao | Este manual |

---

*Provix v1.0.0-beta — Manual de Operacao — NOC Tecnologia Inteligente*
`;
