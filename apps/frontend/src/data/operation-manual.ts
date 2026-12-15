export type ManualTocItem = {
  id: string;
  label: string;
  children?: { id: string; label: string }[];
};

function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Extrai sumario a partir dos headings ## e ### do markdown. */
export function buildManualToc(markdown: string): ManualTocItem[] {
  const lines = markdown.split('\n');
  const toc: ManualTocItem[] = [];
  let current: ManualTocItem | null = null;

  for (const line of lines) {
    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) {
      const label = h2[1].trim();
      current = { id: slugify(label), label, children: [] };
      toc.push(current);
      continue;
    }
    const h3 = line.match(/^###\s+(.+)$/);
    if (h3 && current) {
      const label = h3[1].trim();
      current.children = current.children || [];
      current.children.push({ id: slugify(label), label });
    }
  }
  return toc;
}

export const OPERATION_MANUAL = `# Provix — Manual de Operacao
## Portal do Provedor

**Versao:** v1.2.1  
**Data:** 12/08/2026

---

## 1. ACESSO AO SISTEMA

Acesse o sistema pelo navegador. Na tela de login:
- Selecione **Provedor**
- Informe seu **email** e **senha**
- Clique em **Entrar**

Perfis comuns: Administrador, Operador, Tecnico e Financeiro (permissoes variam por tela).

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
- **Clientes por NAS** — online, offline, suspensos e cancelados
- **Pendentes de recolhimento** — comodatos a recolher (estoque)
- **Ultimos Clientes** — lista dos ultimos cadastrados
- **Atividade Recente** — ultimas acoes do sistema

---

## 3. CLIENTES

### 3.1 Cadastrar novo cliente

1. Clique em **Novo Cliente** no dashboard ou menu Clientes
2. Preencha os dados pessoais (nome, CPF/CNPJ, telefone, endereco)
3. Preencha os dados do contrato: escolha o **POP primeiro** (o select de plano so habilita depois), depois NAS, plano, login PPPoE e senha PPPoE
4. Informe o **portador** (gateway/conta de pagamento) e tipo (**Boleto** ou **Carne**)
5. Selecione o **dia de vencimento** e a **data de inicio**
6. Marque **Gerar Ocorrencia de instalacao** se desejar criar uma OS automaticamente
7. Clique em **Salvar**

### 3.2 Abas do cadastro do cliente

| Aba | Conteudo |
|-----|----------|
| Dados | Informacoes pessoais e endereco |
| Contratos | Lista de contratos do cliente |
| Financeiro | Faturas, PIX, boleto, comprovantes |
| Equipamentos | Itens de estoque/comodato vinculados |
| Ocorrencias | Chamados de atendimento |
| Documentos | Arquivos anexados |
| Anotacoes | Notas internas |
| Historico | Log de todas as acoes |
| Trafego | Extrato de trafego PPPoE |

### 3.3 Consulta

Menu **Consulta**, abaixo de Pre-cadastro. Os filtros de cliente e de servico valem juntos. Campo vazio e ignorado. Sem nenhum filtro, a tela nao busca.

O resultado e uma linha por cliente. Se mais de um contrato de internet passar no filtro, eles aparecem na mesma linha, na mesma ordem. Contrato que nao passou no filtro fica de fora.

O nome busca pelo comeco: MARIA encontra MARIA SILVA DOS SANTOS. SILVA nao encontra. CPF, contato, endereco, bairro, cidade e complemento aceitam parte do texto. Contato olha telefone e WhatsApp. A lista mostra o endereco do cadastro: rua, numero, complemento e bairro.

Online e Online com IPv6 sao filtros separados. Status do contrato aceita mais de um ao mesmo tempo. Slot e PON so aparecem depois da OLT. O clique no nome abre o cliente. O clique no numero do contrato abre aquele contrato. A lista exporta PDF, Excel e impressao.

A mesma consulta esta na API publica: GET /api/v1/consulta, autenticada com a chave de Configuracoes > Chaves de API. Filtros, resposta e erros estao em https://app.provixisp.com.br/api/v1/docs, tag Consulta.

### 3.4 Pesquisa rapida

Use a caixa de pesquisa na sidebar para buscar por:
- Nome do cliente
- ID do contrato (ex: 1 ou #1)
- Telefone
- Login PPPoE
- Endereco

---

## 4. CONTRATOS

### 4.1 Abas do contrato

Na ficha do contrato aparecem as mesmas abas da ficha do cliente (Dados, Contratos, Titulos, etc.). A aba Contratos fica destacada. Clicar em outra aba volta para o cliente naquela secao.

Abaixo, as abas do proprio contrato:

| Aba | Conteudo |
|-----|----------|
| Servico | Dados do plano, PPPoE, gateway, MAC |
| Equipamentos | Comodato vinculado ao contrato |
| Informacoes Tecnicas | Conexao PPPoE, logs, FTTx/ONU |

### 4.2 Acoes do contrato

| Acao | Quando usar |
|------|-------------|
| **Ativar** | Contrato inativo — habilita PPPoE no Mikrotik |
| **Suspender** | Cliente inadimplente — muda profile para suspenso |
| **Reativar** | Contrato suspenso — restaura profile original |
| **Cancelar** | Encerrar o contrato |
| **Alterar Contrato** | Editar dados sem sair da ficha |
| **Gerar Contrato** | Gera PDF do contrato para assinatura |
| **Trocar Plano** | Altera o plano do cliente com proporcional |

### 4.3 Trocar login ou senha PPPoE

Na aba Servico, clique em **Alterar Login** ou **Alterar Senha**. O sistema atualiza automaticamente no banco e no Mikrotik. O cliente sera desconectado e precisara reconectar.

### 4.4 MAC address

O MAC pode ser obtido automaticamente da sessao PPPoE ativa no Mikrotik. Use **Remover MAC** na aba Servico quando houver troca de equipamento.

### 4.5 Acesso remoto ao equipamento

Na aba Informacoes Tecnicas, clique no **IP do cliente**.
- **Sim, estou na mesma rede** → abre diretamente o equipamento
- **Nao** → cria redirecionamento NAT no Mikrotik com tempo limite

### 4.6 Encerrar sessao PPPoE no Mikrotik

Na aba Informacoes Tecnicas → Conexao, com o cliente **online** em NAS Mikrotik (API), use **Encerrar Sessão**, ao lado de **Atualizar**. O sistema remove a sessao ativa no roteador. Login, senha e contrato nao mudam: o equipamento reconecta sozinho e recebe um IP novo do pool.

### 4.7 Reiniciar sessao RADIUS

Na aba Informacoes Tecnicas → Conexao, com o cliente **online** em NAS RADIUS, use **Reiniciar Sessao**. O sistema envia Disconnect-Request ao NAS (equivalente ao SGP). O contrato e as credenciais nao mudam: o CPE reconecta sozinho com o mesmo login/senha e pega IP novo do pool. Use quando a sessao estiver travada e nao valer esperar o timeout natural.

### 4.8 Resetar credencial RADIUS

Na mesma aba, use **Resetar Radius** (botao laranja, visivel em NAS RADIUS mesmo offline). Regrava \`radcheck\`/\`radreply\` do zero a partir do contrato atual (login, senha, banda do plano). Nao desconecta a sessao — se precisar aplicar na hora, use **Reiniciar Sessao** em seguida. Serve para corrigir drift (ex.: troca de login que deixou residuo). MAC vinculado e limpo e sera regravado na proxima autenticacao.

---

## 5. FINANCEIRO

### 5.1 Gerar PIX

1. Acesse o cliente → aba Financeiro
2. Selecione o gateway/portador e clique em **Gerar PIX**
3. O QR Code aparece para o cliente escanear
4. Quando pago via Asaas, Efi ou Sicoob → baixa automatica via webhook
5. Quando pago via Cobranca Interna → baixa manual pelo operador

### 5.2 Gerar Boleto

1. Acesse o cliente → aba Financeiro
2. Selecione o gateway e clique em **Gerar Boleto PIX**
3. O boleto e gerado com QR Code PIX embutido (quando hibrido)
4. Envie para o cliente por WhatsApp ou email

### 5.3 Gerar Carne

1. Ao ativar um contrato com tipo=Carne
2. O sistema pergunta se deseja gerar o carne automaticamente
3. Selecione a quantidade de meses (6, 12 ou personalizado)
4. O sistema calcula o proporcional da primeira parcela
5. Confirme e imprima (PDF)

### 5.4 Baixa manual

1. Acesse o cliente → aba Financeiro
2. Clique em **Baixa Manual** na fatura desejada
3. Informe a **forma de pagamento** e a data
4. Confirme — o comprovante fica disponivel para impressao
5. Se o contrato estava suspenso e nao houver mais debito vencido, o sistema pode reativar automaticamente

### 5.5 Desfazer cancelamento

Em titulos cancelados, use **Desfazer** para restaurar o titulo (pending/overdue) sem recriar cobranca no gateway.

### 5.6 Promessa de pagamento

Ao criar uma **promessa de pagamento**, o contrato suspenso e liberado no PPPoE. Se a promessa for cancelada, o bloqueio pode ser reaplicado.

As regras ficam em **Configuracoes → Contas Portadoras**, no bloco Promessa de pagamento, e valem tambem para a API publica:

- **Dias totais** contam depois da tolerancia de bloqueio. Vencimento 25/11, tolerancia de 5 dias e 5 dias de promessa: o bloqueio cai em 01/12 e a promessa pode ser concedida ate 05/12. Varias promessas da mesma fatura compartilham esse prazo.
- **Quantidade** e quantas vezes a mesma fatura pode receber promessa. Ao esgotar, o sistema informa que o cliente excedeu a quantidade.
- Fatura com **30 dias ou mais** de atraso e recusada. Mais de uma fatura vencida em aberto tambem e recusada, com mes e valor de cada uma.
- **Dias tolerancia bloqueio**, no modal da conta, e a espera do banco antes do bloqueio automatico. A promessa so entra depois dessa espera.

### 5.7 Trocar plano com faturas pendentes

1. Acesse o contrato → aba Servico → **Trocar Plano**
2. Selecione o novo plano
3. O sistema mostra as faturas pendentes e o preview do novo plano
4. Escolha cancelar as faturas antigas ou manter
5. O profile PPPoE e atualizado automaticamente no Mikrotik

### 5.8 Gerar fatura avulsa

Em **Financeiro → Gerar**, busque o contrato e, se necessario, informe valor/vencimento manual (boleto avulso/retroativo). Contratos marcados como **Nao cobrar / Nao suspender** nao entram no lote e recusam geracao individual com mensagem clara.

### 5.9 Nao cobrar / Nao suspender (por contrato)

Inspirado na tag "Nao Suspende" do SGP. Marque no modal **Alterar Contrato**:

- Bloqueia geracao automatica de boleto na ativacao
- Exclui o contrato do lote mensal de faturas
- Recusa geracao manual/avulsa de fatura
- Impede suspensao automatica por inadimplencia (cron 09h e rebloqueio apos promessa)

Use para cortesia, funcionarios ou parcerias. Suspensao **manual** pelo operador continua permitida.

### 5.10 Multa e juros em faturas vencidas

O Provix aplica **multa** e **juros diarios** automaticamente em titulos vencidos, conforme os parametros configurados em **Configuracoes → Contas Portadoras**.

#### Parametros padrao

| Parametro | Valor usual | Descricao |
|-----------|-------------|-----------|
| Multa | 2% | Percentual aplicado **uma vez** sobre o valor base da fatura |
| Juros diario | 0,033% ao dia | Percentual por dia de atraso (aprox. 1% ao mes) |

#### Onde configurar

1. Acesse **Configuracoes → Contas Portadoras**
2. No bloco **Multa e Juros** (topo da pagina), informe multa e juros do provedor
3. Opcional: marque **Nao bloquear em fins de semana** se o banco so processa pagamentos em dias uteis
4. Clique em **Salvar configuracoes de cobranca**

Ao salvar, multa e juros sao gravados nas configuracoes do provedor e **replicados em todas as contas portadoras** (Efi, Asaas, Sicoob, Interna). A opcao de fim de semana e global do provedor e vale a partir do proximo sabado/domingo.

#### Ajuste por conta portadora

Ao **editar** uma conta em Contas Portadoras, e possivel informar multa e juros **individuais** para aquela conta (override). Isso afeta instrucoes e encargos enviados ao gateway/boleto daquela conta.

#### Atualizacao automatica

O sistema recalcula multa e juros **automaticamente**, sem acao manual:

| Quando | O que acontece |
|--------|----------------|
| **Todo dia as 01:00** | Scheduler recalcula todas as faturas vencidas de todos os provedores ativos |
| **Ao abrir a aba Financeiro do cliente** | Titulos atrasados sao recalculados na hora |
| **Ao gerar PIX ou boleto** | Valor atualizado antes da emissao; QR Code antigo e descartado se o total mudou |

#### O que e atualizado na fatura

- Campos **Multa**, **Juros** e **Total**
- Status passa de **Pendente** para **Vencido** quando aplicavel
- PIX/boleto gerado depois reflete o **total com encargos**

#### Observacoes

- A baixa manual tambem recalcula encargos se o pagamento ocorrer apos o vencimento
- O botao **Atualizar vencidas** em Financeiro continua disponivel, mas **nao e mais necessario** no dia a dia
- Cada provedor usa seus proprios parametros (configuracao isolada por schema)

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

## 7. REDE — MIKROTIK E NAS

O menu **Rede** reune POP, NAS, OLTs cadastradas, ONU autorizadas, templates de OLT, TR-069 e manutencoes.

### 7.1 Suspensao automatica

O sistema pode verificar clientes inadimplentes conforme configuracao do gateway. Clientes com fatura vencida alem da tolerancia configurada podem ser suspensos automaticamente. O profile PPPoE e alterado para suspenso no Mikrotik (**nunca desabilitar o usuario**).

### 7.2 Configurar tolerancia de bloqueio

Acesse **Configuracoes → Contas Portadoras**, edite a conta desejada e ajuste **Dias tolerancia bloqueio** (dias apos o vencimento antes da suspensao PPPoE).

### 7.3 Configurar multa e juros

No topo de **Configuracoes → Contas Portadoras**, configure **Multa por atraso (%)** e **Juros diario (%)**. Veja detalhes na secao **5.9 Multa e juros em faturas vencidas**.

### 7.4 NAS — editar e excluir

Em **Rede → NAS** e possivel editar o equipamento. A exclusao e bloqueada se houver contratos ativos vinculados.

### 7.5 VPN de acesso ao Mikrotik

NAS pode usar conexao direta ou via **VPN** (WireGuard/OpenVPN). Em Rede, configure o peer e baixe o script para aplicar no RouterOS. Apos o tunel, o Provix acessa a API pelo IP do tunel.

### 7.6 IPv6 e extrato de trafego

Sessoes e logs PPPoE podem exibir prefixo/PD IPv6. Na ficha do cliente, a aba de trafego mostra o extrato consultado no Mikrotik.

---

## 8. OLT — FIBRA GPON

O Provix suporta **Huawei** (SSH), **Parks**, **ZTE** e **2Flex** (Telnet via microservico).

### 8.1 Provisionar ONU

1. Acesse o contrato → aba **FTTx / ONU**
2. Clique em **Buscar ONU** na OLT desejada
3. Aguarde a lista de ONUs em auto-find
4. Clique em **Selecionar** na ONU do cliente
5. Confira Slot/Porta e **ONU ID** (automatico em ZTE/2Flex)
6. Preencha dados adicionais (lineprofile, srvprofile, VLAN) conforme o vendor
7. Selecione o **template** de provisionamento
8. Clique em **Ver Preview** para conferir o script
9. Clique em **Provisionar**

### 8.2 Vendors e observacoes

| Vendor | Comunicacao | Observacao |
|--------|-------------|------------|
| Huawei | SSH | Script com \`ont add\` / service-port |
| Parks | Telnet | Confirmacao de fibra antes de remover ONU |
| ZTE | Telnet | Tipo de ONU registrado obrigatorio |
| 2Flex | Telnet | Template com \`onu add\` / \`sleep=N\` |

### 8.3 Atualizar sinal

Apos provisionar, use **Atualizar Sinal**:
- **ONT Rx** — Rx optical power, a potencia que a ONU recebe
- **OLT Rx ONT** — OLT Rx ONT optical power, a potencia que a OLT recebe da ONU

Alertas do Rx (todas as OLTs):
| Condicao | Alerta |
|----------|--------|
| Rx <= -25 dBm | **Sinal Alto** (vermelho) |
| Rx entre -25 e -23 dBm | **Sinal Alterado** (amarelo) |
| Diferenca entre ONT Rx e OLT Rx ONT >= 4 dBm | **Retorno alterado** (amarelo) |

Os dois valores ficam um embaixo do outro: **ONT Rx** na linha de cima e **OLT Rx ONT** na de baixo. O laser da ONU (\`Tx optical power\`, em geral perto de +2 dBm) nao entra nessa tela.

### 8.4 Reiniciar ONU

Na OLT Huawei, **Reiniciar ONU** aparece quando a ONU tem ONT ID e o cadastro esta **Provisionada** ou **Erro**. O reinicio nao apaga o provisionamento.

**Remover ONU** continua nos status Provisionada, Erro e Pendente.

### 8.5 ONUs Autorizadas

Acesse **Rede → ONU Autorizadas** para ver todas as ONUs provisionadas.

---

## 9. ESTOQUE E COMODATO

### 9.1 Fluxo basico

1. Cadastre itens e use **tombamento/QR**
2. Vincule o equipamento ao contrato na instalacao
3. Ao cancelar ou suspender, acompanhe **pendentes de recolhimento**

### 9.2 Leitura rapida

Use **Estoque → Leitura** (ou codigo QR) para localizar o item, historico e coordenadas (quando informadas).

---

## 10. ANATEL — DICI

No contrato, preencha **meio de acesso** e **tecnologia** (ex.: fibra / FTTH).  
Em **Anatel**, confira **pendencias** e gere o CSV para upload no portal da Anatel.

---

## 11. RELATORIOS

Acesse o menu **Relatorios** na sidebar.

| Categoria | Relatorios disponiveis |
|-----------|----------------------|
| Financeiro | Boletos, baixas por NAS, cancelados |
| Contratos | Ativacoes, Cancelamentos |
| Atendimento | Ocorrencias, Ordens de Servico |
| Tecnico | Logs PPPoE (com IPv6), Clientes Conectados, IP Fixo, TR-069 |
| FTTH | ONU, ONU Sinal |
| Estoque | Saldo, movimentacoes, pendentes |

Para gerar um relatorio:
1. Selecione o tipo no menu
2. Informe a data de inicio e fim (e filtros)
3. Clique em **Gerar Relatorio**
4. Exporte em **PDF** ou **Excel**

---

## 12. CENTRAL DO CLIENTE

Portal publico: \`/{slug}/central/\`

O cliente acessa faturas, boleto e PIX. Faturas canceladas nao aparecem. Senha PPPoE nao e exibida no portal.

---

## 13. CONFIGURACOES

| Item | Funcao |
|------|--------|
| Planos de Servico | Cadastrar e editar planos. Campo opcional **Disponivel nos POPs**: se nenhum POP for marcado, o plano vale em todos |
| Gateway de Pagamento | Visao geral dos gateways e link para portadores |
| Contas Portadoras | Contas multiplas (Efi, Asaas, Sicoob, Interna), **multa e juros**, tolerancia de bloqueio, webhooks e certificados |
| Usuarios | Cadastrar operadores, tecnicos, financeiro |
| Empresa | Logo, dados e textos para documentos |
| Manual de Operacao | Este manual |
| Changelog | Historico de versoes do Provix |

### 13.1 Contas Portadoras — multa, juros e bloqueio

**URL:** Configuracoes → Contas Portadoras

| Campo | Onde | Uso |
|-------|------|-----|
| Multa e Juros (topo) | Padrao do provedor | Calculo diario em faturas vencidas + replicacao nas contas |
| Multa / Juros (modal da conta) | Por portador | Override para boletos daquela conta |
| Dias tolerancia bloqueio | Modal da conta | Dias apos vencimento antes da suspensao automatica PPPoE. Nao amplia a promessa |
| Dias totais da promessa | Topo da pagina | Prazo unico, contado do vencimento, para conceder promessa |
| Quantidade de promessas | Topo da pagina | Quantas vezes a mesma fatura pode receber promessa |

---

*Provix v1.2.1 — Manual de Operacao — NOC Tecnologia Inteligente*
`;

export const OPERATION_MANUAL_TOC = buildManualToc(OPERATION_MANUAL);
